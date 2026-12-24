import { heroSize } from '../../engine/physics/collision.js'
import { wading } from './motion.ts'
import { doorsFrom, flightsOf, pace, pointOn } from '../world/flights.ts'
import { heightAt } from '../world/spatial.ts'
import { depthOf } from '../world/traits.ts'
import type { Bounds, Climbing, CompiledWorld, PlacedEntity } from '../world/types.ts'

export interface Place {
  surface: string
  x: number
  /** Part of the way along a climb from this surface. */
  climb?: Climbing
}

/** Going through a door takes as long as walking this many pixels. Nobody is seen meanwhile. */
const doorway = 16
/** How near a wall something small stops. */
const shoulder = 8

/** One stretch of a walk. A `through` stretch passes a door and a `stop` stands at some work. */
export interface Stretch {
  surface: string
  from: number
  to: number
  length: number
  through?: boolean
  stop?: boolean
  /** On a flight, from one height to another. */
  rise?: Rise
}

interface Rise {
  link: string
  from: number
  to: number
  /** The floor it comes out on. */
  onto: string
}

interface Exit extends Place {
  to: Place
  /** A door takes the walker out of sight. A seam between surfaces does not. */
  through?: boolean
  rise?: Rise
  /** How far the exit is to walk. A seam takes no time. */
  length: number
}

interface Step {
  place: Place
  cost: number
  exit?: Exit
  before?: Step
}

export const keyOf = ({ surface, x, climb }: Place) =>
  surface + '@' + x + (climb ? '/' + climb.link + '/' + climb.at : '')

/** The point of a place, on its floor or partway up a flight. */
export const pointAt = (map: CompiledWorld, { surface, x, climb }: Place) =>
  climb
    ? pointOn(flightsOf(map).get(climb.link)!, climb)
    : { x, y: heightAt(map.surfaces.get(surface)!, x) }

/** What closes the ground to a walker: solid blocks, and water too deep to wade unless they `swim`. */
export function footing(map: CompiledWorld, swim = false) {
  // The part of a surface between two heights that lies in water too deep to wade.
  function deepOn(points: readonly (readonly number[])[], { left, right, top, bottom }: Bounds) {
    const line = top + wading
    const found: [number, number][] = []
    for (let i = 1; i < points.length; i++) {
      const [[x, y], [u, v]] = [points[i - 1], points[i]]
      const at = (height: number) => x + ((height - y) / (v - y)) * (u - x)
      let from = Math.max(left, x)
      let to = Math.min(right, u)
      if (y <= line && v > line) from = Math.max(from, at(line))
      if (v <= line && y > line) to = Math.min(to, at(line))
      if (from < to && Math.max(y, v) > line && Math.min(y, v) <= bottom) found.push([from, to])
    }
    return found
  }

  // The closed stretches of a surface.
  const walls = new Map<string, [number, number][]>()
  function wallsOn(id: string) {
    const known = walls.get(id)
    if (known) return known
    const surface = map.surfaces.get(id)!
    const { points } = surface
    const heights = points.map(([, y]) => y)
    const found: [number, number][] = []
    for (const { kind, bounds } of map.volumesIn(surface.region, {
      left: points[0][0],
      right: points.at(-1)![0],
      top: Math.min(...heights) - heroSize.height,
      bottom: Math.max(...heights),
    })) {
      if (kind === 'water') {
        if (!swim) found.push(...deepOn(points, bounds))
        continue
      }
      const left = Math.max(points[0][0], bounds.left)
      const right = Math.min(points.at(-1)![0], bounds.right)
      const inside = points.filter(([x]) => x > left && x < right).map(([, y]) => y)
      const blocks = [heightAt(surface, left), heightAt(surface, right), ...inside].some(
        (y) => bounds.top < y - 1 && bounds.bottom > y - heroSize.height,
      )
      if (blocks) found.push([left, right])
    }
    walls.set(id, found)
    return found
  }
  const clear = (surface: string, a: number, b: number) =>
    !wallsOn(surface).some(([left, right]) => left <= Math.max(a, b) && right >= Math.min(a, b))

  /**
   * The open ground around a place, within a range of the surface. A place that is itself closed
   * gives the nearest ground beside it, or undefined when there is none.
   */
  function stretch(
    id: string,
    x: number,
    from = -Infinity,
    to = Infinity,
  ): [number, number] | undefined {
    const { points } = map.surfaces.get(id)!
    let left = Math.max(from, points[0][0])
    let right = Math.min(to, points.at(-1)![0])
    const closed = wallsOn(id)
    const covers = (at: number) => closed.find(([start, end]) => start <= at && end >= at)
    const wall = covers(x)
    if (wall) {
      const [beside] = [wall[0] - shoulder, wall[1] + shoulder]
        .filter((at) => at >= left && at <= right && !covers(at))
        .sort((a, b) => Math.abs(a - x) - Math.abs(b - x))
      if (beside === undefined) return
      x = beside
    }
    for (const [start, end] of closed) {
      if (end < x) left = Math.max(left, Math.min(x, end + shoulder))
      else right = Math.min(right, Math.max(x, start - shoulder))
    }
    return [left, right]
  }
  return { clear, stretch }
}

/**
 * Finds the shortest walk between two places over the seams, flights and links the player uses.
 * People have keys, so what an end requires stops nobody unless `open` says so.
 */
export function wayfinder(map: CompiledWorld, open: (end: PlacedEntity) => boolean = () => true) {
  const { clear } = footing(map)
  const exits = new Map<string, Exit[]>()
  function join(from: Place, { surface, x }: Place, way: Partial<Exit> = {}) {
    if (!exits.has(from.surface)) exits.set(from.surface, [])
    const exit = { surface: from.surface, x: from.x, to: { surface, x }, length: 0, ...way }
    exits.get(from.surface)!.push(exit)
  }
  for (const entity of map.entities.values()) {
    if (depthOf(entity) < 1 || !open(entity)) continue
    for (const id of doorsFrom(map, entity.id))
      join(entity, map.entities.get(id)!, { through: true, length: doorway })
  }
  const flights = flightsOf(map)
  // A climb is walked more slowly, so it counts as further.
  function ascent(link: string, from: number, to: number) {
    const { via, length, lower, upper } = flights.get(link)!
    const onto = (to ? upper : lower).surface
    return { rise: { link, from, to, onto }, length: (Math.abs(to - from) * length) / pace[via] }
  }
  for (const { id, lower, upper, up, down } of flights.values()) {
    if (up && open(lower)) join(lower, upper, ascent(id, 0, 1))
    if (down && open(upper)) join(upper, lower, ascent(id, 1, 0))
  }
  // Someone already on a flight can go on or turn back.
  function leave(from: Place): Exit[] {
    const { link, at } = from.climb!
    const { lower, upper } = flights.get(link)!
    return [lower, upper].map(({ surface, x }, end) => ({
      surface: from.surface,
      x: from.x,
      to: { surface, x },
      ...ascent(link, at, end),
    }))
  }
  const starts = new Map<string, Place[]>()
  const cornerOf = (region: string, point: number[]) => JSON.stringify([region, point])
  for (const { id, region, points } of map.surfaces.values()) {
    const corner = cornerOf(region, points[0])
    if (!starts.has(corner)) starts.set(corner, [])
    starts.get(corner)!.push({ surface: id, x: points[0][0] })
  }
  for (const { id, region, points } of map.surfaces.values()) {
    const [x] = points.at(-1)!
    const end = { surface: id, x }
    for (const start of starts.get(cornerOf(region, points.at(-1)!)) ?? []) {
      join(end, start)
      join(start, end)
    }
  }

  function trace(last: Step, to: Place) {
    const stretches: Stretch[] = []
    const walk = (surface: string, from: number, to: number) => {
      if (from !== to) stretches.push({ surface, from, to, length: Math.abs(to - from) })
    }
    const steps: Step[] = []
    for (let step: Step | undefined = last; step; step = step.before) steps.unshift(step)
    for (const [i, { place }] of steps.entries()) {
      const exit = steps[i + 1]?.exit
      walk(place.surface, place.x, exit ? exit.x : to.x)
      if (exit?.through) {
        const { surface, x } = exit.to
        stretches.push({ surface, from: x, to: x, length: exit.length, through: true })
      } else if (exit?.rise) {
        const { surface, x: from, to, length, rise } = exit
        if (length) stretches.push({ surface, from, to: to.x, length, rise })
      }
    }
    return stretches
  }

  function search(from: Place, to: Place) {
    const frontier: Step[] = [{ place: from, cost: 0 }]
    const visited = new Set<string>()
    let best: Step | undefined
    let total = Infinity
    while (frontier.length) {
      let next = 0
      for (let i = 1; i < frontier.length; i++) if (frontier[i].cost < frontier[next].cost) next = i
      const [step] = frontier.splice(next, 1)
      if (step.cost >= total) break
      const { place, cost } = step
      if (visited.has(keyOf(place))) continue
      visited.add(keyOf(place))
      if (!place.climb && place.surface === to.surface && clear(place.surface, place.x, to.x)) {
        const length = cost + Math.abs(to.x - place.x)
        if (length < total) {
          total = length
          best = step
        }
      }
      for (const exit of place.climb ? leave(place) : (exits.get(place.surface) ?? [])) {
        // What stands on the floor below is not in the way of someone on a flight.
        if (visited.has(keyOf(exit.to))) continue
        if (!place.climb && !clear(place.surface, place.x, exit.x)) continue
        const length = cost + Math.abs(exit.x - place.x) + exit.length
        if (length < total) frontier.push({ place: exit.to, cost: length, exit, before: step })
      }
    }
    return best ? trace(best, to) : null
  }

  const found = new Map<string, Stretch[] | null>()
  /** The stretches to walk, or null when no way leads there. Walks between fixed places are kept. */
  function route(from: Place, to: Place, keep = true) {
    const key = keyOf(from) + '>' + keyOf(to)
    let stretches = found.get(key)
    if (stretches === undefined) {
      stretches = search(from, to)
      if (keep) found.set(key, stretches)
    }
    return stretches
  }
  return { route, clear }
}

export type Wayfinder = ReturnType<typeof wayfinder>

export const lengthOf = (stretches: Stretch[]) => stretches.reduce((sum, { length }) => sum + length, 0)
