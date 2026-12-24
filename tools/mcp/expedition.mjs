import { Worker } from 'node:worker_threads'
import { ProjectError } from '../problem.mjs'
import { z } from 'zod'
import { analyze, journey } from '../cli/expedition.mjs'
import { compileWorld } from '../project.mjs'
import { analysisOptions, startOptions, validateProject } from '../cli/validate.mjs'
import { densities, furnishWorld, purposes } from '../cli/furnish.mjs'
import { amplitudes, profiles, shapeWorld, wavelengths } from '../cli/shape.mjs'
import { bounded, document, projectName, revision, settingsOf } from './contracts.mjs'

export function registerExpedition(tool, store, { workspace, readOnly, ...defaults } = {}) {
  const fields = {
    name: projectName(workspace),
    world: document.optional().describe('Candidate world to inspect without saving.'),
  }
  const settings = settingsOf(store, defaults)
  const previewing = {
    includeWorld: z
      .boolean()
      .optional()
      .describe('Also return the candidate world, to pass to game_capture or world_analyze.'),
    ...(!readOnly && {
      save: z.boolean().optional().describe('Write the result. Needs the revision.'),
      revision: revision.optional(),
    }),
  }
  // The document a preview starts from. Only the saved one can be written back.
  async function draft({ name, world, save, revision }) {
    if (save && (world || !revision))
      throw new ProjectError('To save, give the current revision and no candidate world')
    return world ? { world: bounded(world) } : store.read(name)
  }
  const outcome = (report, candidate, { includeWorld }, current, saved) => ({
    ...report,
    revision: (saved || current).revision,
    ...(saved && { diagnostics: saved.diagnostics }),
    ...(includeWorld && { world: candidate }),
    saved: !!saved,
  })
  async function load({ name, world }, options = startOptions) {
    const { simulation: hooks, story, ecology, art } = await settings(name)
    const map = compileWorld(world ? bounded(world) : (await store.read(name)).world)
    const simulation = options(map.world, { simulation: hooks, story, ecology })
    return { map, simulation, hooks, story, ecology, art }
  }
  tool(
    'world_validate',
    'Check a proposed document or the saved world, with the game’s story, ecology and art hooks when it has them. Returns structural errors and exploration warnings.',
    fields,
    async ({ name, world }) => {
      const hooks = await settings(name)
      const diagnostics = validateProject(bounded(world ?? (await store.read(name)).world), hooks)
      return { valid: !diagnostics.some((d) => d.severity === 'error'), diagnostics }
    },
  )
  tool(
    'world_analyze',
    'Check routes, gates, supports, density and save risks. Optional checks for water paths and puzzle graphs. Static estimates only.',
    {
      ...fields,
      checks: document
        .optional()
        .describe('Optional density, supports, water and puzzles. See engine_help expedition.'),
      baseline: document.optional().describe('Earlier world document for save comparisons.'),
      gap: z.int().positive().max(2_000_000_000).optional(),
    },
    async (args) => {
      const { map, simulation, art } = await load(args, analysisOptions)
      const baseline = args.baseline && compileWorld(bounded(args.baseline))
      const checks = args.checks && bounded(args.checks)
      return analyze(map, simulation, { baseline, gap: args.gap, checks, art })
    },
  )
  tool(
    'world_shape',
    'Rewrite the points of one ground surface as rolling, terrace, dune or cliff-edge land. Keeps the ends, the shelves under buildings and doors, and the ground where a deck, block or pool meets it. Previews unless save is true.',
    {
      ...fields,
      surface: z.string().min(1),
      profile: z.enum(profiles).default('rolling'),
      amplitude: z.number().min(amplitudes[0]).max(amplitudes[1]).optional(),
      wavelength: z.number().min(wavelengths[0]).max(wavelengths[1]).optional(),
      seed: z.int().min(0).max(4294967295).optional().describe('Defaults to the world seed.'),
      ...previewing,
    },
    async (args) => {
      const { name, surface, profile, amplitude, wavelength, seed, save, revision } = args
      const current = await draft(args)
      const { simulation } = await settings(name)
      const { report, world: shaped } = shapeWorld(current.world, surface, {
        profile,
        amplitude,
        wavelength,
        seed,
        maxSlope: simulation?.movement?.maxSlope,
      })
      const patch = {
        op: 'patch',
        collection: 'surfaces',
        id: surface,
        value: { points: report.points },
      }
      const saved = save && (await store.apply(name, { revision, operations: [patch] }))
      return outcome(report, shaped, args, current, saved)
    },
    readOnly ? 'read' : 'replace',
  )
  tool(
    'world_furnish',
    'Furnish an interior region for a purpose: pieces that belong together, things on the walls and ceiling when the region has a room, and a lamp wherever the floor is dark. Doors, stairs and stairwells stay clear. Run it again to replace only what it placed itself. Previews unless save is true.',
    {
      ...fields,
      region: z.string().min(1),
      purpose: z
        .enum(purposes)
        .default('home')
        .describe('What the ground floor is for. Floors above it follow, such as bedrooms over a shop.'),
      density: z.enum(densities).default('lived-in'),
      surface: z
        .string()
        .min(1)
        .optional()
        .describe('Furnish only this floor, for exactly this purpose.'),
      seed: z.int().min(0).max(4294967295).optional().describe('Defaults to the world seed.'),
      ...previewing,
    },
    async (args) => {
      const { name, region, purpose, density, surface, seed, save, revision } = args
      const current = await draft(args)
      const { story, ecology } = await settings(name)
      const options = { purpose, density, surface, seed, story, ecology }
      const { report, world: furnished } = furnishWorld(current.world, region, options)
      const saved = save && (await store.apply(name, { revision, world: furnished }))
      return outcome(report, furnished, args, current, saved)
    },
    readOnly ? 'read' : 'replace',
  )
  tool(
    'game_journey',
    'Try autonomous input routes and save reloads. Optionally seek one entity. Replay returned steps with game_playtest. Search misses are inconclusive.',
    {
      ...fields,
      target: z.string().min(1).optional(),
      ticks: z.int().min(1).max(180_000).optional(),
      attempts: z.int().min(1).max(256).optional(),
    },
    async (args) => {
      const { map, simulation, hooks, story, ecology } = await load(args)
      // Trusted module hooks can contain closures and must stay on this thread.
      if (hooks) return journey(map, simulation, args)
      const { target, ticks, attempts } = args
      return new Promise((resolve, reject) => {
        const worker = new Worker(new URL('./journey-worker.mjs', import.meta.url), {
          workerData: { world: map.world, story, ecology, options: { target, ticks, attempts } },
          execArgv: [],
        })
        worker.once('message', ({ result, error }) =>
          error ? reject(new ProjectError(error)) : resolve(result),
        )
        worker.once('error', reject)
        worker.once('exit', () => reject(new ProjectError('Journey stopped before returning results.')))
      })
    },
  )
}
