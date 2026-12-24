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

/** The rooms behind a door, and those further in by way of other doors. */
function roomsOf(map: CompiledWorld, id: string) {
  let known = homes.get(map)
  if (!known) homes.set(map, (known = new Map()))
  let rooms = known.get(id)
  if (!rooms) {
    const found = new Set<string>()
    const enter = (door: string) => {
      const { region } = map.entities.get(door)!
      if (map.regions.get(region)!.kind === 'interior') found.add(region)
    }
    doorsFrom(map, id).forEach(enter)
    for (const region of found)
      for (const entity of map.entities.values())
        if (entity.region === region) doorsFrom(map, entity.id).forEach(enter)
    known.set(id, (rooms = [...found]))
  }
  return rooms
}

/** How a building looks from outside at this moment, or undefined when nobody and nothing inside says. */
export function household(sim: Simulation, { id, kind }: PlacedEntity): Household | undefined {
  if (!buildings.has(kind)) return
  const { map } = sim
  let [lived, awake, fire] = [false, false, false]
  for (const region of roomsOf(map, id)) {
    const { bounds } = map.regions.get(region)!
    lived ||= sim.stations(bounds, region).length > 0
    for (const actor of sim.actors(bounds, region)) {
      const person = actor.kind === 'npc'
      if (!person && !isHearth(actor)) continue
      lived = true
      if (person) awake ||= actor.activity !== 'sleep'
      else fire ||= actor.state?.lit !== false
    }
  }
  return lived ? { lit: awake || fire, smoke: fire } : undefined
}
