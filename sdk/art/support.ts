import type { AuthoredData } from '../authoring/build.ts'
import { heightAt } from '../world/spatial.ts'
import type { CompiledWorld, PlacedEntity, Surface } from '../world/types.ts'
import type { Ground } from './footing.ts'
import type { Sprite } from './pixels.ts'

type Bearing = [number, number]

// Match terrain.ts. An integral right endpoint belongs to the next surface.
// A subpixel strip can connect two painted columns without owning any itself.
function painted(surface: Surface) {
  return Math.ceil(surface.points[0][0]) < Math.ceil(surface.points.at(-1)![0])
}

function endpoint(surface: Surface, first: boolean) {
  const [x, y] = first ? surface.points[0] : surface.points.at(-1)!
  return x + ',' + y + ',' + surface.region
}

// Build at most one index per direction, lazily on the first seam crossing.
// Strictly increasing x rules out cycles. Compress chains of subpixel strips
// once so a busy edge can't make every nearby prop traverse the same chain.
function continuations(map: CompiledWorld, forward: boolean) {
  const byEndpoint = new Map<string, Surface>()
  const next = new Map<Surface, Surface>()
  for (const surface of map.surfaces.values()) {
    const key = endpoint(surface, forward)
    if (!byEndpoint.has(key)) byEndpoint.set(key, surface)
  }
  for (const surface of map.surfaces.values()) {
    const neighbor = byEndpoint.get(endpoint(surface, !forward))
    if (neighbor) next.set(surface, neighbor)
  }
  for (const [surface, neighbor] of next) {
    if (painted(neighbor)) continue
    const path = [surface]
    let target: Surface | undefined = neighbor
    while (target && !painted(target)) {
      path.push(target)
      target = next.get(target)
    }
    for (const edge of path) {
      if (target) next.set(edge, target)
      else next.delete(edge)
    }
  }
  return next
}

interface SupportIndex {
  samplers: Map<Surface, Ground>
  left?: Map<Surface, Surface>
  right?: Map<Surface, Surface>
}
const indices = new WeakMap<CompiledWorld, SupportIndex>()

/** Sample raster columns on the anchor surface and its exact endpoint joins.
 * At a fork the first matching continuation in authored order wins. */
export function groundFor(map: CompiledWorld, entity: PlacedEntity): Ground {
  const origin = map.surfaces.get(entity.surface)!
  const index: SupportIndex = indices.get(map) ?? { samplers: new Map() }
  const cached = index.samplers.get(origin)
  if (cached) return cached
  indices.set(map, index)
  function sample(column: number) {
    const x = Math.round(column)
    if (!Number.isFinite(x)) return
    let surface: Surface | undefined = origin
    while (surface && x < surface.points[0][0]) {
      index.left ??= continuations(map, false)
      surface = index.left.get(surface)
    }
    while (surface && x >= surface.points.at(-1)![0]) {
      index.right ??= continuations(map, true)
      surface = index.right.get(surface)
    }
    return surface && Math.round(heightAt(surface, x))
  }
  index.samplers.set(origin, sample)
  return sample
}

/** Inclusive base offsets relative to the anchor, excluding eaves, foliage and pennants. */
export function footprint(kind: string, interior: boolean): Bearing | undefined {
  switch (kind) {
    case 'house':
    case 'door':
      return interior ? [-13, 12] : [-34, 34]
    case 'tower':
    case 'beacon':
      return [-27, 26]
    case 'portal':
      return [-19, 19]
    case 'tree':
      return [-6, 5]
    case 'flag':
    case 'checkpoint':
    case 'flower':
      return [0, 1]
    case 'lamp':
      return [-1, 1]
    case 'sign':
      return [-2, 2]
    case 'rock':
      return [-10, 10]
    case 'chest':
      return [-12, 12]
    case 'bridge':
      return [-40, 43]
    case 'windmill':
      return [-16, 15]
    case 'well':
    case 'statue':
      return [-14, 14]
    case 'ruin':
      return [-30, 36]
    case 'tent':
      return [-25, 26]
    case 'cactus':
      return [-4, 4]
    case 'mushroom':
      return [-5, 6]
    case 'campfire':
      return [-11, 11]
    case 'fence':
      return [-25, 24]
    case 'barrel':
      return [-8, 8]
  }
}

const ungrounded = new Set(['pickup', 'crystal', 'spawn', 'habitat', 'npc', 'wildlife', 'boat'])

function spriteOf(entity: PlacedEntity) {
  return (entity.data?.hermatic as AuthoredData | undefined)?.sprite
}

/** Load-bearing runs. Supply one sprite frame when painting, or omit it to inspect all frames. */
export function bearings(entity: PlacedEntity, interior: boolean, rows?: Sprite): Bearing[] {
  if (ungrounded.has(entity.kind)) return []
  const frames = rows ? [rows] : spriteOf(entity)?.frames
  if (!frames) {
    if (entity.kind === 'bridge')
      return [
        [-40, -37],
        [40, 43],
      ]
    const base = footprint(entity.kind, interior)
    return base ? [base] : []
  }
  return spriteBearings(entity, frames)
}

// The union keeps a single sill even when the two feet alternate frames.
export function spriteBearings(entity: PlacedEntity, frames: readonly Sprite[]): Bearing[] {
  if (ungrounded.has(entity.kind)) return []
  const width = frames[0][0].length
  const center = Math.floor(width / 2)
  const runs: Bearing[] = []
  for (let i = 0; i < width; i++) {
    const source = entity.dir === -1 ? width - i - 1 : i
    if (!frames.some((frame) => frame.at(-1)![source] !== '.')) continue
    const x = i - center
    const last = runs.at(-1)
    if (last && last[1] === x - 1) last[1] = x
    else runs.push([x, x])
  }
  return runs
}

/** Pixel counts at the authored position. No mutation of the world or simulation. */
export function inspectSupport(map: CompiledWorld, entity: PlacedEntity) {
  if (ungrounded.has(entity.kind)) return
  const runs = bearings(entity, map.regions.get(entity.region)!.kind === 'interior')
  let padding = 0
  for (const frame of spriteOf(entity)?.frames ?? []) {
    let i = frame.length - 1
    while (i >= 0 && /^\.+$/.test(frame[i])) i--
    if (i >= 0) padding = Math.max(padding, frame.length - 1 - i)
  }
  if (!runs.length && !padding) return
  const ground = groundFor(map, entity)
  const x = Math.round(entity.x)
  const y = Math.round(entity.y)
  // A built-in bridge follows the path at each column, without a level sill.
  const followsPath = entity.kind === 'bridge' && !spriteOf(entity)
  let unsupported = 0
  let cut = 0
  let fill = 0
  for (const [from, to] of runs)
    for (let dx = from; dx <= to; dx++) {
      const at = ground(x + dx)
      if (at === undefined) unsupported++
      else if (!followsPath) {
        cut = Math.max(cut, y - at)
        fill = Math.max(fill, at - y)
      }
    }
  return { unsupported, cut, fill, padding }
}
