import { ProjectError } from '../problem.mjs'
import { WorldValidationError } from '../project.mjs'
import { createHash, randomUUID } from 'node:crypto'
import {
  constants,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  writeFileSync,
} from 'node:fs'
import { join } from 'node:path'
import { createProject } from '../cli/create.mjs'
import { storyBeside } from '../cli/story.mjs'
import { validateProject } from '../cli/validate.mjs'
import { projectLimit as limit, mapText, withLock, writeMap } from '../world-file.mjs'
import { checkWorld, editWorld } from './edits.mjs'

export { operationSchema } from './edits.mjs'

import { gameName } from './contracts.mjs'
const snapshotName = /^[a-f0-9]{64}$/
const stat = (path) => lstatSync(path, { throwIfNoEntry: false })
const revisionOf = (world) => createHash('sha256').update(JSON.stringify(world)).digest('hex')

function load(file) {
  const info = stat(file)
  if (!info?.isFile()) throw new ProjectError('Expected a regular world or snapshot file')
  if (info.size > limit) throw new ProjectError('Map too large')
  const text = readFileSync(file, { encoding: 'utf8', flag: constants.O_RDONLY | constants.O_NOFOLLOW })
  let world
  try {
    world = JSON.parse(text)
  } catch {
    throw new ProjectError('Invalid world or snapshot JSON')
  }
  return { revision: revisionOf(world), world }
}

function history(root, create = false) {
  let dir = root
  // Check each component separately. Recursive mkdir would follow an existing symlink.
  for (const part of ['.hermatic', 'snapshots']) {
    dir = join(dir, part)
    const info = stat(dir)
    if (info && !info.isDirectory()) throw new ProjectError('Expected a regular snapshot directory')
    if (!info) {
      if (!create) return
      mkdirSync(dir, { mode: 0o700 })
    }
  }
  return dir
}

function loadSnapshot(dir, snapshot) {
  if (!dir || typeof snapshot !== 'string' || !snapshotName.test(snapshot))
    throw new ProjectError('Invalid or missing snapshot')
  const { revision, world } = load(join(dir, snapshot + '.json'))
  if (revision !== snapshot) throw new ProjectError('Snapshot contents changed')
  return world
}

/** `hooks` holds a single project's trusted art, story and ecology, for the diagnostics of an edit. */
export function projects({ workspace, project, hooks }) {
  if (Boolean(workspace) === Boolean(project)) throw new ProjectError('Specify one workspace or project')
  const base = realpathSync(workspace || project)
  function checkBase() {
    if (!stat(base)?.isDirectory()) throw new ProjectError('Expected a regular base directory')
  }
  checkBase()

  function location(name) {
    checkBase()
    if (project) {
      if (name !== undefined && name !== 'project') throw new ProjectError('Unknown project')
      return base
    }
    if (typeof name !== 'string' || !gameName.test(name)) throw new ProjectError('Invalid project name')
    return join(base, name)
  }

  function root(name) {
    const dir = location(name)
    if (!stat(dir)?.isDirectory()) throw new ProjectError('Expected a regular project directory')
    return dir
  }

  function list() {
    checkBase()
    if (project) return ['project']
    return readdirSync(base, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && gameName.test(entry.name))
      .map((entry) => entry.name)
      .filter((name) => stat(join(base, name, 'world.json'))?.isFile())
      .sort()
  }

  async function create(name) {
    if (project) throw new ProjectError('Creation requires a workspace')
    const dir = location(name)
    if (stat(dir))
      throw new ProjectError(
        'Project already exists. If it is not listed, check the host directory for incomplete files or choose a new name.',
      )
    await createProject(dir, name)
    return read(name)
  }

  function read(name) {
    return load(join(root(name), 'world.json'))
  }

  const story = (name) => storyBeside(root(name))

  function openStory(name) {
    const current = story(name)
    return { revision: revisionOf(current ?? null), story: current ?? null }
  }

  /** Write story.json, once the saved world and the game's other `hooks` can play it. */
  function applyStory(name, { revision, story: next, dryRun = false }, hooks) {
    const current = story(name)
    if (revision !== revisionOf(current ?? null))
      throw new ProjectError('Stale revision. Open the story again and reapply your edit.', 'CONFLICT')
    const { world } = read(name)
    let diagnostics
    const check = (draft) => {
      diagnostics = validateProject(world, { ...hooks, story: draft })
      if (diagnostics.some((d) => d.severity === 'error')) throw new WorldValidationError(diagnostics)
    }
    if (dryRun) {
      check(next)
      mapText(next, limit)
    } else writeMap(join(root(name), 'story.json'), next, current, check, limit)
    return { revision: revisionOf(next), diagnostics, dryRun }
  }

  function apply(name, { revision, operations, world, dryRun = false }) {
    const file = join(root(name), 'world.json')
    const current = load(file)
    if (revision !== current.revision)
      throw new ProjectError('Stale revision. Reopen the project and reapply your edit.', 'CONFLICT')
    const next = editWorld(current.world, { operations, world })
    const known = { ...hooks, story: hooks?.story ?? story(name) }
    let diagnostics
    if (dryRun) {
      diagnostics = checkWorld(next, known)
      mapText(next, limit)
    } else {
      writeMap(
        file,
        next,
        current.world,
        (draft) => {
          diagnostics = checkWorld(draft, known)
        },
        limit,
      )
    }
    return { revision: revisionOf(next), world: next, diagnostics, dryRun }
  }

  function snapshot(name) {
    const dir = root(name)
    const file = join(dir, 'world.json')
    return withLock(file, () => {
      const { revision, world } = load(file)
      checkWorld(world)
      // Even a compact source document must fit the editor's limit when restored.
      const text = mapText(world, limit)
      const folder = history(dir, true)
      const target = join(folder, revision + '.json')
      if (stat(target)) loadSnapshot(folder, revision)
      else {
        if (snapshots(name).length >= 256)
          throw new ProjectError('Snapshot limit reached. Archive old snapshots on the host.')
        const temp = join(folder, randomUUID() + '.tmp')
        writeFileSync(temp, text, { flag: 'wx', mode: 0o600 })
        renameSync(temp, target)
      }
      return { snapshot: revision, revision }
    })
  }

  function snapshots(name, details = false) {
    const folder = history(root(name))
    if (!folder) return []
    const ids = readdirSync(folder, { withFileTypes: true })
      .filter((entry) => entry.isFile() && entry.name.endsWith('.json'))
      .map((entry) => entry.name.slice(0, -5))
      .filter((id) => snapshotName.test(id))
      .sort()
    if (!details) return ids
    return ids
      .map((id) => {
        const info = stat(join(folder, id + '.json'))
        return { id, bytes: info.size, savedAt: info.mtime.toISOString() }
      })
      .sort((a, b) => b.savedAt.localeCompare(a.savedAt))
  }

  function restore(name, { revision, snapshot: id }) {
    const world = loadSnapshot(history(root(name)), id)
    apply(name, { revision, world, dryRun: true })
    // Keep the document a restore replaces whenever it has a snapshot form.
    let replaced = null
    try {
      replaced = snapshot(name).snapshot
    } catch (error) {
      if (!(error instanceof ProjectError || error instanceof WorldValidationError)) throw error
    }
    return { ...apply(name, { revision, world }), replaced }
  }

  return {
    list,
    create,
    open: read,
    read,
    story,
    openStory,
    apply,
    applyStory,
    snapshot,
    snapshots,
    restore,
    root,
  }
}
