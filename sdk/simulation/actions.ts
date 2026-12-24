import type { CompiledWorld, PlacedEntity } from '../world/types.ts'
import type { Action, Behavior, Context, Environment, SimulationOptions } from './types.ts'
import { heroSize } from '../../engine/physics/collision.js'
import { defaultRadius } from '../world/spatial.ts'
import { doorsFrom, endsFlight, shareFlight } from '../world/flights.ts'
import { furnishing } from '../world/furniture.ts'
import { authored, rewards } from '../world/traits.ts'
import { gates, meets } from './conditions.ts'

function untimely(when: PlacedEntity['when'], environment: Environment) {
  if (!when) return
  const { needs, reason } = gates[when]
  if (!meets(needs, environment)) return reason
}

/** Why an entity's own gate is closed, if it is. */
export function closed(
  { requires, when }: PlacedEntity,
  { flags, environment }: Omit<Context, 'entity'>,
) {
  const missing = requires?.find((key) => !flags.has(key))
  return missing ? 'Requires ' + missing : untimely(when, environment)
}

/** How many people have taken a place at an entity. */
export type Users = (id: string) => number

// What an authored place to rest offers, unless everyone who fits is there already.
function repose(map: CompiledWorld, entity: PlacedEntity, hour: number, users: Users) {
  const rest = authored(entity)?.rest
  if (!rest) return
  const anchors = furnishing(entity.kind, map.world.art)?.anchors ?? []
  const places = anchors.filter(({ use }) => use === 'sit' || use === 'sleep')
  const hours = 'hours' in rest ? rest.hours : (rest.until - hour + 24) % 24 || 24
  return {
    label: entity.label ?? (places.some(({ use }) => use === 'sleep') ? 'Sleep' : 'Rest'),
    rest: hours,
    ...(places.length && users(entity.id) >= places.length && { reason: 'Somebody is using it' }),
  }
}

function resolve(
  map: CompiledWorld,
  behavior: Behavior | undefined,
  context: Context,
  checkpoint: string,
  users: Users,
): Action | null {
  const { entity, environment, flags } = context
  let effect = behavior?.(context)
  if (effect === null) return null
  effect ??= repose(map, entity, environment.hour, users)
  const destinations = doorsFrom(map, entity.id)
  if (effect?.to !== undefined && !destinations.includes(effect.to))
    throw Error('No connection from ' + entity.id + ' to ' + effect.to)
  const to = effect?.to ?? destinations[0]
  const grants = rewards(entity)
  if (!to && !effect) {
    if (entity.kind === 'checkpoint') {
      if (entity.id === checkpoint) return null
    } else if (entity.kind !== 'pickup' && grants?.length && grants.every((key) => flags.has(key)))
      return null
    // The label of a stair names the climb. There is nothing to use.
    if (!grants?.length && entity.kind !== 'checkpoint' && endsFlight(map, entity.id)) return null
  }
  let label = effect?.label ?? entity.label
  if (!label) {
    if (to) label = 'Travel'
    else if (entity.kind === 'checkpoint') label = 'Set checkpoint'
    else if (grants?.length) label = 'Collect'
    else return null
  }
  const reason = closed(entity, context) || effect?.reason
  const action: Action = { id: entity.id, label, locked: !!reason }
  if (reason) action.reason = reason
  if (to) action.to = to
  if (effect?.story) action.story = effect.story
  if (effect?.rest) action.rest = effect.rest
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
export function joined(map: CompiledWorld, a: string, b: string) {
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
  return (around: PlacedEntity[], state: Omit<Context, 'entity'>, checkpoint: string, users: Users) => {
    let choice: Action | null = null
    let distance = Infinity
    for (const entity of around) {
      const { ground, climb } = state.player
      const near =
        climb || entity.climb
          ? shareFlight(map, { ...entity, floor: entity.surface }, { climb, floor: ground }) &&
            entity.kind === 'npc'
          : entity.surface === ground || joined(map, entity.surface, ground!)
      if (!near) continue
      if (Math.abs(entity.y - state.player.y) > heroSize.height + (entity.radius ?? defaultRadius))
        continue
      const dx = Math.abs(entity.x - state.player.x)
      const action = resolve(
        map,
        overrides.get(entity.id) ?? behaviors.get(entity.kind),
        { ...state, entity },
        checkpoint,
        users,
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
