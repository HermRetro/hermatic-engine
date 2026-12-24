import { flightsOf } from '../../lib/world/flights.js'

// Floors that meet end to end, which are walked as one.
function seams(map) {
  const joined = new Map()
  const corners = new Map()
  for (const { id, region, points } of map.surfaces.values()) {
    joined.set(id, [])
    for (const [i, end] of [points[0], points.at(-1)].entries()) {
      const key = JSON.stringify([region, end])
      if (!corners.has(key)) corners.set(key, [[], []])
      corners.get(key)[i].push(id)
    }
  }
  for (const [starts, ends] of corners.values())
    for (const a of starts)
      for (const b of ends) {
        joined.get(a).push(b)
        joined.get(b).push(a)
      }
  return joined
}

const known = new WeakMap()

/**
 * The stairs, ladders and lifts on the shortest way from one floor to another without leaving
 * the region, as the entities at the near and far end of each. Empty when no climb is needed and
 * null when none leads there.
 */
export function ascent(map, from, to) {
  if (from === to) return []
  if (!map.surfaces.has(from) || !map.surfaces.has(to)) return null
  if (!known.has(map)) known.set(map, seams(map))
  const joined = known.get(map)
  const queue = [{ surface: from, legs: [] }]
  const seen = new Set([from])
  for (const { surface, legs } of queue) {
    if (surface === to) return legs
    const next = joined.get(surface).map((id) => ({ surface: id, legs }))
    for (const { lower, upper, up, down } of flightsOf(map).values()) {
      if (up && lower.surface === surface)
        next.push({ surface: upper.surface, legs: [...legs, { near: lower, far: upper }] })
      if (down && upper.surface === surface)
        next.push({ surface: lower.surface, legs: [...legs, { near: upper, far: lower }] })
    }
    for (const step of next)
      if (!seen.has(step.surface)) {
        seen.add(step.surface)
        queue.push(step)
      }
  }
  return null
}
