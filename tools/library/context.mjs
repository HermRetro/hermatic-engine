import { isUtf8 } from 'node:buffer'
import { createHash } from 'node:crypto'
import {
  closeSync,
  constants,
  fstatSync,
  lstatSync,
  openSync,
  readSync,
  realpathSync,
  renameSync,
  writeFileSync,
} from 'node:fs'
import { join, resolve } from 'node:path'
import { ProjectError } from '../problem.mjs'
import { withLock } from '../world-file.mjs'

const limit = 64 * 1024
const flags = constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK

function directory(root) {
  const dir = resolve(root)
  if (!lstatSync(dir, { throwIfNoEntry: false })?.isDirectory() || realpathSync(dir) !== dir)
    throw new ProjectError('Expected a regular game directory')
  return dir
}

function read(dir, name) {
  const file = join(dir, name)
  const info = lstatSync(file, { throwIfNoEntry: false })
  if (!info) return ''
  if (!info.isFile() || info.nlink !== 1) throw new ProjectError('Expected a regular ' + name)
  const fd = openSync(file, flags)
  try {
    const current = fstatSync(fd)
    if (current.dev !== info.dev || current.ino !== info.ino)
      throw new ProjectError('Game context changed while opening ' + name, 'CONFLICT')
    // Keep the read bounded even if a text editor is appending to the file.
    const buffer = Buffer.alloc(limit + 1)
    let size = 0
    while (size <= limit) {
      const count = readSync(fd, buffer, size, buffer.length - size)
      if (!count) break
      size += count
    }
    if (size > limit) throw new ProjectError(name + ' exceeds 64 KiB')
    const bytes = buffer.subarray(0, size)
    if (!isUtf8(bytes)) throw new ProjectError('Expected UTF-8 in ' + name)
    return bytes.toString()
  } finally {
    closeSync(fd)
  }
}

export function readContext(root) {
  const dir = directory(root)
  const instructions = read(dir, 'AGENTS.md')
  const memory = read(dir, 'MEMORY.md')
  const revision = createHash('sha256')
    .update(JSON.stringify([instructions, memory]))
    .digest('hex')
  return { instructions, memory, revision }
}

export function writeMemory(root, { revision, memory } = {}) {
  const dir = directory(root)
  if (typeof memory !== 'string' || Buffer.byteLength(memory) > limit || !memory.isWellFormed())
    throw new ProjectError('Expected up to 64 KiB of UTF-8 text for MEMORY.md')
  const file = join(dir, 'MEMORY.md')
  return withLock(file, (ticket) => {
    if (revision !== readContext(dir).revision)
      throw new ProjectError('Game context changed. Read it again before saving memory.', 'CONFLICT')
    const temp = join(ticket, 'document.tmp')
    const mode = lstatSync(file, { throwIfNoEntry: false })?.mode ?? 0o644
    writeFileSync(temp, memory, { flag: 'wx', mode: mode & 0o777 })
    renameSync(temp, file)
    return readContext(dir)
  })
}
