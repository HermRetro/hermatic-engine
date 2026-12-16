import type { CompiledWorld, PlacedEntity } from '../world/types.ts'
import type { Action, Behavior, Context, Environment, SimulationOptions } from './types.ts'
import { heroSize } from '../../engine/physics/collision.js'
import { defaultRadius } from '../world/spatial.ts'
import { rewards } from '../world/traits.ts'

function unavailable(when: PlacedEntity['when'], environment: Environment) {
  if (when === 'day' && environment.night) return 'Come back during the day'
  if (when === 'night' && !environment.night) return 'Come back at night'
  if (when === 'rain' && environment.weather !== 'rain') return 'Wait for rain'
  if (when === 'low-tide' && environment.tide > 0.25) return 'Wait for low tide'
}

function resolve(
  map: CompiledWorld,
  behavior: Behavior | undefined,
  context: Context,
  checkpoint: string,
): Action | null {
  const { entity, environment, flags } = context
  const effect = behavior?.(context)
  if (effect === null) return null
  const destinations = map.connections(entity.id)
  if (effect?.to !== undefined && !destinations.includes(effect.to))
    throw Error('No connection from ' + entity.id + ' to ' + effect.to)
  const to = effect?.to ?? destinations[0]
  const grants = rewards(entity)
  if (!to && !effect) {
    if (entity.kind === 'checkpoint') {
      if (entity.id === checkpoint) return null
    } else if (entity.kind !== 'pickup' && grants?.length && grants.every((key) => flags.has(key)))
      return null
  }
  let label = effect?.label ?? entity.label
  if (!label) {
    if (to) label = 'Travel'
    else if (entity.kind === 'checkpoint') label = 'Set checkpoint'
    else if (grants?.length) label = 'Collect'
    else return null
  }
  const missing = entity.requires?.find((key) => !flags.has(key))
  const reason = missing
    ? 'Requires ' + missing
    : unavailable(entity.when, environment) || effect?.reason
  const action: Action = { id: entity.id, label, locked: !!reason }
  if (reason) action.reason = reason
  if (to) action.to = to
  if (effect?.story) action.story = effect.story
  if (grants?.length || effect?.grants?.length) {
    const fresh = [...(grants ?? []), ...(effect?.grants ?? [])].filter((key) => !flags.has(key))
    if (fresh.length) action.grants = fresh
  }
  if (entity.kind === 'pickup' || effect?.items?.length) {
    const fresh = [...(entity.kind === 'pickup' ? grants! : []), ...(effect?.items ?? [])].filter(
      (key) => !context.inventory.has(key),
    )
    if (fresh.length) action.items = fresh
  }
  return action
}

// The player may stand on a block, which joins no surface.
function joined(map: CompiledWorld, a: string, b: string) {
  const ground = map.surfaces.get(b)
  if (!ground) return false
  const first = map.surfaces.get(a)!.points
  const second = ground.points
  const [x, y] = first.at(-1)!
  const [u, v] = second.at(-1)!
  return (x === second[0][0] && y === second[0][1]) || (u === first[0][0] && v === first[0][1])
}

export function resolver(map: CompiledWorld, options: SimulationOptions) {
  const behaviors = new Map(Object.entries(options.behaviors ?? {}))
  const overrides = new Map(Object.entries(options.entityBehaviors ?? {}))
  return (near: PlacedEntity[], state: Omit<Context, 'entity'>, checkpoint: string) => {
    let choice: Action | null = null
    let distance = Infinity
    for (const entity of near) {
      if (entity.surface !== state.player.ground && !joined(map, entity.surface, state.player.ground!))
        continue
      if (Math.abs(entity.y - state.player.y) > heroSize.height + (entity.radius ?? defaultRadius))
        continue
      const dx = Math.abs(entity.x - state.player.x)
      const action = resolve(
        map,
        overrides.get(entity.id) ?? behaviors.get(entity.kind),
        { ...state, entity },
        checkpoint,
      )
      if (!action) continue
      if (
        !choice ||
        (choice.locked && !action.locked) ||
        (choice.locked === action.locked &&
          (dx < distance || (dx === distance && action.id < choice.id)))
      ) {
        distance = dx
        choice = action
      }
    }
    return choice
  }
}
