import {
  constants,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  renameSync,
  writeFileSync,
} from 'node:fs'
import { join, relative, resolve, sep } from 'node:path'
import { ProjectError } from '../problem.mjs'
import { withLock } from '../world-file.mjs'

export const validName = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/
export const stat = (path) => lstatSync(path, { throwIfNoEntry: false })
const directory = (path) => {
  if (!stat(path)?.isDirectory()) throw new ProjectError('Expected a regular library directory')
  return realpathSync(path)
}
export function checkName(name) {
  if (typeof name !== 'string' || !validName.test(name))
    throw new ProjectError(
      'Start with a letter or digit. Use up to 64 letters, digits, underscores or hyphens.',
    )
  return name
}

export function readRegular(path, limit = 1024 * 1024) {
  const info = stat(path)
  if (!info?.isFile() || info.size > limit)
    throw new ProjectError('Expected a regular file within the size limit')
  return readFileSync(path, { flag: constants.O_RDONLY | constants.O_NOFOLLOW })
}

export function libraryPath(path) {
  return resolve(path || process.env.HERMATIC_LIBRARY || '../Hermatic')
}

export function initLibrary(path) {
  const base = libraryPath(path)
  if (!stat(base)) mkdirSync(base, { recursive: true, mode: 0o700 })
  directory(base)
  for (const part of ['games', 'shared', 'workspace', 'workspace/previews']) {
    const folder = join(base, part)
    if (!stat(folder)) mkdirSync(folder, { mode: 0o700 })
    directory(folder)
  }
  const ignore = join(base, '.gitignore')
  if (!stat(ignore)) writeFileSync(ignore, 'workspace/\ngames/\n.env*\n.mcp*\n', { flag: 'wx' })
  const registry = join(base, 'workspace/registry.json')
  if (!stat(registry)) writeFileSync(registry, '{"format":1,"games":[]}\n', { mode: 0o600, flag: 'wx' })
  return openLibrary(base)
}

// Only explicit local registration can select executable hooks or a nonstandard entry.
function hook(root, path) {
  if (path === undefined) return
  if (typeof path !== 'string' || !/^(?:[\w-]+\/)*[\w-]+\.[cm]?js$/.test(path))
    throw new ProjectError('Use a project-relative JavaScript module path')
  const file = join(root, path)
  if (!stat(file)?.isFile() || realpathSync(file) !== file)
    throw new ProjectError('Missing or linked game hook')
  return file
}
function entryPath(value, fallback) {
  const path = value ?? fallback
  if (typeof path !== 'string' || !/^\/(?:[\w-]+\/)*(?:[\w-]+\.html)?$/.test(path))
    throw new ProjectError('Expected a local page such as /editor/ or /index.html')
  return path
}
function details(base, record) {
  const { name, adapter, config, title, description, entry, editor } = record
  const path = resolve(base, record.path)
  const root = directory(path)
  if (root !== path) throw new ProjectError('Linked game directories are not supported')
  if (adapter && config) throw new ProjectError('Use either a config or an adapter')
  if (!adapter && !stat(join(root, 'world.json'))?.isFile())
    throw new ProjectError('Expected a game with world.json or an explicit adapter')
  if (title !== undefined && (typeof title !== 'string' || title.length > 100))
    throw new ProjectError('Invalid game title')
  if (description !== undefined && (typeof description !== 'string' || description.length > 500))
    throw new ProjectError('Invalid description')
  return {
    name: checkName(name),
    root,
    title: title || name,
    description: description || '',
    kind: adapter ? 'custom' : 'standard',
    adapter: hook(root, adapter),
    config: hook(root, config),
    entry: entryPath(entry, '/'),
    editor: editor ? entryPath(editor) : undefined,
  }
}

export function openLibrary(path) {
  const base = directory(libraryPath(path))
  const games = join(base, 'games'),
    workspace = join(base, 'workspace')
  const file = join(workspace, 'registry.json')
  function records(writable = false) {
    for (const dir of [base, games, workspace])
      if (directory(dir) !== dir) throw new ProjectError('Library directory changed')
    const data = JSON.parse(readRegular(file))
    if (data.format !== 1 || !Array.isArray(data.games)) throw new ProjectError('Unknown library format')
    const seen = new Set(),
      invalid = new Set()
    for (const item of data.games) {
      if (
        typeof item?.name !== 'string' ||
        !validName.test(item.name) ||
        typeof item.path !== 'string' ||
        !item.path ||
        seen.has(item.name)
      )
        invalid.add(item?.name)
      seen.add(item?.name)
    }
    if (writable && invalid.size)
      throw new ProjectError(
        'Repair invalid or duplicate names in the local registry before changing it',
      )
    return data.games.filter((item) => !invalid.has(item?.name))
  }
  function save(list, ticket) {
    const text = JSON.stringify({ format: 1, games: list }, null, 2) + '\n'
    if (Buffer.byteLength(text) > 1024 * 1024) throw new ProjectError('Registry too large')
    const temp = join(ticket, 'document.tmp')
    writeFileSync(temp, text, { flag: 'wx', mode: 0o600 })
    renameSync(temp, file)
  }
  function discover() {
    const entries = new Map(records().map((record) => [checkName(record.name), record]))
    const registered = new Set([...entries.values()].map((r) => resolve(base, r.path)))
    for (const item of readdirSync(games, { withFileTypes: true })) {
      if (!item.isDirectory() || !validName.test(item.name) || entries.has(item.name)) continue
      const root = join(games, item.name)
      if (stat(join(root, 'world.json'))?.isFile() && !registered.has(root))
        entries.set(item.name, { name: item.name, path: relative(base, root), discovered: true })
    }
    return entries
  }
  function resolveGame(name, entries) {
    checkName(name)
    const registered = entries ? entries.get(name) : records().find((item) => item.name === name)
    const record = registered ?? discover().get(name)
    if (!record) throw new ProjectError('Unknown library game')
    return { ...details(base, record), trusted: !record.discovered }
  }
  function register(name, target, options = {}, stage) {
    checkName(name)
    return withLock(file, (ticket) => {
      const list = records(true)
      const root = stage ? target : directory(resolve(target))
      const path = relative(base, root)
      const inside = (parent, child) => {
        const path = relative(parent, child)
        return path !== '..' && !path.startsWith('..' + sep)
      }
      if (
        inside(root, base) ||
        ['games', 'shared', 'workspace'].includes(path) ||
        /^(shared|workspace)\//.test(path) ||
        (inside(games, root) && relative(games, root).includes('/'))
      )
        throw new ProjectError('Select a dedicated game directory')
      const existing = list.find((r) => r.name === name)
      const sameName = join(games, name)
      if (
        (existing && (stage || existing.path !== path)) ||
        (stat(sameName) && (stage || sameName !== root)) ||
        list.some(
          (r) =>
            r.name !== name &&
            (inside(resolve(base, r.path), root) || inside(root, resolve(base, r.path))),
        )
      )
        throw new ProjectError('Game name or directory already registered or nested')
      const record = { ...existing, name, path }
      for (const key of ['title', 'description', 'config', 'adapter', 'entry', 'editor']) {
        if (options[key] !== undefined) record[key] = options[key]
      }
      if (stage) renameSync(stage, root)
      try {
        const game = details(base, record)
        save([...list.filter((r) => r.name !== name), record], ticket)
        return { ...game, trusted: true }
      } catch (error) {
        if (stage) renameSync(root, stage)
        throw error
      }
    })
  }
  function add(name, root, options) {
    return register(name, root, options)
  }
  function adopt(name, stage, options) {
    if (!/^\.creating-[a-f0-9-]+$/.test(relative(games, stage)) || directory(stage) !== stage)
      throw new ProjectError('Expected a staged game')
    return register(checkName(name), join(games, name), options, stage)
  }
  // Keep retired checks for manual recovery without applying them to a future game.
  function remove(name) {
    checkName(name)
    records(true)
    return withLock(join(workspace, 'game-' + name), () =>
      withLock(file, (ticket) => {
        const list = records(true)
        if (!list.some((r) => r.name === name))
          throw new ProjectError('No explicit registration for this game')
        const moved = []
        try {
          for (const [folder, suffix] of [
            ['previews', '.png'],
            ['checks', '.json'],
          ]) {
            const dir = join(workspace, folder)
            const current = join(dir, name + suffix)
            if (!stat(dir)?.isDirectory() || !stat(current)?.isFile()) continue
            const archived = join(mkdtempSync(join(workspace, 'retired-')), name + suffix)
            renameSync(current, archived)
            moved.push([current, archived])
          }
          save(
            list.filter((r) => r.name !== name),
            ticket,
          )
        } catch (error) {
          for (const [current, archived] of moved) renameSync(archived, current)
          throw error
        }
        return { removed: name }
      }),
    )
  }
  records()
  return { base, games, workspace, discover, resolveGame, add, adopt, remove }
}
