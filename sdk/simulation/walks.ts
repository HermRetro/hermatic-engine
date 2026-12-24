import { flightsOf, pointOn } from '../world/flights.ts'
import { defaultRadius, heightAt } from '../world/spatial.ts'
import type { CompiledWorld, PlacedEntity } from '../world/types.ts'
import type { Job } from '../story/types.ts'
import { lengthOf, type Place, type Stretch } from './routes.ts'
import { HZ } from './types.ts'

/** Pixels a person covers in a second, and in rain. */
const pace = 48
const hurry = 72
/** Stopping at a piece of work takes as long as walking this many pixels. */
const work = 36
/** How near a job must be when it names no radius. */
const arm = 1.5 * defaultRadius
/** Work this far above or below the feet is on another floor. */
const reach = 48

/** Something a job did, with the clock it was done at. */
export interface Deed {
  id: string
  clock: number
  set: Job['set']
}

export function lastOf<T>(items: readonly T[], test: (item: T) => boolean) {
  for (let i = items.length - 1; i >= 0; i--) if (test(items[i])) return items[i]
}

/** Whether a wet day has everyone hurrying, from this clock until `until`. */
export type Weather = (clock: number) => { wet: boolean; until: number }

/** The entities a job names. */
export function targetsOf(map: CompiledWorld, { kind, entities }: Job) {
  if (entities) return entities.flatMap((id) => map.entities.get(id) ?? [])
  return [...map.entities.values()].filter((entity) => entity.kind === kind)
}

interface Task {
  id: string
  /** Pixels along the walk. */
  at: number
}

/** Where along a walk each target is reached: beside it, or at the nearest point within the radius. */
export function tasksOn(
  map: CompiledWorld,
  stretches: Stretch[],
  end: Place,
  job: Job,
  targets: PlacedEntity[],
): Task[] {
  const { radius = arm } = job
  const tasks: Task[] = []
  // A person who is already there still does the work.
  const route: Stretch[] = [...stretches, { ...end, from: end.x, to: end.x, length: 0 }]
  for (const target of targets) {
    let nearest = Infinity
    let at = 0
    let walked = 0
    for (const { surface: id, from, to, length, rise } of route) {
      const surface = map.surfaces.get(id)!
      // Nobody stops to work on the stairs. The floors at both ends are stretches of their own.
      if (surface.region === target.region && !rise) {
        const x = Math.min(Math.max(target.x, Math.min(from, to)), Math.max(from, to))
        const distance = Math.abs(target.x - x)
        if (
          distance <= radius &&
          distance < nearest &&
          Math.abs(heightAt(surface, x) - target.y) <= reach
        ) {
          nearest = distance
          at = walked + Math.abs(x - from)
        }
      }
      walked += length
    }
    if (nearest < Infinity) tasks.push({ id: target.id, at })
  }
  return tasks.sort((a, b) => a.at - b.at)
}

// Stand a moment at each piece of work on the way, which is done halfway through the stop. The
// last one may be where the walk ends.
function withStops(stretches: Stretch[], tasks: Task[]) {
  const total = lengthOf(stretches)
  const result: Stretch[] = []
  const done: Task[] = []
  let next = 0
  let walked = 0
  let stopped = 0
  for (const stretch of stretches) {
    let { from } = stretch
    const { to, length } = stretch
    const dir = Math.sign(to - from)
    const end = walked + length
    while (next < tasks.length && tasks[next].at <= end) {
      const { at } = tasks[next]
      const climbed = at > walked ? stretch.rise : undefined
      const x = stretch.through || climbed ? to : from + dir * (at - walked)
      if (at > walked) result.push({ ...stretch, from, to: x, length: at - walked })
      from = x
      walked = at
      const start = at + stopped + (at < total ? work / 2 : 0)
      for (; next < tasks.length && tasks[next].at === at; next++)
        done.push({ id: tasks[next].id, at: start })
      if (at < total) {
        const surface = climbed?.onto ?? stretch.surface
        result.push({ surface, from: x, to: x, length: work, stop: true })
        stopped += work
      }
    }
    if (end > walked) result.push({ ...stretch, from, length: end - walked })
    walked = end
  }
  for (; next < tasks.length; next++) done.push({ id: tasks[next].id, at: total + stopped })
  return { stretches: result, tasks: done }
}

/** A route with its stops for work, and when along it each piece of work is done. */
export function errand(map: CompiledWorld, route: Stretch[], end: Place, job?: Job) {
  if (!job) return { stretches: route, tasks: [] }
  return withStops(route, tasksOn(map, route, end, job, targetsOf(map, job)))
}

export interface Position extends Place {
  dir: 1 | -1
  walking: boolean
  /** Stopped at a piece of work on the way. */
  stop?: boolean
  /** Behind a door, on the way through. */
  absent?: boolean
}

/** One walk from a place, set off at a clock. All of it is known the moment it starts. */
export interface Walk {
  depart: number
  arrive: number
  deeds: Deed[]
  at(clock: number): Position
}

export function setOff(
  map: CompiledWorld,
  route: Stretch[],
  {
    depart,
    start,
    facing,
    end,
    job,
    weather,
    pace: stride = pace,
  }: {
    depart: number
    start: Place
    facing: 1 | -1
    end: Place & { dir?: 1 | -1 }
    job?: Job
    weather: Weather
    /** Pixels a second, for someone other than a person. */
    pace?: number
  },
): Walk {
  const { stretches, tasks } = errand(map, route, end, job)
  const length = lengthOf(stretches)
  // The pace changes with the weather, so note how far the walk is each time it may.
  const beats: { clock: number; walked: number; speed: number }[] = []
  let clock = depart
  for (let walked = 0; walked < length;) {
    const { wet, until } = weather(clock)
    const speed = (wet ? hurry : stride) / HZ
    beats.push({ clock, walked, speed })
    walked += (until - clock) * speed
    clock = until
  }
  function clockAt(walked: number) {
    const beat = lastOf(beats, (beat) => beat.walked <= walked)
    return beat ? beat.clock + Math.ceil((walked - beat.walked) / beat.speed) : depart
  }
  const arrive = clockAt(length)
  const last = lastOf(stretches, ({ from, to }) => from !== to)
  const arrived = end.dir ?? (last ? (last.to > last.from ? 1 : -1) : facing)

  function at(clock: number): Position {
    if (clock >= arrive) return { surface: end.surface, x: end.x, dir: arrived, walking: false }
    const beat = lastOf(beats, (beat) => beat.clock <= clock)
    if (!beat) return { ...start, dir: facing, walking: false }
    let left = beat.walked + (clock - beat.clock) * beat.speed
    let dir = facing
    for (const { surface, from, to, length, through, stop, rise } of stretches) {
      if (from !== to) dir = to > from ? 1 : -1
      if (left < length && rise) {
        const { link } = rise
        const place = { link, at: rise.from + (rise.to - rise.from) * (left / length) }
        const { x } = pointOn(flightsOf(map).get(link)!, place)
        return { surface, x, dir, walking: true, climb: place }
      }
      if (left < length)
        return {
          surface,
          x: from + (through || stop ? 0 : dir * left),
          dir,
          walking: !stop,
          ...(stop && { stop }),
          ...(through && { absent: true }),
        }
      left -= length
    }
    return { surface: end.surface, x: end.x, dir: arrived, walking: false }
  }
  const deeds = tasks.map(({ id, at }) => ({ id, clock: clockAt(at), set: job!.set }))
  return { depart, arrive, deeds, at }
}

/** Ticks a walk of this many pixels takes at the ordinary pace. */
export const ticksFor = (length: number) => Math.ceil((length / pace) * HZ)
