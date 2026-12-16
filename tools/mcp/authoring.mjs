import { ProjectError } from '../problem.mjs'
import { z } from 'zod'
import { validateWorld } from '../project.mjs'
import { operationSchema } from './projects.mjs'

import { projectName, revision, document, bounded } from './contracts.mjs'
function response(result, includeWorld) {
  if (includeWorld) return result
  const { world, ...summary } = result
  return summary
}
const includeWorld = z
  .boolean()
  .optional()
  .describe('Include the entire document. Disable for large projects.')

export function registerAuthoring(tool, store, { workspace, readOnly, library }) {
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
    'project_snapshots',
    'List saved snapshots newest first with timestamps and sizes.',
    { name },
    async ({ name }) => ({ snapshots: await store.snapshots(name, true) }),
  )
  tool(
    'world_validate',
    'Check a proposed document or the saved world. Returns structural errors and exploration warnings.',
    { name, world: document.optional() },
    async ({ name, world }) => {
      const diagnostics = validateWorld(bounded(world ?? (await store.read(name)).world))
      return { valid: !diagnostics.some((d) => d.severity === 'error'), diagnostics }
    },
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
}
