import { holdersOf, rewards, statesOf } from '../world/traits.ts'
import type { CompiledWorld, PlacedEntity } from '../world/types.ts'
import { meets, type ConditionContext } from './conditions.ts'

/** Work out what each entity looks and sounds like now. Nothing is saved, since progress decides it. */
export function appearance(map: CompiledWorld, context: ConditionContext) {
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

  function look(entity: PlacedEntity) {
    return looks.get(entity.id)?.find(({ when }) => meets(when, context))?.entity ?? entity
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
