import { randomUUID } from 'node:crypto'
import { mkdirSync, realpathSync, renameSync, writeFileSync } from 'node:fs'
import { isAbsolute, join, resolve } from 'node:path'
import { checkName, readRegular, stat } from './registry.mjs'
import { run } from './checks/run.mjs'

const limit = 50
const failure = (error) => ({ ok: false, ms: 0, error })
const between = (n, min, max) => Number.isFinite(n) && n >= min && n <= max
const positive = (n) => Number.isFinite(n) && n > 0

function engineInfo({ mode, version, revision } = {}) {
  const engine = {
    mode: ['linked', 'installed', 'vendored', 'missing'].includes(mode) ? mode : 'missing',
    version:
      typeof version === 'string' &&
      version.length <= 80 &&
      /^\d+\.\d+\.\d+(?:-[\w.-]+)?(?:\+[\w.-]+)?$/.test(version)
        ? version
        : null,
  }
  if (typeof revision === 'string' && /^[a-f0-9]{40}$/.test(revision)) engine.revision = revision
  return engine
}

// Rebuild reports from allowed fields on disk too. Never forward arbitrary
// JSON, exception messages, paths, environment variables or game output.
function report(row) {
  const { action, at, ms, engine, error } = row
  if (
    !['test', 'benchmark'].includes(action) ||
    !Number.isSafeInteger(ms) ||
    ms < 0 ||
    typeof at !== 'string' ||
    new Date(at).toISOString() !== at
  )
    throw Error('Invalid check')
  const base = { action, at, ms, engine: engineInfo(engine) }
  if (error !== undefined) {
    if (
      ![
        'Could not start check',
        'Check timed out',
        'npm test failed',
        'Benchmark failed',
        'Missing or invalid game files',
      ].includes(error)
    )
      throw Error('Invalid error')
    return { ...base, ok: false, error }
  }
  if (action === 'test') return { ...base, ok: true }
  const { workload, ticks, elapsedMs, comparison, baselineMsPerTick, threshold, recorded } = row
  if (
    !['simulation', 'adapter'].includes(workload) ||
    !Number.isInteger(ticks / 120) ||
    !between(ticks, 120, 43200) ||
    !positive(elapsedMs) ||
    ![null, 'previous', 'baseline'].includes(comparison) ||
    (comparison === null ? baselineMsPerTick !== null : !positive(baselineMsPerTick)) ||
    !between(threshold, 0, 1000) ||
    typeof recorded !== 'boolean'
  )
    throw Error('Invalid measurement')
  const msPerTick = elapsedMs / ticks
  const changePercent = comparison === null ? null : (msPerTick / baselineMsPerTick - 1) * 100
  if (!positive(msPerTick) || (comparison !== null && !Number.isFinite(changePercent)))
    throw Error('Invalid measurement')
  const regression = comparison !== null && msPerTick > baselineMsPerTick * (1 + threshold / 100)
  return {
    ...base,
    ok: recorded || comparison !== 'baseline' || !regression,
    workload,
    ticks,
    elapsedMs,
    msPerTick,
    comparison,
    baselineMsPerTick,
    changePercent,
    threshold,
    regression,
    recorded,
  }
}

function location(library, name, create) {
  checkName(name)
  if (
    !isAbsolute(library) ||
    realpathSync(library) !== resolve(library) ||
    !stat(library)?.isDirectory()
  )
    throw Error('Invalid library')
  let dir = library
  for (const part of ['workspace', 'checks']) {
    dir = join(dir, part)
    if (!stat(dir)) {
      if (!create) return
      mkdirSync(dir, { mode: 0o700 })
    }
    if (!stat(dir)?.isDirectory()) throw Error('Invalid check directory')
  }
  const file = join(dir, name + '.json')
  const info = stat(file)
  if (info && (!info.isFile() || info.nlink !== 1)) throw Error('Invalid check file')
  return file
}

function load(library, name) {
  const file = location(library, name, false)
  if (!file || !stat(file)) return { baseline: null, rows: [] }
  const { baseline, rows } = JSON.parse(readRegular(file, 64 * 1024))
  if (!Array.isArray(rows) || rows.length > limit) throw Error('Invalid history')
  const pinned = baseline === null ? null : report(baseline)
  if (pinned && !pinned.recorded) throw Error('Invalid baseline')
  return { baseline: pinned, rows: rows.map(report) }
}

export function history(library, name) {
  try {
    return load(library, name).rows
  } catch {
    return []
  }
}

export function lastCheck(library, name) {
  return history(library, name)[0] ?? null
}

function save(library, name, state, result) {
  if (result.recorded) state.baseline = result
  state.rows = [result, ...state.rows.slice(0, limit - 1)]
  // A game may have changed the directory or file while the child ran.
  const file = location(library, name, true)
  const temp = file + '.' + randomUUID() + '.tmp'
  writeFileSync(temp, JSON.stringify(state) + '\n', { flag: 'wx', mode: 0o600 })
  renameSync(temp, file)
}

export async function checkGame(library, game, action, options = {}) {
  if (!game || game.trusted === false) return failure('Register this game before running checks')
  if (!options || typeof options !== 'object' || Array.isArray(options))
    return failure('Invalid check options')
  const {
    seconds = 30,
    threshold = 20,
    record = false,
    timeoutMs = action === 'test' ? 300000 : 60000,
  } = options
  if (
    !['test', 'benchmark'].includes(action) ||
    !Number.isInteger(seconds) ||
    !between(seconds, 1, 360) ||
    !between(threshold, 0, 1000) ||
    typeof record !== 'boolean' ||
    (record && action !== 'benchmark') ||
    !Number.isInteger(timeoutMs) ||
    !between(timeoutMs, 1, 900000)
  )
    return failure('Invalid check options')

  try {
    const state = load(library, game.name)
    const start = performance.now()
    const outcome = await run(game, action, { seconds, timeoutMs }).catch(() => ({
      error: 'Missing or invalid game files',
    }))
    const row = {
      action,
      at: new Date().toISOString(),
      ms: Math.round(performance.now() - start),
      engine: game.engine,
      ...outcome,
    }
    if (outcome.ticks) {
      const matches = (sample) => sample?.workload === row.workload && sample.ticks === row.ticks
      const pinned = matches(state.baseline)
      const reference = pinned ? state.baseline : state.rows.find(matches)
      row.comparison = pinned ? 'baseline' : reference ? 'previous' : null
      row.baselineMsPerTick = reference?.msPerTick ?? null
      row.threshold = threshold
      row.recorded = record
    }
    const result = report(row)
    save(library, game.name, state, result)
    return result
  } catch {
    return failure('Cannot read or save check history')
  }
}
