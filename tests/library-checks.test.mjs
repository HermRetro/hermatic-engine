import assert from 'node:assert/strict'
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { test } from 'node:test'
import { checkGame, history, lastCheck } from '../tools/library/checks.mjs'

function fixture(t) {
  const library = realpathSync(mkdtempSync(join(tmpdir(), 'hermatic-checks-')))
  const root = join(library, 'sample game')
  mkdirSync(root)
  const game = {
    name: 'harbor',
    root,
    kind: 'standard',
    engine: { mode: 'linked', version: '0.0.1', revision: '1'.repeat(40) },
  }
  const file = join(library, 'workspace/checks/harbor.json')
  const check = (options) => checkGame(library, game, 'benchmark', { seconds: 1, ...options })
  t.after(() => {
    const entries = readdirSync(library)
    assert.ok(entries.every((name) => ['sample game', 'workspace'].includes(name)))
    rmSync(library, { recursive: true })
  })
  return { library, root, game, file, check }
}

test('npm test runs in its own game and failures, logs and timeouts stay isolated', async (t) => {
  const { library, root, game, file } = fixture(t)
  assert.equal(lastCheck(library, game.name), null)
  assert.deepEqual(history(library, game.name), [])
  assert.deepEqual(readdirSync(library), ['sample game'])
  writeFileSync(join(root, 'package.json'), JSON.stringify({ scripts: { test: 'node run.mjs' } }))
  const script = join(root, 'run.mjs')
  writeFileSync(script, "console.log('PRIVATE', process.cwd()); process.exit(7)")
  const failed = await checkGame(library, game, 'test')
  assert.equal(failed.ok, false)
  assert.equal(failed.error, 'npm test failed')
  writeFileSync(script, 'setInterval(() => {}, 1000)')
  const timeout = await checkGame(library, game, 'test', { timeoutMs: 200 })
  assert.equal(timeout.error, 'Check timed out')
  writeFileSync(
    script,
    "console.error('PRIVATE'); process.exit(process.env.npm_lifecycle_event === 'test' ? 0 : 1)",
  )
  const passed = await checkGame(library, game, 'test')
  assert.equal(passed.ok, true)
  assert.equal(passed.action, 'test')
  assert.deepEqual(passed.engine, game.engine)
  assert.deepEqual(lastCheck(library, 'harbor'), passed)
  assert.deepEqual(history(library, 'harbor'), [passed, timeout, failed])
  assert.deepEqual(history(library, 'another'), [])
  assert.doesNotMatch(readFileSync(file, 'utf8'), /PRIVATE|sample game|hermatic-checks-/)
  assert.equal(statSync(file).mode & 0o077, 0)
})

test('standard benchmarks need the game install and actually step its simulation with config', async (t) => {
  const { game, root, check } = fixture(t)
  copyFileSync(new URL('../tools/starter/world.json', import.meta.url), join(root, 'world.json'))
  assert.equal((await check()).ok, false)
  const scope = join(root, 'node_modules/@hermretro')
  mkdirSync(scope, { recursive: true })
  symlinkSync(resolve('.'), join(scope, 'hermatic-engine'), 'dir')
  game.config = join(root, 'config.mjs')
  writeFileSync(game.config, "throw Error('PRIVATE')")
  assert.equal((await check()).error, 'Benchmark failed')
  writeFileSync(game.config, "console.log('PRIVATE'); export const simulation = {}")
  const result = await check({ seconds: 2 })
  assert.equal(result.ok, true)
  assert.equal(result.workload, 'simulation')
  assert.equal(result.ticks, 240)
  assert.ok(result.elapsedMs > 0)
  assert.equal(result.msPerTick, result.elapsedMs / result.ticks)
  assert.equal(result.comparison, null)
  assert.equal(result.recorded, false)
  assert.doesNotMatch(JSON.stringify(result), /PRIVATE/)
})

test('custom checks call only an opted-in read-only playtest and verify completed ticks', async (t) => {
  const { root, game, check, file } = fixture(t)
  game.kind = 'custom'
  assert.equal((await check()).ok, false)
  game.adapter = join(root, 'agent.mjs')
  writeFileSync(
    game.adapter,
    `
    import assert from 'node:assert/strict'
    export function register(tool, { z, readOnly }) {
      assert.equal(readOnly, true)
      assert.notEqual(process.pid, ${process.pid})
      tool('demo_write', '', {}, () => { throw Error() }, 'replace')
      tool('demo_playtest', '', {route: z.array(z.object({ticks: z.int()}))}, async ({route}) => {
        assert.deepEqual(route, [{ticks:600,right:true},{ticks:600,left:true},{ticks:120,right:true}])
        console.log('PRIVATE')
        return { final: { tick: 1320 }, document: 'PRIVATE' }
      })
    }
  `,
  )
  const result = await check({ seconds: 11, record: true })
  assert.equal(result.ok, true)
  assert.equal(result.workload, 'adapter')
  assert.equal(result.ticks, 1320)
  assert.ok(result.msPerTick > 0)
  assert.equal(result.recorded, true)
  for (const mode of ['read', 'replace']) {
    writeFileSync(
      game.adapter,
      `
      export function register(tool) {
        tool('demo_playtest', '', {}, () => ({final:{tick:${mode === 'read' ? 119 : 120}}}), '${mode}')
      }
    `,
    )
    assert.equal((await check()).error, 'Benchmark failed')
  }
  assert.doesNotMatch(readFileSync(file, 'utf8'), /PRIVATE/)
})

test('timings compare matched workloads, keep a pinned baseline and bound history', async (t) => {
  const { root, library, game, check, file } = fixture(t)
  // Use known elapsed times for comparison arithmetic, independent of machine load.
  const cli = join(root, 'node_modules/@hermretro/hermatic-engine/tools/cli')
  mkdirSync(cli, { recursive: true })
  writeFileSync(join(root, 'world.json'), '{}')
  function timing(ms) {
    writeFileSync(
      join(cli, 'commands.mjs'),
      `
      export function main() {
        return {ticks:Number(process.argv[4])*120, elapsedMs:${ms}, path:'PRIVATE'}
      }
    `,
    )
  }
  timing(120)
  const first = await check()
  assert.equal(first.comparison, null)
  assert.equal(first.baselineMsPerTick, null)
  timing(240)
  const slow = await check()
  assert.equal(slow.comparison, 'previous')
  assert.equal(slow.changePercent, 100)
  assert.equal(slow.regression, true)
  assert.equal(slow.ok, true)
  const baseline = await check({ record: true })
  assert.equal(baseline.recorded, true)
  assert.equal((await check({ seconds: 2 })).comparison, null)
  timing(0)
  assert.equal((await check({ record: true })).ok, false)
  const state = JSON.parse(readFileSync(file))
  state.rows = Array(50).fill({ ...first, privateField: 'PRIVATE' })
  writeFileSync(file, JSON.stringify(state))
  assert.deepEqual(lastCheck(library, game.name), first)
  timing(360)
  game.engine.version = '0.0.2'
  const regression = await check()
  assert.equal(regression.comparison, 'baseline')
  assert.equal(regression.baselineMsPerTick, 2)
  assert.equal(regression.regression, true)
  assert.equal(regression.ok, false)
  assert.equal(regression.changePercent, 50)
  assert.equal((await check({ threshold: 50 })).ok, true)
  assert.equal((await check({ record: true })).ok, true)
  assert.equal((await check()).baselineMsPerTick, 3)
  assert.equal(history(library, game.name).length, 50)
  assert.doesNotMatch(readFileSync(file, 'utf8'), /PRIVATE/)
})

test('invalid inputs and linked or malformed check state fail closed', async (t) => {
  const { library, root, game, check, file } = fixture(t)
  for (const options of [
    { seconds: 361 },
    { seconds: 0.5 },
    { record: 'yes' },
    { threshold: -1 },
    { threshold: Infinity },
    { timeoutMs: 0 },
  ]) {
    assert.equal((await check(options)).error, 'Invalid check options')
  }
  for (const override of [{ name: '../escape' }, { trusted: false }]) {
    assert.equal((await checkGame(library, { ...game, ...override }, 'test')).ok, false)
  }
  assert.equal((await checkGame(library, game, 'unknown')).ok, false)
  assert.deepEqual(readdirSync(library), ['sample game'])
  const target = join(root, 'private')
  writeFileSync(target, 'PRIVATE')
  const workspace = join(library, 'workspace')
  const checks = join(workspace, 'checks')
  for (const path of [workspace, checks, file]) {
    symlinkSync(path === file ? target : root, path)
    assert.equal((await check()).error, 'Cannot read or save check history')
    assert.equal(lastCheck(library, game.name), null)
    assert.deepEqual(history(library, game.name), [])
    assert.deepEqual(readdirSync(root), ['private'])
    assert.equal(readFileSync(target, 'utf8'), 'PRIVATE')
    assert.equal(realpathSync(path), path === file ? target : root)
    rmSync(path)
    if (path !== file) mkdirSync(path)
  }
  for (const data of ['PRIVATE', 'x'.repeat(65537), '{"baseline":null,"rows":[{"error":"PRIVATE"}]}']) {
    writeFileSync(file, data)
    assert.equal((await check()).error, 'Cannot read or save check history')
    assert.deepEqual(history(library, game.name), [])
    assert.equal(readFileSync(file, 'utf8'), data)
  }
})

test('the host rechecks the history directory after the child exits', async (t) => {
  const { library, root, game, check } = fixture(t)
  game.kind = 'custom'
  game.adapter = join(root, 'agent.mjs')
  mkdirSync(join(library, 'workspace'))
  writeFileSync(
    game.adapter,
    `
    import { symlinkSync } from 'node:fs'
    export function register(tool) {
      tool('demo_playtest', '', {}, () => {
        symlinkSync(process.cwd(), '../workspace/checks', 'dir')
        return { ticks: 120 }
      })
    }
  `,
  )
  assert.equal((await check({ record: true })).error, 'Cannot read or save check history')
  assert.deepEqual(readdirSync(root), ['agent.mjs'])
  assert.equal(lastCheck(library, game.name), null)
})
