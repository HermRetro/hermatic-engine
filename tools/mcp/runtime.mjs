import { ProjectError } from '../problem.mjs'
import { z } from 'zod'
import { lstatSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { compileWorld } from '../project.mjs'
import { analysisOptions, startOptions } from '../cli/validate.mjs'
import { createSimulation } from '../../lib/simulation/index.js'
import { inspect, nearby, measure, payload } from '../cli/report.mjs'
import { explore } from '../cli/explore.mjs'
import { runScenario, snapshot } from '../cli/scenario.mjs'
import { withLock } from '../world-file.mjs'
import { projectName, revision, document, bounded, settingsOf, steps } from './contracts.mjs'
const draft = document.optional().describe('Optional candidate world to test without saving.')
const graphics = { low: z.boolean().optional(), phone: z.boolean().optional() }

// Root and module paths come only from host configuration. No tool accepts a
// server-side filename, arbitrary command, browser URL, or JavaScript source.
export function registerRuntime(tool, store, options) {
  const { readOnly, workspace, library } = options
  const settings = settingsOf(store, options)
  const name = projectName(workspace)
  const preview = {
    name,
    world: draft,
    steps: steps.optional(),
    hour: z.number().min(0).lt(24).optional(),
    ticks: z.number().int().min(0).max(432000).optional(),
  }
  async function load(name) {
    const { world } = await store.read(name)
    return compileWorld(world)
  }
  // Where animals live needs no story, and no trusted code when the world holds its own ecology.
  async function life(name, world) {
    const { simulation, ecology } = await settings(name)
    return analysisOptions(world, { simulation, ecology })
  }
  async function replay(args) {
    const { simulation: hooks, story, ecology, config } = await settings(args.name)
    const map = args.world ? compileWorld(bounded(args.world)) : await load(args.name)
    const simulation = startOptions(map.world, { simulation: hooks, story, ecology })
    const { sim, events } = args.steps
      ? runScenario(map, args.steps, simulation)
      : { sim: createSimulation(map, simulation), events: [] }
    if (args.hour !== undefined) sim.setHour(args.hour)
    for (let i = 0; i < (args.ticks ?? 0); i++) sim.step({})
    return { sim, events, config, story, ecology }
  }
  async function simulate(args) {
    const { sim, events } = await replay(args)
    return { ...snapshot(sim), events }
  }
  tool(
    'world_inspect',
    'Summarize the world or inspect a region, surface, entity or animal by ID with its dependencies. Lists the animals that live there in each season, the hours they can be seen and what they do.',
    { name, id: z.string().optional() },
    async (args) => {
      const { world, revision } = await store.read(args.name)
      return { revision, ...inspect(compileWorld(world), args.id, await life(args.name, world)) }
    },
  )
  tool(
    'world_query',
    'Find actors, surfaces and the animals of the habitats within a square around world coordinates.',
    {
      name,
      region: z.string(),
      x: z.number(),
      y: z.number(),
      radius: z.number().nonnegative().optional(),
    },
    async (args) => {
      const map = await load(args.name)
      return nearby(map, args.region, args, await life(args.name, map.world))
    },
  )
  tool(
    'game_explore',
    'Find a replayable walking route to an entity, including prerequisites and doors. Use game_playtest for jumps or timed gates.',
    { name, world: draft, target: z.string() },
    async ({ name, target, world }) => {
      const { simulation: hooks, story, ecology } = await settings(name)
      const map = world ? compileWorld(bounded(world)) : await load(name)
      return explore(map, target, startOptions(map.world, { simulation: hooks, story, ecology }))
    },
  )
  tool(
    'game_simulate',
    'Start a fresh simulation. Optionally replay steps, set the hour, then advance idle ticks at 120 Hz.',
    preview,
    simulate,
  )
  tool(
    'game_playtest',
    'Execute a scenario using movement inputs and assert progression. Reports the first failing step, player and prompt.',
    { name, world: draft, steps },
    simulate,
  )
  tool(
    'game_capture',
    'Render a PNG after an optional route. For a free camera supply top-left x and y. Panorama draws 1920 world pixels. Set whole to show all of a region up to 1920 × 1080, such as every floor of a house. List hours for a labelled grid of the same view at each hour, or set frames and every for a labelled sheet of frames that many ticks apart. Set follow to a character, entity or animal ID to keep them in view as they go about their day. Set startle to an animal ID to run at it and see it leave and come back.',
    {
      ...preview,
      ...graphics,
      panorama: z.boolean().optional(),
      whole: z
        .boolean()
        .optional()
        .describe('Show all of one region, the one the player is in unless region names another.'),
      region: z.string().optional(),
      x: z.number().optional(),
      y: z.number().optional(),
      hours: z.array(z.number().min(0).lt(24)).min(1).max(12).optional(),
      frames: z.int().min(2).max(24).optional(),
      follow: z
        .string()
        .min(1)
        .optional()
        .describe('Keep this person or animal in view in every cell, in whichever region they are.'),
      startle: z
        .string()
        .min(1)
        .optional()
        .describe(
          'Show this animal calm, taking fright and coming back, in 12 frames unless frames says otherwise.',
        ),
      every: z.int().min(1).max(7200).optional().describe('Ticks between frames at 120 Hz. Default 30.'),
    },
    async (args) => {
      const { renderFrame, renderStrip, stripOf } = await import('../cli/capture.mjs')
      const strip = stripOf(args)
      const { sim, ...hooks } = await replay(args)
      if (!strip) return { png: await renderFrame(sim, { ...args, ...hooks }) }
      const { png } = await renderStrip(sim, { ...args, ...strip, ...hooks })
      return { png }
    },
  )
  tool(
    'game_benchmark',
    'Measure CPU simulation time on this host. Rendering excluded.',
    { name, world: draft, seconds: z.number().int().min(1).max(600).optional() },
    async (args) => {
      const { simulation: hooks, story, ecology } = await settings(args.name)
      const map = args.world ? compileWorld(bounded(args.world)) : await load(args.name)
      return measure(map, startOptions(map.world, { simulation: hooks, story, ecology }), args.seconds)
    },
  )
  tool(
    'game_profile',
    'Measure headless browser frame times and scenery cache usage for an optional route.',
    { ...preview, ...graphics },
    async (args) => {
      const { profile } = await import('../cli/capture.mjs')
      const { sim, config, story } = await replay(args)
      return profile(sim, { ...args, config, story })
    },
  )
  if (!readOnly)
    tool(
      'game_export',
      'Validate and rebuild the selected game’s local dist/ export. Replaces existing build files. Never deploys.',
      {
        name,
        revision,
        wasm: z.boolean().optional(),
        streaming: z.boolean().optional(),
        fast: z.boolean().optional().describe('Native only. Compile the scripts with V8.'),
        target: z.enum(['web', 'portable', 'pwa', 'webview', 'native']).optional(),
      },
      async (args) => {
        const { config, story, trusted } = await settings(args.name)
        if (trusted === false) throw new ProjectError('Register this game locally before building')
        const root = await store.root(args.name)
        return withLock(resolve(root, 'world.json'), async () => {
          const current = await store.read(args.name)
          if (current.revision !== args.revision)
            throw new ProjectError('Project changed. Reopen before exporting.', 'CONFLICT')
          compileWorld(current.world)
          const dist = lstatSync(resolve(root, 'dist'), { throwIfNoEntry: false })
          if (dist && !dist.isDirectory()) throw new ProjectError('Expected a regular build directory')
          if (args.target === 'native') {
            if (args.streaming) throw new ProjectError('Streaming requires a browser export')
            const { exportNative } = await import('../native/export.mjs')
            return {
              ...(await exportNative({
                wasm: args.wasm,
                fast: args.fast,
                root,
                id: current.world.id,
                world: current.world,
                config,
                story,
              })),
              revision: current.revision,
            }
          }
          if (args.fast) throw new ProjectError('The fast player belongs to native exports')
          const { exportWeb } = await import('../web.mjs')
          const alias = [
            'world',
            'player',
            'shell',
            'art',
            'authoring',
            'streaming',
            'simulation',
            'story',
            'ecology',
            'atelier',
          ].map((part) => ({
            find: '@hermretro/hermatic-engine/' + part,
            replacement: fileURLToPath(new URL('../../lib/' + part + '/index.js', import.meta.url)),
          }))
          const { files, wasm, stats } = await exportWeb({
            streaming: args.streaming,
            root,
            id: current.world.id,
            target: args.target,
            wasm: args.wasm,
            logLevel: 'silent',
            alias: library ? undefined : alias,
          })
          return {
            files,
            ...(args.wasm ? { wasm } : {}),
            ...(stats ? { stats } : {}),
            ...payload(files, root, args.target),
            revision: current.revision,
          }
        })
      },
      'replace',
    )
}
