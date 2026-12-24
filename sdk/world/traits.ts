import type { AuthoredData } from '../authoring/build.ts'
import type { Bounds, CompiledWorld, Entity, Region, Surface } from './types.ts'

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

/** An entity's authored fields, as written. The simulation reads them straight from the map, checked or not. */
export function authored(e?: Entity) {
  return e?.data?.hermatic as AuthoredData | null | undefined
}

export function statesOf(e: Entity) {
  const states = authored(e)?.states
  return Array.isArray(states) ? states.filter((entry) => entry?.when && entry.set) : undefined
}

/** The flags and items an entity's states ask about, each with its place under `states`. */
export function stateNeeds(e: Entity) {
  const needs: { name: string; at: string; absent: boolean }[] = []
  for (const [i, { when }] of (statesOf(e) ?? []).entries())
    for (const key of ['flags', 'without', 'items'] as const) {
      const names: unknown = when[key]
      if (Array.isArray(names))
        for (const [j, name] of names.entries())
          needs.push({ name, at: `[${i}].when.${key}[${j}]`, absent: key === 'without' })
    }
  return needs
}

/** The entity a mount rests on, hangs from or is fixed to. */
export function holderOf(e: Entity) {
  return authored(e)?.mount?.on
}

/** Everything that holds an entity up, nearest first. */
export function holdersOf<T extends Entity>(entities: ReadonlyMap<string, T>, e: T) {
  const chain = new Set<T>()
  let holder = entities.get(holderOf(e) ?? '')
  // A loop is refused by validation, but the map is read as written.
  while (holder && !chain.has(holder)) {
    chain.add(holder)
    holder = entities.get(holderOf(holder) ?? '')
  }
  return [...chain]
}

/** Something to lie on that a world puts at the spot. */
export const beds: ReadonlySet<string> = new Set(['bed', 'cot', 'bunk'])

/** 1 on the path. Below 1 the entity is scenery in the distance. */
export function depthOf(e: Entity) {
  const depth = authored(e)?.mount?.depth
  return typeof depth === 'number' && depth > 0 ? depth : 1
}

/** A deck or stone walk is a thin span over whatever lies below it. Any other surface is solid earth. */
export function spans({ style }: Pick<Surface, 'style'>) {
  return style === 'deck' || style === 'stone'
}

/** The room a region is painted as, or false outdoors. */
export function indoors({ kind, backdrop }: Pick<Region, 'kind' | 'backdrop'>) {
  return kind === 'interior' && (backdrop === 'cave' ? 'cave' : 'cabin')
}

/** The water in view of a region. */
export const poolsIn = (map: CompiledWorld, region: string, view: Bounds) =>
  map.volumesIn(region, view).filter(({ kind }) => kind === 'water')
