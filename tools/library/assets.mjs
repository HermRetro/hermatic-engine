import { createHash } from 'node:crypto'
import {
  closeSync,
  constants,
  fstatSync,
  mkdirSync,
  openSync,
  readdirSync,
  readSync,
  realpathSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs'
import { basename, isAbsolute, join, resolve } from 'node:path'
import { validateAuthored } from '../../lib/authoring/index.js'
import { ProjectError } from '../problem.mjs'
import { openLibrary, stat, validName as gameName } from './registry.mjs'

const limit = 64 * 1024
const suffix = '.sha256'
const fail = (message) => new ProjectError(message, 'ASSET')

// Keep system paths, invalid input and JSON parser excerpts off the wire.
function operation(run) {
  try {
    return run()
  } catch (error) {
    if (error instanceof ProjectError) throw error
    if (error.code === 'EEXIST') throw fail('Asset already exists. Choose another name.')
    throw fail('Could not access the asset.')
  }
}

function validName(name) {
  return (
    typeof name === 'string' &&
    /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}\.json$/.test(name) &&
    !/(?:^|[-_])(?:env|private|credentials?|secrets?|tokens?|passwords?|keys?|auth)(?:[-_]|\.)/i.test(
      name,
    )
  )
}

function checkName(name) {
  if (!validName(name)) throw fail('Expected a public asset filename such as firefly.json')
}

function directory(path, create = false) {
  if (create && !stat(path)) mkdirSync(path, { mode: 0o700 })
  if (!stat(path)?.isDirectory()) throw fail('Expected a regular asset directory')
  return path
}

function shared(library, create = false) {
  if (
    !isAbsolute(library) ||
    realpathSync(library) !== resolve(library) ||
    !stat(library)?.isDirectory()
  )
    throw fail('Expected an absolute library directory without links')
  const base = directory(join(library, 'shared'))
  const dir = join(base, 'assets')
  if (!create && !stat(dir)) return
  return directory(dir, create)
}

function game(library, root, create = false) {
  const name = basename(root)
  const games = directory(join(library, 'games'))
  if (!gameName.test(name) || join(games, name) !== root) {
    // Games outside games/ require an explicit host registration.
    const registry = openLibrary(library)
    const entries = registry.discover()
    const match = [...entries.values()].find((entry) => resolve(library, entry.path) === root)
    if (!match || registry.resolveGame(match.name, entries).root !== root)
      throw fail('Expected a game in this library')
  }
  directory(root)
  return directory(join(root, 'assets'), create)
}

function readFile(path, max) {
  const info = stat(path)
  if (!info?.isFile() || info.nlink !== 1 || info.mode & 0o111)
    throw fail('Expected a regular, non-executable asset without links')
  if (info.size > max) throw fail('Asset too large')
  const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
  try {
    const current = fstatSync(fd)
    if (current.dev !== info.dev || current.ino !== info.ino)
      throw fail('Asset changed while opening it')
    const bytes = Buffer.alloc(info.size)
    if (readSync(fd, bytes) !== bytes.length || fstatSync(fd).size !== bytes.length)
      throw fail('Asset changed while reading it')
    return bytes
  } finally {
    closeSync(fd)
  }
}

function inspect(name, bytes) {
  const invalid = fail('Expected a Hermatic sprite or palette JSON object')
  const text = bytes.toString('utf8')
  let data
  try {
    data = JSON.parse(text)
  } catch {
    throw invalid
  }
  const keys = Object.keys(data ?? {})
  const kind = keys[0]
  if (keys.length !== 1 || !['palette', 'sprite'].includes(kind)) throw invalid
  // Use the same schema as world_edit, with a spawn so palette overrides are legal.
  const entity = { id: 'spawn', data: { hermatic: data } }
  if (validateAuthored({ spawn: entity.id, regions: [], entities: [entity] }).length) throw invalid
  if (kind === 'palette' && !Object.keys(data.palette).length) throw invalid
  // No valid art strings contain colons. Count field separators to catch
  // discarded duplicate keys before copying the original bytes.
  if (text.split(':').length !== JSON.stringify(data).split(':').length) throw invalid
  const sha256 = createHash('sha256').update(bytes).digest('hex')
  return { metadata: { name, kind, bytes: bytes.length, sha256 }, bytes, data }
}

function load(dir, name) {
  checkName(name)
  if (!dir) throw fail('Missing shared asset')
  const path = join(dir, name)
  const expected = readFile(path + suffix, 64)
  const asset = inspect(name, readFile(path, limit))
  if (!expected.equals(Buffer.from(asset.metadata.sha256))) throw fail('Shared asset checksum mismatch')
  return asset
}

const exclusive = { flag: 'wx', mode: 0o600 }

function publish(dir, { metadata, bytes }) {
  const path = join(dir, metadata.name)
  if (stat(path + suffix)) throw fail('Asset already exists. Choose another name.')
  writeFileSync(path, bytes, exclusive)
  try {
    // The digest publishes the entry to readers only after the copy completes.
    writeFileSync(path + suffix, metadata.sha256, exclusive)
  } catch (error) {
    unlinkSync(path)
    throw error
  }
  return metadata
}

export function listAssets(library) {
  return operation(() => {
    const dir = shared(library)
    if (!dir) return []
    const assets = []
    for (const file of readdirSync(dir).sort()) {
      if (!file.endsWith(suffix)) continue
      const name = file.slice(0, -suffix.length)
      if (!validName(name)) continue
      try {
        assets.push(load(dir, name).metadata)
      } catch (error) {
        // A damaged entry must not hide the game catalog. Direct reads still fail.
        if (!(error instanceof ProjectError) && !error.code) throw error
      }
    }
    return assets
  })
}

export function readAsset(library, name) {
  return operation(() => {
    const { metadata, data } = load(shared(library), name)
    return { ...metadata, data }
  })
}

export function shareAsset(library, root, { name, source }) {
  return operation(() => {
    checkName(name)
    if (typeof source !== 'string' || !source.startsWith('assets/'))
      throw fail('Expected a source such as assets/firefly.json')
    const file = source.slice('assets/'.length)
    checkName(file)
    const dir = shared(library)
    const bytes = readFile(join(game(library, root), file), limit)
    const asset = inspect(name, bytes)
    return publish(dir ?? shared(library, true), asset)
  })
}

export function useAsset(library, root, { name }) {
  return operation(() => {
    const { metadata, bytes } = load(shared(library), name)
    writeFileSync(join(game(library, root, true), name), bytes, exclusive)
    return { ...metadata, path: 'assets/' + name }
  })
}

const starters = {
  'firefly.json': {
    sprite: {
      colors: { w: 'foam', b: 'deep', g: 'sunlit' },
      frames: [
        ['..w.w..', '..wbw..', '...g...', '.......', '.......'],
        ['.......', '.......', '.wwbww.', '...g...', '.......'],
      ],
      ticks: 18,
    },
  },
  'lagoon.json': { palette: { sky: '#78c6dc', sea: '#107d85', foam: '#afffe5', sunlit: '#ffe785' } },
  'twilight.json': { palette: { sky: '#735792', haze: '#ffad87', sea: '#374677', sunlit: '#ffd675' } },
}

export function seedAssets(library) {
  return operation(() => {
    const dir = shared(library, true)
    return Object.entries(starters).map(([name, data]) => {
      if (stat(join(dir, name) + suffix)) return load(dir, name).metadata
      return publish(dir, inspect(name, Buffer.from(JSON.stringify(data, null, 2) + '\n')))
    })
  })
}
