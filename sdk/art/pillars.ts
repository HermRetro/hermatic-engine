import { heightAt } from '../world/spatial.ts'
import { spans } from '../world/traits.ts'
import type { Bounds, CompiledWorld, Region, Surface, Volume } from '../world/types.ts'
import { chain, ink, strut, trim, wood } from './buildings.ts'
import type { Palette } from './palette.ts'
import type { Pixels } from './pixels.ts'
import { ceilingOf, isEarth, isFloor, planOf } from './plans.ts'

/** One upright under a deck, a stone walk or a block, or a chain above a block. */
export interface Pillar {
  x: number
  /** Half the width of its shaft. */
  half: number
  top: number
  /** The ground, bed or floor it stands on. */
  bottom: number
  made: 'timber' | 'stone' | 'chain'
  /** Arms that reach out to the span on the left and right. */
  arms: [number, number]
}

/** A deck end braced against the bank beside it. */
interface Brace {
  x: number
  y: number
  side: 1 | -1
}

interface Supports {
  pillars: Pillar[]
  braces: Brace[]
}

// Chains longer than this reach for something no one can see.
const longest = 170

/** The underside of whatever is over a point: a deck, a block or the roof of a room. */
export function overhead(map: CompiledWorld, region: Region, x: number, from: number) {
  const { id, bounds, kind, backdrop } = region
  const view = { left: x, right: x, top: from - longest, bottom: from }
  let nearest: number | undefined
  const consider = (y: number) => {
    if (y <= from && y >= from - longest && !(nearest! >= y)) nearest = y
  }
  const plan = planOf(map, region)
  for (const surface of map.surfacesIn(id, view))
    if (spans(surface) && !(plan && isFloor(plan, surface)))
      consider(Math.round(heightAt(surface, x)) + (surface.style === 'deck' ? 9 : 12))
  for (const { kind, bounds } of map.volumesIn(id, view))
    if (kind === 'solid') consider(Math.round(bounds.bottom))
  if (plan) {
    const beam = ceilingOf(plan, x, from)
    if (beam !== undefined && beam <= from && !(nearest! >= beam)) nearest = beam
  } else if (kind === 'interior') {
    // The beams of a room or the vault of a cave, above its painted floor.
    consider(Math.round(bounds.bottom - 70) - (backdrop === 'cave' ? 150 : 136))
    if (nearest === undefined) consider(Math.round(bounds.top))
  }
  return nearest
}

const spacing = { deck: 62, stone: 74 }
const thickness = { deck: 8, stone: 10 }

// How far an arch or a brace can reach along a walk before a step takes the walk away from it.
function level(surface: Surface, x: number, side: number, reach: number) {
  const y = heightAt(surface, x)
  for (let dx = 1; dx < reach; dx++)
    if (Math.abs(heightAt(surface, x + side * dx) - y) > 6) return dx - 1
  return reach
}

/** Finds what holds up every deck, walk and block, a few columns at a time. */
export class Undercroft {
  private map: CompiledWorld
  private region: Region
  private held = new Map<Volume, boolean>()

  constructor(map: CompiledWorld, region: Region) {
    this.map = map
    this.region = region
  }

  private solids(bounds: Bounds) {
    return this.map.volumesIn(this.region.id, bounds).filter(({ kind }) => kind === 'solid')
  }

  /** The first thing to stand on below a point, down to the foot of an outdoor region. */
  floor(x: number, y: number, own?: Volume) {
    const { bounds, kind, id } = this.region
    const column = { left: x, right: x, top: y + 1, bottom: bounds.bottom }
    let floor = kind === 'interior' ? undefined : bounds.bottom
    const consider = (height: number) => {
      if (height > y && !(floor! <= height)) floor = height
    }
    for (const surface of this.map.surfacesIn(id, column)) consider(Math.round(heightAt(surface, x)))
    for (const solid of this.solids(column)) if (solid !== own) consider(Math.round(solid.bounds.top))
    return floor
  }

  /** Whether land or a block stands at a point, or rises past it. */
  banked(x: number, y: number) {
    return this.buried(x, y) || this.solids({ left: x, right: x, top: y, bottom: y }).length > 0
  }

  /** The supports with any part between two columns. */
  within(left: number, right: number, bottom: number): Supports {
    const { id, bounds } = this.region
    const found: Supports = { pillars: [], braces: [] }
    const view = { left: left - 40, right: right + 40, top: bounds.top, bottom }
    const plan = planOf(this.map, this.region)
    for (const surface of this.map.surfacesIn(id, view))
      if (spans(surface) && !(plan && isFloor(plan, surface))) this.span(surface, view, found)
    for (const volume of this.solids(view)) this.block(volume, view, found)
    return found
  }

  private span(surface: Surface, view: Bounds, found: Supports) {
    const style = surface.style as 'deck' | 'stone'
    const [start, end] = [surface.points[0], surface.points.at(-1)!]
    const [a, b] = [Math.ceil(start[0]), Math.ceil(end[0]) - 1]
    // Two walks that meet share the pillar under the first of them.
    const joined = this.map
      .surfacesIn(this.region.id, { left: a, right: a, top: start[1] - 1, bottom: start[1] + 1 })
      .some((other) => {
        const [x, y] = other.points.at(-1)!
        return spans(other) && x === start[0] && y === start[1]
      })
    const banks = [this.banked(a - 2, start[1] + 12), this.banked(b + 2, end[1] + 12)]
    const inset = style === 'deck' ? 6 : 7
    const count = b - a < 40 ? 0 : Math.max(1, Math.round((b - a) / spacing[style]))
    const step = count ? (b - a - 2 * inset) / count : 0
    const reach = count ? step / 2 : (b - a) / 2
    const place = (k: number) => (count ? a + inset + k * step : (a + b) / 2)
    const first = step ? Math.max(0, Math.ceil((view.left - a - inset) / step)) : 0
    const last = step ? Math.min(count, Math.floor((view.right - a - inset) / step)) : 0
    for (let k = first; k <= last; k++) {
      if (count && ((k === 0 && (banks[0] || joined)) || (k === count && banks[1]))) continue
      const x = Math.round(place(k))
      const top = Math.round(heightAt(surface, x)) + thickness[style]
      const bottom = this.floor(x, top - thickness[style] + 1)
      // A stone walk needs piers whether or not a bank carries its ends.
      if (bottom === undefined || bottom - top < 3) continue
      found.pillars.push({
        x,
        half: style === 'deck' ? 3 : 6,
        top,
        bottom,
        made: style === 'deck' ? 'timber' : 'stone',
        arms: [
          level(surface, x, -1, count && k === 0 && !banks[0] ? 0 : reach),
          level(surface, x, 1, count && k === count && !banks[1] ? 0 : reach),
        ],
      })
    }
    if (style !== 'deck') return
    if (banks[0] && b - a > 16)
      found.braces.push({ x: a, y: Math.round(heightAt(surface, a)) + 8, side: 1 })
    if (banks[1] && b - a > 16)
      found.braces.push({ x: b, y: Math.round(heightAt(surface, b)) + 8, side: -1 })
  }

  // A block is held when it grows out of the land, the edge of the region or another held block.
  private settled(volume: Volume) {
    const known = this.held.get(volume)
    if (known !== undefined) return known
    const seen = new Set([volume])
    let settled = false
    for (const { bounds } of seen) {
      const region = this.region.bounds
      const { left, right, top, bottom } = bounds
      settled =
        top <= region.top ||
        left <= region.left ||
        right >= region.right ||
        bottom >= region.bottom ||
        this.map.surfacesIn(this.region.id, { left, right, top: bottom - 2, bottom: bottom + 2 })
          .length > 0 ||
        [left + 1, (left + right) / 2, right - 1].some((x) => this.buried(x, bottom + 2))
      if (settled || seen.size > 64) break
      for (const other of this.solids({
        left: left - 1,
        right: right + 1,
        top: top - 1,
        bottom: bottom + 1,
      }))
        seen.add(other)
    }
    this.held.set(volume, settled)
    return settled
  }

  // Whether the land reaches up to a point.
  private buried(x: number, y: number) {
    const { bounds, id } = this.region
    return this.map
      .surfacesIn(id, { left: x, right: x, top: bounds.top, bottom: y })
      .some((surface) => isEarth(this.map, surface))
  }

  private block(volume: Volume, view: Bounds, found: Supports) {
    const { left, right, top, bottom } = volume.bounds
    const width = right - left
    const settled = this.settled(volume)
    if (settled && (width < 150 || top <= this.region.bounds.top)) return
    const inset = Math.min(8, width / 2)
    const count = width < 44 ? 0 : Math.max(1, Math.round(width / 90))
    const step = count ? (width - 2 * inset) / count : 0
    const from = step ? Math.max(0, Math.ceil((view.left - left - inset) / step)) : 0
    const to = step ? Math.min(count, Math.floor((view.right - left - inset) / step)) : 0
    for (let k = from; k <= to; k++) {
      if (settled && (k === 0 || k === count)) continue
      const x = Math.round(count ? left + inset + k * step : (left + right) / 2)
      const base = Math.round(bottom)
      const hook = overhead(this.map, this.region, x, Math.round(top) - 4)
      const floor = this.floor(x, base, volume)
      if (hook !== undefined && !(floor! - base < top - hook))
        found.pillars.push({
          x,
          half: 2,
          top: hook,
          bottom: Math.round(top),
          made: 'chain',
          arms: [0, 0],
        })
      else if (floor !== undefined && floor - base > 2)
        found.pillars.push({
          x,
          half: Math.min(6, Math.floor(width / 2) - 1),
          top: base,
          bottom: floor,
          made: 'stone',
          arms: [0, 0],
        })
    }
  }
}

function timber(p: Pixels, { x, top, bottom, arms }: Pillar) {
  const height = bottom - top
  // Knee braces spread the load of a tall post along its deck.
  if (height > 34)
    for (const [i, arm] of arms.entries()) {
      const side = i ? 1 : -1
      const run = Math.min(height > 120 ? 22 : 14, Math.floor(arm) - 3)
      strut(p, x + side * 3, top + run + 2, side, run)
    }
  p.rect(ink, x - 4, top, 9, height + 4)
  p.rect('#5b3a4d', x - 3, top, 7, height + 4)
  p.rect('#925456', x - 3, top, 3, height + 4)
  p.rect('#c17a63', x - 3, top, 1, height + 4)
  p.rect(ink, x - 7, top, 15, 4)
  p.rect('#925456', x - 6, top + 1, 13, 2)
  for (let y = top + 40; y < bottom - 12; y += 54) {
    p.rect(ink, x - 5, y, 11, 4)
    p.rect(trim, x - 4, y + 1, 9)
    p.rect(wood, x - 4, y + 2, 9)
  }
}

function masonry(p: Pixels, c: Palette, { x, half, top, bottom, arms }: Pillar) {
  // Half an arch springs from each side and closes over the gap.
  for (const [i, arm] of arms.entries()) {
    const side = i ? 1 : -1
    const run = Math.ceil(arm) - half
    if (run < 4 || bottom - top < 40) continue
    for (let j = 0; j <= run; j++) {
      const t = 1 - j / (run + 1)
      const h = 3 + Math.round(26 * (1 - Math.sqrt(1 - t * t)))
      p.rect(c.deep, x + side * (half + j), top, 1, h + 2)
      p.rect(c.soil, x + side * (half + j), top, 1, h)
      if (j % 6) p.rect(c.stone, x + side * (half + j), top + h - 2, 1, 2)
    }
  }
  p.rect(c.deep, x - half - 1, top, 2 * half + 3, bottom - top + 4)
  p.rect(c.soil, x - half, top, 2 * half + 1, bottom - top + 4)
  p.rect(c.stone, x - half, top, half, bottom - top + 4)
  p.rect('#ba886e', x - half, top, 1, bottom - top + 4)
  for (let y = top + 8, row = 0; y < bottom; y += 8, row++) {
    p.rect(c.deep, x - half, y, 2 * half + 1)
    p.rect(c.deep, x - half + (row % 2 ? 4 : Math.max(2, half + 1)), y + 1, 1, 7)
  }
  for (const [y, w] of [
    [top, half + 3],
    [bottom - 5, half + 3],
  ]) {
    if (bottom - top < 14 && y !== top) continue
    p.rect(c.deep, x - w, y, 2 * w + 1, 6)
    p.rect(c.stone, x - w + 1, y + 1, 2 * w - 1, 4)
    p.rect('#dcb792', x - w + 1, y + 1, 2 * w - 1)
  }
}

export function drawSupports(p: Pixels, c: Palette, { pillars, braces }: Supports) {
  // From the bank face to the underside of the boards.
  for (const { x, y, side } of braces) strut(p, x, y + 21, side, 22)
  for (const pillar of pillars) {
    if (pillar.made === 'timber') timber(p, pillar)
    else if (pillar.made === 'stone') masonry(p, c, pillar)
    else {
      const { x, top, bottom } = pillar
      chain(p, x, top, bottom, 2)
      p.rect(ink, x - 4, bottom - 3, 9, 4)
    }
  }
}
