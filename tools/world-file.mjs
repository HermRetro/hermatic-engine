import {
  constants,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmdirSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs'
import { resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
import { ProjectError } from './problem.mjs'

export const limit = 256 * 1024
export const projectLimit = 4 * 1024 * 1024
export function mapText(doc, maxBytes = limit) {
  const text = JSON.stringify(doc, null, 2) + '\n'
  if (Buffer.byteLength(text) > maxBytes) throw new ProjectError('Map too large')
  return text
}

/** Replace a document that still reads as `previous`, or create it when that is undefined. */
export function writeMap(filename, doc, previous, validate, maxBytes = limit) {
  validate(doc)
  const text = mapText(doc, maxBytes)
  // Independent editor and MCP processes must compare and replace under the same lock.
  return withLock(filename, (ticket) => {
    const info = lstatSync(filename, { throwIfNoEntry: previous !== undefined })
    if (info && (!info.isFile() || info.size > maxBytes))
      throw new ProjectError('Expected a regular project document within the size limit')
    const current =
      info &&
      JSON.parse(
        readFileSync(filename, { encoding: 'utf8', flag: constants.O_RDONLY | constants.O_NOFOLLOW }),
      )
    if (JSON.stringify(current) !== JSON.stringify(previous))
      throw new ProjectError(
        'Map changed on disk. Reopen the project and reapply your edit.',
        'CONFLICT',
      )
    const temp = resolve(ticket, 'document.tmp')
    writeFileSync(temp, text, { flag: 'wx', mode: info ? info.mode & 0o777 : 0o666 })
    renameSync(temp, filename)
  })
}

const busy = () => new ProjectError('Another operation is in progress. Retry shortly.', 'BUSY')

// All writers run on the same host. Only ESRCH proves that a PID is gone.
// A slow render, a different user or an unavailable process table never do.
function alive(pid) {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return error.code !== 'ESRCH'
  }
}

function discard(ticket) {
  try {
    const temp = resolve(ticket, 'document.tmp')
    if (lstatSync(temp, { throwIfNoEntry: false })?.isFile()) unlinkSync(temp)
    rmdirSync(ticket)
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
}

function release(ticket, lock) {
  discard(ticket)
  try {
    rmdirSync(lock)
  } catch (error) {
    // A concurrent contender can have removed the empty parent or added its own ticket.
    if (!['ENOENT', 'ENOTEMPTY', 'EEXIST'].includes(error.code)) throw error
  }
}

export function withLock(filename, run) {
  const lock = filename + '.hermatic-lock'
  const name = process.pid + '.' + randomUUID()
  const ticket = resolve(lock, name)
  try {
    mkdirSync(lock, { mode: 0o700 })
  } catch (error) {
    if (error.code !== 'EEXIST') throw error
  }
  try {
    if (!lstatSync(lock).isDirectory()) throw new ProjectError('Expected a regular lock directory')
    mkdirSync(ticket, { mode: 0o700 })
  } catch (error) {
    // Another writer finished between creating our parent and claiming a slot.
    if (error.code === 'ENOENT') throw busy()
    throw error
  }

  // Publish before scanning. Overlapping writers can both back off, but at
  // least the later writer sees the earlier one's live ticket. Reap only the
  // exact dead ticket, never a shared path that a successor might have claimed.
  let pending = false
  try {
    for (const entry of readdirSync(lock, { withFileTypes: true })) {
      if (entry.name === name) continue
      const owner = /^([1-9]\d{0,9})\.[a-f0-9-]{36}$/.exec(entry.name)
      if (!owner || !entry.isDirectory() || alive(Number(owner[1]))) throw busy()
      discard(resolve(lock, entry.name))
    }
    const result = run(ticket)
    if (typeof result?.then !== 'function') return result
    const completion = Promise.resolve(result).finally(() => release(ticket, lock))
    pending = true
    return completion
  } finally {
    if (!pending) release(ticket, lock)
  }
}

export function localRequest(req) {
  const host = req.headers.host
  return (
    ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress) &&
    /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host) &&
    req.headers.origin === 'http://' + host &&
    req.headers['content-type'] === 'application/json'
  )
}

export function editorServer(server, { document, model }) {
  server.middlewares.use('/__world/save', async (req, res) => {
    res.setHeader('Content-Type', 'text/plain')
    if (req.method !== 'POST' || !localRequest(req)) {
      res.statusCode = 403
      return res.end('Project saves require localhost')
    }
    try {
      const chunks = []
      let bytes = 0
      for await (const chunk of req) {
        bytes += chunk.length
        if (bytes > limit * 2 + 128) throw new ProjectError('Map too large')
        chunks.push(chunk)
      }
      const { doc, previous } = JSON.parse(Buffer.concat(chunks).toString())
      const { compile } = await server.ssrLoadModule(model)
      writeMap(resolve(server.config.root, document), doc, previous, compile)
      res.end('Saved')
    } catch (error) {
      res.statusCode = 400
      res.end(error.message)
    }
  })
}
