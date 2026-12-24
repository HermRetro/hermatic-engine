import { pathToFileURL } from 'node:url'
import { z } from 'zod'
import { projects } from './projects.mjs'
import { projectName, revision } from './contracts.mjs'
import { ProjectError } from '../problem.mjs'
import { templates } from '../library/templates.mjs'
import { batch, catalog, createGame, operate, trustedGame } from '../library/index.mjs'
import { adapterTools } from '../library/preview.mjs'
import { readAsset } from '../library/assets.mjs'

function standard(library, name) {
  const game = library.resolveGame(name)
  if (game.kind !== 'standard') throw new ProjectError('Use library_adapter_tools for this custom game')
  return game
}

// No mutable "selected game". Each call resolves one project against the host registry.
export function libraryStore(library) {
  const store = {
    list: () =>
      catalog(library)
        .games.filter((game) => game.kind === 'standard' && game.status !== 'Unavailable')
        .map((game) => game.name),
  }
  const reads = ['root', 'read', 'story', 'open', 'openStory', 'snapshots']
  const writes = ['apply', 'applyStory', 'snapshot', 'restore']
  for (const key of [...reads, ...writes]) {
    store[key] = (name, ...args) => {
      const game = standard(library, name)
      if (!game.trusted && writes.includes(key))
        throw new ProjectError('Register the game locally before writing')
      return projects({ project: game.root })[key](undefined, ...args)
    }
  }
  store.settings = async (name) => {
    const { config, trusted } = standard(library, name)
    const { simulation, story, ecology, art } = config ? await import(pathToFileURL(config)) : {}
    return { config, simulation, story, ecology, art, trusted }
  }
  return store
}

export function registerLibrary(tool, { library, readOnly, manage }) {
  const name = projectName(true)
  const version = z.string().regex(/^(?:latest|(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*))$/)
  const asset = z.string().max(72)
  tool(
    'library_list',
    'List all games, engine pins, recent checks, starter templates and shared assets. Use the game name on each request.',
    {},
    () => catalog(library),
  )
  tool(
    'library_context',
    'Read game instructions and development notes before working on this game.',
    { name },
    ({ name }) => operate(library, 'context', name),
  )
  tool(
    'library_memory',
    'Save the complete MEMORY.md with the revision from library_context. Keep secrets and machine paths out.',
    { name, revision, memory: z.string().max(65536) },
    ({ name, ...args }) => operate(library, 'memory', name, args),
    'replace',
  )
  tool('library_history', 'Read recent test and benchmark reports for one game.', { name }, ({ name }) =>
    operate(library, 'history', name),
  )
  tool(
    'library_asset',
    'Read a verified shared palette or sprite for world_edit.',
    { asset },
    ({ asset }) => readAsset(library.base, asset),
  )
  tool(
    'library_share',
    'Copy a validated project sprite or palette into shared assets without overwriting.',
    { name, asset, source: z.string().max(90) },
    ({ name, asset, source }) => operate(library, 'share', name, { name: asset, source }),
    'create',
  )
  tool(
    'library_use',
    'Copy a verified shared asset into the game without overwriting.',
    { name, asset },
    ({ name, asset }) => operate(library, 'use', name, { name: asset }),
    'create',
  )
  const tools = async (name) => adapterTools(trustedGame(library, name), readOnly)
  tool(
    'library_adapter_tools',
    'List the named custom game’s adapter commands with their input schemas.',
    { name },
    async ({ name }) => ({
      tools: [...(await tools(name)).values()].map(({ id, description, mode, schema }) => ({
        id,
        description,
        mode,
        inputSchema: z.toJSONSchema(schema, { io: 'input' }),
      })),
    }),
  )
  for (const write of [false, true]) {
    tool(
      write ? 'library_adapter_write' : 'library_adapter_call',
      write
        ? 'Apply a named custom game’s adapter write command.'
        : 'Run a read-only custom game tool. Use library_adapter_tools first.',
      { name, operation: z.string().max(128), input: z.record(z.string(), z.unknown()).default({}) },
      async ({ name, operation, input }) => {
        const target = (await tools(name)).get(operation)
        if (!target || write !== (target.mode !== 'read'))
          throw new ProjectError('Unknown adapter operation for this access mode')
        const parsed = target.schema.safeParse(input)
        if (!parsed.success)
          throw new ProjectError('Invalid adapter input. Check library_adapter_tools.')
        return target.run(parsed.data)
      },
      write ? 'replace' : 'read',
    )
  }
  if (!manage || readOnly) return
  tool(
    'project_create',
    'Create, vendor, test and register an independent local game repository. Omit version for a snapshot of the engine checkout.',
    {
      name,
      template: z.enum(templates.map((t) => t.id)).optional(),
      version: version.optional(),
      title: z.string().min(1).max(100).optional(),
    },
    ({ name, ...args }) => createGame(library, name, args),
    'create',
  )
  tool(
    'library_check',
    'Run tests, refresh previews or benchmark trusted games sequentially. Explicitly choose names or all. Set record for a benchmark baseline.',
    {
      games: z.union([z.literal('all'), z.array(name).min(1).max(128)]),
      action: z.enum(['test', 'benchmark', 'preview']),
      seconds: z.int().min(1).max(360).optional(),
      record: z.boolean().optional(),
      threshold: z.number().min(0).max(1000).optional(),
    },
    ({ games, action, ...args }) => batch(library, action, games === 'all' ? null : games, args),
    'replace',
  )
  tool(
    'library_update_plan',
    'Verify a stable engine release and preview its migration steps.',
    { name, version: version.optional() },
    ({ name, ...args }) => operate(library, 'update', name, args),
  )
  tool(
    'library_upgrade',
    'Install a specific stable engine release after reviewing the plan. Tests the game and reverts failed migrations.',
    { name, version: version.refine((v) => v !== 'latest') },
    ({ name, version }) => operate(library, 'upgrade', name, { version }),
    'replace',
  )
  tool(
    'library_rollback',
    'Restore the preceding engine pin and installation.',
    { name },
    ({ name }) => operate(library, 'rollback', name),
    'replace',
  )
}
