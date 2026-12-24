import { facing, furnishing, isHearth, offers, turnOf, type Use } from '../world/furniture.ts'
import { authored, depthOf } from '../world/traits.ts'
import type { CompiledWorld, PlacedEntity, Seat } from '../world/types.ts'
import type { Character, Spot, StoryDefinition } from '../story/types.ts'
import { during } from './environment.ts'
import type { Place, Wayfinder } from './routes.ts'

/** Where one person stands at a location, beside anyone else who is there. */
export interface Stand extends Place {
  /** Toward the others at the same spot. */
  dir?: 1 | -1
  /** There is no room left, so two people share the place. */
  crowded?: boolean
  /** The place they have at a piece of furniture. */
  seat?: Seat
}

export interface Cast {
  character: Character
  actor: string
  /** Where the entity is authored, for the hours that name no place on the map. */
  own: Stand
  /** The locations this person can walk to and back from. */
  stands: Map<string, Stand>
  /** Where they go there instead for an activity that needs furniture, by `seatKey`. */
  seats: Map<string, Stand>
  /** Locations on the map that no walk connects to `own`. */
  cut: string[]
}

type Hours = readonly [number, number] | undefined

/** How far apart people stand, with room for the knees of two who sit facing each other. */
const elbow = 20
/** A second person at a bed gets the floor beside it, with room to lie down. */
const berth = 48
/** When someone at home indoors goes to bed. */
const night = [18, 6] as const
/** How far from the spot someone looks for a place at a piece of furniture. */
const search = 48
/** Two people this close would stand in each other. */
const apart = 12
/** What someone needs for an activity. Whoever cooks works at a fire. */
const needs: Record<string, Use> = { sit: 'sit', sleep: 'sleep', serve: 'serve', cook: 'work' }
const offsets = [0, 1, -1, 2, -2, 3, -3, 4, -4]

const meet = (a: Hours, b: Hours) => !a || !b || during(a, b[0]) || during(b, a[0])

const seatKey = (location: string, activity?: string) => JSON.stringify([location, activity])

/** Where one person goes for an activity at a location, if a walk leads there. */
export const standFor = ({ stands, seats }: Cast, location: string, activity?: string) =>
  seats.get(seatKey(location, activity)) ?? stands.get(location)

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
  const taken: (Stand & { who: string; hours: Hours })[] = []
  const claim = ({ surface, x, seat }: Stand, who: string, hours: Hours) =>
    taken.push({ surface, x, seat, who, hours })
  for (const entity of map.entities.values())
    if (entity.kind === 'npc' && !actors.has(entity.id) && !entity.data?.roam && depthOf(entity) === 1)
      claim(entity, entity.id, undefined)

  const cast: Cast[] = bound.map((character) => {
    const entity = map.entities.get(character.actor!)
    if (!entity)
      throw Error(`Character "${character.id}" is bound to the unknown entity "${character.actor}"`)
    const { id: actor, surface, x } = entity
    // Someone with a home is never back at the place they were put down.
    if (character.home === undefined) claim(entity, character.id, undefined)
    return { character, actor, own: { surface, x }, stands: new Map(), seats: new Map(), cut: [] }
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

  // What there is to use, where everyone can get to it.
  const pieces = [...map.entities.values()].flatMap((entity) => {
    const found = furnishing(entity.kind, map.world.art)
    if (!found?.anchors.length || depthOf(entity) < 1 || authored(entity)?.mount) return []
    return [{ entity, anchors: found.anchors }]
  })

  // Whoever sits looks across the table, as their chair does, and whoever cooks looks at the fire.
  function turned(use: Use, x: number, on: PlacedEntity) {
    if (use === 'work') return on.x < x ? -1 : 1
    if (use !== 'sit') return
    return on.kind === 'chair' ? turnOf(map, on) : facing(map, { surface: on.surface, x })
  }

  /** The nearest free place at a piece of furniture around a spot, on the piece it names first. */
  function settle(place: Place, spot: Spot, activity: string, who: string, times: Hours[]) {
    const use = needs[activity]
    const named = 'entity' in spot ? spot.entity : undefined
    const free: { stand: Stand; distance: number }[] = []
    for (const { entity, anchors } of pieces) {
      if (entity.surface !== place.surface || (activity === 'cook' && !isHearth(entity))) continue
      const { points } = map.surfaces.get(entity.surface)!
      for (const anchor of anchors) {
        const x = entity.x + anchor.x
        const distance = Math.abs(x - place.x)
        if (anchor.use !== use || (distance > search && entity.id !== named)) continue
        if (x < points[0][0] || x > points.at(-1)![0] || !ways.clear(entity.surface, place.x, x))
          continue
        const { y } = anchor
        const clash = taken.some(
          (other) =>
            other.who !== who &&
            other.surface === entity.surface &&
            (other.seat?.on === entity.id
              ? other.x === x && other.seat.y === y
              : Math.abs(other.x - x) < apart) &&
            times.some((hours) => meet(hours, other.hours)),
        )
        if (clash) continue
        const dir = turned(use, x, entity)
        const stand = {
          surface: entity.surface,
          x,
          ...(dir && { dir }),
          seat: { on: entity.id, use, y },
        }
        free.push({
          stand: stand as Stand,
          distance: entity.id === named ? distance - search : distance,
        })
      }
    }
    return free.sort((a, b) => a.distance - b.distance)[0]?.stand
  }

  const connected = (own: Place, stand: Place) => ways.route(own, stand) && ways.route(stand, own)
  // Everyone who needs a seat or a bed gets one before anybody stands about in front of it.
  const visits = cast.flatMap(({ character, own, seats }) => {
    const { id, home, schedule = [] } = character
    const doing = new Map<string, Map<string | undefined, Hours[]>>()
    const visit = (location: string, hours: Hours, activity?: string) => {
      if (!doing.has(location)) doing.set(location, new Map())
      const hoursOf = doing.get(location)!
      hoursOf.set(activity, [...(hoursOf.get(activity) ?? []), hours])
    }
    for (const { location, when, activity } of schedule) visit(location, when?.hours, activity)
    if (home !== undefined) {
      visit(home, undefined)
      visit(home, night, 'sleep')
    }
    return [...doing].flatMap(([location, activities]) => {
      const { spot } = locations.get(location)!
      if (!spot) return []
      const place = placeOf(map, spot)
      if (!place) throw Error(`Location "${location}" has a spot that is not on the map`)
      // What needs no furniture, or finds none free, is done at the spot itself.
      const times: Hours[] = []
      for (const [activity, hours] of activities) {
        const seated = activity !== undefined && settle(place, spot, activity, id, hours)
        if (seated && connected(own, seated)) {
          for (const time of hours) claim(seated, id, time)
          seats.set(seatKey(location, activity), seated)
        } else times.push(...hours)
      }
      return [{ character, location, spot, place, times }]
    })
  })
  for (const { character, own, stands, cut } of cast)
    for (const { location, spot, place, times } of visits.filter((v) => v.character === character)) {
      const bed = 'entity' in spot && offers(map.entities.get(spot.entity)!, 'sleep')
      const stand = beside(place, bed ? berth : elbow, character.id, times)
      if (!connected(own, stand)) {
        cut.push(location)
        continue
      }
      for (const hours of times) claim(stand, character.id, hours)
      stands.set(location, stand)
      // Whoever took the middle turns to the first person who comes to stand beside them.
      const middle = cast
        .filter((other) => stand.dir && other.character !== character)
        .map((other) => other.stands.get(location))
        .find((other) => other && !other.dir && Math.abs(other.x - stand.x) === elbow)
      if (middle) middle.dir = stand.x > middle.x ? 1 : -1
    }
  return cast
}
