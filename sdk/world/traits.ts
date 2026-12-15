import type { Entity } from './types.ts'

/** The analyzer and action resolver must agree on implicit pickup grants. */
export function rewards(entity: Entity): string[] | undefined {
  if (entity.kind === 'pickup' && !entity.grants?.length) return [entity.id]
  return entity.grants
}

// Authored dialogue can supply flags in addition to the normal action.
// Treat each unlocked line as possible. The authoring layer separately
// validates the extension, so ignore malformed optional data here.
export function potentialRewards(e: Entity) {
  const flags = rewards(e)
  const extension = e.data?.hermatic
  if (
    !extension ||
    typeof extension !== 'object' ||
    !('dialogue' in extension) ||
    !Array.isArray(extension.dialogue)
  )
    return flags?.length ? flags : undefined
  const possible = [...(flags ?? [])]
  for (const line of extension.dialogue) {
    if (!line || typeof line !== 'object' || line.reason) continue
    for (const names of [line.grants, line.gives]) {
      if (Array.isArray(names))
        for (const name of names) if (typeof name === 'string') possible.push(name)
    }
  }
  return possible
}
