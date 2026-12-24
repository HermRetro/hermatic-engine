import type { Simulation } from '../simulation/index.ts'
import { doorsFrom } from '../world/flights.ts'
import { isHearth } from '../world/furniture.ts'
import type { CompiledWorld, PlacedEntity } from '../world/types.ts'

/** What a building shows of the rooms behind its door. */
export interface Household {
  /** Someone is up, or a fire burns. */
  lit: boolean
  /** A fire burns under the chimney. */
  smoke: boolean
}

/** The kinds whose windows and chimney tell of the rooms behind them. A beacon keeps its own light. */
const buildings: ReadonlySet<string> = new Set(['house', 'door', 'tavern', 'tree'])

const homes = new WeakMap<CompiledWorld, Map<string, readonly string[]>>()

/** The rooms behind a door, or around a room, and those further in by way of other doors. */
function roomsOf(map: CompiledWorld, id: string, inside: boolean) {
  let known = homes.get(map)
  if (!known) homes.set(map, (known = new Map()))
  const key = inside + id
  let rooms = known.get(key)
  if (!rooms) {
    const found = new Set<string>(inside ? [id] : [])
    const enter = (door: string) => {
      const { region } = map.entities.get(door)!
      if (map.regions.get(region)!.kind === 'interior') found.add(region)
    }
    if (!inside) doorsFrom(map, id).forEach(enter)
    for (const region of found)
      for (const entity of map.entities.values())
        if (entity.region === region) doorsFrom(map, entity.id).forEach(enter)
    known.set(key, (rooms = [...found]))
  }
  return rooms
}

/** How a building looks from outside at this moment, or undefined when nobody and nothing inside says. */
export function household(sim: Simulation, { id, kind }: PlacedEntity): Household | undefined {
  return buildings.has(kind) ? tally(sim, roomsOf(sim.map, id, false)) : undefined
}

/** The same from inside one of its rooms, or undefined where nobody lives. */
export function householdAround(sim: Simulation, region: string): Household | undefined {
  const home = tally(sim, roomsOf(sim.map, region, true))
  return home?.peopled ? home : undefined
}

function tally(sim: Simulation, rooms: readonly string[]) {
  let [peopled, awake, hearth, fire] = [false, false, false, false]
  for (const region of rooms) {
    const { bounds } = sim.map.regions.get(region)!
    peopled ||= sim.stations(bounds, region).length > 0
    for (const actor of sim.actors(bounds, region)) {
      const person = actor.kind === 'npc'
      if (person) {
        peopled = true
        awake ||= actor.activity !== 'sleep'
      } else if (isHearth(actor)) {
        hearth = true
        fire ||= actor.state?.lit !== false
      }
    }
  }
  return peopled || hearth ? { lit: awake || fire, smoke: fire, peopled } : undefined
}
