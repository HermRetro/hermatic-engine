import { buffer } from './cache.ts'
import type { Environment } from '../simulation/types.ts'
import { twilight } from '../simulation/environment.ts'
import type { Palette } from './palette.ts'
import { noise, type Pixels } from './pixels.ts'

// World 4-04's eight sky bands, from the zenith down, keyed by hour.
const hours = [
  [0, '070d25 0c1430 111b3d 18264c 233760 304772 415987 52718e'],
  [5, '151937 212048 342858 503665 714b74 955b79 b87473 d59782'],
  [6.5, '343660 45477a 66578a 93668c c78191 e79a81 f8bd8f ffe29b'],
  [7.75, '233565 334f86 446d99 5989aa 79a4ba 99bec7 bad4cc e8e7c6'],
  [9, '233565 334f86 446d99 5989aa 79a4ba 99bec7 bad4cc e8e7c6'],
  [13, '244276 315987 397099 538eaf 71a9ba 8bc1c7 b6d3ca e2e5bf'],
  [16, '27305a 384273 534f7d 796186 a17285 c68784 efa579 ffd18d'],
  [17.5, '101939 1c244a 292d57 433a62 684768 9c5d72 da806d ffae72'],
  [18.6, '101533 1d2046 302857 523469 774269 a8506a d86e68 f69164'],
  [20, '101936 16204c 222c66 303d79 445988 607d99 88abbd aed4c4'],
  [24, '070d25 0c1430 111b3d 18264c 233760 304772 415987 52718e'],
].map(([hour, colors]) => ({
  hour: Number(hour),
  colors: String(colors)
    .split(' ')
    .map((hex) => parseInt(hex, 16)),
}))
// Rain and snow close the sky over in grey by day and in ink by night.
const overcast = [0x3b4560, 0x46506b, 0x525c76, 0x5f6981, 0x6c768c, 0x7a8496, 0x8892a0, 0x98a1ab]
const overcastNight = [0x0b1024, 0x0f152c, 0x141b34, 0x1a223d, 0x212a46, 0x29334f, 0x323c58, 0x3b4561]

const rgb = (hex: string) => parseInt(hex.slice(1, 7), 16)
export const hex = (color: number) => '#' + color.toString(16).padStart(6, '0')

export function mix(a: number, b: number, t: number) {
  let color = 0
  for (const shift of [16, 8, 0]) {
    const from = (a >> shift) & 255
    color |= Math.round(from + (((b >> shift) & 255) - from) * t) << shift
  }
  return color
}

export interface Weather {
  hour: number
  /** 0 by day, 1 at night. */
  night: number
  /** Rain or falling snow, 0 to 1. */
  storm: number
}

/**
 * The eight band colors of the sky at this hour, tinted toward the theme and the
 * weather. `own` holds the colors a game chose itself, which weigh much more.
 */
export function skyColors(c: Palette, { hour, night, storm }: Weather, own: Partial<Palette> = {}) {
  hour = ((hour % 24) + 24) % 24
  const next = hours.findIndex((key) => key.hour > hour)
  const { hour: start, colors: from } = hours[next - 1]
  const { hour: end, colors: to } = hours[next]
  const u = (hour - start) / (end - start)
  const top = rgb(c.sky)
  const bottom = rgb(c.haze)
  return from.map((color, i) => {
    const low = i / 7
    // The theme carries its own hue by day and keeps a trace of it after dark.
    const chosen = (own.sky ? 1 - low : 0) + (own.haze ? low : 0)
    const tint = 0.1 + (0.22 + 0.43 * chosen) * (1 - night)
    const band = mix(mix(color, to[i], u), mix(top, bottom, low), tint)
    // Night rain keeps its navy bands. By day cloud takes most of the color.
    return mix(
      band,
      mix(overcast[i], overcastNight[i], night),
      storm * (0.85 - 0.5 * Math.min(1, 2 * night)),
    )
  })
}

export interface Air extends Weather {
  colors: number[]
  /** How far the stars are out, 0 to 1. */
  stars: number
}

// The sky is one cached image. Its colors move in steps, so a running clock
// repaints it a few times a second instead of on every frame.
const step = (n: number, steps: number) => Math.floor(n * steps) / steps

/** The sky a scene stands under. A climate that holds night or day holds the sky with it. */
export function airOf(c: Palette, environment: Environment, storm: number, own?: Partial<Palette>): Air {
  const { hour, darkness } = environment
  const held = darkness !== twilight(hour)
  const at = held ? (darkness > 0.5 ? 22 : 12) : hour
  const weather = {
    hour: step(at, 32),
    night: held ? darkness : twilight(step(at, 32)),
    storm: Math.round(storm * 16) / 16,
  }
  const evening = Math.min(1, Math.max(0, (weather.hour - 15.7) / 1.8))
  return {
    ...weather,
    hour: at,
    colors: skyColors(c, weather, own),
    // Stars still show between the clouds of a wet night.
    stars: Math.max(weather.night, evening) * (1 - weather.storm * (1 - 0.5 * weather.night)),
  }
}

// Water and distant land stand outside the night layer, so they carry their own dark.
const depths = 0x141d3f

/** Haze, open water and foam take on the light of the hour. */
export function hourPalette(c: Palette, { colors, night }: Air): Palette {
  return {
    ...c,
    haze: hex(colors[7]),
    sea: hex(mix(mix(rgb(c.sea), colors[3], 0.25 + 0.45 * night), depths, 0.55 * night)),
    leaf: hex(mix(rgb(c.leaf), depths, 0.8 * night)),
    foam: hex(mix(mix(rgb(c.foam), colors[6], 0.2 + 0.4 * night), 0x5b6791, 0.7 * night)),
  }
}

// World 4-04's inks for distant land, from the nearest shade to a rim lit by the low sun or the moon.
const duskInks = [0x141a38, 0x2f3054, 0x5a4a6e, 0x93637b, 0xe49379]
const nightInks = [0x0d1430, 0x1b2448, 0x2f3a66, 0x4b5888, 0x8292b8]

/** Distant land after dark: each color moves to the ink of its own brightness, through plum to navy. */
export function nightfall(c: Palette, night: number): Palette {
  const shaded = { ...c }
  const dusk = 1 - Math.abs(2 * night - 1)
  const inks = nightInks.map((ink, i) => mix(ink, duskInks[i], dusk))
  for (const key of Object.keys(c) as (keyof Palette)[]) {
    const color = rgb(c[key])
    const light = 0.3 * (color >> 16) + 0.59 * ((color >> 8) & 255) + 0.11 * (color & 255)
    const at = Math.min(3.999, (light / 255) * 4)
    const ink = mix(inks[Math.floor(at)], inks[Math.floor(at) + 1], at % 1)
    shaded[key] = hex(mix(color, ink, 0.88 * Math.min(1, 1.6 * night)))
  }
  return shaded
}

type Layer = OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D

/**
 * Paint bands with a checkered dither between them into one image. Rendering
 * happens in script and crosses to the canvas once, so a change of hour costs a
 * single upload on either player.
 */
function bands(layer: Layer, colors: readonly number[], depth: number, seed: number, twinkle: number) {
  const { width, height } = layer.canvas
  const image = layer.createImageData(width, height)
  const pixels = new Uint32Array(image.data.buffer)
  // Image data is RGBA in memory, read here as little-endian words.
  const word = (color: number) =>
    (0xff000000 | ((color & 255) << 16) | (color & 0xff00) | ((color >> 16) & 255)) >>> 0
  for (let i = 0; i < 8; i++) {
    const top = Math.round((height * i) / 8)
    const [own, above] = [word(colors[i]), word(colors[Math.max(0, i - 1)])]
    for (let y = top; y < Math.round((height * (i + 1)) / 8); y++) {
      const j = y - top
      for (let x = 0; x < width; x++)
        pixels[y * width + x] =
          i > 0 && j < depth && (x + j) % 2 === 0 && (j < depth / 2 || x % 4 < 2) ? above : own
    }
  }
  const { data } = image
  for (let i = 0; twinkle > 0 && i < width * 0.41; i++) {
    const x = Math.floor(noise(i * 47 + 1, seed) * width)
    const y = Math.floor(noise(i + 37, seed) * height * 0.78)
    if (y < height * 0.12) continue
    const alpha = twinkle * (0.38 + 0.6 * noise(i + 3, seed)) * 0.88
    const at = 4 * (y * width + x)
    for (const [n, star] of [0xff, 0xf1, 0xca].entries())
      data[at + n] = Math.round(data[at + n] + (star - data[at + n]) * alpha)
  }
  layer.putImageData(image, 0, 0)
}

/** One cached image of the sky, redrawn only when its colors or stars change. */
export class Heavens {
  private layer: Layer | null = null
  private key = ''

  image(
    p: Pixels,
    width: number,
    height: number,
    colors: readonly number[],
    seed: number,
    twinkle: number,
  ) {
    const depth = height / 8 >= 12 ? 6 : 2
    const key = [width, height, seed, Math.round(twinkle * 32), ...colors].join()
    if (key === this.key) return this.layer?.canvas
    if (this.layer?.canvas.width !== width || this.layer.canvas.height !== height)
      this.layer = buffer(p.ctx.canvas, width, height)
    this.key = key
    if (this.layer) bands(this.layer, colors, depth, seed, twinkle)
    return this.layer?.canvas
  }

  clear() {
    this.layer = null
    this.key = ''
  }
}

export interface SkyFrame {
  p: Pixels
  heavens: Heavens
  air: Air
  seed: number
  /** Camera x, for the slow drift of the cloud banks. */
  cx: number
  horizon: number
  time: number
  high: boolean
}

/** The sun or moon, for what it lights on the water. */
export interface Body {
  x: number
  radius: number
  moon: boolean
  /** How much of its light reaches the water through cloud and over the horizon. */
  light: number
}

/** Paint the banded sky, stars, the sun or moon and cloud lines. */
export function sky(frame: SkyFrame): Body {
  const { p, heavens, air, seed, cx, horizon, time, high } = frame
  const { colors, hour, storm, stars } = air
  const { width, height } = p.ctx.canvas
  const ctx = p.ctx
  // The bands keep their place as the tide moves the horizon.
  const vault = Math.round(height * 0.56) + 6
  const image = heavens.image(p, width, vault, colors, seed, stars)
  if (image) ctx.drawImage(image, 0, 0)
  else for (let i = 0; i < 8; i++) p.rect(hex(colors[i]), 0, (vault * i) / 8, width, vault / 8 + 1)
  p.rect(hex(colors[7]), 0, vault, width, height - vault)
  // Some stars twinkle over the still field and a few flare into crosses.
  for (let i = 1; stars > 0 && i < width * 0.41; i += high ? 4 : 16) {
    const x = Math.floor(noise(i * 47 + 1, seed) * width)
    const y = Math.floor(noise(i + 37, seed) * vault * 0.78)
    if (y < vault * 0.12) continue
    if (i % 16 === 1) {
      ctx.globalAlpha = stars * (0.55 + 0.45 * Math.sin(i + time * 2))
      p.rect('#ffeec0', x - 1, y, 3)
      p.rect('#fff7dc', x, y - 2, 1, 5)
    } else {
      ctx.globalAlpha = stars * 0.6 * Math.max(0, Math.sin(i * 1.3 + time * (1.5 + (i % 3))))
      p.rect('#fff1ca', x, y)
    }
  }
  ctx.globalAlpha = 1
  const moon = hour >= 18.9 || hour < 5.15
  const progress = moon ? ((hour + 5.1) % 24) / 10.25 : (hour - 5.15) / 13.75
  const size = Math.round(height * 0.146)
  const r = moon ? Math.round(size * 0.72) : size
  const x = Math.round(width / 2 + (progress - 0.5) * Math.min(width * 0.8, 366))
  const altitude = Math.max(0, Math.sin(progress * Math.PI))
  const zenith = Math.round(height * 0.29)
  const y = Math.round(horizon + size + 5 - (horizon + size - zenith) * altitude ** 0.41)
  // Cloud closes over the sun well before the storm is at full strength. The moon only dims,
  // and stays solid so no star shows through it.
  const clear = moon ? 1 - 0.45 * storm : 1 - Math.min(1, storm * 2.5)
  if (clear > 0) {
    ctx.globalAlpha = moon ? 1 : clear
    const [face, foot] = moon
      ? [0xe9e2c9, 0xc3c8cf].map((color) => hex(mix(colors[4], color, clear)))
      : ['#ffdb91', '#ffb678']
    for (let i = -r; i <= r; i++) {
      const w = Math.round(Math.sqrt(r * r - i * i))
      p.rect(i > r * 0.52 ? foot : face, x - w, y + i, 2 * w + 1)
    }
    for (let j = 0; j < 13; j++) {
      const w = r * (1.13 + noise(j + 3, seed) * 0.55)
      const line = x + Math.cos(j * 2) * r * 0.39 - w / 2
      p.rect(hex(colors[5]), line, y + r * (0.05 + 0.08 * j), w, j % 3 ? 1 : 2)
    }
  }
  // Slender cloud banks drift above the ridgeline and cross the sun.
  ctx.globalAlpha = Math.min(1, 0.46 + storm * 0.4)
  const span = width + 90
  for (let j = 0; j < width / (high ? 12 : 36); j++) {
    const u =
      ((((noise(j + 10, seed) * span + time * (0.7 + (j % 3)) - cx * 0.05) % span) + span) % span) - 45
    const v = horizon - 18 - noise(j + 4, seed) * 75
    p.rect(hex(colors[4]), u, v, 14 + noise(j, seed) * 35)
    if (j % 3 === 0) p.rect(hex(colors[6]), u + 9, v + 2, 22)
  }
  ctx.globalAlpha = 1
  return { x, radius: r, moon, light: clear * Math.max(0, Math.min(1, (horizon + r - y) / r)) }
}

/** The view through a window: the same bands and stars, squeezed into the pane. */
export function pane(
  frame: Omit<SkyFrame, 'cx' | 'horizon' | 'time' | 'high'>,
  x: number,
  y: number,
  width: number,
  height: number,
) {
  const { p, heavens, air, seed } = frame
  const image = heavens.image(p, width, height, air.colors, seed, air.stars)
  if (image) p.ctx.drawImage(image, Math.round(x - p.originX), Math.round(y - p.originY))
  else p.rect(hex(air.colors[3]), x, y, width, height)
}
