import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { ProjectError } from '../problem.mjs'
import { change, checkDirectories, ensureReady, restore } from './versions/history.mjs'
import {
  archive,
  digest,
  engineInfo,
  fail,
  installed,
  name,
  pinned,
  read,
  stat,
  unpack,
} from './versions/package.mjs'
import { verifiedRelease } from './versions/release.mjs'

export { engineInfo }

async function protect(operation) {
  try {
    return await operation()
  } catch (error) {
    if (error instanceof ProjectError) throw error
    fail('Cannot read or update engine package files')
  }
}

function project(root) {
  checkDirectories(root)
  const pkg = JSON.parse(read(join(root, 'package.json')))
  if (!pkg || pkg.name === name || pkg.workspaces || stat(join(root, 'npm-shrinkwrap.json')))
    fail('Expected a standalone npm game project')
  if (typeof pkg.scripts?.test !== 'string' || !pkg.scripts.test.trim())
    fail('The game needs an npm test script before upgrading')
  const dependencies = pkg.devDependencies?.[name] ? pkg.devDependencies : (pkg.dependencies ??= {})
  if (pkg.devDependencies?.[name] && pkg.dependencies?.[name])
    fail('Expected only one engine dependency')
  const revision = pinned(dependencies[name])
  const lock = read(join(root, 'package-lock.json'))
  return { pkg, lock, dependencies, revision }
}

function isInstalled(root, lock, release) {
  const { to, bytes } = release
  const spec = 'file:' + archive(to.revision)
  const packages = JSON.parse(lock)?.packages
  const entry = packages?.[installed]
  const pkg = JSON.parse(read(join(root, installed, 'package.json')))
  return (
    (packages?.['']?.dependencies?.[name] ?? packages?.['']?.devDependencies?.[name]) === spec &&
    entry?.resolved === spec &&
    entry.version === to.version &&
    entry.integrity === 'sha512-' + createHash('sha512').update(bytes).digest('base64') &&
    stat(join(root, installed))?.isDirectory() &&
    pkg?.name === name &&
    pkg.version === to.version &&
    pkg.hermaticRevision === to.revision
  )
}

// Resolve "latest" exactly once for each batch. Keep the verified bytes only
// until the batch ends so different games cannot receive different releases.
export function batchVersion(version) {
  let release
  return { version, resolveRelease: () => (release ??= verifiedRelease(version)) }
}

async function prepare(root, { version, resolveRelease = verifiedRelease }) {
  ensureReady(root)
  const release = await resolveRelease(version)
  const game = project(root)
  const { to, bytes } = release
  const from = engineInfo(root)
  const target = archive(to.revision)
  const existing = read(join(root, target))
  const matches = existing && digest(existing) === release.digest
  if (existing && !matches) {
    // A tracked local snapshot and a subsequent release can share a commit and filename.
    const local =
      game.revision === to.revision &&
      from.version === '0.0.0-local.' + to.revision &&
      unpack(existing).hermaticRevision === to.revision
    if (!local) fail('The pinned engine archive has changed')
  }
  const changed = game.revision !== to.revision || !matches || !isInstalled(root, game.lock, release)
  const steps = changed
    ? [
        'Save the current package files and dependencies for rollback',
        from.mode === 'linked'
          ? 'Replace the local engine dependency and preserve the development link'
          : 'Pin the verified engine archive in vendor',
        'Refresh the npm lockfile and install dependencies with lifecycle scripts disabled',
        'Run npm test and restore the previous installation on failure',
      ]
    : []
  const plan = { from, to, changed, digest: release.digest, steps }
  return { game, release, target, plan }
}

export async function planUpgrade(root, options = {}) {
  return protect(async () => (await prepare(root, options)).plan)
}

async function npm(root, command, ...args) {
  const ok = await new Promise((resolve) => {
    const child = spawn('npm', [command, '--prefix', '.', '--workspaces=false', ...args], {
      cwd: root,
      detached: true,
      stdio: 'ignore',
    })
    const deadline = setTimeout(() => {
      try {
        process.kill(-child.pid, 'SIGKILL')
      } catch {
        child.kill('SIGKILL')
      }
    }, 300000)
    child.once('error', () => {
      clearTimeout(deadline)
      resolve(false)
    })
    child.once('close', (code) => {
      clearTimeout(deadline)
      resolve(code === 0)
    })
  })
  if (!ok) fail('Engine upgrade failed during npm ' + command)
}

export async function upgrade(root, options = {}) {
  return protect(async () => {
    const { game, release, target, plan } = await prepare(root, options)
    const { bytes } = release
    if (!plan.changed) return { ...plan, tested: false }
    const { pkg, lock, dependencies, revision } = game
    const revisions = [...new Set([revision, plan.to.revision].filter(Boolean))]
    dependencies[name] = 'file:' + target
    const manifest = JSON.stringify(pkg, null, 2) + '\n'
    await change(root, revisions, async () => {
      const write = (path, data) => writeFileSync(join(root, path), data, { flag: 'wx' })
      write(target, bytes)
      write('package.json', manifest)
      if (lock) {
        // npm reuses a file: entry by path, even if a local snapshot at that path
        // has been replaced by a different archive built from the same commit.
        const previous = JSON.parse(lock)
        // npm 10 otherwise preserves the old link target as an extraneous
        // package. Drop only the engine's local subtree, never unrelated pins.
        const link = previous.packages?.[installed]
        const linkedRoot = link?.link && link.resolved
        if (linkedRoot && previous.packages[linkedRoot]?.name === name) {
          for (const path of Object.keys(previous.packages)) {
            if (path === linkedRoot || path.startsWith(linkedRoot + '/node_modules/'))
              delete previous.packages[path]
          }
        }
        delete previous.packages?.[installed]
        delete previous.dependencies?.[name]
        write('package-lock.json', JSON.stringify(previous, null, 2) + '\n')
      }
      await npm(
        root,
        'install',
        '--ignore-scripts',
        '--no-audit',
        '--no-fund',
        '--package-lock=true',
        '--include=dev',
      )
      function verify() {
        if (
          read(join(root, 'package.json'))?.toString() !== manifest ||
          !read(join(root, target))?.equals(bytes) ||
          !isInstalled(root, read(join(root, 'package-lock.json')), release)
        )
          fail('The installed engine or npm lockfile does not match the verified package')
      }
      verify()
      await npm(root, 'test')
      verify()
    })
    return { ...plan, tested: true }
  })
}

export async function rollback(root) {
  return protect(() => {
    const from = engineInfo(root)
    restore(root)
    return { from, to: engineInfo(root), changed: true }
  })
}
