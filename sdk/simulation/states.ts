import { holdersOf, rewards, statesOf } from '../world/traits.ts'
import type { CompiledWorld, EntityState, PlacedEntity } from '../world/types.ts'
import { meets, type ConditionContext } from './conditions.ts'

/** Work out what each entity looks and sounds like now. Nothing is saved, since progress decides it. */
export function appearance(
  map: CompiledWorld,
  context: ConditionContext,
  /** What people's jobs have done to an entity. It goes over the authored state. */
  changes: (id: string) => EntityState | undefined = () => undefined,
) {
  const looks = new Map<string, { when: Parameters<typeof meets>[0]; entity: PlacedEntity }[]>()
  const holders = new Map<string, PlacedEntity[]>()
  for (const entity of map.entities.values()) {
    const states = statesOf(entity)
    // Build each state once. Renderers cache placements by the entity object they receive.
    if (states)
      looks.set(
        entity.id,
        states.map(({ when, set }) => {
          const { label = entity.label } = set
          return { when, entity: { ...entity, ...(label && { label }), state: set } }
        }),
      )
    const chain = holdersOf(map.entities, entity)
    if (chain.length) holders.set(entity.id, chain)
  }

  // As with states, each combination of a look and a job's effect is built once.
  const changed = new WeakMap<PlacedEntity, Map<string, PlacedEntity>>()
  function look(entity: PlacedEntity) {
    const shown = looks.get(entity.id)?.find(({ when }) => meets(when, context))?.entity ?? entity
    const change = changes(entity.id)
    if (!change) return shown
    if (!changed.has(shown)) changed.set(shown, new Map())
    const results = changed.get(shown)!
    const key = JSON.stringify([change.hidden, change.lit, change.variant])
    if (!results.has(key)) results.set(key, { ...shown, state: { ...shown.state, ...change } })
    return results.get(key)!
  }

  // A pickup leaves once everything it gives is carried, unless it is also a way through.
  function taken(entity: PlacedEntity) {
    return (
      entity.kind === 'pickup' &&
      rewards(entity)!.every((id) => context.items?.has(id)) &&
      !map.connections(entity.id).length
    )
  }
  const gone = (entity: PlacedEntity) => !!look(entity).state?.hidden || taken(entity)

  /** The entity in its current state, or null while it or anything holding it up is hidden or taken. */
  return (entity: PlacedEntity): PlacedEntity | null =>
    gone(entity) || holders.get(entity.id)?.some(gone) ? null : look(entity)
}
