import { projectLimit } from '../world-file.mjs'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { createHash, timingSafeEqual } from 'node:crypto'
import { createMcpHandler } from '@modelcontextprotocol/server'
import { localhostHostValidation, toNodeHandler } from '@modelcontextprotocol/node'

const digest = (text) => createHash('sha256').update(text).digest()

// Serve native clients over loopback only. SSH forwarding handles host-to-host transport.
export async function listen(factory, port, token) {
  if (!token || token.trim().length < 32 || /\s/.test(token))
    throw Error('HTTP requires HERMATIC_MCP_TOKEN with at least 32 non-whitespace characters')
  const expected = digest('Bearer ' + token)
  const checkHost = localhostHostValidation()
  // Allow room for JSON-RPC metadata around a full-size world draft and baseline.
  const bounds = { maxRequestBodySize: 2 * projectLimit + 1024 * 1024 }
  const handle = toNodeHandler(createMcpHandler(factory, bounds), bounds)
  const server = createServer(async (req, res) => {
    if (!checkHost(req, res)) return
    if (req.url !== '/mcp') return res.writeHead(404).end()
    if (req.headers.origin !== undefined) return res.writeHead(403).end()
    if (!timingSafeEqual(expected, digest(req.headers.authorization ?? '')))
      return res.writeHead(401, { 'WWW-Authenticate': 'Bearer' }).end()
    try {
      await handle(req, res)
    } catch {
      if (!res.headersSent) res.writeHead(500)
      res.end()
    }
  })
  server.listen(port, '127.0.0.1')
  await once(server, 'listening')
  return server
}
