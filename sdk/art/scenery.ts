import type { Palette } from './palette.ts'
import { noise, Pixels } from './pixels.ts'
import { nightfall, pane, sky, type Body, type SkyFrame } from './sky.ts'
import { crystal, lamplight, type Light } from './light.ts'

import { type ArtCache, TILE } from './cache.ts'

interface Range {
  span: number
  /** Lowest summit and the extra height of the tallest one. */
  height: [number, number]
  /** Share of a summit left bare below its snow. */
  snowline: number
}
const ranges = {
  far: { span: 115, height: [51, 46], snowline: 0.81 },
  near: { span: 172, height: [32, 35], snowline: 2 },
  summit: { span: 150, height: [78, 58], snowline: 0.52 },
  spur: { span: 190, height: [44, 40], snowline: 0.78 },
} satisfies Record<string, Range>

function mountains(
  p: Pixels,
  c: Palette,
  left: number,
  right: number,
  seed: number,
  h: number,
  far: boolean,
  { span, height: [low, extra], snowline }: Range = far ? ranges.far : ranges.near,
) {
  const base = h - 1
  for (let i = Math.floor(left / span) - 1; i <= Math.ceil(right / span) + 1; i++) {
    const peak = i * span + Math.floor((noise(i, seed) * span) / 2)
    const half = Math.floor(span * (0.7 + noise(i, seed + 3) * 0.3))
    const height = Math.floor(low + noise(i, seed + 4) * extra)
    // Start a tree's width early, so one on a tile's edge keeps both sides.
    for (let x = Math.max(peak - half, left - 3); x < Math.min(peak + half, right + 3); x++) {
      const dx = x - peak
      const roughness = noise(Math.floor(x / 5), seed) * 4 + noise(x, seed + 6) * 2
      const rise = Math.round(height * (1 - Math.abs(dx) / half) + roughness + 3 * Math.sin(dx / 6))
      if (rise <= 0) continue
      const y = base - rise
      p.rect(far ? c.far : c.shadow, x, y, 1, rise + 1)
      if (dx < 0) {
        const face = Math.round(-dx * 2 + Math.sin(x * 0.4) * 6)
        if (face > 0) p.rect(far ? c.haze + '51' : c.ridge, x, y, 1, Math.min(rise, face))
      }
      // Trees along a wooded ridge break its edge against the sky.
      if (snowline > 1 && noise(x, seed + 9) < 0.3) {
        const tree = 4 + Math.floor(noise(x, seed + 8) * 7)
        for (let j = 0; j < tree; j += 2) {
          const w = Math.floor((j + 1) / 4)
          p.rect(c.shadow, x - w, y - tree + j + 1, 2 * w + 1, 2)
        }
      }
      const cap = Math.round(rise - height * snowline + 6 * Math.sin(dx / 5))
      if (cap > 0) p.rect(c.haze, x, y, 1, dx < 0 ? cap : Math.ceil(cap / 3))
    }
  }
}

function headlands(
  p: Pixels,
  c: Palette,
  left: number,
  right: number,
  seed: number,
  h: number,
  forest: boolean,
) {
  for (let x = left - 8; x < right + 8; x++) {
    const rise = Math.round(
      16 + Math.sin((x + (seed % 200)) / 54) * 18 + Math.sin(x / 23) * 7 + noise(x, seed) * 2,
    )
    if (rise <= 0 && !forest) continue
    const y = h - rise - (forest ? 26 : 0)
    p.rect(c.shore, x, y, 1, h - y)
    if (x % 5 === 0) {
      const tree = Math.floor(noise(x, seed + 3) * (forest ? 53 : 21))
      for (let j = 0; j < tree; j += 2) {
        const w = Math.floor((j + 2) / 8)
        p.rect(c.shore, x - w, y - tree + j, 2 * w + 1, 3)
      }
    }
  }
}

// Low wooded islands resting on the horizon.
function islands(p: Pixels, c: Palette, left: number, right: number, seed: number, h: number) {
  const span = 230
  for (let i = Math.floor(left / span) - 1; i <= Math.ceil(right / span) + 1; i++) {
    if (noise(i, seed + 7) < 0.2) continue
    const middle = i * span + Math.floor(noise(i, seed) * span * 0.6)
    const half = Math.floor(26 + noise(i, seed + 1) * 64)
    const height = 7 + noise(i, seed + 2) * 20
    for (let x = Math.max(middle - half, left); x < Math.min(middle + half, right); x++) {
      const dx = (x - middle) / half
      const rise = Math.round(height * (1 - dx * dx) ** 0.7 + noise(Math.floor(x / 3), seed + 4) * 3)
      if (rise <= 0) continue
      p.rect(c.far, x, h - rise, 1, rise)
      if (dx < -0.15) p.rect(c.haze + '51', x, h - rise, 1, Math.min(rise, Math.ceil(-dx * 7)))
    }
  }
}

// Weathered sea stacks stand in the near water with surf at their feet.
function stacks(p: Pixels, c: Palette, left: number, right: number, seed: number, h: number) {
  const span = 205
  const base = h - 4
  for (let i = Math.floor(left / span) - 1; i <= Math.ceil(right / span) + 1; i++) {
    if (noise(i, seed + 5) < 0.3) continue
    const middle = i * span + Math.floor(noise(i, seed) * 130)
    const half = Math.floor(9 + noise(i, seed + 1) * 17)
    const height = 22 + noise(i, seed + 2) * 50
    for (let x = Math.max(middle - half, left); x <= Math.min(middle + half, right - 1); x++) {
      const dx = (x - middle) / half
      const rise = Math.round(
        height * (1 - Math.abs(dx) ** 2.4) + noise(Math.floor(x / 3), seed + 3) * 6,
      )
      if (rise <= 0) continue
      const y = base - rise
      p.rect(c.shore, x, y, 1, rise)
      if (dx < -0.25) p.rect(c.shadow, x, y + 2, 1, Math.round(rise * 0.55))
      p.rect(c.moss, x, y, 1, 2)
      for (let j = 9 + Math.floor(noise(x >> 2, seed) * 5); j < rise - 3; j += 11)
        p.rect(c.leaf, x, y + j)
    }
    p.rect(c.foam, middle - half - 4, base - 1, 2 * half + 9, 2)
    p.rect(c.foam, middle - half + 1, base + 2, half, 1)
  }
}

interface Stand {
  color: string
  /** Distance between trunks and the tallest crown, in pixels. */
  spacing: number
  tall: number
  /** Ground line measured from the top of the strip. */
  floor: number
  rim?: string
}

// A wooded slope of tiered conifers. The ground below fills the rest of the strip.
function conifers(p: Pixels, left: number, right: number, seed: number, stand: Stand) {
  const { color, spacing, tall, floor, rim } = stand
  const ground = (x: number) => floor - Math.round(7 * Math.sin((x + (seed % 97)) / 61))
  for (let x = left; x < right; x++) p.rect(color, x, ground(x), 1, p.ctx.canvas.height)
  const reach = Math.ceil(tall / 4 / spacing) + 1
  for (let i = Math.floor(left / spacing) - reach; i <= Math.ceil(right / spacing) + reach; i++) {
    const x = i * spacing + Math.floor(noise(i, seed) * spacing * 0.7)
    const height = Math.floor(tall * (0.5 + 0.5 * noise(i, seed + 1)))
    const top = ground(x) - height
    p.rect(color, x, top - 3, 1, 3)
    for (let j = 0; j < height; j += 2) {
      const w = Math.floor(((j % 12) + 4 + j / 5) / 2)
      p.rect(color, x - w, top + j, 2 * w + 1, 2)
      if (rim && j % 12 < 4) p.rect(rim, x - w, top + j, Math.ceil(w / 2), 1)
    }
  }
}

// Stepped buttes with banded strata above a talus skirt.
function mesas(p: Pixels, c: Palette, left: number, right: number, seed: number, h: number) {
  const span = 190
  for (let i = Math.floor(left / span) - 1; i <= Math.ceil(right / span) + 1; i++) {
    const middle = i * span + Math.floor(noise(i, seed) * 90)
    const half = Math.floor(30 + noise(i, seed + 1) * 44)
    const height = Math.floor(40 + noise(i, seed + 2) * 50)
    const cap = Math.floor(half * (0.35 + noise(i, seed + 3) * 0.3))
    const lean = Math.floor((noise(i, seed + 4) - 0.5) * (half - cap))
    for (let x = Math.max(middle - half - 26, left); x < Math.min(middle + half + 26, right); x++) {
      const edge = Math.abs(x - middle) - half
      const top = Math.abs(x - middle - lean) - cap
      const wall = top <= 0 ? height : Math.round(height * 0.58)
      const rise =
        edge <= 0 ? wall - Math.floor(noise(x >> 3, seed + 5) * 3) : Math.round(18 - edge * 0.7)
      if (rise <= 0) continue
      const y = h - rise
      p.rect(c.far, x, y, 1, rise)
      if (edge > 0) continue
      for (let j = 7; j < rise - 14; j += 9)
        p.rect(c.ridge, x, y + j + Math.floor(noise(j, seed) * 2), 1, 2)
      // Sunlit west walls and shaded east walls on both tiers.
      if (edge > -6 || (top <= 0 && top > -5)) {
        const lit = x < middle + (edge > -6 ? 0 : lean)
        p.rect(lit ? c.haze + '51' : c.ridge, x, y, 1, rise - 14)
      }
    }
  }
}

// Wind-shaped dunes. The lee side of each crest falls into shade.
function dunes(
  p: Pixels,
  c: Palette,
  left: number,
  right: number,
  seed: number,
  floor: number,
  near: boolean,
) {
  const swell = near ? 16 : 11
  const length = near ? 83 : 57
  const crest = (x: number) =>
    floor -
    swell * Math.sin((x + (seed % 311)) / length) -
    (swell / 2) * Math.sin(x / (length * 0.37) + 2)
  for (let x = left; x < right; x++) {
    const y = Math.round(crest(x))
    // Positive where the sand drops away to the east.
    const fall = crest(x + 2) - crest(x - 2)
    p.rect(near ? c.shore : c.ridge, x, y, 1, p.ctx.canvas.height)
    if (fall <= 0) p.rect(near ? c.shadow : c.haze, x, y)
    else if (!near) p.rect(c.shadow, x, y, 1, Math.min(14, Math.round(fall * 9)))
    if (near && x % 37 === 0 && noise(x, seed) < 0.5) {
      // Dry scrub on the nearest crest.
      for (let j = -2; j <= 2; j++) p.line(c.shore, x, y, x + j * 2, y - 6 + Math.abs(j))
    }
  }
}

export type Backdrop = 'lake' | 'ocean' | 'woods' | 'peaks' | 'dunes'
export const backdrops = [
  'lake',
  'ocean',
  'woods',
  'peaks',
  'dunes',
] as const satisfies readonly Backdrop[]

/** Open water moves the horizon with the tide. A brook only fills gaps at the foot of the region. */
export const waters: Record<Backdrop, 'open' | 'brook' | 'none'> = {
  lake: 'open',
  ocean: 'open',
  woods: 'brook',
  peaks: 'none',
  dunes: 'none',
}

type Layer = 'far' | 'near' | 'shore'
const layerNames: readonly Layer[] = ['far', 'near', 'shore']

/** The palette of one layer of distant land and the name of its step of night. */
interface Shade {
  c: Palette
  tone: string
}

/** Distant land in the light of the hour. */
export class Horizon {
  private steps = new Map<number, Palette>()

  // Cached strips are drawn again for each step into the night. The layers take
  // their steps in turn, so no frame repaints more than one of them.
  shades(c: Palette, night: number): Record<Layer, Shade> {
    const shades = layerNames.map((name, i) => {
      const step = Math.min(1, Math.floor(night * 8 + (night > 0 ? i / 3 : 0)) / 8)
      if (!step) return [name, { c, tone: '' }]
      if (!this.steps.has(step)) this.steps.set(step, nightfall(c, step))
      return [name, { c: this.steps.get(step)!, tone: '@' + step }]
    })
    return Object.fromEntries(shades)
  }

  clear() {
    this.steps.clear()
  }
}

export interface Vista extends SkyFrame {
  strips: ArtCache
  /** The palette in the light of the hour, for the water and haze drawn each frame. */
  tint: Palette
  shades: Record<Layer, Shade>
}

const H = 145

// One parallax layer of cached strips, `top` pixels from the top of the frame.
function land(
  { p, strips, cx, shades }: Vista,
  layer: Layer,
  speed: number,
  top: number,
  paint: (p: Pixels, c: Palette, left: number, right: number) => void,
) {
  const { c, tone } = shades[layer]
  strips.paint(p, layer + tone, Math.round(cx * speed), top, H, (b, left, right) =>
    paint(b, c, left, right),
  )
}

// Open water from the horizon down, with the light of the sun or moon broken across it.
function water({ p, tint: c, seed, horizon, time, high }: Vista, body: Body, depth: number) {
  const { ctx } = p
  const { width, height } = ctx.canvas
  const gradient = ctx.createLinearGradient(0, horizon, 0, height)
  gradient.addColorStop(0, c.sea)
  gradient.addColorStop(1, c.leaf)
  ctx.fillStyle = gradient
  ctx.fillRect(0, horizon, width, height - horizon)
  p.rect(c.foam, 0, horizon, width, 2)
  for (let i = 0; i < (high ? 60 : 18); i++) {
    const x = noise(i, seed + 18) * width + Math.sin(time * 2 + i) * 4
    p.rect(c.foam + '70', x, horizon + noise(i, seed + 12) * depth, 2 + noise(i, seed) * 15)
  }
  if (body.light <= 0) return
  const { x, radius, moon } = body
  const glints = moon
    ? ['#fff8da', '#8ab1cf', '#95748a', '#998bb2']
    : ['#ffdb91', '#ffb981', '#ffdb91', '#c98f86']
  ctx.globalAlpha = body.light * 0.85
  for (let i = 0; i < (high ? 72 : 24); i++) {
    const near = noise(i + 13, seed)
    const y = 3 + near * depth
    const spread = (noise(i + 57, seed) - 0.5) * radius * (1.9 - near * 0.7)
    const w = 3 + noise(i + 50, seed) * radius * 0.4
    p.rect(glints[i % 4], x + spread - w / 2 + 3 * Math.sin(y * 0.43 + time * 2), horizon + y, w)
  }
  ctx.globalAlpha = 1
}

// Valley mist that thickens toward the ground of the layer in front of it.
function mist({ p, tint: c, horizon }: Vista, rise: number, depth: number) {
  const { width } = p.ctx.canvas
  const gradient = p.ctx.createLinearGradient(0, horizon - rise, 0, horizon + depth)
  gradient.addColorStop(0, c.haze + '00')
  gradient.addColorStop(1, c.haze + 'b0')
  p.ctx.fillStyle = gradient
  p.ctx.fillRect(0, horizon - rise, width, rise + depth)
}

// Land under the nearest layer, darkening into any chasm the terrain leaves open.
function earth({ p, shades, horizon }: Vista) {
  const { c } = shades.shore
  const { width, height } = p.ctx.canvas
  const gradient = p.ctx.createLinearGradient(0, horizon, 0, height)
  gradient.addColorStop(0.5, c.shore)
  gradient.addColorStop(1, c.deep)
  p.ctx.fillStyle = gradient
  p.ctx.fillRect(0, horizon, width, height - horizon)
}

const layers: Record<Backdrop, (v: Vista, body: Body, forest: boolean) => void> = {
  lake(v, body, forest) {
    const { seed, horizon } = v
    land(v, 'far', 0.14, horizon - H, (b, c, l, r) => mountains(b, c, l, r, seed, H, true))
    land(v, 'near', 0.28, horizon - H, (b, c, l, r) => mountains(b, c, l, r, seed + 15, H, false))
    water(v, body, 60)
    land(v, 'shore', 0.46, horizon - H + 14, (b, c, l, r) => headlands(b, c, l, r, seed, H, forest))
  },
  ocean(v, body) {
    const { seed, horizon } = v
    land(v, 'far', 0.1, horizon - H, (b, c, l, r) => islands(b, c, l, r, seed, H))
    water(v, body, 96)
    land(v, 'shore', 0.4, horizon - H + 44, (b, c, l, r) => stacks(b, c, l, r, seed, H))
  },
  woods(v) {
    const { seed, horizon } = v
    earth(v)
    land(v, 'far', 0.12, horizon - 70, (b, c, l, r) =>
      conifers(b, l, r, seed, { color: c.far, spacing: 11, tall: 26, floor: 40 }),
    )
    mist(v, 34, 18)
    land(v, 'near', 0.26, horizon - 62, (b, c, l, r) =>
      conifers(b, l, r, seed + 15, { color: c.shadow, spacing: 19, tall: 52, floor: 58, rim: c.ridge }),
    )
    land(v, 'shore', 0.46, horizon - 46, (b, c, l, r) =>
      conifers(b, l, r, seed + 31, { color: c.shore, spacing: 31, tall: 92, floor: 96 }),
    )
  },
  peaks(v) {
    const { seed, horizon } = v
    earth(v)
    land(v, 'far', 0.1, horizon - H + 12, (b, c, l, r) =>
      mountains(b, c, l, r, seed, H, true, ranges.summit),
    )
    land(v, 'near', 0.24, horizon - H + 30, (b, c, l, r) =>
      mountains(b, c, l, r, seed + 15, H, false, ranges.spur),
    )
    mist(v, 26, 46)
    land(v, 'shore', 0.46, horizon - 24, (b, c, l, r) =>
      conifers(b, l, r, seed + 31, { color: c.shore, spacing: 23, tall: 44, floor: 58 }),
    )
  },
  dunes(v) {
    const { seed, horizon } = v
    earth(v)
    land(v, 'far', 0.12, horizon - H + 8, (b, c, l, r) => mesas(b, c, l, r, seed, H))
    land(v, 'near', 0.26, horizon - 30, (b, c, l, r) => dunes(b, c, l, r, seed + 15, 30, false))
    land(v, 'shore', 0.46, horizon + 10, (b, c, l, r) => dunes(b, c, l, r, seed + 31, 34, true))
  },
}

export function vista(v: Vista, backdrop: Backdrop, forest: boolean) {
  const { p, seed, cx, time, high } = v
  const { width } = p.ctx.canvas
  layers[backdrop](v, sky(v), forest)
  if (high && v.air.night === 0) {
    const { shore } = v.shades.shore.c
    for (let i = 0; i < 5; i++) {
      const x =
        ((((time * 12 + i * 13 + seed * 7 - cx * 0.17) % (width + 25)) + width + 25) % (width + 25)) - 10
      const y = 23 + Math.sin(i * 4) * 7 + Math.sin(time + i) * 2
      const wing = Math.round(Math.sin(time * 4 + i) * 2)
      p.line(shore, x - 3, y - wing, x, y)
      p.line(shore, x, y, x + 3, y - wing)
    }
  }
}

/** Close silhouettes move faster than the walkable layer. */
export function undergrowth(p: Pixels, c: Palette, left: number, right: number, seed: number) {
  const shade = '#14162f'
  for (let i = Math.floor(left / 45) - 1; i <= Math.ceil(right / 45); i++) {
    const x = i * 45
    const y = Math.floor(43 - noise(i, seed) * 17)
    p.oval(shade, x, y, 32, 13)
    if (y > 34) continue
    for (let j = -3; j <= 3; j++) {
      const dx = j * 6
      const dy = Math.round(Math.abs(j) * 4 - 23 + noise(i + j, seed) * 6)
      p.line(shade, x - 1, y, x + dx, y + dy)
      p.line(shade, x + 1, y, x + dx, y + dy)
      for (let k = 1; k < 4; k++) {
        const sx = x + (dx * k) / 4
        const sy = y + (dy * k) / 4
        p.rect(shade, sx - 3, sy - 2, 7, 3)
        p.rect(c.deep, sx - 2, sy - 3, 3)
      }
    }
  }
}

export type Interior = 'cabin' | 'cave'
export const interiors = ['cabin', 'cave'] as const satisfies readonly Interior[]

/** Paint the back wall of an interior in world-anchored tiles. */
export function room(
  p: Pixels,
  strips: ArtCache,
  c: Palette,
  x: number,
  y: number,
  floor: number,
  interior: Interior,
  seed: number,
) {
  for (let top = Math.floor(y / TILE) * TILE; top < y + p.ctx.canvas.height; top += TILE) {
    strips.paint(p, 'room' + top, x, top - y, TILE, (b, left, right) =>
      interior === 'cave'
        ? rock(b, c, left, right, floor - top, seed)
        : wall(b, left, right, floor - top),
    )
  }
}

// Pillars stand about every 230 pixels, with a crystal seam beside every other one.
const pillarAt = (i: number, seed: number) => i * 230 + Math.floor(noise(i, seed + 2) * 60)
const seamAt = (i: number, seed: number) => pillarAt(i, seed) + 78

// A cavern of layered rock with pillars, dripstone and glowing seams.
function rock(p: Pixels, c: Palette, left: number, right: number, floor: number, seed: number) {
  const height = p.ctx.canvas.height
  p.rect(c.deep, left, 0, right - left, height)
  // Boulders keep their place in the world as tiles scroll.
  for (let k = Math.floor((-24 - floor) / 21); k <= Math.ceil((height + 24 - floor) / 21); k++) {
    for (let i = Math.floor(left / 34) - 1; i <= Math.ceil(right / 34); i++) {
      const grain = noise(i * 53 + k * 131, seed)
      const x = i * 34 + (k % 2 ? 17 : 0) + Math.floor(grain * 9)
      const y = floor + k * 21 + Math.floor(noise(i + k * 17, seed + 1) * 8)
      const size = 9 + Math.floor(grain * 9)
      p.oval('#0000002e', x + 2, y + 3, size, size * 0.55)
      p.oval(c.soil + '8c', x, y, size, size * 0.55)
      p.rect(c.stone + '66', x - size / 2, y - size * 0.45, size * 0.8, 1)
    }
  }
  if (floor <= 0) return
  const ceiling = floor - 150
  for (let i = Math.floor(left / 230) - 1; i <= Math.ceil(right / 230); i++) {
    const x = pillarAt(i, seed)
    // A pillar flares where it meets the floor and the roof.
    for (let y = Math.max(0, ceiling); y < floor; y++) {
      const flare = Math.max(0, 14 - (y - ceiling) / 3, 10 - (floor - y) / 2)
      const half = Math.round(9 + flare + noise(y >> 3, seed + i) * 2)
      p.rect(c.soil, x - half, y, 2 * half, 1)
      p.rect(c.stone, x - half, y, Math.ceil(half / 2), 1)
      p.rect(c.deep, x + half - 3, y, 3, 1)
    }
    // Crystals grow from a seam beside every other pillar.
    if (i % 2) continue
    const seam = seamAt(i, seed)
    for (let j = -2; j <= 2; j++) {
      const tall = 9 + Math.floor(noise(i * 7 + j, seed + 3) * 15)
      for (let y = 0; y < tall; y++) {
        const half = Math.max(0, Math.round(2.4 * (1 - y / tall)))
        p.rect(c.sea, seam + j * 6 - half, floor - 1 - y, 2 * half + 1, 1)
        p.rect(c.foam, seam + j * 6 - half, floor - 1 - y, 1, 1)
      }
    }
  }
  if (ceiling + 34 <= 0) return
  p.rect('#0b0a1c', left, 0, right - left, Math.max(0, ceiling))
  for (let x = Math.floor(left / 7) * 7; x < right; x += 7) {
    const drip = Math.floor(noise(x, seed + 4) ** 2 * 30)
    for (let y = 0; y < drip; y++) {
      const half = Math.round(3 * (1 - y / drip))
      p.rect('#0b0a1c', x - half, ceiling + y, 2 * half + 1, 1)
    }
  }
  for (let x = Math.floor(left / 11) * 11; x < right; x += 11) {
    const mound = Math.floor(noise(x, seed + 5) ** 3 * 16)
    for (let y = 0; y < mound; y++) p.rect(c.soil, x - y / 3, floor - mound + y, (y * 2) / 3 + 1, 1)
  }
}

function wall(p: Pixels, left: number, right: number, floor: number) {
  p.rect('#3a273d', left, 0, right - left, p.ctx.canvas.height)
  // Start at the last visible plank even in a room millions of pixels tall.
  const first = floor - 12 - Math.max(0, Math.ceil((floor - 12 - TILE) / 11)) * 11
  for (let y = first; y >= -10; y -= 11) {
    p.rect('#694049', left, y, right - left, 10)
    p.rect('#865455', left, y, right - left, 1)
  }
  if (floor <= 0) return
  for (let i = Math.floor(left / 120) - 1; i <= Math.ceil(right / 120); i++) {
    const x = i * 120
    p.rect('#362139', x - 8, 0, 15, floor)
    p.rect('#956150', x - 7, 0, 3, floor)
    const y = floor - 112
    if (y + 15 > 0) p.rect('#382635', x, 0, 2, y + 15)
    if (y - 8 > TILE) continue
    p.rect('#35283c', x + 28, y - 4, 64, 78)
    if (i % 2) {
      for (let j = 0; j < 3; j++) {
        p.rect('#9e5f50', x + 30, y + 19 + j * 23, 60, 4)
        for (let k = 0; k < 8; k++) {
          const h = Math.floor(9 + noise(j * 10 + k, i) * 10)
          const book = ['#804359', '#4c7685', '#b36c43', '#dd9458'][(j + k) % 4]
          p.rect(book, x + 33 + k * 7, y + 19 + j * 23 - h, 6, h)
          p.rect('#efb970', x + 33 + k * 7, y + 22 + j * 23 - h, 6)
        }
      }
    }
    p.rect('#b77351', x + 24, y + 71, 72, 4)
    p.rect('#e57939', x - 5, y + 15, 12, 17)
    p.rect('#ffdf7e', x - 3, y + 17, 8, 13)
  }
  p.rect('#452639', left, floor - 152, right - left, 16)
  p.rect('#9d5f4a', left, floor - 139, right - left, 3)
}

/** Where a room's lamps and glowing seams stand, in world pixels. */
export function fixtures(interior: Interior, left: number, right: number, floor: number, seed: number) {
  const lights: Light[] = []
  if (interior === 'cave') {
    for (let i = Math.floor((left - 120) / 230); i <= Math.ceil((right + 40) / 230); i++)
      if (i % 2 === 0)
        lights.push({
          x: seamAt(i, seed),
          y: floor - 14,
          radius: 44,
          color: crystal,
          power: 0.7,
          flicker: 0.5,
        })
    return lights
  }
  for (let i = Math.floor((left - 60) / 120); i <= Math.ceil((right + 60) / 120); i++)
    lights.push({ x: i * 120 + 1, y: floor - 89, radius: 52, color: lamplight, power: 0.9 })
  return lights
}

/** Glaze the cabin windows with the sky of the hour. Panes change every frame and stay out of the wall tiles. */
export function panes(
  frame: Pick<Vista, 'p' | 'air' | 'heavens' | 'seed' | 'tint'>,
  left: number,
  right: number,
  floor: number,
) {
  const { p, tint } = frame
  const y = floor - 112
  for (let i = Math.ceil((left - 88) / 240) * 2; i * 120 + 32 < right; i += 2) {
    const x = i * 120
    pane(frame, x + 32, y, 56, 42)
    p.rect(tint.haze, x + 32, y + 42, 56, 6)
    p.rect(tint.sea, x + 32, y + 48, 56, 20)
    for (const dx of [49, 69]) p.rect('#543548', x + dx, y, 3, 68)
    p.rect('#543548', x + 32, y + 32, 56, 3)
  }
}
