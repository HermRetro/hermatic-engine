// The shape of a room and what stands in it, for furnishing it and for judging what is there.
import { climbsIn } from '../../lib/art/flights.js'
import { givesLight } from '../../lib/art/glows.js'
import { mountOf } from '../../lib/art/mounts.js'
import { overhead } from '../../lib/art/pillars.js'
import { breastOn, ceilingOf, planOf, storeyAt } from '../../lib/art/plans.js'
import { footprint } from '../../lib/art/support.js'
import { isWindow, windowSize } from '../../lib/art/windows.js'
import { doorsFrom } from '../../lib/world/flights.js'
import { furnishing } from '../../lib/world/furniture.js'
import { authored, depthOf, indoors } from '../../lib/world/traits.js'

/** Room to pass between a doorway or a flight of stairs and what stands beside it. */
export const berth = 8
/** A floor that rises no more than this from end to end is level enough to furnish. */
const level = 2
/** How high a doorway stands, and how high a flight reaches as far as furniture goes. */
const doorway = 46
const full = 1e6
/** Half the width of a flight. */
export const tread = 15

export { isWindow, mountOf }

/** The size of a piece of furniture or a window and what holds it, or undefined for anything else. */
export const pieceOf = (kind, art) =>
  // Windows are part of the wall, so the furniture table leaves them out.
  isWindow(kind) ? { ...windowSize(kind), place: 'wall', anchors: [] } : furnishing(kind, art)
/** Whether a built-in kind lights a room after dark. */
export const lightsRoom = (kind) => givesLight(kind, 'cabin')

/** The level stretches of a region's floors, lowest first. */
export function storeysOf(map, region) {
  const storeys = []
  for (const { id, region: where, points } of map.surfaces.values()) {
    if (where !== region.id) continue
    let from = 0
    for (let i = 1; i <= points.length; i++) {
      if (i < points.length && Math.abs(points[i][1] - points[from][1]) <= level) continue
      const [left, y] = points[from]
      const [right] = points[i - 1]
      if (right > left) storeys.push({ surface: id, left, right, y })
      from = i
    }
  }
  return storeys.sort((a, b) => b.y - a.y || a.left - b.left)
}

const storeyOf = (map, region, y) =>
  planOf(map, region)?.storeys.find((storey) => Math.abs(storey.y - y) <= 2)

/** Whether a floor lies in the earth, where no daylight comes. */
export const inCellar = (map, region, y) => !!storeyOf(map, region, y)?.under

/**
 * The masonry of the chimney before the wall of a floor, as a box above it. It starts at the
 * `fire` on one floor and passes through those over it.
 */
export function flueOn(map, region, y) {
  const storey = storeyOf(map, region, y)
  const breast = storey && breastOn(planOf(map, region), storey)
  if (!breast) return
  const { x, half, bottom, fire } = breast
  return { left: x - half, right: x + half, bottom: storey.y - bottom, top: full, fire }
}

/** Whether a roof lies over a floor, for a skylight to open. A cave and a crown of leaves have none. */
export function roofedAt(map, region, y) {
  const wild = ['cave', 'tree'].includes(region.room?.material)
  return !region.room || (!wild && !!storeyOf(map, region, y)?.crown)
}

/** Whether the building has walls around a point just over a floor. */
export const walledAt = (map, region, x, y) => !!storeyAt(planOf(map, region), x, y - 1)

/** How far it is from a floor up to the joists, the roof or the vault over a point. */
export function headroom(map, region, x, y) {
  const plan = planOf(map, region)
  const top = plan ? ceilingOf(plan, x, y - 1) : overhead(map, region, x, y - 1)
  return y - (top ?? region.bounds.top)
}

// The size of the picture a world draws for a kind itself.
function drawn(art, kind) {
  if (!art || !Object.hasOwn(art, kind)) return
  const { recipe, sprite } = art[kind]
  return recipe ?? { width: sprite.frames[0][0].length, height: sprite.frames[0].length }
}

/** The columns an entity fills and the heights it reaches above the floor under it. */
export function boxOf(map, e) {
  const { x, kind } = e
  const { art } = map.world
  const spec = drawn(art, kind) ?? pieceOf(kind, art)
  const [from, to] = spec
    ? [-spec.width / 2, spec.width / 2]
    : (footprint(kind, indoors(map.regions.get(e.region)), e.state?.variant) ?? [0, 0])
  const { as, lift = 0, on } = mountOf(e) ?? {}
  const holder = as === 'stand' && map.entities.get(on)
  const tall = spec?.height ?? (doorsFrom(map, e.id).length ? doorway : 16)
  // Where the world leaves the height out, a hanging piece comes down to fit under its beam.
  const hung = as === 'hang' && !authored(e)?.mount
  const room = hung ? headroom(map, map.regions.get(e.region), x, e.y) - tall - 6 : Infinity
  const bottom = holder && holder !== e ? boxOf(map, holder).top : Math.min(lift, room)
  return { left: x + from, right: x + to, bottom, top: bottom + tall }
}

/** Entities with a way out of the room, whatever they look like. The ends of a flight are not among them. */
export function doorsOf(map, region) {
  return [...map.entities.values()].filter((e) => e.region === region.id && doorsFrom(map, e.id).length)
}

/** What stairs, ladders and lifts take up on one floor: the flight itself, or the opening it comes up through. */
export function flightsOn(map, region, surface) {
  return climbsIn(map, region.id).flatMap((climb) => {
    const { foot, head, opening } = climb
    if (foot.surface === surface)
      return [{ climb, left: Math.min(foot.x, head.x) - tread, right: Math.max(foot.x, head.x) + tread }]
    if (head.surface !== surface) return []
    const [left, right] = opening ?? [head.x - tread, head.x + tread]
    return [{ climb, open: true, left, right }]
  })
}

/** Whether an entity shows where it stands and stays there. People, animals and marks do not. */
export const stands = ({ kind }) => !['spawn', 'habitat', 'npc', 'wildlife', 'checkpoint'].includes(kind)

/**
 * Everything already on a storey that furniture has to leave room for, as boxes above its floor.
 * A `flight` that is about to go is left out, with its ends.
 */
export function obstaclesOn(map, region, { surface, y }, flight) {
  const boxes = []
  const doors = new Set(doorsOf(map, region))
  for (const e of map.entities.values()) {
    if (e.surface !== surface || Math.abs(e.y - y) > level || depthOf(e) < 1) continue
    if (!stands(e) && !doors.has(e)) continue
    if (flight && !doors.has(e) && [flight.lower.id, flight.upper.id].includes(e.id)) continue
    const box = boxOf(map, e)
    boxes.push(
      doors.has(e) ? { ...box, left: box.left - berth, right: box.right + berth, door: e } : box,
    )
  }
  for (const { climb, left, right } of flightsOn(map, region, surface))
    if (climb.id !== flight?.id)
      boxes.push({ left: left - berth, right: right + berth, bottom: 0, top: full })
  const { left, right } = map.regions.get(region.id).bounds
  for (const { kind, bounds } of map.volumesIn(region.id, {
    left,
    right,
    top: y - doorway,
    bottom: y - 1,
  }))
    if (kind === 'solid') boxes.push({ ...bounds, bottom: y - bounds.bottom, top: y - bounds.top })
  return boxes
}
