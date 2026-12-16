import { createServer } from 'node:http'
import { once } from 'node:events'
import { readFileSync } from 'node:fs'
import { localRequest } from '../world-file.mjs'
import { ProjectError } from '../problem.mjs'
import { startEditor } from '../cli/edit.mjs'
import { catalog, createGame, operate, trustedGame } from './index.mjs'
import { readPreview } from './preview.mjs'
import { checkName } from './registry.mjs'

async function launch(game, editor) {
  if (editor && !game.editor) {
    if (game.kind !== 'standard') throw new ProjectError('No editor registered')
    const { url, server } = await startEditor({ config: game.config }, game.root)
    return { url, close: () => server.close() }
  }
  const { createServer } = await import('vite')
  const vite = await createServer({
    root: game.root,
    envDir: false,
    logLevel: 'silent',
    clearScreen: false,
    server: {
      host: '127.0.0.1',
      port: 0,
      open: false,
      cors: false,
      fs: { strict: true, allow: [game.root] },
    },
  })
  try {
    await vite.listen()
    const port = vite.httpServer.address().port
    return { url: 'http://127.0.0.1:' + port, close: () => vite.close() }
  } catch (error) {
    await vite.close()
    throw error
  }
}

// Retain at most one live game and one editor per game. Coalesce double clicks.
export function launchers(library) {
  const running = new Map()
  async function open(action, name) {
    const game = trustedGame(library, name)
    const edit = action === 'edit',
      studio = edit && !game.editor
    const key = game.root + (studio ? '/studio' : '/dev')
    if (!running.has(key)) {
      const pending = launch(game, edit).catch((error) => {
        running.delete(key)
        throw error
      })
      running.set(key, pending)
    }
    const session = await running.get(key)
    return { url: session.url + (studio ? '' : edit ? game.editor : game.entry) }
  }
  async function close() {
    const all = [...running.values()]
    running.clear()
    await Promise.allSettled(all.map(async (session) => (await session).close()))
  }
  return { open, close }
}

async function requestBody(req) {
  let bytes = 0
  const chunks = []
  for await (const data of req) {
    bytes += data.length
    if (bytes <= 4096) chunks.push(data)
  }
  if (bytes > 4096) throw new ProjectError('Request too large')
  try {
    return JSON.parse(Buffer.concat(chunks).toString())
  } catch {
    throw new ProjectError('Expected JSON')
  }
}

export async function startLibrary(library, port = 0) {
  const sessions = launchers(library)
  const files = new Map([
    ['/', ['index.html', 'text/html']],
    ['/library.css', ['library.css', 'text/css']],
    ['/library.js', ['library.js', 'text/javascript']],
  ])
  const server = createServer(async (req, res) => {
    function send(status, body, type = 'application/json') {
      res.writeHead(status, {
        'Content-Type': type,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'Cross-Origin-Resource-Policy': 'same-origin',
        'Content-Security-Policy':
          "default-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
      })
      res.end(type === 'application/json' ? JSON.stringify(body) : body)
    }
    try {
      if (req.headers.host !== '127.0.0.1:' + req.socket.localPort)
        return send(403, { error: 'Invalid host' })
      if (req.method === 'GET') {
        if (req.url === '/api/library') return send(200, catalog(library))
        const asset = files.get(req.url)
        if (asset)
          return send(
            200,
            readFileSync(new URL('../../editor/library/' + asset[0], import.meta.url)),
            asset[1] + '; charset=utf-8',
          )
        const match = /^\/api\/preview\/([\w-]+)(?:\?.*)?$/.exec(req.url)
        if (match) {
          library.resolveGame(match[1])
          return send(200, readPreview(library, match[1]), 'image/png')
        }
        return send(404, { error: 'Unknown resource' })
      }
      if (req.url !== '/api/action' || req.method !== 'POST' || !localRequest(req))
        return send(403, { error: 'Local request required' })
      const { action, name, template, asset } = await requestBody(req)
      checkName(name)
      if (action === 'create') return send(200, await createGame(library, name, { template }))
      if (['play', 'edit'].includes(action)) return send(200, await sessions.open(action, name))
      if (action === 'use') return send(200, await operate(library, action, name, { name: asset }))
      if (!['test', 'benchmark', 'update', 'context', 'preview'].includes(action))
        throw new ProjectError('Unknown action')
      return send(200, await operate(library, action, name))
    } catch (error) {
      send(error.code === 'BUSY' ? 423 : 400, {
        error:
          error instanceof ProjectError
            ? error.message
            : 'Unable to complete this operation. Check the game installation and library.',
      })
    }
  })
  server.on('close', () => void sessions.close())
  server.listen(port, '127.0.0.1')
  await once(server, 'listening')
  return Object.defineProperty({ url: 'http://127.0.0.1:' + server.address().port }, 'server', {
    value: server,
  })
}
