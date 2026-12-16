import { z } from 'zod'
import { createStory, StoryDataError } from '../../lib/story/index.js'
import { createClimate } from '../../lib/ecology/index.js'
import { ProjectError } from '../problem.mjs'
import { document } from './contracts.mjs'

const hour = z.number().min(0).lt(24)
const context = z.strictObject({ hour: hour.optional(), weather: z.string().max(64).optional() })
const command = z.discriminatedUnion('type', [
  ...['talk', 'action', 'craft', 'restore'].map((type) =>
    z.strictObject({ type: z.literal(type), id: z.string() }),
  ),
  z.strictObject({ type: z.literal('leave') }),
  z.strictObject({ type: z.literal('choose'), id: z.string(), node: z.string(), choice: z.string() }),
])

export function registerLiving(tool) {
  tool(
    'story_rehearse',
    'Rehearse an authored story, restore a save and inspect schedules, progress and blocked choices. See engine_help story.',
    {
      story: document,
      save: document.optional(),
      context: context.optional(),
      steps: z
        .array(z.strictObject({ command, context: context.optional() }))
        .max(1024)
        .default([]),
    },
    (args) => {
      if (Buffer.byteLength(JSON.stringify(args)) > 262144)
        throw new ProjectError('Use at most 256 KiB per rehearsal.')
      try {
        const story = createStory(args.story)
        if (args.save) story.load(args.save)
        let index = 0
        for (const step of args.steps) {
          const at = step.context ?? args.context
          const result = story.act(step.command, at)
          if (!result.ok) return { ok: false, index, reason: result.reason, ...story.inspect(at) }
          index++
        }
        return { ok: true, steps: index, ...story.inspect(args.context) }
      } catch (e) {
        if (e instanceof StoryDataError) throw new ProjectError(e.message, 'STORY')
        throw e
      }
    },
  )
  tool(
    'climate_forecast',
    'Sample deterministic seasons, weather, wind, wetness, snow, ice and tide at given times. See engine_help ecology.',
    {
      seed: z.int().min(0).max(4294967295),
      seasonDays: z.int().min(1).max(3650).optional(),
      times: z
        .array(z.strictObject({ day: z.int().min(0).max(1000000), hour }))
        .min(1)
        .max(256),
    },
    ({ seed, seasonDays, times }) => {
      const forecast = createClimate(seed, { seasonDays })
      return { samples: times.map((time) => ({ ...time, ...forecast(time) })) }
    },
  )
}
