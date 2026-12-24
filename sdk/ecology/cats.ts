import { mix } from '../simulation/environment.ts'
import { lengthOf, pointAt, wayfinder, type Place } from '../simulation/routes.ts'
import { HZ } from '../simulation/types.ts'
import { setOff } from '../simulation/walks.ts'
import { doorsFrom } from '../world/flights.ts'
import { furnishing } from '../world/furniture.ts'
import { natures } from '../world/species.ts'
import { authored, depthOf } from '../world/traits.ts'
import type { CompiledWorld, PlacedEntity } from '../world/types.ts'
import { awake, type Pose, type Rain, type Resident } from './life.ts'

/** A place a cat likes. */
interface Nook extends Place {
  /** How high off the floor it lies, on `on`. */
  up: number
  on?: string
  /** Whatever makes it a place. It is no use while hidden. */
  by: PlacedEntity
  outdoors?: boolean
  /** Which way it looks, along the bed or away from the door. */
  dir: 1 | -1
}

export interface Cat extends Resident {
  /** The habitat it lives at, anchored indoors. */
  anchor: PlacedEntity
  nooks: Nook[]
}

/** Where someone is, on the floor or on something. */
export interface Footing extends Place {
  up: number
  dir: 1 | -1
}

/** How long a cat stays in one place, in hours. */
const stay = 3
/** Ticks to get up onto something or down from it. */
const spring = Math.round(0.35 * HZ)
/** The highest a cat gets from the floor. */
const jump = 44
/** From the foot of a window with a sill deep enough to lie on up to that sill, and its usual lift. */
const sills: Record<string, { up: number; lift: number }> = {
  window: { up: 6, lift: 26 },
  'tall-window': { up: 6, lift: 16 },
}

/** Steps from the usual place by a fire, tried in turn while a seat is in the way. */
const aside = [0, 6, 12, 18, 24, -6, -10]
/** Half the length of a cat, which it keeps clear of the furniture it jumps past. */
const girth = 10
/** The room a cat needs beside a person. */
const elbow = 18

/** Cats are not let through a door that needs a key or opens only at times. */
const open = ({ requires, when }: PlacedEntity) => !requires?.length && !when

function nookOf(map: CompiledWorld, entity: PlacedEntity): Nook[] {
  const { surface, x, kind, id } = entity
  if (depthOf(entity) < 1) return []
  const at = (dx: number, up = 0, on?: string): Nook => ({
    surface,
    x: x + dx,
    up,
    ...(on && { on }),
    by: entity,
    dir: dx > 0 ? -1 : 1,
  })
  const mount = authored(entity)?.mount
  if (Object.hasOwn(sills, kind)) {
    const up = (mount?.lift ?? sills[kind].lift) + sills[kind].up
    return up <= jump && !Object.hasOwn(map.world.art ?? {}, kind) ? [at(0, up, id)] : []
  }
  if (mount) return []
  const anchors = furnishing(kind, map.world.art)?.anchors ?? []
  // The lower mattress, at the foot of the bed, where there is room beside someone asleep.
  const bed = anchors.find(({ use }) => use === 'sleep')
  if (bed && bed.y <= jump) return [at(bed.x + 8, bed.y, id)]
  return anchors.flatMap(({ use, x }) => {
    if (use !== 'warm') return []
    const spot = aside.map((by) => x + Math.sign(x) * by).find((dx) => vacant(map, entity, dx))
    return spot === undefined ? [] : [at(spot)]
  })
}

// Whether nobody sits, sleeps or works within reach of a place beside a fire.
function vacant(map: CompiledWorld, fire: PlacedEntity, dx: number) {
  const { points } = map.surfaces.get(fire.surface)!
  const x = fire.x + dx
  if (x < points[0][0] || x > points.at(-1)![0]) return false
  const box = { left: x - 80, right: x + 80, top: fire.y - 8, bottom: fire.y + 8 }
  return map.entitiesIn(fire.region, box).every((other) => {
    if (other.kind === 'npc') return Math.abs(other.x - x) >= elbow
    const anchors = authored(other)?.mount ? [] : (furnishing(other.kind, map.world.art)?.anchors ?? [])
    return anchors.every((anchor) => anchor.use === 'warm' || Math.abs(other.x + anchor.x - x) >= elbow)
  })
}

/** Keeps the cats of a world at home, by the fire or out on the step in dry weather. */
export function cattery(
  map: CompiledWorld,
  {
    hourTicks,
    look,
    rain,
  }: { hourTicks: number; look: (entity: PlacedEntity) => PlacedEntity | null; rain: Rain },
) {
  let ways: ReturnType<typeof wayfinder> | undefined

  /** Every place a cat can walk to from its anchor and back in the time it stays. */
  function nooksOf(anchor: PlacedEntity): Nook[] {
    ways ??= wayfinder(map, open)
    const inside = [...map.entities.values()].filter(({ region }) => region === anchor.region)
    const steps = inside.flatMap(({ id }) =>
      doorsFrom(map, id).flatMap((to): Nook[] => {
        const door = map.entities.get(to)!
        if (map.regions.get(door.region)!.kind !== 'outdoor') return []
        return [20, -20].flatMap((dx) => {
          const { points } = map.surfaces.get(door.surface)!
          const x = door.x + dx
          if (x < points[0][0] || x > points.at(-1)![0] || !ways!.clear(door.surface, door.x, x))
            return []
          const dir = dx > 0 ? 1 : -1
          return [{ surface: door.surface, x, up: 0, by: door, outdoors: true, dir }]
        })
      }),
    )
    const floor: Nook = { surface: anchor.surface, x: anchor.x, up: 0, by: anchor, dir: 1 }
    // Two walks from the anchor fit into one stay, with time left to lie about.
    const far = ((natures.cat.walk * stay * hourTicks) / HZ) * 0.4
    const near = (nook: Nook) => {
      const [there, back] = [ways!.route(floor, nook), ways!.route(nook, floor)]
      return there && back && Math.max(lengthOf(there), lengthOf(back)) <= far
    }
    const found = [...inside.flatMap((entity) => nookOf(map, entity)), ...steps].filter(near)
    return found.some(({ outdoors }) => !outdoors) ? found : [...found, floor]
  }

  // By night a cat sleeps by the fire or somewhere soft. By day it goes from place to place, and
  // out if no rain falls before the end of the next stay, by when it is home.
  function choose(cat: Cat, turn: number): Nook {
    const { seed, nooks } = cat
    const from = turn * stay
    const up = awake(cat, from, stay)
    const out = up && !rain(from - 0.5, from + 2 * stay)
    const shown = nooks.filter(({ by, outdoors }) => look(by) && (out || !outdoors))
    const steps = shown.filter(({ outdoors }) => outdoors)
    const roll = mix(seed, turn)
    const options = up && steps.length && roll % 5 < 2 ? steps : shown
    return options.length ? options[(roll >>> 8) % options.length] : nooks.at(-1)!
  }

  function lying(cat: Cat, { on, outdoors }: Nook, turn: number, up: boolean): Pose['activity'] {
    if (!up) return 'rest'
    return outdoors || mix(cat.seed, turn) % 3 === 0 ? 'sit' : on ? 'rest' : 'sit'
  }

  // The floor beside whatever stands under a place, on one side of it or else the other.
  function foot({ surface, x }: Place, side: number): Place {
    const under = [...map.entities.values()].flatMap((other) => {
      const piece = furnishing(other.kind, map.world.art)
      const stands = other.surface === surface && piece?.place === 'floor' && !authored(other)?.mount
      const half = stands ? piece.width / 2 + girth : 0
      return Math.abs(other.x - x) < half ? [{ left: other.x - half, right: other.x + half }] : []
    })
    const sides = [Math.max(x + girth, ...under.map(({ right }) => right))]
    sides.push(Math.min(x - girth, ...under.map(({ left }) => left)))
    if (side < 0) sides.reverse()
    const { points } = map.surfaces.get(surface)!
    const free = sides.find(
      (at) => at >= points[0][0] && at <= points.at(-1)![0] && ways!.clear(surface, x, at),
    )
    return { surface, x: free ?? x }
  }

  /** A way from one place to another: down to the floor, along it and up again. */
  function outing(from: Footing, to: Nook, start: number) {
    const drop = from.up ? spring : 0
    const way = ways!.route(from, to) ?? []
    const [first, last] = [way[0], way.at(-1)]
    const off = from.up && first ? foot(from, first.to - first.from) : from
    const on = to.up && last ? foot(to, last.from - last.to) : to
    const walk = setOff(map, ways!.route(off, on) ?? [], {
      depart: start + drop,
      start: off,
      facing: from.dir,
      end: { surface: on.surface, x: on.x, dir: to.dir },
      weather: () => ({ wet: false, until: Infinity }),
      pace: natures.cat.walk,
    })
    const still = from.surface === to.surface && from.x === to.x && from.up === to.up
    const arrive = still ? start : walk.arrive + (to.up ? spring : 0)
    return {
      to,
      arrive,
      at(clock: number): Footing & { leap?: boolean; walking?: boolean; absent?: boolean } {
        const { surface, x, up, dir } = to
        if (clock >= arrive) return { surface, x, up, dir }
        if (clock < start + drop) {
          const t = Math.max(0, (clock - start) / drop)
          const across = off.x - from.x
          const dir = across ? (across > 0 ? 1 : -1) : from.dir
          // Out past the edge before it falls.
          const clear = Math.min(1, t / 0.6)
          return {
            surface: from.surface,
            x: from.x + across * clear,
            dir,
            up: from.up * (1 - t ** 3),
            leap: true,
          }
        }
        if (clock >= walk.arrive) {
          const t = (clock - walk.arrive) / spring
          const across = x - on.x
          // Up beside it first, then a little over the edge and down onto it.
          const clear = Math.max(0, 1 - (1 - t) / 0.6)
          return {
            surface,
            x: on.x + across * clear,
            dir: across ? (across > 0 ? 1 : -1) : dir,
            up: to.up * (1 - (1 - t) ** 3) + 14 * t * (1 - t),
            leap: true,
          }
        }
        return { ...walk.at(clock), up: 0 }
      },
    }
  }

  type Outing = ReturnType<typeof outing>
  const latest = new WeakMap<Cat, { turn: number; from: Nook; to: Nook; way: Outing }>()

  /** The way a cat goes in this stretch of the day. */
  function plan(cat: Cat, turn: number) {
    const to = choose(cat, turn)
    const from = turn > 0 ? choose(cat, turn - 1) : to
    const known = latest.get(cat)
    if (known && known.turn === turn && known.to === to && known.from === from) return known.way
    const way = outing(from, to, turn * stay * hourTicks)
    latest.set(cat, { turn, from, to, way })
    return way
  }

  const turnAt = (clock: number) => Math.floor(clock / hourTicks / stay)

  /** How a cat looks at a clock on its way. */
  function show(cat: Cat, way: Outing, clock: number): Pose {
    const { up: lift, leap, walking, absent, ...place } = way.at(clock)
    const point = pointAt(map, place)
    const turn = turnAt(clock)
    const there = clock >= way.arrive
    const up = awake(cat, clock / hourTicks)
    return {
      region: map.surfaces.get(place.surface)!.region,
      habitat: cat.anchor.id,
      surface: place.surface,
      dir: place.dir,
      x: point.x,
      y: point.y - lift,
      activity: there ? lying(cat, way.to, turn, up) : 'walk',
      ...(there && way.to.on && { on: way.to.on }),
      ...(leap && { leap }),
      ...(place.climb && { climbing: true }),
      ...(absent && { hidden: true }),
      ...(there && !up && { resting: true }),
    }
  }

  return {
    nooksOf,
    /** Whether a cat goes to some region. It keeps to its house and the steps outside. */
    reaches: ({ anchor, nooks }: Cat, region: string) =>
      region === anchor.region ||
      nooks.some(({ surface }) => map.surfaces.get(surface)!.region === region),
    pose: (cat: Cat, clock: number) => show(cat, plan(cat, turnAt(clock)), clock),
    /** Set off from somewhere to wherever the plan has the cat by now. */
    rejoin: (cat: Cat, from: Footing, clock: number) => outing(from, plan(cat, turnAt(clock)).to, clock),
    show,
    /** Whether the plan still has it at the end of a way. */
    meant: (cat: Cat, way: Outing, clock: number) => plan(cat, turnAt(clock)).to === way.to,
  }
}

export type Cattery = ReturnType<typeof cattery>
export type Outing = Parameters<Cattery['show']>[1]
