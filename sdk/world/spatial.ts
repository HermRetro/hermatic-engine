import type { Bounds, PlacedEntity, Surface, Volume } from './types.ts'

export const defaultRadius = 16

function interpolate([x1, y1]: [number, number], [x2, y2]: [number, number], x: number) {
  if (x <= x1) return y1
  if (x >= x2) return y2
  return y1 + ((x - x1) / (x2 - x1)) * (y2 - y1)
}

/** Linear interpolation along an authored surface. Beyond either end return its endpoint height. */
export function heightAt({ points }: Surface, x: number): number {
  let left = 0
  let right = points.length - 1
  while (right - left > 1) {
    const mid = Math.floor((left + right) / 2)
    if (points[mid][0] <= x) left = mid
    else right = mid
  }
  return interpolate(points[left], points[right], x)
}

interface Floor extends Bounds {
  order: number
  surface: Surface
  segment: number
}
interface Actor extends Bounds {
  order: number
  entity: PlacedEntity
}
interface Block extends Bounds {
  order: number
  volume: Volume
}
type Node<T> = Bounds & ({ items: T[] } | { first: Node<T>; second: Node<T> })

// Split geometry by median, never by filling a grid. A billion-unit span costs
// the same as a single-unit span, even on diagonals across empty regions.
function build<T extends Bounds>(items: T[]): Node<T> {
  const bounds = { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity }
  for (const item of items) {
    bounds.left = Math.min(bounds.left, item.left)
    bounds.right = Math.max(bounds.right, item.right)
    bounds.top = Math.min(bounds.top, item.top)
    bounds.bottom = Math.max(bounds.bottom, item.bottom)
  }
  if (items.length <= 8) return { ...bounds, items }
  if (bounds.right - bounds.left >= bounds.bottom - bounds.top)
    items.sort((a, b) => a.left + a.right - (b.left + b.right))
  else items.sort((a, b) => a.top + a.bottom - (b.top + b.bottom))
  const mid = Math.floor(items.length / 2)
  return { ...bounds, first: build(items.slice(0, mid)), second: build(items.slice(mid)) }
}

function overlaps(a: Bounds, b: Bounds) {
  return a.left <= b.right && a.right >= b.left && a.top <= b.bottom && a.bottom >= b.top
}

function index<T extends Bounds>() {
  const groups = new Map<string, T[]>()
  return {
    add(region: string, item: T) {
      if (!groups.has(region)) groups.set(region, [])
      groups.get(region)!.push(item)
    },
    finish() {
      const trees = new Map<string, Node<T>>()
      for (const [id, items] of groups) trees.set(id, build(items))
      return (region: string, bounds: Bounds, visit: (item: T) => void) => {
        const root = trees.get(region)
        if (root && bounds.left <= bounds.right && bounds.top <= bounds.bottom) scan(root, bounds, visit)
      }
    },
  }
}

function scan<T extends Bounds>(node: Node<T>, bounds: Bounds, visit: (item: T) => void) {
  if (!overlaps(node, bounds)) return
  if ('first' in node) {
    scan(node.first, bounds, visit)
    scan(node.second, bounds, visit)
  } else for (const item of node.items) if (overlaps(item, bounds)) visit(item)
}

export function spatialIndex(
  surfaces: Surface[],
  entities: Iterable<PlacedEntity>,
  volumes: Volume[] = [],
) {
  const terrain = index<Floor>()
  const actors = index<Actor>()
  for (const [order, surface] of surfaces.entries()) {
    const { points } = surface
    for (let segment = 0; segment < points.length - 1; segment++) {
      const [left, a] = points[segment],
        [right, b] = points[segment + 1]
      terrain.add(surface.region, {
        left,
        right,
        top: Math.min(a, b),
        bottom: Math.max(a, b),
        surface,
        segment,
        order,
      })
    }
  }
  let order = 0
  for (const entity of entities) {
    const { x, y, radius: r = defaultRadius } = entity
    actors.add(entity.region, {
      left: x - r,
      right: x + r,
      top: y - r,
      bottom: y + r,
      entity,
      order: order++,
    })
  }
  const blocks = index<Block>()
  for (const [order, volume] of volumes.entries())
    blocks.add(volume.region, { ...volume.bounds, order, volume })
  const findFloors = terrain.finish()
  const findActors = actors.finish()
  const findBlocks = blocks.finish()
  function surfacesIn(region: string, bounds: Bounds) {
    const floors = new Map<number, Surface>()
    findFloors(region, bounds, ({ order, surface, segment }) => {
      if (floors.has(order)) return
      const a = surface.points[segment],
        b = surface.points[segment + 1]
      const start = interpolate(a, b, bounds.left),
        end = interpolate(a, b, bounds.right)
      if (Math.min(start, end) <= bounds.bottom && Math.max(start, end) >= bounds.top)
        floors.set(order, surface)
    })
    return [...floors.keys()].sort((a, b) => a - b).map((i) => floors.get(i)!)
  }
  function entitiesIn(region: string, bounds: Bounds) {
    const hits: Actor[] = []
    findActors(region, bounds, (item) => hits.push(item))
    return hits.sort((a, b) => a.order - b.order).map((item) => item.entity)
  }
  function volumesIn(region: string, bounds: Bounds) {
    const hits: Block[] = []
    findBlocks(region, bounds, (item) => hits.push(item))
    return hits.sort((a, b) => a.order - b.order).map((item) => item.volume)
  }
  return {
    surfacesIn,
    entitiesIn,
    volumesIn,
    query(region: string, bounds: Bounds) {
      return {
        surfaces: surfacesIn(region, bounds),
        entities: entitiesIn(region, bounds),
        volumes: volumesIn(region, bounds),
      }
    },
  }
}
