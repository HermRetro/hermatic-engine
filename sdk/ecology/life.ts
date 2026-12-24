import { nightHours } from '../simulation/environment.ts'
import { heightAt } from '../world/spatial.ts'
import type { Kin } from '../world/species.ts'
import type { Bounds, Surface } from '../world/types.ts'
import { seasonAt, type Season } from './climate.ts'
import type { Animal, EcologyFrame, Fauna, Flora, Habitat, HabitatState, Plant } from './types.ts'

/** An animal and what never changes about it. */
export interface Resident extends Omit<Fauna, 'migration'> {
  kin: Kin
  seed: number
}

/** A walker at one of its habitats. */
export interface Walker extends Resident {
  /** The open ground it keeps to. */
  left: number
  right: number
  /** Where its burrow is. It is out of sight there. */
  den?: number
  /** The water it swims in, and the edge of it at `x`. */
  pond?: { x: number; left: number; right: number; top: number }
  /** Where it lies down. */
  nest: number
  /** Where it stands at each plant of its habitat, and last at the water or the anchor. */
  spots: number[]
}

export interface Site extends Pick<Habitat, 'degraded' | 'water'> {
  id: string
  surface: Surface
  x: number
  left: number
  right: number
  plants: (Flora & { x: number; y: number })[]
  /** The animals that walk here in each season. */
  residents: Map<Season, Walker[]>
}

/** Where an animal is and what it is up to, before anyone disturbs it. */
export interface Pose extends Pick<
  Animal,
  'surface' | 'x' | 'y' | 'dir' | 'activity' | 'on' | 'leap' | 'flown'
> {
  region: string
  /** The ID of the habitat it is at. */
  habitat: string
  /** Out of sight, in its burrow or on the way through a door. */
  hidden?: boolean
  /** On a flight of stairs. */
  climbing?: boolean
  /** Asleep or sheltering, so nobody can feed it. */
  resting?: boolean
}

/** Whether rain falls between two hours, counted from the start of the first day. */
export type Rain = (from: number, to: number) => boolean

/** How long an outing on foot lasts, in hours. */
const outing = 2

export function visible(bounds: Bounds, x: number, y: number) {
  return x >= bounds.left && x <= bounds.right && y >= bounds.top && y <= bounds.bottom
}

export function stage(
  plant: Flora,
  season: Season,
  degraded: boolean,
  sinceHarvest: number,
): Plant['stage'] {
  if (degraded) return 'wilted'
  if (plant.fruit === season) return sinceHarvest < (plant.regrowDays ?? 2) ? 'picked' : 'fruit'
  if (season === 'winter') return 'dormant'
  return season === 'spring' ? 'bloom' : 'leaf'
}

const onClock = (hours: number) => ((hours % 24) + 24) % 24

const [dusk, dawn] = nightHours
/** When an animal is up: by the hours of its species, unless it is said to keep to the night or the day. */
export const hoursUp = ({ hours }: Pick<Kin, 'hours'>, nocturnal?: boolean) =>
  nocturnal === undefined ? hours : nocturnal ? nightHours : ([dawn, dusk] as const)

/** When an animal gets up, and for how many hours. */
function dayOf({ kin, nocturnal }: Resident) {
  const [start, end] = hoursUp(kin, nocturnal)
  return { start, length: onClock(end - start) || 24 }
}

/** Whether an animal is up at some time, or for the whole of a stretch that starts then. */
export function awake(animal: Resident, from: number, hours = 0) {
  const { start, length } = dayOf(animal)
  const since = onClock(from - start)
  return since < length && since + hours <= length
}

// The outing around some time. They follow each other from the hour the animal gets up, and from
// the hour it lies down. An hour that is left over makes the last one longer.
function outingAt(animal: Resident, at: number) {
  const { start, length } = dayOf(animal)
  const since = onClock(at - start)
  const up = since < length
  const [within, whole] = up ? [since, length] : [since - length, 24 - length]
  const last = Math.max(1, Math.floor(whole / outing)) - 1
  const turn = Math.min(last, Math.floor(within / outing))
  const from = turn * outing
  return { up, start: Math.round(at - within) + from, hours: turn === last ? whole - from : outing }
}

// A frog likes the rain. Anything with a burrow sits it out there.
function goesOut({ kin, den }: Walker, { up, start, hours }: ReturnType<typeof outingAt>, rain: Rain) {
  if (kin.body === 'frog' && rain(start, start + hours)) return true
  return up && !(den !== undefined && rain(start, start + hours))
}

/** The height of the feet of an animal at a place: on the ground, or afloat where that is deep. */
export function standing(surface: Surface, x: number, pond?: Walker['pond']) {
  const y = heightAt(surface, x)
  const wet = !!pond && x >= pond.left && x <= pond.right && y > pond.top + 4
  return { y: wet ? pond.top + 2 : y, wet }
}

// Each excursion starts and ends under cover at the same edge.
// Reconstructing previous footfalls never needs a history of rendered frames.
export function trip(site: Site, animal: Walker, at: number, rain: Rain) {
  const { seed, nest, spots, pond } = animal
  const out = outingAt(animal, at)
  const active = goesOut(animal, out, rain)
  const visit = Math.floor(out.start / outing) + (seed >>> 1)
  const turn = visit % spots.length
  const plant = site.plants[turn]
  const target = spots[turn]
  const delay = (seed % 41) / 100
  const phase = active ? at - out.start - delay : 0
  const pace = out.hours < outing ? 4 : 2
  const distance =
    target === nest ? 1 : Math.max(0, Math.min(1, phase * pace, (out.hours - 0.4 - phase) * pace))
  // One that has to stand aside looks at what it came for.
  const aside = distance === 1 ? (plant?.x ?? pond?.x ?? site.x) - target : 0
  const outward = target >= nest !== phase > out.hours / 2 + 0.1
  const dir: 1 | -1 = (aside ? aside > 0 : outward) ? 1 : -1
  return { x: nest + (target - nest) * distance, dir, plant, distance, active }
}

/** Where a walker is, worked out from the clock alone. `picked` tells whether a plant is bare. */
export function onFoot(
  site: Site,
  animal: Walker,
  { day, hour }: { day: number; hour: number },
  rain: Rain,
  bare: (plant: Site['plants'][number]) => boolean,
  frozen: boolean,
): Pose {
  const { x, dir, plant, distance, active } = trip(site, animal, day * 24 + hour, rain)
  const { surface } = site
  const { y, wet } = standing(surface, x, animal.pond)
  let activity: Animal['activity'] = 'walk'
  // One with no dry ground of its own sleeps afloat.
  if (wet) activity = 'swim'
  else if (!active) activity = 'rest'
  else if (distance === 0) activity = 'idle'
  else if (distance === 1) {
    if (plant) activity = bare(plant) ? 'idle' : 'forage'
    else activity = (site.water && !frozen) || animal.pond ? 'drink' : 'idle'
  }
  const hidden = animal.den !== undefined && (!active || distance === 0)
  return {
    region: surface.region,
    habitat: site.id,
    surface: surface.id,
    x,
    y,
    dir,
    activity,
    ...(!active && { resting: true }),
    ...(hidden && { hidden }),
  }
}

/** The footfalls of the last hour or so at a habitat, in snow or mud. */
export function footfalls(
  frame: EcologyFrame,
  site: Site,
  { day, hour }: { day: number; hour: number },
  rain: Rain,
  bounds: Bounds,
  seasonDays: number,
) {
  const { season, snow, wetness } = frame.climate
  const material = snow > 0.1 ? 'snow' : wetness > 0.2 ? 'mud' : null
  if (!material) return
  // Reconstruct each print at the site occupied on that day. Overnight
  // migration leaves yesterday's last few tracks at the old habitat.
  const now = hour * 10
  for (let i = Math.floor(now); i > now - 6; i--) {
    const then = i < 0 ? day - 1 : day
    if (then < 0) break
    const residents = site.residents.get(i < 0 ? seasonAt(then, seasonDays) : season)
    if (!residents) continue
    for (const animal of residents) {
      const foot = trip(site, animal, day * 24 + i / 10, rain)
      if (!foot.active || foot.distance === 1 || foot.distance === 0) continue
      const y = heightAt(site.surface, foot.x)
      const { pond } = animal
      if (pond && foot.x >= pond.left && foot.x <= pond.right && y > pond.top) continue
      if (visible(bounds, foot.x, y))
        frame.tracks.push({
          id: animal.id,
          surface: site.surface.id,
          x: foot.x,
          y,
          dir: foot.dir,
          material,
          freshness: 1 - (now - i) / 6,
        })
    }
  }
}
