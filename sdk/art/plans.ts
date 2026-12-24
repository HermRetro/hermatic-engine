import { isHearth } from '../world/furniture.ts'
import { heightAt } from '../world/spatial.ts'
import { spans } from '../world/traits.ts'
import type { Bounds, CompiledWorld, Region, Room, Surface } from '../world/types.ts'
import { climbsIn, wellOf, type Climb } from './flights.ts'
import type { Earth } from './light.ts'

/** The boards or slabs of a floor, and the beam or vault line under it. */
export const floorDepth = 14
export const wallDepth = 18
const beamDepth = 8
// A floor closer to the one below, or shorter than this, is a platform and gets no walls.
const headroom = 56
const breadth = 96

type Material = Room['material']

/** One floor of a building with the walls that stand on it. */
export interface Storey {
  /** The level people walk on. */
  y: number
  /** The inner faces of the end walls. */
  left: number
  right: number
  /** Where the wall meets the floor or roof over it. */
  top: number
  /** Below the ground outside. */
  under: boolean
  /** Whether nothing is built over any part of it. */
  crown: boolean
  /** Stairwells cut into the floor. */
  holes: (readonly [from: number, to: number])[]
}

/** A flue from its fire up through the roof. */
interface Chimney {
  x: number
  /** Where the masonry starts: a hearth, the ceiling over a stove, or the floor. */
  foot: number
}

/** How the floors, walls and roof of a room fit together, from its own surfaces and links. */
export interface Plan {
  material: Material
  roof: NonNullable<Room['roof']>
  /** From the lowest up. */
  storeys: Storey[]
  climbs: Climb[]
  /** The level of the land outside. */
  ground: number
  chimney?: Chimney
  /** Everything a camera may show: the building, a strip of land beside it and some sky. */
  view: Bounds
}

const heights: Record<Material, number> = {
  timber: 100,
  plaster: 100,
  brick: 108,
  stone: 112,
  ship: 92,
  tree: 112,
  cave: 132,
}
const roofs: Partial<Record<Material, Plan['roof']>> = {
  timber: 'gable',
  plaster: 'gable',
  tree: 'none',
}
/** Rise of a roof above the wall it rests on. */
export function riseOf({ roof, material }: Pick<Plan, 'roof' | 'material'>, width: number) {
  if (material === 'tree' || material === 'cave') return 46
  const half = width / 2 + wallDepth
  if (roof === 'gable') return Math.min(78, Math.round(half * 0.4))
  if (roof === 'dome') return Math.min(130, Math.round(half * 0.75))
  return roof === 'flat' ? 14 : 0
}

function draft(map: CompiledWorld, region: Region, room: Room): Plan {
  const { bounds, id } = region
  const { material } = room
  const roof = room.roof ?? roofs[material] ?? 'flat'
  const floors = map
    .surfacesIn(id, bounds)
    .filter(({ points }) => points.every(([, y]) => Math.abs(y - points[0][1]) <= 2))
    .map(({ points }) => ({
      y: Math.round(points[0][1]),
      left: Math.round(points[0][0]),
      right: Math.round(points.at(-1)![0]),
      holes: [] as Storey['holes'],
    }))
    .sort((a, b) => b.y - a.y || a.left - b.left)
  const levels: typeof floors = []
  for (const floor of floors) {
    // Two surfaces at one level are one floor with a gap between them.
    const beside = levels.find(({ y, right }) => y === floor.y && floor.left - right < breadth)
    if (beside) {
      if (floor.left > beside.right) beside.holes.push([beside.right, floor.left])
      beside.right = Math.max(beside.right, floor.right)
    } else levels.push(floor)
  }
  const across = (a: (typeof levels)[number], b: (typeof levels)[number]) =>
    a.left < b.right && a.right > b.left
  const built = levels.filter(
    (floor, i) =>
      floor.right - floor.left >= breadth &&
      !levels.slice(0, i).some((below) => across(below, floor) && below.y - floor.y < headroom),
  )
  if (!built.length)
    built.push({ y: Math.round(bounds.bottom - 70), left: bounds.left, right: bounds.right, holes: [] })
  const climbs = climbsIn(map, id)
  const storeys = built.map((floor): Storey => {
    const over = built.filter((other) => other.y < floor.y && across(other, floor))
    const above = Math.max(-Infinity, ...over.map(({ y }) => y))
    const holes = [...floor.holes]
    for (const climb of climbs)
      if (climb.opening && Math.abs(climb.head.y - floor.y) <= 2)
        holes.push([Math.max(floor.left, wellOf(climb)[0]), Math.min(floor.right, wellOf(climb)[1])])
    return {
      ...floor,
      holes,
      top: over.length ? above + floorDepth : floor.y - heights[material],
      under: false,
      crown: !over.length,
    }
  })
  if (room.cellar) storeys[0].under = true
  const street = storeys.find(({ under }) => !under)
  const ground = street ? street.y + 5 : storeys[0].top - 6
  const fires = [...map.entities.values()].filter((e) => e.region === id && isHearth(e))
  const near = (x: number) =>
    fires.sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x)).find((e) => Math.abs(e.x - x) < 24)
  // The smoke of a campfire in a cave finds its own way out.
  const drawn = fires.find(({ kind }) => material !== 'cave' || kind !== 'campfire')
  const fire = room.chimney === undefined ? drawn : near(room.chimney)
  const flue = room.chimney ?? fire?.x
  const over = fire?.kind === 'stove' && storeys.find(({ y }) => Math.abs(y - fire.y) <= 2)
  const top = Math.min(
    ...storeys.map((storey) => storey.top - riseOf({ roof, material }, storey.right - storey.left)),
  )
  const [left, right] = [
    Math.min(...storeys.map((storey) => storey.left)),
    Math.max(...storeys.map((storey) => storey.right)),
  ]
  return {
    material,
    roof,
    storeys,
    climbs,
    ground,
    ...(flue !== undefined && {
      chimney: { x: Math.round(flue), foot: over ? over.top : Math.round(fire?.y ?? ground - 5) },
    }),
    view: {
      left: left - 44,
      right: right + 44,
      top: Math.min(bounds.top, top - 40),
      bottom: Math.max(bounds.bottom, storeys[0].y + 73),
    },
  }
}

const plans = new WeakMap<CompiledWorld, Map<string, Plan | null>>()
/** The plan of a region with a `room`, worked out once for each world. */
export function planOf(map: CompiledWorld, region: Region): Plan | null {
  let known = plans.get(map)
  if (!known) plans.set(map, (known = new Map()))
  let plan = known.get(region.id)
  if (plan === undefined)
    known.set(region.id, (plan = region.room ? draft(map, region, region.room) : null))
  return plan
}

/**
 * What a camera with a view of this size may show of a region. A building shows with the land
 * beside it, in the middle of a wider screen.
 */
export function rangeOf(
  map: CompiledWorld,
  region: Region,
  { width, height }: { width: number; height: number },
): Bounds {
  const plan = planOf(map, region)
  if (!plan) return region.bounds
  const { left, top, right, bottom } = plan.view
  const spare = Math.max(0, width - right + left) / 2
  return { left: left - spare, right: right + spare, top: Math.min(top, bottom - height), bottom }
}

/** The storey around a point, or the nearest under it. */
export const storeyAt = ({ storeys }: Plan, x: number, y: number) =>
  storeys
    .filter(
      ({ left, right, top, y: floor }) =>
        x >= left - wallDepth && x <= right + wallDepth && y > top && y <= floor + 2,
    )
    .at(-1)

/** The masonry of the chimney against the wall of a storey, down to its fire or through the floor. */
export function breastOn({ chimney }: Plan, { left, right, top, y }: Storey) {
  if (!chimney) return
  const { x, foot } = chimney
  const bottom = Math.min(y, foot)
  if (x <= left || x >= right || bottom <= top) return
  const fire = y >= foot
  return { x, half: fire ? 24 : 17, bottom, fire }
}

/** The underside of the beam over a point. */
export function ceilingOf(plan: Plan, x: number, y: number) {
  const storey = storeyAt(plan, x, y)
  if (!storey) return
  if (plan.material === 'cave') return storey.top + 2
  // The leaves over a hollow tree hang below where its beams would be.
  if (plan.material === 'tree' && storey.crown) return storey.top + 14
  return storey.top + beamDepth
}

/** Whether a surface is one of the floors that the building draws itself. */
export const isFloor = ({ storeys }: Plan, surface: { points: [number, number][] }) =>
  storeys.some(
    ({ y, left, right }) =>
      Math.abs(heightAt(surface as never, surface.points[0][0]) - y) <= 2 &&
      surface.points[0][0] >= left - 2 &&
      surface.points.at(-1)![0] <= right + 2 &&
      surface.points.every(([, height]) => Math.abs(height - y) <= 2),
  )

/** Whether whatever lies under a surface is inside the earth. A floor of a building has a room below it. */
export function isEarth(map: CompiledWorld, surface: Surface) {
  if (spans(surface)) return false
  const plan = planOf(map, map.regions.get(surface.region)!)
  return !(plan && isFloor(plan, surface))
}

/** Boards of a plain room over the earth. */
const boards = 10

/** The solid ground in and around an interior, from left to right, where its light ends. */
export function earthUnder(map: CompiledWorld, region: Region, plan: Plan | null): Earth[] {
  if (region.kind !== 'interior') return []
  const { left, right } = plan?.view ?? region.bounds
  const [from, to] = [Math.floor(left) - 1024, Math.ceil(right) + 1024]
  const columns: Earth[] = []
  const add = (x: number, next: number, top: number | undefined) => {
    const last = columns.at(-1)
    if (top === undefined || next <= x) return
    if (last && last.right === x && last.top === top) last.right = next
    else columns.push({ left: x, right: next, top })
  }
  if (plan) {
    const { storeys, ground, material } = plan
    // The floors that lie on the earth. Light falls through the others.
    const laid = storeys.filter(({ y }, i) => !i || y + 6 > ground)
    const edges = laid.flatMap((storey) => [storey.left - wallDepth, storey.right + wallDepth])
    const cuts = [...new Set([from, ...edges, to])].sort((a, b) => a - b)
    for (const [i, x] of cuts.slice(0, -1).entries()) {
      const over = laid.filter((s) => s.left - wallDepth <= x && s.right + wallDepth > x)
      const outside = material === 'ship' ? undefined : ground + 4
      add(x, cuts[i + 1], over.length ? Math.max(...over.map(({ y }) => y)) + floorDepth : outside)
    }
    return columns
  }
  const grounds = map.surfacesIn(region.id, region.bounds).filter((surface) => !spans(surface))
  for (let x = Math.floor(left); x < right; x += 4) {
    const tops = grounds
      .filter(({ points }) => x + 2 >= points[0][0] && x + 2 < points.at(-1)![0])
      .map((surface) => Math.round(heightAt(surface, x + 2)))
    add(x, x + 4, tops.length ? Math.min(...tops) + boards : undefined)
  }
  return columns
}
