import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  renameSync,
  rmdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { basename, join } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { archive, commit, digest, fail, read, stat } from './package.mjs'

const pending = '.hermatic/engine-pending'
const history = '.hermatic/engine-rollback'
const files = (revisions) => [
  'package.json',
  'package-lock.json',
  'node_modules',
  ...revisions.map(archive),
]

export function checkDirectories(root) {
  for (const dir of ['', '.hermatic', history, pending, 'vendor', 'node_modules']) {
    const info = stat(join(root, dir))
    if (info && !info.isDirectory()) fail('Expected regular engine project directories')
  }
}

// Only the two pins involved in this change can be moved. Never use a path from disk.
function fingerprint(root, paths, saved = false) {
  return paths.map((path) => {
    const file = join(root, saved ? basename(path) : path)
    if (path === 'node_modules') {
      const info = stat(file)
      if (info && !info.isDirectory()) fail('Expected a regular dependency directory')
      return Boolean(info)
    }
    const bytes = read(file)
    return bytes && digest(bytes)
  })
}

function state(dir) {
  const data = JSON.parse(read(join(dir, 'state.json'), 4096))
  if (
    !Array.isArray(data?.revisions) ||
    ![1, 2].includes(data.revisions.length) ||
    new Set(data.revisions).size !== data.revisions.length ||
    typeof data.created !== 'boolean' ||
    !data.before?.[0] ||
    !data.revisions.every((id) => typeof id === 'string' && commit.test(id))
  )
    fail('Invalid engine rollback state')
  return { ...data, paths: files(data.revisions) }
}

function previous(root) {
  const dir = join(root, history)
  if (!stat(dir)) return
  const data = state(dir)
  const { paths } = data
  if (!knownFiles(dir, paths) || !isDeepStrictEqual(fingerprint(dir, paths, true), data.before))
    fail(
      'Engine rollback files have changed. Inspect .hermatic/engine-rollback and move it aside to start a new history.',
    )
  return { ...data, paths }
}

// Move dependencies intact, including npm's relative links. Neither failure recovery
// nor an explicit rollback needs npm, a registry connection or a working compiler.
function move(root, dir, paths, restoring = false) {
  const moved = []
  try {
    for (const path of paths) {
      const project = join(root, path)
      const saved = join(dir, basename(path))
      const [from, to] = restoring ? [saved, project] : [project, saved]
      if (!stat(from)) continue
      renameSync(from, to)
      moved.push([from, to])
    }
  } catch (error) {
    for (const [from, to] of moved.reverse()) renameSync(to, from)
    throw error
  }
}

function knownFiles(dir, paths) {
  const allowed = ['state.json', 'complete.tmp', ...paths.map((path) => basename(path))]
  return readdirSync(dir).every((file) => allowed.includes(file))
}

function discard(dir, paths) {
  if (knownFiles(dir, paths)) rmSync(dir, { recursive: true })
}

function removeEmptyVendor(root, created) {
  const dir = join(root, 'vendor')
  if (created && stat(dir)?.isDirectory() && !readdirSync(dir).length) rmdirSync(dir)
}

export function ensureReady(root) {
  checkDirectories(root)
  if (stat(join(root, pending)))
    fail('An upgrade was interrupted. Run library rollback for this game before retrying.')
}

// The journal exists before the first rename. A crash can leave each old file
// on either side. Verify every original before moving any replacements aside.
function recover(root, dir) {
  const { paths, created, before } = state(dir)
  const stored = fingerprint(dir, paths, true)
  const current = fingerprint(root, paths)
  const saved = paths.filter((path, i) => {
    const original = stored[i] || current[i]
    if ((stored[i] || before[i]) && original !== before[i])
      fail('Cannot verify the interrupted upgrade. Inspect .hermatic/engine-pending.')
    return !!stored[i]
  })
  const replaced = paths.filter((path, i) => current[i] && (stored[i] || !before[i]))
  if (!created && !stat(join(root, 'vendor'))) mkdirSync(join(root, 'vendor'))
  if (replaced.length) {
    const displaced = mkdtempSync(join(root, '.hermatic/engine-displaced-'))
    move(root, displaced, replaced)
  }
  move(root, dir, saved, true)
  removeEmptyVendor(root, created)
  discard(dir, paths)
}

export async function change(root, revisions, install) {
  ensureReady(root)
  const old = previous(root)
  const backup = join(root, history)
  const paths = files(revisions)
  const before = fingerprint(root, paths)
  const vendor = join(root, 'vendor')
  const created = !stat(vendor)
  const local = join(root, '.hermatic')
  const newLocal = !stat(local)
  if (newLocal) mkdirSync(local, { mode: 0o700 })
  const temp = () => mkdtempSync(join(local, 'engine-change-'))
  const saved = join(root, pending)
  mkdirSync(saved, { mode: 0o700 })
  try {
    writeFileSync(join(saved, 'state.json'), JSON.stringify({ revisions, created, before }), {
      flag: 'wx',
      flush: true,
    })
    move(root, saved, paths)
  } catch (error) {
    if (readdirSync(saved).every((file) => file === 'state.json')) discard(saved, paths)
    throw error
  }
  let retired
  try {
    if (created) mkdirSync(vendor)
    await install()
    checkDirectories(root)
    const after = fingerprint(root, paths)
    const complete = join(saved, 'complete.tmp')
    writeFileSync(complete, JSON.stringify({ revisions, created, before, after }), {
      flag: 'wx',
      flush: true,
    })
    renameSync(complete, join(saved, 'state.json'))
    if (old) {
      retired = temp()
      renameSync(backup, retired)
    }
    renameSync(saved, backup)
  } catch (error) {
    try {
      checkDirectories(root)
      if (!stat(vendor) && !created) mkdirSync(vendor)
      if (retired && !stat(backup)) renameSync(retired, backup)
      const failed = temp()
      move(root, failed, paths)
      move(root, saved, paths, true)
      removeEmptyVendor(root, created)
      discard(failed, paths)
      discard(saved, paths)
      if (newLocal && !readdirSync(local).length) rmdirSync(local)
    } catch {
      fail('Automatic restore failed. Check the saved engine files in .hermatic before retrying.')
    }
    throw error
  }
  if (retired) discard(retired, old.paths)
}

export function restore(root) {
  checkDirectories(root)
  const interrupted = join(root, pending)
  if (stat(interrupted)) return recover(root, interrupted)
  const saved = previous(root)
  if (!saved) fail('No engine rollback is available')
  const { paths, after, created } = saved
  if (!isDeepStrictEqual(fingerprint(root, paths), after))
    fail('Package files or dependencies changed since the engine upgrade')
  const dir = join(root, history)
  const current = mkdtempSync(join(root, '.hermatic/engine-change-'))
  move(root, current, paths)
  try {
    move(root, dir, paths, true)
  } catch (error) {
    move(root, current, paths, true)
    throw error
  }
  removeEmptyVendor(root, created)
  discard(dir, paths)
  discard(current, paths)
}
