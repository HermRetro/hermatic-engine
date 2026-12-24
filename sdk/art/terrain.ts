import { heightAt } from '../world/spatial.ts'
import type { Bounds, CompiledWorld, Region } from '../world/index.ts'
import type { Palette } from './palette.ts'
import { noise, Pixels } from './pixels.ts'
import { type ArtCache, TILE } from './cache.ts'

// A bright broken edge, a ragged fringe of roots and stone, then solid dark earth.
function turf(p: Pixels, c: Palette, seed: number, x: number, y: number, bottom: number) {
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

// Draw details after filling all columns, so neighboring columns don't erase them.
function accents(p: Pixels, c: Palette, seed: number, x: number, y: number) {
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
  if (x % 33 === 0 && grain < 0.4) {
    for (let i = -2; i <= 2; i++) {
      p.line(c.moss, x, y, x + i * 3, y - 10 + Math.abs(i) * 3)
      p.rect(c.grass, x + i * 3, y - 10 + Math.abs(i) * 3, 2, 2)
    }
  }
  if (grain > 0.968) {
    const h = Math.floor(4 + noise(x, seed + 2) * 7)
    p.line(c.leaf, x, y, x - 2, y - h)
    p.rect(c.moss, x, y - 4, 3, 2)
    p.rect(grain > 0.988 ? '#ff946d' : '#ffffbc', x - 3, y - h - 2, 3, 3)
    p.rect('#ffbf58', x - 2, y - h - 1)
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

export function terrain(
  p: Pixels,
  strips: ArtCache,
  map: CompiledWorld,
  region: Region,
  c: Palette,
  seed: number,
  cx: number,
  cy: number,
  high: boolean,
) {
  const size = TILE
  for (let top = Math.floor(cy / size) * size; top < cy + p.ctx.canvas.height; top += size) {
    strips.paint(p, 'land' + top, cx, top - cy, size, (strip, left, right) => {
      const bottom = top + size
      const surfaces = map.surfacesIn(region.id, {
        left: left - 15,
        right: right + 15,
        top: region.bounds.top,
        bottom: bottom + 15,
      })
      const b = new Pixels(strip.ctx, left, strip.originY + top)
      const tile = { left: left - 1, right: right + 1, top: top - 1, bottom: bottom + 1 }
      for (const volume of map.volumesIn(region.id, tile))
        if (volume.kind === 'solid') masonry(b, c, volume.bounds, tile)
      for (const surface of surfaces) {
        const { points, style } = surface
        const start = Math.max(Math.ceil(points[0][0]), left - 15)
        const end = Math.min(right + 15, Math.ceil(points.at(-1)![0]))
        for (let x = start; x < end; x++) {
          const y = Math.round(heightAt(surface, x))
          if (y > bottom + 15) continue
          if (style === 'deck') {
            b.rect('#46273b', x, y, 1, 9)
            b.rect(x % 8 ? '#b9654d' : '#874040', x, y, 1, 6)
            b.rect('#ffb86c', x, y, 1, 2)
            if (x % 8 === 2) b.rect('#5f3540', x, y + 3)
          } else if (style === 'stone') {
            b.rect(c.deep, x, y, 1, 12)
            b.rect(x % 13 ? c.stone : c.soil, x, y, 1, 9)
            b.rect('#dcb792', x, y, 1, 2)
          } else if (region.kind === 'interior') {
            b.rect(c.deep, x, y, 1, bottom - y)
            b.rect(x % 23 ? '#895044' : '#553645', x, y, 1, 10)
            b.rect('#e5955a', x, y, 1, 2)
          } else {
            turf(b, c, seed, x, y, bottom)
          }
        }
        if (high && region.kind === 'outdoor' && (!style || style === 'ground')) {
          for (let x = start; x < end; x++) accents(b, c, seed, x, Math.round(heightAt(surface, x)))
        }
      }
    })
  }
}
