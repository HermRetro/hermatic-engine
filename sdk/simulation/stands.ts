import { beds, depthOf } from '../world/traits.ts'
import type { CompiledWorld } from '../world/types.ts'
import type { Character, Spot, StoryDefinition } from '../story/types.ts'
import { during } from './environment.ts'
import type { Place, Wayfinder } from './routes.ts'

/** Where one person stands at a location, beside anyone else who is there. */
export interface Stand extends Place {
  /** Toward the others at the same spot. */
  dir?: 1 | -1
  /** There is no room left, so two people share the place. */
  crowded?: boolean
}

export interface Cast {
  character: Character
  actor: string
  /** Where the entity is authored, for the hours that name no place on the map. */
  own: Stand
  /** The locations this person can walk to and back from. */
  stands: Map<string, Stand>
  /** Locations on the map that no walk connects to `own`. */
  cut: string[]
}

type Hours = readonly [number, number] | undefined

/** How far apart people stand, with room for the knees of two who sit facing each other. */
const elbow = 20
/** A second person at a bed gets the floor beside it, with room to lie down. */
const berth = 48
const offsets = [0, 1, -1, 2, -2, 3, -3, 4, -4]

const meet = (a: Hours, b: Hours) => !a || !b || during(a, b[0]) || during(b, a[0])

export function placeOf(map: CompiledWorld, spot: Spot): Place | null {
  if ('surface' in spot) {
    const points = map.surfaces.get(spot.surface)?.points
    return points && spot.x >= points[0][0] && spot.x <= points.at(-1)![0]
      ? { surface: spot.surface, x: spot.x }
      : null
  }
  const entity = map.entities.get(spot.entity)
  return entity && depthOf(entity) === 1 ? { surface: entity.surface, x: entity.x } : null
}

/** Give every bound character a place of their own at each location they go to. */
export function seat(map: CompiledWorld, definition: StoryDefinition, ways: Wayfinder): Cast[] {
  const bound = (definition.characters ?? []).filter(({ actor }) => actor !== undefined)
  const actors = new Set(bound.map(({ actor }) => actor))
  const locations = new Map((definition.locations ?? []).map((l) => [l.id, l]))
  const taken: (Place & { who: string; hours: Hours })[] = []
  const claim = ({ surface, x }: Place, who: string, hours: Hours) =>
    taken.push({ surface, x, who, hours })
  for (const entity of map.entities.values())
    if (entity.kind === 'npc' && !actors.has(entity.id) && !entity.data?.roam && depthOf(entity) === 1)
      claim(entity, entity.id, undefined)

  const cast: Cast[] = bound.map((character) => {
    const entity = map.entities.get(character.actor!)
    if (!entity)
      throw Error(`Character "${character.id}" is bound to the unknown entity "${character.actor}"`)
    const { id: actor, surface, x } = entity
    claim(entity, character.id, undefined)
    return { character, actor, own: { surface, x }, stands: new Map(), cut: [] }
  })

  function beside(spot: Place, room: number, who: string, times: Hours[]): Stand {
    const { points } = map.surfaces.get(spot.surface)!
    for (const n of offsets) {
      const offset = n * room
      const x = spot.x + offset
      if (offset && (x < points[0][0] || x > points.at(-1)![0])) continue
      if (!ways.clear(spot.surface, spot.x, x)) continue
      const free = taken.every(
        (other) =>
          other.who === who ||
          other.surface !== spot.surface ||
          Math.abs(other.x - x) >= room ||
          !times.some((hours) => meet(hours, other.hours)),
      )
      if (free) return { surface: spot.surface, x, ...(offset && { dir: offset > 0 ? -1 : 1 }) }
    }
    return { surface: spot.surface, x: spot.x, crowded: true }
  }

  for (const { character, own, stands, cut } of cast) {
    const { id, home, schedule = [] } = character
    const visits = new Map<string, Hours[]>()
    const visit = (location: string, hours: Hours) =>
      visits.set(location, [...(visits.get(location) ?? []), hours])
    for (const { location, when } of schedule) visit(location, when?.hours)
    if (home !== undefined) visit(home, undefined)
    for (const [location, times] of visits) {
      const { spot } = locations.get(location)!
      if (!spot) continue
      const place = placeOf(map, spot)
      if (!place) throw Error(`Location "${location}" has a spot that is not on the map`)
      const bed = 'entity' in spot && beds.has(map.entities.get(spot.entity)!.kind)
      const stand = beside(place, bed ? berth : elbow, id, times)
      if (!ways.route(own, stand) || !ways.route(stand, own)) {
        cut.push(location)
        continue
      }
      for (const hours of times) claim(stand, id, hours)
      stands.set(location, stand)
      // Whoever took the middle turns to the first person who comes to stand beside them.
      const middle = cast
        .filter((other) => stand.dir && other.character !== character)
        .map((other) => other.stands.get(location))
        .find((other) => other && !other.dir && Math.abs(other.x - stand.x) === elbow)
      if (middle) middle.dir = stand.x > middle.x ? 1 : -1
    }
  }
  return cast
}
