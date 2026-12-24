import { ProjectError } from '../problem.mjs'
import { z } from 'zod'
import { validateProject } from '../cli/validate.mjs'
import { validateWorld, WorldValidationError } from '../project.mjs'
import { projectLimit as limit } from '../world-file.mjs'

const target = {
  collection: z.enum(['regions', 'surfaces', 'entities', 'links', 'volumes']),
  id: z.string().regex(/\S/),
}

const record = z.record(z.string(), z.unknown()).nullable().optional()

export const operationSchema = z.discriminatedUnion('op', [
  z.strictObject({
    ...target,
    op: z.enum(['add', 'replace', 'patch']),
    value: z
      .record(z.string(), z.unknown())
      .describe('Item or shallow patch. Omit id or match the target ID.'),
  }),
  z.strictObject({ ...target, op: z.literal('remove') }),
  z.strictObject({
    op: z.literal('set'),
    value: z.strictObject({
      id: z
        .string()
        .regex(/^[a-z][a-z0-9-]*$/)
        .optional(),
      seed: z.int().min(0).max(4294967295).optional(),
      spawn: z.string().min(1).optional(),
      art: record.describe('Art by entity kind, replaced as a whole. Null removes it.'),
      species: record.describe('Kinds of animal, replaced as a whole. Null removes them.'),
      ecology: record.describe(
        'Seasons, weather, plants, animals and habitats, replaced as a whole. Null removes them.',
      ),
    }),
  }),
])

// Parts of a world that are replaced as a whole.
const whole = ['art', 'species', 'ecology']

const batch = z.array(operationSchema).min(1).max(256)

/** Refuse a broken world. Report anything else, such as a story the game has yet to write. */
export function checkWorld(world, hooks) {
  const diagnostics = validateWorld(world)
  if (diagnostics.some((d) => d.severity === 'error')) throw new WorldValidationError(diagnostics)
  return validateProject(world, hooks)
}

export function editWorld(previous, { operations, world }) {
  if ((operations === undefined) === (world === undefined))
    throw new ProjectError('Provide either operations or a complete world')
  if (Buffer.byteLength(JSON.stringify(operations ?? world)) > limit)
    throw new ProjectError('Edit too large')
  if (operations === undefined) return world

  // Keep the original intact for the editor's compare-and-replace check.
  const draft = structuredClone(previous)
  for (const { collection, op, id, value } of batch.parse(operations)) {
    if (op === 'set') {
      if (!Object.keys(value).length)
        throw new ProjectError('Set id, spawn, seed, art, species or ecology')
      Object.assign(draft, value)
      for (const key of whole) if (value[key] === null) delete draft[key]
      continue
    }
    // Volumes are optional, so the first one creates its collection.
    const items = collection === 'volumes' ? (draft.volumes ??= []) : draft?.[collection]
    if (!Array.isArray(items)) throw new ProjectError('Missing collection. Provide a complete world.')
    const index = items.findIndex((item) => item?.id === id)
    if (value && Object.hasOwn(value, 'id') && value.id !== id)
      throw new ProjectError('The item ID must match the target ID')
    if (op === 'add') {
      if (index !== -1) throw new ProjectError(`${collection} already contains "${id}"`)
      items.push({ id, ...value })
    } else {
      if (index === -1) throw new ProjectError(`No "${id}" in ${collection}`)
      if (op === 'remove') items.splice(index, 1)
      else if (op === 'patch') {
        items[index] = { ...items[index], ...value }
        for (const [key, v] of Object.entries(value)) if (v === null) delete items[index][key]
      } else items[index] = { id, ...value }
    }
  }
  return draft
}
