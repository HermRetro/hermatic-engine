import { readFileSync, renameSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { randomUUID } from 'node:crypto'

export const limit = 256 * 1024
export function writeMap(filename, doc, previous, validate) {
  const text = JSON.stringify(doc, null, 2) + '\n'
  if (Buffer.byteLength(text) > limit) throw Error('Map too large')
  validate(doc)
  const current = JSON.parse(readFileSync(filename, 'utf8'))
  if (JSON.stringify(current) !== JSON.stringify(previous))
    throw Error('Map changed on disk. Export your draft and reload.')
  const temp = filename + '.' + randomUUID() + '.tmp'
  writeFileSync(temp, text, { flag: 'wx' })
  renameSync(temp, filename)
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

export function editorServer(server) {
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
        if (bytes > limit * 2 + 128) throw Error('Map too large')
        chunks.push(chunk)
      }
      const { doc, previous } = JSON.parse(Buffer.concat(chunks).toString())
      const { compile } = await server.ssrLoadModule('/editor/model.js')
      writeMap(resolve(server.config.root, 'games/world-404/design.json'), doc, previous, compile)
      res.end('Saved')
    } catch (error) {
      res.statusCode = 400
      res.end(error.message)
    }
  })
}
