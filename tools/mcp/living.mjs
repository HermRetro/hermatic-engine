import { z } from 'zod'
import { createStory, StoryDataError } from '../../lib/story/index.js'
import { createClimate } from '../../lib/ecology/index.js'
import { ProjectError } from '../problem.mjs'
import { createSimulation } from '../../lib/simulation/index.js'
import { dayView } from '../cli/day.mjs'
import { forecast, skyOf } from '../cli/forecast.mjs'
import { analysisOptions, startOptions } from '../cli/validate.mjs'
import { compileWorld } from '../project.mjs'
import { bounded, document, projectName, settingsOf } from './contracts.mjs'

const hour = z.number().min(0).lt(24)
const context = z.strictObject({ hour: hour.optional(), weather: z.string().max(64).optional() })
const command = z.discriminatedUnion('type', [
  ...['talk', 'action', 'craft', 'restore'].map((type) =>
    z.strictObject({ type: z.literal(type), id: z.string() }),
  ),
  z.strictObject({ type: z.literal('leave') }),
  z.strictObject({ type: z.literal('choose'), id: z.string(), node: z.string(), choice: z.string() }),
])

export function registerLiving(tool, store, { workspace, ...options } = {}) {
  const settings = settingsOf(store, options)

  // The rehearsed progress decides the day, so carry it into a fresh game.
  async function day({ name, world, who, hours }, story, definition) {
    const hooks = { ...(await settings(name)), story: definition }
    const map = compileWorld(world ? bounded(world) : (await store.read(name)).world)
    const simulation = startOptions(map.world, hooks)
    const save = { ...createSimulation(map, simulation).save(), story: story.save() }
    return dayView(map, simulation, { save, who, hours })
  }

  tool(
    'story_rehearse',
    'Rehearse the game’s story or a draft, restore a save and inspect schedules, progress and blocked choices. List hours to see where each person is then, what they do and which way they walk, with a summary of their whole day. See engine_help story.',
    {
      name: projectName(workspace).optional(),
      story: document
        .optional()
        .describe('A draft to try. Omit it for the story.json beside the world.'),
      world: document.optional().describe('A candidate world for the hours, without saving.'),
      save: document.optional(),
      context: context.optional(),
      steps: z
        .array(z.strictObject({ command, context: context.optional() }))
        .max(1024)
        .default([]),
      hours: z
        .array(hour)
        .min(1)
        .max(24)
        .optional()
        .describe('Hours of the day to visit, after the steps.'),
      who: z.string().min(1).optional().describe('One character or its entity. Needs hours.'),
    },
    async (args) => {
      const { save, steps, hours, who } = args
      if (Buffer.byteLength(JSON.stringify({ ...args, world: undefined })) > 262144)
        throw new ProjectError('Use at most 256 KiB per rehearsal.')
      if (who !== undefined && !hours) throw new ProjectError('List the hours to look for ' + who)
      const definition = args.story ?? (await settings(args.name)).story
      if (!definition) throw new ProjectError('This game has no story.json. Pass a story to rehearse.')
      try {
        const story = createStory(definition)
        if (save) story.load(save)
        let index = 0
        for (const step of steps) {
          const at = step.context ?? args.context
          const result = story.act(step.command, at)
          if (!result.ok) return { ok: false, index, reason: result.reason, ...story.inspect(at) }
          index++
        }
        const report = { ok: true, steps: index, ...story.inspect(args.context) }
        return hours ? { ...report, ...(await day(args, story, definition)) } : report
      } catch (e) {
        if (e instanceof StoryDataError) throw new ProjectError(e.message, 'STORY')
        throw e
      }
    },
  )
  tool(
    'climate_forecast',
    'List every spell of rain and snow in the days ahead and when each comes next, exactly as the game has them. Add hours or exact times for the season, temperature, wind, wetness and snow cover. Give a seed instead to try a climate before a game has one. See engine_help ecology.',
    {
      name: projectName(workspace).optional(),
      world: document.optional().describe('A candidate world to look ahead in, without saving.'),
      seed: z
        .int()
        .min(0)
        .max(4294967295)
        .optional()
        .describe('Sample the default climate of this seed. Needs times.'),
      seasonDays: z.int().min(1).max(3650).optional().describe('Goes with seed.'),
      day: z.int().min(0).max(1000000).default(0),
      days: z.int().min(1).max(60).default(7),
      hours: z.array(hour).min(1).max(24).optional().describe('Hours to list on each of the days.'),
      times: z
        .array(z.strictObject({ day: z.int().min(0).max(1000000), hour }))
        .min(1)
        .max(256)
        .optional(),
    },
    async ({ name, world, seed, seasonDays, day, days, hours, times }) => {
      if (seed !== undefined) {
        if (!times) throw new ProjectError('List the times to sample for a seed')
        const climate = createClimate(seed, { seasonDays })
        return { samples: times.map((time) => ({ ...time, ...climate(time) })) }
      }
      if (seasonDays !== undefined)
        throw new ProjectError('A game sets its own seasonDays. Give a seed to try another')
      const { simulation, ecology } = await settings(name)
      const map = compileWorld(world ? bounded(world) : (await store.read(name)).world)
      const options = analysisOptions(map.world, { simulation, ecology })
      const sky = times && skyOf(map, options)
      return {
        ...forecast(map, options, { day, days, hours }),
        ...(times && { samples: times.map((at) => ({ ...at, ...sky(at.day, at.hour) })) }),
      }
    },
  )
}
