import { freshHooks } from '../library/hooks.mjs'
import { registerLibrary } from './library.mjs'
import { registerLiving } from './living.mjs'
import { readdirSync, readFileSync } from 'node:fs'
import { McpServer } from '@modelcontextprotocol/server'
import { z } from 'zod'
import pkg from '../../package.json' with { type: 'json' }
import { registerAuthoring } from './authoring.mjs'
import { registerAtelier } from './atelier.mjs'
import { registerNative } from './native.mjs'
import { registerExpedition } from './expedition.mjs'
import { registerRuntime } from './runtime.mjs'

import { ProjectError } from '../problem.mjs'
import { WorldValidationError } from '../project.mjs'

function failure(error) {
  if (error instanceof WorldValidationError)
    return { error: 'Invalid world', diagnostics: error.diagnostics }
  if (error instanceof ProjectError)
    return { error: error.message, code: error.code, details: error.details }
  return {
    error: 'Project operation failed. Check the project files, active writers and host dependencies.',
  }
}

// Limit costly concurrent calls across all sessions of a shared HTTP process.
let rendering = 0
async function runTool(id, run, args, options) {
  const { library, readOnly } = options
  const withHooks =
    library &&
    (id.startsWith('library_adapter_') ||
      ((id.startsWith('game_') ||
        id.startsWith('native_') ||
        [
          'climate_forecast',
          'story_edit',
          'story_rehearse',
          'world_analyze',
          'world_furnish',
          'world_inspect',
          'world_query',
          'world_shape',
          'world_validate',
        ].includes(id)) &&
        args.name &&
        library.resolveGame(args.name).config))
  const expensive =
    withHooks ||
    ['game_journey', 'library_check', 'library_upgrade', 'project_create'].includes(id) ||
    (id.endsWith('_capture') && id !== 'art_capture') ||
    id.endsWith('_profile')
  if (!expensive) return run(args)
  if (rendering >= 2) throw new ProjectError('Both processing slots are busy. Retry shortly.')
  rendering++
  try {
    return withHooks ? await freshHooks(library, id, args, !!readOnly) : await run(args)
  } finally {
    rendering--
  }
}

export function makeServer(store, options = {}) {
  const server = new McpServer(
    { name: 'hermatic', version: pkg.version },
    {
      instructions: options.library
        ? 'Start with library_list and library_context. For custom games use library_adapter_tools. For standard games use project_open and scoped world tools. Every request targets its own named game.'
        : options.adapter
          ? 'Use the project-specific tools to inspect the game before editing.'
          : 'Use project_list first. Inspect scoped areas with world_inspect and world_query. World edits require the revision from project_open. Use game_playtest and game_capture to verify changes.',
    },
  )
  function tool(id, description, fields, run, mode = 'read') {
    if (options.readOnly && mode !== 'read') return
    server.registerTool(
      id,
      {
        description,
        inputSchema: z.strictObject(fields),
        annotations: {
          readOnlyHint: mode === 'read',
          destructiveHint: mode === 'replace',
          openWorldHint: false,
        },
      },
      async (args) => {
        try {
          const result = (await runTool(id, run, args, options)) ?? {}
          if (result.png)
            return { content: [{ type: 'image', mimeType: 'image/png', data: result.png }] }
          return { content: [{ type: 'text', text: JSON.stringify(result) }], structuredContent: result }
        } catch (error) {
          return { isError: true, content: [{ type: 'text', text: JSON.stringify(failure(error)) }] }
        }
      },
    )
  }
  if (options.adapter) options.adapter(tool, { z, readOnly: !!options.readOnly })
  else {
    if (options.library) registerLibrary(tool, options)
    registerAuthoring(tool, store, options)
    registerRuntime(tool, store, options)
    registerAtelier(tool)
    registerLiving(tool, store, options)
    registerExpedition(tool, store, options)
    registerNative(tool, store, options)
  }
  // Every guide in docs/ is readable, so a new one needs no registration here.
  const docs = new URL('../../docs/', import.meta.url)
  const sections = readdirSync(docs)
    .filter((file) => file.endsWith('.md'))
    .map((file) => file.slice(0, -3))
    .concat('schema')
    .sort()
  function guide(section) {
    return readFileSync(
      section === 'schema'
        ? new URL('../../lib/world/schema.json', import.meta.url)
        : new URL(section + '.md', docs),
      'utf8',
    )
  }
  tool(
    'engine_help',
    'Read a Hermatic guide. Start with mcp for a workflow, cli for route commands or authoring for sprites, lights and dialogue.',
    { section: z.enum(sections).default('mcp') },
    ({ section }) => ({ section, text: guide(section) }),
  )
  for (const section of sections) {
    const schema = section === 'schema'
    const mimeType = schema ? 'application/json' : 'text/markdown'
    server.registerResource(section, 'hermatic://guide/' + section, { mimeType }, (uri) => ({
      contents: [{ uri: uri.href, mimeType, text: guide(section) }],
    }))
  }
  return server
}
