import { heightAt } from '../world/spatial.ts'
import type { CompiledWorld, Region } from '../world/index.ts'
import type { Palette } from './palette.ts'
import { noise, Pixels } from './pixels.ts'
import { type ArtCache, TILE } from './cache.ts'

function turf(p: Pixels, c: Palette, seed: number, x: number, y: number, bottom: number) {
  const grain = noise(x, seed)
  const clump = Math.floor(x / 7)
  const depth = Math.floor(4 + grain * 3 + noise(clump, seed) * 4)
  p.rect(c.deep, x, y, 1, bottom - y)
  p.rect(c.soil, x, y, 1, depth + 8 + Math.floor(noise(clump, seed + 10) * 10))
  p.rect(c.stone, x, y, 1, depth + 2 + Math.round(grain * 3))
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
  if (x % 9 === 0) {
    const h = Math.floor(12 + 18 * grain)
    p.rect(c.soil, x, y + h, 8, 7)
    p.rect(c.stone, x + 2, y + h, 6, 2)
    p.rect(c.soil, x + 2, y + h + 7, 5, 2)
  }
  if (x % 17 === 0) {
    const h = Math.floor(30 + 44 * grain)
    p.rect('#18173169', x, y + h, 14, 7)
    p.rect('#18173169', x + 3, y + h + 7, 9, 3)
    p.rect('#694b6049', x + 3, y + h, 9)
    p.rect('#694b6049', x + 6, y + h - 4, 4)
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
