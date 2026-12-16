import { Worker } from 'node:worker_threads'
import { ProjectError } from '../problem.mjs'
import { z } from 'zod'
import { projectOptions } from '../../lib/authoring/index.js'
import { analyze, journey } from '../cli/expedition.mjs'
import { compileWorld } from '../project.mjs'
import { bounded, document, projectName } from './contracts.mjs'

export function registerExpedition(tool, store, { simulation: defaults, workspace } = {}) {
  const fields = {
    name: projectName(workspace),
    world: document.optional().describe('Candidate world to inspect without saving.'),
  }
  async function load({ name, world }) {
    const hooks = store.settings ? (await store.settings(name)).simulation : defaults
    const map = compileWorld(world ? bounded(world) : (await store.read(name)).world)
    const { simulation } = projectOptions(map.world, { simulation: hooks })
    return { map, simulation, hooks }
  }
  tool(
    'world_analyze',
    'Check routes, gates, likely traps, duplicate scenery and quiet stretches. Supply a previous world to flag save risks. Static estimates only.',
    {
      ...fields,
      baseline: document.optional().describe('Earlier world document for save comparisons.'),
      gap: z.int().positive().max(2_000_000_000).optional(),
    },
    async (args) => {
      const { map, simulation } = await load(args)
      const baseline = args.baseline && compileWorld(bounded(args.baseline))
      return analyze(map, simulation, { baseline, gap: args.gap })
    },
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
      const { map, simulation, hooks } = await load(args)
      // Trusted module hooks can contain closures and must stay on this thread.
      if (hooks) return journey(map, simulation, args)
      const { target, ticks, attempts } = args
      return new Promise((resolve, reject) => {
        const worker = new Worker(new URL('./journey-worker.mjs', import.meta.url), {
          workerData: { world: map.world, options: { target, ticks, attempts } },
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
