import { lstatSync, readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'
import { projectLimit as limit, localRequest, writeMap } from '../world-file.mjs'
import { compileWorld } from '../project.mjs'
import { readStory, storyBeside } from './story.mjs'

const studio = fileURLToPath(new URL('../../editor/studio/', import.meta.url))

// Build just the editor in memory. No Vite dev server, project directory,
// development config, public directory or environment files are exposed.
async function assets(config, beside, chosen) {
  const hooks = JSON.stringify(config ?? resolve(studio, 'defaults.js'))
  const project = '\0studio-project'
  const result = await build({
    root: studio,
    configFile: false,
    envDir: false,
    publicDir: false,
    logLevel: 'error',
    plugins: [
      {
        name: 'studio-project',
        resolveId: (id) => (id === '#project' ? project : undefined),
        load: (id) =>
          id === project
            ? `import * as hooks from ${hooks}
export * from ${hooks}
export const story = ${JSON.stringify(chosen) ?? 'undefined'} ?? hooks.story ?? ${JSON.stringify(beside) ?? 'undefined'}`
            : undefined,
      },
    ],
    build: {
      write: false,
      target: 'es2022',
      lib: { entry: resolve(studio, 'main.js'), formats: ['iife'], name: 'Studio' },
    },
  })
  const { output } = Array.isArray(result) ? result[0] : result
  const script = output.find((item) => item.type === 'chunk' && item.isEntry)
  return new Map([
    ['/', ['text/html', readFileSync(resolve(studio, 'index.html'))]],
    ['/studio.css', ['text/css', readFileSync(resolve(studio, 'studio.css'))]],
    ['/studio.js', ['text/javascript', script.code]],
  ])
}

function checkFile(file) {
  const info = lstatSync(file)
  if (!info.isFile()) throw Error('Expected a regular world.json file')
  if (info.size > limit) throw Error('Map too large')
}

async function save(request, file, authorized) {
  const chunks = []
  let bytes = 0
  for await (const chunk of request) {
    bytes += chunk.length
    if (bytes <= limit * 2 + 128) chunks.push(chunk)
  }
  if (bytes > limit * 2 + 128) throw Error('Map too large')
  const { doc, previous } = JSON.parse(Buffer.concat(chunks).toString())
  if (authorized && !authorized()) throw Error('Game registration changed')
  checkFile(file)
  writeMap(file, doc, previous, compileWorld, limit)
}

export async function startEditor(
  { world = 'world.json', config, story, authorized } = {},
  root = process.cwd(),
) {
  const file = resolve(root, 'world.json')
  if (resolve(root, world) !== file) throw Error('Edit only the project root world.json')
  checkFile(file)
  compileWorld(JSON.parse(readFileSync(file, 'utf8')))
  const sessionId = randomUUID()
  const files = await assets(
    config && resolve(root, config),
    storyBeside(root),
    story && readStory(resolve(root, story)),
  )
  const server = createServer(async (req, res) => {
    function send(status, content, type = 'text/plain') {
      res.writeHead(status, {
        'Content-Type': type + '; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'Cross-Origin-Resource-Policy': 'same-origin',
        'Content-Security-Policy':
          "default-src 'self'; img-src 'self' data:; base-uri 'none'; frame-ancestors 'none'; object-src 'none'; form-action 'none'",
      })
      res.end(content)
    }
    if (req.headers.host !== '127.0.0.1:' + req.socket.localPort) return send(403, 'Invalid host')
    try {
      if (req.url === '/__world/save') {
        if (req.method !== 'POST' || !localRequest(req))
          return send(403, 'Project saves require localhost')
        await save(req, file, authorized)
        return send(200, 'Saved')
      }
      if (req.method !== 'GET') return send(405, 'GET required')
      if (req.url === '/world.json') {
        checkFile(file)
        res.setHeader('X-Hermatic-Session', sessionId)
        return send(200, readFileSync(file), 'application/json')
      }
      const asset = files.get(req.url)
      if (!asset) return send(404, 'Unknown file')
      send(200, asset[1], asset[0])
    } catch (error) {
      const status = error.code === 'CONFLICT' ? 409 : error.code === 'BUSY' ? 423 : 400
      send(status, error.message)
    }
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const result = { url: 'http://127.0.0.1:' + server.address().port }
  return Object.defineProperty(result, 'server', { value: server })
}
