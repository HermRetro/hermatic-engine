import { heroSize } from '../../engine/physics/collision.js'
import { wading } from './motion.ts'
import { heightAt } from '../world/spatial.ts'
import { depthOf } from '../world/traits.ts'
import type { Bounds, CompiledWorld } from '../world/types.ts'

export interface Place {
  surface: string
  x: number
}

/** Going through a door takes as long as walking this many pixels. Nobody is seen meanwhile. */
const doorway = 16

/** One stretch of a walk. A `through` stretch passes a door and a `stop` stands at some work. */
export interface Stretch {
  surface: string
  from: number
  to: number
  length: number
  through?: boolean
  stop?: boolean
}

interface Exit extends Place {
  to: Place
  /** A link takes the walker out of sight. A seam between surfaces does not. */
  through: boolean
}

interface Step {
  place: Place
  cost: number
  exit?: Exit
  before?: Step
}

const keyOf = ({ surface, x }: Place) => surface + '@' + x

/** Finds the shortest walk between two places over the seams and links the player uses. */
export function wayfinder(map: CompiledWorld) {
  const exits = new Map<string, Exit[]>()
  function join(from: Place, to: Place, through: boolean) {
    if (!exits.has(from.surface)) exits.set(from.surface, [])
    exits.get(from.surface)!.push({ surface: from.surface, x: from.x, to, through })
  }
  for (const entity of map.entities.values()) {
    if (depthOf(entity) < 1) continue
    for (const id of map.connections(entity.id)) {
      const { surface, x } = map.entities.get(id)!
      join(entity, { surface, x }, true)
    }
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
      join(end, start, false)
      join(start, end, false)
    }
  }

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

  // The stretches of a surface that a solid block or deep water closes to someone on foot.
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
        found.push(...deepOn(points, bounds))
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
        stretches.push({ surface, from: x, to: x, length: doorway, through: true })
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
      if (place.surface === to.surface && clear(place.surface, place.x, to.x)) {
        const length = cost + Math.abs(to.x - place.x)
        if (length < total) {
          total = length
          best = step
        }
      }
      for (const exit of exits.get(place.surface) ?? []) {
        if (visited.has(keyOf(exit.to)) || !clear(place.surface, place.x, exit.x)) continue
        const length = cost + Math.abs(exit.x - place.x) + (exit.through ? doorway : 0)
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
