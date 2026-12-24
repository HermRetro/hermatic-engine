import { z } from 'zod'
import { projectLimit as limit } from '../world-file.mjs'
import { ProjectError } from '../problem.mjs'

export const gameName = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/
export const projectName = (workspace) =>
  workspace
    ? z
        .string()
        .regex(gameName)
        .describe(
          'A workspace game. Start with a letter or digit. Use up to 64 letters, digits, underscores or hyphens.',
        )
    : z.literal('project').optional().describe('Omit for the selected game.')
export const revision = z.string().regex(/^[0-9a-f]{64}$/)
export const document = z.record(z.string(), z.unknown())

/** What the host knows about a game, with the story.json beside its world when no config brings one. */
export const settingsOf = (store, options) => async (name) => {
  const settings = store.settings ? await store.settings(name) : options
  return settings.story || !store.story ? settings : { ...settings, story: store.story(name) }
}

export function bounded(doc) {
  if (Buffer.byteLength(JSON.stringify(doc)) > limit) throw new ProjectError('Map too large')
  return doc
}

const id = z.string().min(1)
const ticks = z.int().min(1).max(432000)
const key = z.enum(['left', 'right', 'jump', 'held', 'use', 'up', 'down'])
export const steps = z
  .array(
    z.union([
      z.strictObject({ walk: id }),
      z.strictObject({ climb: id }),
      z.strictObject({ use: id }),
      z.strictObject({ locked: id }),
      z.strictObject({ choose: id }),
      z.strictObject({ leave: z.literal(true) }),
      z.strictObject({ at: id }),
      z.strictObject({ has: id }),
      z.strictObject({ reload: z.literal(true) }),
      z.strictObject({ hour: z.number().min(0).lt(24) }),
      z.strictObject({ rest: z.number().min(0).max(24) }),
      z.strictObject({ wait: ticks }),
      z.strictObject({ input: z.array(key).max(6), ticks: ticks.optional() }),
    ]),
  )
  .min(1)
  .max(4096)
  .describe('Ordered commands. See engine_help with section cli for examples.')
