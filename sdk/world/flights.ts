import type { Climbing, CompiledWorld, Link, PlacedEntity } from './types.ts'

export type Via = NonNullable<Link['via']>

/** A climb between two floors of one region. */
export interface Flight {
  /** The link it comes from. */
  id: string
  via: Exclude<Via, 'door'>
  lower: PlacedEntity
  upper: PlacedEntity
  /** Whether it may be entered at the lower end, and at the upper. */
  up: boolean
  down: boolean
  /** Pixels from one end to the other. */
  length: number
}

/** How fast each is climbed, as a share of the pace on the level. */
export const pace: Record<Flight['via'], number> = {
  stairs: 0.7,
  steps: 0.7,
  ladder: 0.4,
  rope: 0.35,
  vine: 0.35,
  lift: 0.35,
}

/** Stairs and steps run sideways as they rise, and are walked. */
export const walked = (via: Flight['via']) => via === 'stairs' || via === 'steps'

/** The least difference in height that makes two floors of one. */
export const storey = 8

/** Whether a link with these ends is climbed in place. Any other is used with a prompt. */
export const climbs = (via: Link['via'], from: { region: string }, to: { region: string }) =>
  via !== undefined && via !== 'door' && from.region === to.region

const known = new WeakMap<CompiledWorld, Map<string, Flight>>()

/** Every climb of a map by the ID of its link. */
export function flightsOf(map: CompiledWorld): ReadonlyMap<string, Flight> {
  let flights = known.get(map)
  if (flights) return flights
  known.set(map, (flights = new Map()))
  for (const { id, from, to, via, bidirectional } of map.world.links) {
    const [a, b] = [map.entities.get(from)!, map.entities.get(to)!]
    if (!climbs(via, a, b)) continue
    const rises = b.y < a.y
    const [lower, upper] = rises ? [a, b] : [b, a]
    flights.set(id, {
      id,
      via: via as Flight['via'],
      lower,
      upper,
      up: rises || !!bidirectional,
      down: !rises || !!bidirectional,
      length: Math.hypot(upper.x - lower.x, upper.y - lower.y),
    })
  }
  return flights
}

/** Where someone is part of the way up. */
export function pointOn({ lower, upper }: Flight, { at }: Pick<Climbing, 'at'>) {
  return {
    x: lower.x + (upper.x - lower.x) * at,
    y: lower.y + (upper.y - lower.y) * at,
  }
}

/** Room that a person on the flight needs over their feet. */
const headroom = 40

/**
 * The part of the upper floor that a flight of stairs comes up through, where nothing can stand.
 * It ends at the top step. A climb straight up needs only its own width.
 */
export function openingOf({ via, lower, upper }: Flight) {
  if (!walked(via)) return { left: upper.x - 10, right: upper.x + 10 }
  const share = Math.min(1, headroom / (lower.y - upper.y))
  const under = upper.x + (lower.x - upper.x) * share
  return { left: Math.min(under, upper.x), right: Math.max(under, upper.x) }
}

const none: readonly string[] = []
const exits = new WeakMap<CompiledWorld, Map<string, string[]>>()

/** Where the prompt of an entity leads, in link order. The climbs that start there have no prompt. */
export function doorsFrom(map: CompiledWorld, id: string) {
  let doors = exits.get(map)
  if (!doors) {
    exits.set(map, (doors = new Map()))
    const flights = flightsOf(map)
    for (const { id: link, from, to, bidirectional } of map.world.links) {
      if (flights.has(link)) continue
      for (const [a, b] of bidirectional
        ? [
            [from, to],
            [to, from],
          ]
        : [[from, to]]) {
        if (!doors.has(a)) doors.set(a, [])
        doors.get(a)!.push(b)
      }
    }
  }
  return doors.get(id) ?? none
}

const feet = new WeakMap<CompiledWorld, Set<string>>()

/** Whether a flight starts or ends at an entity. */
export function endsFlight(map: CompiledWorld, id: string) {
  let ends = feet.get(map)
  if (!ends) {
    ends = new Set([...flightsOf(map).values()].flatMap(({ lower, upper }) => [lower.id, upper.id]))
    feet.set(map, ends)
  }
  return ends.has(id)
}

interface Climber {
  climb?: Climbing | null
  /** The floor underfoot, or the one a person set off from. */
  floor: string | null
}

/** Whether two people are on one flight, or one is on it and the other at either end. */
export function shareFlight(map: CompiledWorld, a: Climber, b: Climber) {
  if (a.climb && b.climb) return a.climb.link === b.climb.link
  const [climb, floor] = a.climb ? [a.climb, b.floor] : [b.climb, a.floor]
  const flight = climb && flightsOf(map).get(climb.link)
  return !!flight && (flight.lower.surface === floor || flight.upper.surface === floor)
}
