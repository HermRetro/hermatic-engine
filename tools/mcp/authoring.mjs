import { z } from 'zod'
import { validateWorld } from '../project.mjs'
import { operationSchema } from './projects.mjs'

import { projectName, revision, document, bounded } from './contracts.mjs'
export function registerAuthoring(tool, store, { workspace, readOnly }) {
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
    { name },
    ({ name }) => store.open(name),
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
  if (workspace)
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
    'Restore a world snapshot if the current revision still matches.',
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
    },
    ({ name, ...args }) => store.apply(name, args),
    'replace',
  )
}
