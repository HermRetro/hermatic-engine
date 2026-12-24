import { heightAt } from '../world/spatial.ts'
import { indoors, poolsIn, spans } from '../world/traits.ts'
import type { Bounds, CompiledWorld, Region, Surface } from '../world/index.ts'
import type { Palette } from './palette.ts'
import { noise, Pixels } from './pixels.ts'
import { hex, mix, rgb } from './sky.ts'
import { climbsIn, drawClimb, showsIn, type Climb } from './flights.ts'
import { isFloor, planOf } from './plans.ts'
import { type ArtCache, TILE } from './cache.ts'
import { drawSupports, type Undercroft } from './pillars.ts'
import { groundFor } from './support.ts'

// A bright broken edge, a ragged fringe of roots and stone, then solid dark earth.
export function turf(p: Pixels, c: Palette, seed: number, x: number, y: number, bottom: number) {
  const grain = noise(x, seed)
  const clump = noise(Math.floor(x / 7), seed)
  const depth = Math.floor(4 + grain * 3 + clump * 4)
  const fringe = depth + 5 + Math.floor(noise(Math.floor(x / 5), seed + 10) * 9 + grain * 5)
  p.rect(c.deep, x, y, 1, bottom - y)
  p.rect(c.soil, x, y, 1, fringe)
  p.rect(c.stone, x, y, 1, depth + 1 + Math.round(grain * 4))
  p.rect(c.leaf, x, y, 1, depth)
  p.rect(c.moss, x, y, 1, depth - 3)
  p.rect(c.grass, x, y, 1, 2 + grain * 2)
  p.rect(c.sunlit, x, y - 1, 1, 1 + grain)
}

type Plants = (p: Pixels, c: Palette, seed: number, x: number, y: number) => void

const ferns: Plants = (p, c, seed, x, y) => {
  if (x % 33 === 0 && noise(x, seed) < 0.4)
    for (let i = -2; i <= 2; i++) {
      p.line(c.moss, x, y, x + i * 3, y - 10 + Math.abs(i) * 3)
      p.rect(c.grass, x + i * 3, y - 10 + Math.abs(i) * 3, 2, 2)
    }
}

// Ferns, and flowers that open well above the grass.
const meadow: Plants = (p, c, seed, x, y) => {
  const grain = noise(x, seed)
  ferns(p, c, seed, x, y)
  if (grain > 0.968) {
    const h = Math.floor(4 + noise(x, seed + 2) * 7)
    p.line(c.leaf, x, y, x - 2, y - h)
    p.rect(c.moss, x, y - 4, 3, 2)
    p.rect(grain > 0.988 ? '#ff946d' : '#ffffbc', x - 3, y - h - 2, 3, 3)
    p.rect('#ffbf58', x - 2, y - h - 1)
  }
}

// Dwarf pines under a cap of snow, and bare twigs that hold on to a few red berries.
const snowfield: Plants = (p, c, seed, x, y) => {
  const grain = noise(x, seed)
  if (x % 33 === 0 && grain < 0.5)
    for (let j = 0; j < 9; j++) {
      const half = Math.floor(j / 3) + (j % 3)
      p.rect(j % 3 ? c.leaf : c.sunlit, x - half, y - 9 + j, 2 * half + 1)
    }
  if (grain > 0.974) {
    const h = Math.floor(5 + noise(x, seed + 2) * 4)
    p.line('#5b4256', x, y, x - 2, y - h)
    p.line('#5b4256', x - 1, y - 3, x + 2, y - h + 1)
    if (grain > 0.985)
      for (const [dx, up] of [
        [-3, h],
        [2, h],
        [0, h - 3],
      ])
        p.rect('#c8404d', x + dx, y - up, 2, 2)
    else p.rect(c.sunlit, x - 3, y - h - 1, 3)
  }
}

// Fleshy rosettes and dry seed heads, far apart.
const desert: Plants = (p, c, seed, x, y) => {
  const grain = noise(x, seed)
  if (x % 33 === 0 && grain < 0.45) {
    for (let i = -3; i <= 3; i++) {
      const up = 7 - Math.abs(i)
      p.line(i < 0 ? c.moss : c.leaf, x, y, x + i * 2, y - up)
      p.rect(c.grass, x + i * 2, y - up)
    }
  }
  if (grain > 0.978) {
    const h = Math.floor(6 + noise(x, seed + 2) * 5)
    p.line('#a5683f', x, y, x + 2, y - h)
    p.rect('#d99a55', x + 1, y - h - 2, 2, 4)
    p.line('#a5683f', x, y - 1, x - 2, y - h + 3)
  }
}

const climates: Record<string, Plants> = { alpine: snowfield, desert }
const plantsOf = ({ theme = '' }: Region, flowers: boolean) =>
  Object.hasOwn(climates, theme) ? climates[theme] : flowers ? meadow : ferns

// Draw details after filling all columns, so neighboring columns don't erase them.
function accents(p: Pixels, c: Palette, seed: number, x: number, y: number, plants: Plants) {
  const grain = noise(x, seed)
  if (grain < 0.28) {
    p.rect(c.grass, x, y - 2, 1, -noise(x, seed + 11) * 4)
    p.rect(c.sunlit, x, y - 2)
  }
  const loose = noise(x, seed + 21)
  // Pebbles and crumbs thin out with depth.
  if (loose < 0.3)
    p.rect(loose < 0.1 ? c.stone : c.soil, x, y + 11 + loose * 60, 1 + grain * 3, 1 + grain)
  // A few roots hang into the dark.
  if (loose > 0.985) {
    const h = Math.floor(20 + 22 * grain)
    for (let i = 0; i < 5 + grain * 9; i++) {
      p.rect(c.soil, x + Math.round(Math.sin(i * 0.7 + grain * 9)), y + h + i, 1 + (i % 4 === 1 ? 1 : 0))
    }
  }
  plants(p, c, seed, x, y)
}

// The bed of a pool: pale silt over stone, with none of the turf of the bank.
function silt(p: Pixels, c: Palette, seed: number, x: number, y: number, bottom: number) {
  const grain = noise(x, seed)
  const depth = Math.floor(3 + grain * 2 + noise(Math.floor(x / 9), seed) * 4)
  p.rect(c.deep, x, y, 1, bottom - y)
  p.rect(c.soil, x, y, 1, depth + 6 + Math.floor(noise(Math.floor(x / 5), seed + 10) * 7))
  p.rect(c.stone, x, y, 1, depth)
  if (noise(x >> 1, seed + 12) < 0.7) p.rect('#ba886e', x, y, 1, 1 + grain)
}

// Bare rock with a worn edge, the floor of a cave.
function bedrock(p: Pixels, c: Palette, seed: number, x: number, y: number, bottom: number) {
  const grain = noise(x, seed)
  const depth = 9 + noise(x >> 2, seed) * 6 + noise(x >> 4, seed + 10) * 9 + grain * 3
  p.rect(c.deep, x, y, 1, bottom - y)
  p.rect(c.soil, x, y, 1, depth)
  p.rect(c.stone, x, y, 1, 2 + grain * 2 + noise(x >> 3, seed + 11) * 2)
  if (noise(x >> 2, seed + 12) < 0.4) p.rect('#ba886e', x, y)
}

// Stones caught in the rock under a cave, fainter with depth.
function boulder(p: Pixels, c: Palette, seed: number, x: number, y: number) {
  if (x % 13) return
  const grain = noise(x, seed + 41)
  const deep = noise(x, seed + 42)
  if (grain < 0.35) return
  const [at, half] = [y + 20 + deep * 58, 3 + grain * 6]
  const fade = (color: string) => hex(mix(rgb(color), rgb(c.deep), 0.45 + 0.5 * deep))
  p.oval(fade(c.soil), x, at, half, half * 0.5)
  p.rect(fade(c.stone), x - half * 0.6, at - half * 0.4, half)
}

// Pebbles, stones and weed that stops short of the surface.
function weed(p: Pixels, c: Palette, seed: number, x: number, y: number, depth: number) {
  const grain = noise(x, seed + 31)
  if (grain < 0.12) p.rect(c.stone, x, y - 1, 2 + grain * 20, 2)
  if (x % 41 === 0 && grain > 0.4) {
    p.oval(c.soil, x, y - 2, 6, 3)
    p.oval(c.stone, x - 1, y - 3, 4, 2)
  }
  if (x % 7 || noise(Math.floor(x / 35), seed + 32) < 0.45) return
  const tall = Math.min(depth - 6, 7 + grain * 13)
  for (let j = 0; j < tall; j++)
    p.rect(j % 5 < 3 ? c.leaf : c.moss, x + Math.round(Math.sin(j / 3 + x) * 1.4), y - j - 1, 2)
}

/** Where land ends in a drop: the height of its edge and the height the face runs down to. */
function drop(map: CompiledWorld, { id, bounds }: Region, surface: Surface, side: 1 | -1) {
  const [x, top] = side > 0 ? surface.points.at(-1)! : surface.points[0]
  if (side > 0 ? x >= bounds.right : x <= bounds.left) return
  const beside = x + side * 2
  const column = { left: beside, right: beside, top: bounds.top, bottom: bounds.bottom }
  let bottom = bounds.bottom
  for (const other of map.surfacesIn(id, column))
    if (!spans(other)) bottom = Math.min(bottom, Math.round(heightAt(other, beside)))
  return bottom - top > 16 ? { x: Math.ceil(x), top: Math.round(top), bottom } : undefined
}

// Broken rock down an open face, with mossy ledges that stand out from it.
function cliff(
  p: Pixels,
  c: Palette,
  seed: number,
  face: { x: number; top: number; bottom: number },
  side: 1 | -1,
  view: Bounds,
  sunk: (x: number, y: number) => number,
) {
  const { x, top, bottom } = face
  const strip = (color: string, from: number, width: number, y: number, height = 1) =>
    p.rect(color, side > 0 ? x + from : x - from - width, y, width, height)
  const from = Math.max(top + 12, view.top - 16)
  for (let y = from; y < Math.min(bottom, view.bottom + 16); y++) {
    const row = Math.floor((y - top) / 9)
    const joint = (y - top) % 9 === 0
    const out = Math.round(noise(row, seed + x) * 4 + noise(y >> 1, seed + x) * 1.4)
    const deep = 8 + Math.round(noise(row, seed + x + 1) * 10 + noise(y >> 2, seed + x + 2) * 7)
    strip(c.soil, -deep, deep + out, y)
    strip(joint ? c.deep : c.stone, out - 5, 5, y)
    if ((y - top) % 9 === 1) strip('#ba886e', out - 5, 5, y)
    if (joint) strip(c.deep, -Math.floor(deep / 2), deep / 2, y)
  }
  // Each ledge is a stone that stands out from the face, with a little turf on top.
  for (let k = 0; top + 24 + k * 37 < bottom - 14; k++) {
    const y = top + 24 + k * 37 + Math.floor(noise(k, seed + x + 3) * 16)
    if (y < view.top - 20 || y > view.bottom + 20) continue
    const out = 6 + Math.floor(noise(k, seed + x + 4) * 6)
    const deep = 9 + Math.floor(noise(k, seed + x + 5) * 5)
    for (let j = 0; j < deep; j++) {
      const w = Math.round(out * (1 - (j / deep) ** 1.6))
      strip(c.deep, -7, w + 8, y + j)
      strip(j < 3 ? c.stone : c.soil, -7, w + 7, y + j)
    }
    strip('#ba886e', -7, out + 6, y + 1)
    if (sunk(x + side * 2, y)) continue
    strip(c.leaf, -7, out + 7, y)
    for (let i = -7; i < out; i++) {
      const blade = noise(i, seed + k * 7 + x)
      strip(blade < 0.6 ? c.moss : c.grass, i, 1, y - 1 - (blade > 0.75 ? 1 : 0), 2)
    }
  }
}

// Coursed masonry, anchored to the block so its joints hold still as tiles scroll.
function masonry(p: Pixels, c: Palette, bounds: Bounds, view: Bounds) {
  const left = Math.max(Math.ceil(bounds.left), view.left)
  const right = Math.min(Math.ceil(bounds.right), view.right)
  const top = Math.max(Math.round(bounds.top), view.top)
  const bottom = Math.min(Math.round(bounds.bottom), view.bottom)
  if (left >= right || top >= bottom) return
  const origin = Math.round(bounds.top)
  p.rect(c.soil, left, top, right - left, bottom - top)
  for (let row = Math.floor((top - origin) / 9); origin + row * 9 < bottom; row++) {
    const y = origin + row * 9
    p.rect(c.deep, left, y + 8, right - left, 1)
    const first = Math.ceil(bounds.left) + (row % 2 ? 7 : 0)
    for (let x = first + Math.ceil((left - first) / 14) * 14; x < right; x += 14)
      p.rect(c.deep, x, y, 1, 8)
  }
  p.rect(c.stone, left, origin, right - left, 3)
  p.rect('#dcb792', left, origin, right - left, 1)
  p.rect(c.deep, left, Math.round(bounds.bottom) - 2, right - left, 2)
  p.rect(c.stone, Math.ceil(bounds.left), top, 1, bottom - top)
  p.rect(c.deep, Math.ceil(bounds.right) - 1, top, 1, bottom - top)
}

// How far a thin span drops beside a column where it is cut into steps, and 0 along a slope.
function steps(surface: Surface) {
  const { points } = surface
  const stepped =
    spans(surface) &&
    points.some(([x, y], i) => i > 0 && Math.abs(y - points[i - 1][1]) > 2 * (x - points[i - 1][0]))
  if (!stepped) return () => 0
  return (x: number) => {
    const y = heightAt(surface, x)
    let low = y
    for (let dx = -10; dx <= 10; dx++) low = Math.max(low, heightAt(surface, x + dx))
    return Math.round(low - y)
  }
}

export function terrain(
  p: Pixels,
  strips: ArtCache,
  map: CompiledWorld,
  region: Region,
  undercroft: Undercroft,
  c: Palette,
  seed: number,
  cx: number,
  cy: number,
  high: boolean,
  flowers: boolean,
) {
  const size = TILE
  const plants = plantsOf(region, flowers)
  // A building draws the floors of its own storeys.
  const plan = planOf(map, region)
  // Those of a room stand before whatever hangs on its walls, so they come later.
  const climbs = region.kind === 'outdoor' ? climbsIn(map, region.id) : []
  // Solid steps go on down where the land falls away from their foot.
  const landUnder = ({ foot }: Climb) => {
    const land = groundFor(map, foot)
    const level = Math.round(foot.y)
    return (x: number, y: number) =>
      land(x) ?? (undercroft.banked(x, y + 1) ? level : (undercroft.floor(x, y - 1) ?? level))
  }
  for (let top = Math.floor(cy / size) * size; top < cy + p.ctx.canvas.height; top += size) {
    strips.paint(p, ['land', c.grass, top].join('/'), cx, top - cy, size, (strip, left, right) => {
      const bottom = top + size
      const cave = indoors(region) === 'cave'
      const surfaces = map
        .surfacesIn(region.id, {
          left: left - 40,
          right: right + 40,
          top: region.bounds.top,
          bottom: bottom + 15,
        })
        .filter((surface) => !(plan && isFloor(plan, surface)))
      const b = new Pixels(strip.ctx, left, strip.originY + top)
      drawSupports(b, c, undercroft.within(left, right, bottom))
      const tile = { left: left - 1, right: right + 1, top: top - 1, bottom: bottom + 1 }
      // How far under water a point lies, or 0 in the air.
      const pools = poolsIn(map, region.id, { ...tile, left: left - 16, right: right + 16 })
      const sunk = (x: number, y: number) => {
        for (const { bounds } of pools)
          if (x >= bounds.left && x < bounds.right && y > bounds.top + 2 && y <= bounds.bottom + 1)
            return y - bounds.top
        return 0
      }
      for (const volume of map.volumesIn(region.id, tile))
        if (volume.kind === 'solid') masonry(b, c, volume.bounds, tile)
      for (const surface of surfaces) {
        const { points, style } = surface
        const start = Math.max(Math.ceil(points[0][0]), left - 15)
        const end = Math.min(right + 15, Math.ceil(points.at(-1)![0]))
        const rise = steps(surface)
        for (let x = start; x < end; x++) {
          const y = Math.round(heightAt(surface, x))
          if (y > bottom + 15) continue
          // Under a flight a string runs from tread to tread, so no step hangs by itself.
          if (rise(x) > 0) b.rect(style === 'deck' ? '#452639' : c.deep, x, y + 6, 1, rise(x) + 6)
          if (style === 'deck') {
            b.rect('#452639', x, y, 1, 9)
            b.rect(x % 8 ? '#b9654d' : '#874040', x, y, 1, 6)
            b.rect('#ffbc6c', x, y, 1, 2)
            if (x % 8 === 2) b.rect('#5f3540', x, y + 3)
          } else if (style === 'stone') {
            b.rect(c.deep, x, y, 1, 12)
            b.rect(x % 13 ? c.stone : c.soil, x, y, 1, 9)
            b.rect('#dcb792', x, y, 1, 2)
          } else if (region.kind === 'interior') {
            if (cave) bedrock(b, c, seed, x, y, bottom)
            else {
              b.rect(c.deep, x, y, 1, bottom - y)
              b.rect(x % 23 ? '#895044' : '#543548', x, y, 1, 10)
              b.rect('#e5955a', x, y, 1, 2)
            }
          } else if (sunk(x, y)) silt(b, c, seed, x, y, bottom)
          else turf(b, c, seed, x, y, bottom)
        }
        if (region.kind === 'outdoor' && !spans(surface))
          for (const side of [-1, 1] as const) {
            const edge = side > 0 ? points.at(-1)![0] : points[0][0]
            const face =
              edge > left - 40 && edge < right + 40 ? drop(map, region, surface, side) : undefined
            if (face) cliff(b, c, seed, face, side, tile, sunk)
          }
        if (cave && !style)
          for (let x = start; x < end; x++) boulder(b, c, seed, x, Math.round(heightAt(surface, x)))
        if (high && region.kind === 'outdoor' && !spans(surface)) {
          for (let x = start; x < end; x++) {
            const y = Math.round(heightAt(surface, x))
            const depth = sunk(x, y)
            if (depth) weed(b, c, seed, x, y, depth)
            else accents(b, c, seed, x, y, plants)
          }
        }
      }
      for (const climb of climbs) if (showsIn(climb, tile)) drawClimb(b, c, climb, landUnder(climb))
    })
  }
}
