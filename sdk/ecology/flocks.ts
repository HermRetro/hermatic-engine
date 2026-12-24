import { mix, seedOf } from '../simulation/environment.ts'
import { HZ } from '../simulation/types.ts'
import { heightAt } from '../world/spatial.ts'
import { spans } from '../world/traits.ts'
import type { CompiledWorld, PlacedEntity } from '../world/types.ts'
import { natures } from '../world/species.ts'
import type { Place } from '../simulation/routes.ts'
import type { Season } from './climate.ts'
import { awake, type Pose, type Rain, type Resident, type Site } from './life.ts'
import type { percher } from './perches.ts'

/** A place a bird comes down on. */
export interface Landing {
  kind: 'perch' | 'ground' | 'water'
  region: string
  surface: string
  x: number
  y: number
  on?: string
  /** Inside its burrow, out of sight. */
  hidden?: boolean
  /** Sets it apart from the other places of a bird, whichever of those there are. */
  tag: number
}

/** A bird, and where it can go from each habitat it lives at. */
export interface Bird extends Resident {
  sites: Record<Season, Site>
  /** What it lands on, by name. Without them, whatever stands near its habitat. */
  posts: Map<Site, PlacedEntity[]>
}

/** How long a bird stays in one place, in hours. */
const stay = 1.5
/** How often each body picks a perch, the water or the ground, out of ten. The rest is ground. */
const tastes: Record<string, [perch: number, water: number]> = {
  owl: [9, 0],
  gull: [4, 3],
  songbird: [5, 0],
}

/** How far from a plant or the anchor a bird lands, where the others graze. */
const aside = 18

/** The room a bird leaves beside a person. */
const elbow = 20

/** How far over a hill or a deck a flight passes, and at how many points that is looked at. */
const clearance = 6
const samples = 32
/** A deck this close over the water, or this near to one side, leaves no room to come down on it. */
const awning = { over: 120, beside: 24 }
/** How far from the edge of its habitat a bird goes for water. */
const reach = 160
/** Room for a bird on the shoulder of a wide tree. */
const wingspan = 60

/** A place in the air or on something. */
type Spot = Pick<Landing, 'region' | 'surface' | 'x' | 'y'>

const span = (from: Spot, to: Spot) => Math.hypot(to.x - from.x, to.y - from.y)

/** One flight from a place to a landing. It climbs clear of what lies between and always comes down. */
export function flight(map: CompiledWorld, from: Spot, to: Landing, speed: number) {
  const length = span(from, to)
  let arc = Math.min(56, 10 + length * 0.22)
  const line = (t: number) => from.y + (to.y - from.y) * t
  for (const [y, t] of crest(map, from, to))
    arc = Math.max(arc, (line(t) - y + clearance) / Math.sin(Math.PI * t))
  return {
    to,
    ticks: Math.ceil(((length + arc) / speed) * HZ),
    dir: (to.x < from.x ? -1 : 1) as 1 | -1,
    at(t: number) {
      const eased = t * t * (3 - 2 * t)
      return {
        x: from.x + (to.x - from.x) * eased,
        y: line(eased) - arc * Math.sin(Math.PI * eased),
      }
    },
  }
}

export type Flight = ReturnType<typeof flight>

// Hills, decks and blocks that the straight line passes through. Land that lies over the whole way is
// the roof of a cave, and a deck over both ends is a bridge, so there is nothing to fly over.
function crest(map: CompiledWorld, from: Spot, to: Landing) {
  const box = { left: Math.min(from.x, to.x), right: Math.max(from.x, to.x) }
  const { bounds } = map.regions.get(from.region)!
  const found: [y: number, t: number][] = []
  const steps = Array.from({ length: samples - 1 }, (_, i) => (i + 1) / samples)
  const at = (t: number) => [from.x + (to.x - from.x) * t, from.y + (to.y - from.y) * t]
  for (const surface of map.surfacesIn(from.region, { ...bounds, ...box })) {
    const { points } = surface
    const [left, right] = [points[0][0], points.at(-1)![0]]
    const below = ({ x, y }: Spot) => y > heightAt(surface, Math.min(right, Math.max(left, x))) + 1
    if (spans(surface) && below(from) && below(to)) continue
    const over = steps.filter((t) => at(t)[0] >= left && at(t)[0] <= right)
    const buried = over.filter((t) => heightAt(surface, at(t)[0]) < at(t)[1] + clearance)
    if (buried.length === over.length && surface.id !== from.surface && surface.id !== to.surface)
      continue
    for (const t of buried) found.push([heightAt(surface, at(t)[0]), t])
  }
  for (const { kind, bounds: b } of map.volumesIn(from.region, { ...bounds, ...box }))
    if (kind === 'solid')
      for (const t of steps) {
        const [x, y] = at(t)
        if (x > b.left - 12 && x < b.right + 12 && y > b.top && y < b.bottom + 12) found.push([b.top, t])
      }
  return found
}

/** Where every bird of a world is, worked out from the clock, the seed and what stands there now. */
export function aviary(
  map: CompiledWorld,
  birds: Bird[],
  {
    hourTicks,
    perches,
    look,
    rain,
    seasonOf,
    people,
  }: {
    hourTicks: number
    perches: ReturnType<typeof percher>
    look: (entity: PlacedEntity) => PlacedEntity | null
    rain: Rain
    seasonOf: (hours: number) => Season
    people: () => readonly Place[]
  },
) {
  const standing = [...map.entities.values()].filter(({ kind }) => kind === 'npc')
  const grounds = new Map<Site, Landing[]>()
  const posts = [...new Set(birds.flatMap((bird) => [...bird.posts.values()].flat()))]
  // The stretch of each region a bird can be in.
  const ranges = birds.map(({ posts }) => {
    const found = new Map<string, readonly [left: number, right: number]>()
    for (const [{ surface, left, right }, near] of posts) {
      const [from, to] = found.get(surface.region) ?? [Infinity, -Infinity]
      const xs = near.map(({ x }) => x)
      found.set(surface.region, [
        Math.min(from, left - reach, ...xs) - wingspan,
        Math.max(to, right + reach, ...xs) + wingspan,
      ])
    }
    return found
  })
  /** Whether a bird is ever between two columns of a region. */
  function roams(index: number, region: string, from: number, to: number) {
    const range = ranges[index].get(region)
    return !!range && range[0] <= to && range[1] >= from
  }
  // The birds that could take a place from another.
  const rivals = birds.map((_, i) =>
    [...birds.keys()].filter(
      (j) => j !== i && [...ranges[i]].some(([region, [from, to]]) => roams(j, region, from, to)),
    ),
  )
  const rank = birds.map(({ seed }) => mix(seed, 1))

  // Everything below holds for what the posts look like. It is worked out again when one changes.
  let scene: (PlacedEntity | null)[] | undefined
  let places = new Map<Bird, Map<Site, Landing[]>>()
  let stays = new Map<number, Landing[]>()
  const ways = new Map<number, { from: Landing; to: Landing; way: Flight }>()

  /** Look at the posts again. Returns whether one of them has changed. */
  function renew() {
    const now = posts.map(look)
    if (scene?.every((post, i) => post === now[i])) return false
    const changed = !!scene
    scene = now
    places = new Map()
    stays = new Map()
    return changed
  }

  const tagged = (landing: Omit<Landing, 'tag'>): Landing => ({
    ...landing,
    tag: seedOf(0, [landing.on ?? landing.kind, landing.x].join('/')),
  })

  // Beside the plants, the open ground round the anchor and the open water in reach.
  function groundOf(site: Site) {
    const known = grounds.get(site)
    if (known) return known
    const { id: surface, region } = site.surface
    const { left, right } = site
    const spots = [...site.plants.map(({ x }) => x + aside), site.x - aside, left + 30, right - 30]
    const open = spots.filter((x) => x >= left && x <= right)
    const others = [...standing, ...people()].filter((person) => person.surface === surface)
    const vacant = (x: number) => others.every((person) => Math.abs(person.x - x) >= elbow)
    // Where someone spends their time, it comes down as near to them as it can.
    const beside = (spot: number) => {
      for (let away = 0; away <= right - left; away++)
        for (const x of [spot + away, spot - away]) if (x >= left && x <= right && vacant(x)) return x
      return spot
    }
    const found = [...new Set((open.length ? open : [site.x]).map(beside))].map((x) =>
      tagged({ kind: 'ground', region, surface, x, y: heightAt(site.surface, x) }),
    )
    const room = map.regions.get(region)!.bounds
    const pools = map.volumesIn(region, { ...room, left: left - reach, right: right + reach })
    const dry = found.filter(({ x, y }) => !pools.some(({ bounds: b }) => inside(b, x, y - 2)))
    for (const { kind, bounds } of pools) {
      if (kind !== 'water' || bounds.right - bounds.left < 48) continue
      for (const share of [0.3, 0.5, 0.7]) {
        const x = Math.round(bounds.left + (bounds.right - bounds.left) * share)
        if (!roofed(region, x, bounds.top))
          dry.push(tagged({ kind: 'water', region, surface, x, y: bounds.top }))
      }
    }
    grounds.set(site, dry)
    return dry
  }

  // A pier or a footbridge over the water keeps birds off it.
  function roofed(region: string, x: number, top: number) {
    const over = {
      left: x - awning.beside,
      right: x + awning.beside,
      top: top - awning.over,
      bottom: top,
    }
    return map.surfacesIn(region, over).some((surface) => spans(surface))
  }

  /** Everything a bird can come down on at a habitat, as it stands now. */
  function landings(bird: Bird, site: Site): Landing[] {
    const known = places.get(bird) ?? new Map<Site, Landing[]>()
    places.set(bird, known)
    if (!known.has(site)) {
      const tops = bird.posts.get(site)!.flatMap((post) => {
        const shown = look(post)
        if (!shown) return []
        const { id, region, surface, x, y } = shown
        const found = perches
          .tops(shown)
          .map((top) => tagged({ kind: 'perch', region, surface, ...top }))
        // It flies into the crown of a hollow tree, and is gone.
        if (id === bird.burrow)
          found.push({
            ...tagged({ kind: 'perch', region, surface, x, y: y - perches.height(shown) / 2, on: id }),
            hidden: true,
          })
        return found
      })
      known.set(site, [...tops, ...groundOf(site)])
    }
    return known.get(site)!
  }

  const taken = (landing: Landing, others: Landing[]) =>
    others.some((other) => other.region === landing.region && span(other, landing) < 10)

  // Whether a bird goes about its day for the whole of a stretch.
  const goesOut = (bird: Bird, turn: number) =>
    awake(bird, turn * stay, stay) && (bird.kin.body === 'gull' || !rain(turn * stay, (turn + 1) * stay))

  // Those who stay in keep their places, and the rest choose in an order of their own.
  function yields(index: number, other: number, turn: number) {
    const [mine, theirs] = [index, other].map((i) => (goesOut(birds[i], turn) ? 1 : 0))
    return theirs - mine || rank[other] - rank[index] || other - index
  }

  /** Where a bird stays through one stretch of the day. */
  function stayOf(index: number, turn: number): Landing {
    let chosen = stays.get(turn)
    if (!chosen) {
      stays.set(turn, (chosen = []))
      if (stays.size > 6) stays.delete(stays.keys().next().value!)
    }
    if (chosen[index]) return chosen[index]
    const bird = birds[index]
    const all = landings(bird, bird.sites[seasonOf(turn * stay)])
    const others = rivals[index]
      .filter((other) => yields(index, other, turn) < 0)
      .map((other) => stayOf(other, turn))
    const free = all.filter((landing) => !landing.hidden && !taken(landing, others))
    const out = goesOut(bird, turn)
    // Asleep it stays put, so the same place comes up all night.
    const roll = out ? mix(bird.seed, turn) : bird.seed
    const [perch, water] = tastes[bird.kin.body]
    const luck = out ? roll % 10 : 0
    const kind = luck < perch ? 'perch' : luck < perch + water ? 'water' : 'ground'
    const dry = free.filter((landing) => landing.kind !== 'water')
    const fit = free.filter((landing) => landing.kind === kind)
    const options = [fit, dry, all].find(({ length }) => length)!
    const burrow = out ? undefined : all.find(({ hidden }) => hidden)
    // Each place draws a lot of its own, so one that comes or goes changes nothing for the rest.
    const lot = ({ tag }: Landing) => mix(roll, tag)
    return (chosen[index] = burrow ?? options.reduce((a, b) => (lot(b) > lot(a) ? b : a)))
  }

  /** How a bird stands where it has come down. */
  function settled(bird: Bird, landing: Landing, up: boolean, site: Site): Pose {
    const { kind, on, hidden, tag: _, ...place } = landing
    const activity = kind === 'water' ? 'swim' : !up ? 'rest' : kind === 'perch' ? 'perch' : 'forage'
    return {
      ...place,
      habitat: site.id,
      dir: mix(bird.seed, Math.round(place.x)) % 2 ? 1 : -1,
      activity,
      ...(on !== undefined && { on }),
      ...(!up && { resting: true }),
      ...(hidden && { hidden }),
    }
  }

  function wayOf(index: number, from: Landing, to: Landing) {
    const known = ways.get(index)
    if (known?.from === from && known.to === to) return known.way
    const way = flight(map, from, to, natures[birds[index].kin.body].haste)
    ways.set(index, { from, to, way })
    return way
  }

  /** Where a bird is by plan at a clock in ticks, and the landing it is at or on its way to. */
  function plan(index: number, clock: number): { pose: Pose; to: Landing } {
    if (!scene) renew()
    const bird = birds[index]
    const hours = clock / hourTicks
    const turn = Math.floor(hours / stay)
    const site = bird.sites[seasonOf(turn * stay)]
    const to = stayOf(index, turn)
    const from = turn > 0 ? stayOf(index, turn - 1) : to
    const up = awake(bird, hours)
    const since = clock - (turn + (bird.seed % 23) / 100) * stay * hourTicks
    if (from.region !== to.region || (from.x === to.x && from.y === to.y))
      return { pose: settled(bird, to, up, site), to }
    // Nobody sets off asleep.
    if (since < 0) return { pose: settled(bird, from, true, site), to: from }
    const way = wayOf(index, from, to)
    const t = since / Math.min(way.ticks, 0.7 * stay * hourTicks)
    if (t >= 1) return { pose: settled(bird, to, up, site), to }
    return { pose: { ...airborne(way, t), region: to.region, habitat: site.id }, to }
  }

  return {
    landings,
    plan,
    settled,
    roams,
    renew,
    /** Forget what the posts looked like, for a jump in time. */
    forget() {
      scene = undefined
    },
  }
}

/** How a bird looks part of the way through a flight. */
export const airborne = (way: Flight, t: number) => ({
  ...way.at(t),
  surface: way.to.surface,
  dir: way.dir,
  activity: 'fly' as const,
  flown: t,
})

const inside = (b: { left: number; right: number; top: number; bottom: number }, x: number, y: number) =>
  x > b.left && x < b.right && y > b.top && y < b.bottom
