import { ProjectError } from '../problem.mjs'
import { z } from 'zod'
import { operationSchema } from './projects.mjs'

import { bounded, projectName, revision, document } from './contracts.mjs'
function response(result, includeWorld) {
  if (includeWorld) return result
  const { world, ...summary } = result
  return summary
}
const includeWorld = z
  .boolean()
  .optional()
  .describe('Include the entire document. Disable for large projects.')

export function registerAuthoring(tool, store, options) {
  const { workspace, readOnly, library } = options
  const name = projectName(workspace)
  tool(
    'project_list',
    'List available game names. Use the returned name on each call in workspace mode.',
    {},
    async () => ({ projects: await store.list() }),
  )
  tool(
    'project_open',
    'Read the complete world and revision for editing. This never switches another client’s project.',
    { name, includeWorld },
    ({ name, includeWorld = true }) => {
      const result = store.open(name)
      const { id, spawn, seed } = result.world
      return { id, spawn, seed, ...response(result, includeWorld) }
    },
  )
  tool(
    'world_slice',
    'Read a collection page in source order. Use revision to keep pages consistent across concurrent edits.',
    {
      name,
      collection: z.enum(['regions', 'entities', 'surfaces', 'links', 'volumes']),
      offset: z.int().nonnegative().default(0),
      count: z.int().min(1).max(200).default(32),
      revision: revision.optional(),
    },
    ({ name, collection, offset, count, revision }) => {
      const current = store.read(name)
      if (revision && current.revision !== revision)
        throw new ProjectError('Reopen the project before requesting the next page.', 'CONFLICT')
      const items = current.world[collection] ?? (collection === 'volumes' ? [] : undefined)
      if (!Array.isArray(items)) throw new ProjectError('Invalid collection. Run world_validate.')
      const page = items.slice(offset, offset + count)
      return {
        revision: current.revision,
        total: items.length,
        items: page,
        next: offset + page.length < items.length ? offset + page.length : null,
      }
    },
  )
  tool(
    'story_open',
    'Read the game’s story.json and its revision for editing. The story is null in a game without one.',
    { name },
    ({ name }) => store.openStory(name),
  )
  tool(
    'project_snapshots',
    'List saved snapshots newest first with timestamps and sizes.',
    { name },
    async ({ name }) => ({ snapshots: await store.snapshots(name, true) }),
  )
  if (readOnly) return
  if (workspace && !library)
    tool(
      'project_create',
      'Create a fresh playable game in a new workspace directory.',
      { name },
      ({ name }) => store.create(name),
      'create',
    )
  tool(
    'project_snapshot',
    'Save a recoverable copy of the current world. Returns its snapshot ID.',
    { name },
    ({ name }) => store.snapshot(name),
    'create',
  )
  tool(
    'project_restore',
    'Restore a world snapshot if the current revision still matches. Returns the snapshot ID of the replaced world as `replaced`, or null when that world could not be stored.',
    { name, revision, snapshot: revision },
    ({ name, ...args }) => store.restore(name, args),
    'replace',
  )
  tool(
    'world_edit',
    'Apply a batch of ID-based operations atomically, or supply the complete replacement world. Set changes world metadata. Patch uses null to unset an optional field. Use dryRun to inspect before saving. Read hermatic://guide/world for fields and recipes.',
    {
      name,
      revision,
      operations: z.array(operationSchema).min(1).max(256).optional(),
      world: document.optional(),
      dryRun: z.boolean().optional(),
      includeWorld,
    },
    ({ name, includeWorld, ...args }) => response(store.apply(name, args), includeWorld ?? args.dryRun),
    'replace',
  )
  tool(
    'story_edit',
    'Write the complete story.json, or the first one of a game, with the revision from story_open. Refuses a story the saved world cannot play, so add its people and places with world_edit first. Use dryRun to check a draft. See engine_help story.',
    { name, revision, story: document, dryRun: z.boolean().optional() },
    async ({ name, ...args }) => {
      const { story, ...hooks } = store.settings ? await store.settings(name) : options
      if (story) throw new ProjectError('This game’s config supplies its story. Edit it there.')
      return store.applyStory(name, { ...args, story: bounded(args.story) }, hooks)
    },
    'replace',
  )
}
