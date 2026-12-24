import type { Palette } from './palette.ts'
import { noise, Pixels } from './pixels.ts'
import { snowInks } from './snow.ts'
import { hex, light, mix, nightfall, nightShade, rgb, sky, type Body, type SkyFrame } from './sky.ts'
import type { ArtCache } from './cache.ts'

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

export function mountains(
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
export function islands(p: Pixels, c: Palette, left: number, right: number, seed: number, h: number) {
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
  /** Color the slope falls away to. Further ranks of trees grow down it. */
  deep?: string
  /** Snow on the tips of the branches, deepest on the west side. */
  snow?: string
}

// A wooded slope of tiered conifers. The ground below fills the rest of the strip.
export function conifers(p: Pixels, left: number, right: number, seed: number, stand: Stand) {
  const { color, spacing, tall, floor, rim, deep, snow } = stand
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
      if (snow && j % 12 > 4) {
        // The bough stays dark around its snow, which would melt into the haze.
        const lies = 1 + Math.floor(noise(i * 31 + j, seed + 2) * 0.4 * w)
        p.rect(snow, x - w + 1, top + j, lies, 2)
        p.rect(snow, x + w - lies, top + j, Math.ceil(lies / 2), 2)
      }
    }
  }
  if (!deep) return
  for (let i = 1; i <= 3; i++) {
    const shade = hex(mix(rgb(color), rgb(deep), i * 0.27))
    conifers(p, left, right, seed + i * 9, {
      color: shade,
      spacing: spacing - i * 2,
      tall: tall * 0.7,
      floor: floor + i * 27,
      snow: snow && hex(mix(rgb(snow), rgb(shade), 0.2 + i * 0.2)),
    })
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
export function dunes(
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
    // Strata show where the near sand falls away under the path.
    if (near)
      for (let j = 26; y + j < p.ctx.canvas.height; j += 13) {
        const band = y * 0.4 + floor * 0.6 + j + Math.round(noise(x >> 3, seed + 6) * 2)
        p.rect(c.soil, x, band, 1, 3)
        p.rect(hex(mix(rgb(c.shore), rgb(c.deep), Math.min(0.6, j / 140))), x, band + 3, 1, 10)
      }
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

export type Layer = 'far' | 'near' | 'shore'
const layerNames: readonly Layer[] = ['far', 'near', 'shore']

/** The palette of one layer of distant land and the name of its step of night. */
export interface Shade {
  c: Palette
  tone: string
  /** How far into the night this step is, 0 to 1. */
  night: number
  /** The snow on the woods, when it lies deep. */
  snow?: string
}

/** Distant land in the light of the hour. */
export class Horizon {
  private steps = new Map<number, Palette>()

  // Cached strips are drawn again for each step into the night. The layers take
  // their steps in turn, so no frame repaints more than one of them.
  shades(c: Palette, night: number, snowed = false): Record<Layer, Shade> {
    const shades = layerNames.map((name, i) => {
      const step = Math.min(1, Math.floor(night * 8 + (night > 0 ? i / 3 : 0)) / 8)
      if (step && !this.steps.has(step)) this.steps.set(step, nightfall(c, step))
      const shade = this.steps.get(step) ?? c
      const snow = snowed
        ? hex(mix(rgb(shade.shore), nightShade(rgb(snowInks.lit), step), 0.85))
        : undefined
      return [
        name,
        { c: shade, tone: (step ? '@' + step : '') + (snow ? '/snow' : ''), night: step, snow },
      ]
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
  /** Paint distant entities that stand further off than the near shore. */
  beyond?: () => void
}

const H = 145

// One parallax layer of cached strips, `top` pixels from the top of the frame.
function land(
  { p, strips, cx, shades }: Vista,
  layer: Layer,
  speed: number,
  top: number,
  paint: (p: Pixels, c: Palette, left: number, right: number, snow?: string) => void,
) {
  const { c, tone, snow } = shades[layer]
  strips.paint(p, layer + tone, Math.round(cx * speed), top, H, (b, left, right) =>
    paint(b, c, left, right, snow),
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
    ? ['#fff7dc', '#8ab1cf', '#95748a', '#998bb2']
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
    v.beyond?.()
    land(v, 'shore', 0.46, horizon - H + 14, (b, c, l, r) => headlands(b, c, l, r, seed, H, forest))
  },
  ocean(v, body) {
    const { seed, horizon } = v
    land(v, 'far', 0.1, horizon - H, (b, c, l, r) => islands(b, c, l, r, seed, H))
    water(v, body, 96)
    v.beyond?.()
    land(v, 'shore', 0.4, horizon - H + 44, (b, c, l, r) => stacks(b, c, l, r, seed, H))
  },
  woods(v) {
    const { seed, horizon } = v
    earth(v)
    land(v, 'far', 0.12, horizon - 70, (b, c, l, r, snow) =>
      conifers(b, l, r, seed, { color: c.far, spacing: 11, tall: 26, floor: 40, snow }),
    )
    mist(v, 34, 18)
    land(v, 'near', 0.26, horizon - 62, (b, c, l, r, snow) =>
      conifers(b, l, r, seed + 15, {
        color: c.shadow,
        spacing: 19,
        tall: 52,
        floor: 58,
        rim: c.ridge,
        snow,
      }),
    )
    v.beyond?.()
    land(v, 'shore', 0.46, horizon - 46, (b, c, l, r, snow) =>
      conifers(b, l, r, seed + 31, {
        color: c.shore,
        spacing: 31,
        tall: 92,
        floor: 96,
        deep: c.deep,
        snow,
      }),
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
    v.beyond?.()
    land(v, 'shore', 0.46, horizon - 24, (b, c, l, r, snow) =>
      conifers(b, l, r, seed + 31, {
        color: c.shore,
        spacing: 23,
        tall: 44,
        floor: 58,
        deep: c.deep,
        snow,
      }),
    )
  },
  dunes(v) {
    const { seed, horizon } = v
    earth(v)
    land(v, 'far', 0.12, horizon - H + 8, (b, c, l, r) => mesas(b, c, l, r, seed, H))
    land(v, 'near', 0.26, horizon - 30, (b, c, l, r) => dunes(b, c, l, r, seed + 15, 30, false))
    v.beyond?.()
    land(v, 'shore', 0.46, horizon + 10, (b, c, l, r) => dunes(b, c, l, r, seed + 31, 34, true))
  },
}

export function vista(v: Vista, backdrop: Backdrop, forest: boolean) {
  const { p, seed, cx, time, high } = v
  const { width } = p.ctx.canvas
  layers[backdrop](v, sky(v), forest)
  if (high && v.air.night === 0) {
    // Birds take an ink that stands out from the band of sky behind them.
    const { colors } = v.air
    const wings = hex(
      light(colors[1]) < 140 ? mix(colors[6], colors[7], 0.5) : mix(colors[0], 0x141a38, 0.5),
    )
    for (let i = 0; i < 5; i++) {
      const x =
        ((((time * 12 + i * 13 + seed * 7 - cx * 0.17) % (width + 25)) + width + 25) % (width + 25)) - 10
      const y = 23 + Math.sin(i * 4) * 7 + Math.sin(time + i) * 2
      const wing = Math.round(Math.sin(time * 4 + i) * 2)
      p.line(wings, x - 3, y - wing, x, y)
      p.line(wings, x, y, x + 3, y - wing)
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
