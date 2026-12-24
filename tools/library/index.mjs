import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { mkdirSync, readFileSync, writeFileSync, readdirSync, rmSync } from 'node:fs'
import { verifiedRelease } from './versions/release.mjs'
import { archive, name as engineName } from './versions/package.mjs'
import { withLock } from '../world-file.mjs'
import { ProjectError } from '../problem.mjs'
import { checkName, stat } from './registry.mjs'
import { engineInfo, planUpgrade, upgrade, rollback, batchVersion } from './versions.mjs'
import { lastCheck, checkGame, history } from './checks.mjs'
import { listAssets, shareAsset, useAsset } from './assets.mjs'
import { readContext, writeMemory } from './context.mjs'
import { scaffold, templates } from './templates.mjs'
import { previewFile, savePreview } from './preview.mjs'

const run = promisify(execFile)
export function trustedGame(library, name) {
  const game = library.resolveGame(name)
  if (!game.trusted)
    throw new ProjectError('Register this game locally with library add before running project code.')
  return game
}

export function gameSummary(library, game) {
  const { name, kind, title, description, trusted, root } = game
  const actions = ['context']
  if (trusted) {
    actions.push('play', 'test', 'benchmark', 'update', 'preview', 'use')
    if (kind === 'standard' || game.editor) actions.push('edit')
  }
  const last = lastCheck(library.base, name)
  return {
    name,
    title,
    description,
    kind,
    engine: engineInfo(root),
    trusted,
    status: !trusted
      ? 'Discovered'
      : !stat(join(root, 'node_modules'))?.isDirectory()
        ? 'Install required'
        : last?.ok === false
          ? 'Check failed'
          : 'Ready',
    preview: !!stat(previewFile(library, name))?.isFile(),
    actions,
    lastCheck: last,
  }
}

export function catalog(library) {
  const records = library.discover()
  const games = [...records.keys()].sort().map((name) => {
    try {
      return gameSummary(library, library.resolveGame(name, records))
    } catch {
      return {
        name,
        title: name,
        description: 'Check the local registration or game directory.',
        kind: 'standard',
        status: 'Unavailable',
        actions: [],
        preview: false,
        engine: { mode: 'missing', version: null },
      }
    }
  })
  return { games, templates, assets: listAssets(library.base) }
}

function exclusive(library, name, fn) {
  return withLock(join(library.workspace, 'game-' + checkName(name)), fn)
}

export async function createGame(library, name, { template = 'shore', version, title } = {}) {
  checkName(name)
  const starter = templates.find((t) => t.id === template)
  if (!starter) throw new ProjectError('Unknown template')
  if (title !== undefined && (typeof title !== 'string' || title.length > 100))
    throw new ProjectError('Invalid game title')
  return exclusive(library, name, async () => {
    const destination = join(library.games, name)
    if (library.discover().has(name) || stat(destination)) throw new ProjectError('Game already exists')
    const stage = join(library.games, '.creating-' + randomUUID())
    let game
    try {
      await scaffold(stage, name, template)
      if (version) {
        const release = await verifiedRelease(version)
        const file = archive(release.to.revision)
        const manifest = join(stage, 'package.json')
        const pkg = JSON.parse(readFileSync(manifest))
        mkdirSync(join(stage, 'vendor'))
        writeFileSync(join(stage, file), release.bytes, { flag: 'wx' })
        pkg.dependencies[engineName] = 'file:' + file
        writeFileSync(manifest, JSON.stringify(pkg, null, 2) + '\n')
        await run(
          'npm',
          ['install', '--ignore-scripts', '--prefer-offline', '--no-fund', '--no-audit'],
          { cwd: stage, timeout: 120000 },
        )
      }
      const { initializeGame } = await import('./distribution.mjs')
      await initializeGame(stage)
      await run('npm', ['test'], { cwd: stage, timeout: 120000 })
      if (stat(destination) || library.discover().has(name))
        throw new ProjectError('Game already exists')
      game = library.adopt(name, stage, { title: title || name, description: starter.description })
    } catch (error) {
      if (stat(stage)?.isDirectory()) {
        const files = readdirSync(stage)
        const generated = [
          '.git',
          '.github',
          '.gitignore',
          '.hermatic',
          'README.md',
          'AGENTS.md',
          'MEMORY.md',
          'game.css',
          'index.html',
          'main.js',
          'node_modules',
          'package-lock.json',
          'package.json',
          'route.json',
          'scripts',
          'story.json',
          'vendor',
          'world.json',
        ]
        if (files.every((f) => generated.includes(f))) rmSync(stage, { recursive: true })
      }
      if (error instanceof ProjectError) throw error
      throw new ProjectError(
        'Game setup failed. Check Git, npm connectivity, the engine build and the starter tests.',
      )
    }
    try {
      await savePreview(library, game)
    } catch {
      /* Chromium is optional. */
    }
    return gameSummary(library, game)
  })
}

export async function operate(library, action, name, options = {}) {
  if (action === 'context') return readContext(library.resolveGame(name).root)
  if (action === 'history') {
    library.resolveGame(name)
    return { history: history(library.base, name) }
  }
  const game = trustedGame(library, name)
  const root = game.root
  if (action === 'memory') return writeMemory(root, options)
  if (action === 'share') return shareAsset(library.base, root, options)
  if (action === 'use') return useAsset(library.base, root, options)
  if (action === 'update') return planUpgrade(root, options)
  return exclusive(library, name, async () => {
    if (action === 'preview') return savePreview(library, game)
    if (action === 'upgrade') return upgrade(root, options)
    if (action === 'rollback') return rollback(root)
    if (action === 'test' || action === 'benchmark')
      return checkGame(library.base, { ...game, engine: engineInfo(root) }, action, options)
    if (action === 'release' || action === 'remote') {
      const { releaseGame, createRemote } = await import('./distribution.mjs')
      return action === 'release' ? releaseGame(root, options) : createRemote(root, options.repository)
    }
    throw new ProjectError('Unknown game operation')
  })
}

// Serialize expensive jobs for low-memory hosts. Keep a per-game failure in the report.
export async function batch(library, action, names, options = {}) {
  if (!['test', 'benchmark', 'update', 'upgrade', 'preview'].includes(action))
    throw new ProjectError('Unsupported batch operation')
  const targets =
    names ??
    [...library.discover().values()]
      .filter((record) => !record.discovered)
      .map((record) => record.name)
      .sort()
  if (!targets.length) throw new ProjectError('No games selected')
  if (action === 'update' || action === 'upgrade') options = batchVersion(options.version)
  const results = []
  for (const name of new Set(targets)) {
    try {
      results.push({ name, ok: true, ...(await operate(library, action, name, options)) })
    } catch (error) {
      results.push({
        name,
        ok: false,
        error: error instanceof ProjectError ? error.message : 'Game operation failed',
      })
    }
  }
  return { ok: results.every((r) => r.ok), results }
}
