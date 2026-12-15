import { parseArgs } from 'node:util'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { serveStdio } from '@modelcontextprotocol/server/stdio'
import { projects } from './projects.mjs'
import { makeServer } from './server.mjs'

export async function start(args) {
  const token = process.env.HERMATIC_MCP_TOKEN
  delete process.env.HERMATIC_MCP_TOKEN
  const string = { type: 'string' }
  const { values } = parseArgs({
    args,
    options: {
      adapter: string,
      project: string,
      workspace: string,
      http: string,
      config: string,
      'read-only': { type: 'boolean' },
    },
  })
  if (Boolean(values.project) === Boolean(values.workspace))
    throw Error('Select one project or one workspace')
  if (values.workspace && (values.config || values.adapter))
    throw Error('A trusted config requires single-project mode')
  if (values.adapter && values.config) throw Error('Select either an adapter or an SDK config')
  const project = resolve(values.project ?? '.')
  const adapter = values.adapter
    ? (await import(pathToFileURL(resolve(project, values.adapter)))).register
    : undefined
  if (values.adapter && typeof adapter !== 'function') throw Error('Adapter must export register')
  const config = values.config ? resolve(project, values.config) : undefined
  const simulation = config ? (await import(pathToFileURL(config))).simulation : undefined
  const scope = values.workspace
    ? { workspace: resolve(values.workspace) }
    : { project: resolve(values.project ?? '.') }
  const store = projects(scope)
  const factory = () =>
    makeServer(store, {
      readOnly: !!values['read-only'],
      workspace: !!scope.workspace,
      config,
      simulation,
      adapter,
    })
  if (values.http === undefined) return serveStdio(factory)
  const port = Number(values.http)
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('Expected --http <port>')
  const { listen } = await import('./http.mjs')
  await listen(factory, port, token)
  console.error('Hermatic MCP listening on http://127.0.0.1:' + port + '/mcp')
}
