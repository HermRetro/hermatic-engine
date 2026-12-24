import { bands } from '../../engine/rendering/canvas.js'
import { Overlay, type ArtCache } from './cache.ts'
import { noise, type Pixels } from './pixels.ts'

/** A light in world pixels. Add one with `frame.light` while drawing an actor. */
export interface Light {
  x: number
  y: number
  /** Reach of the glow, up to `lightRadius`. */
  radius: number
  /** #RRGGBB. Defaults to lamplight. */
  color?: string
  /** Brightness, 1 for a lamp. */
  power?: number
  /** Strength of the colored glow, 1 for a lamp. 0 only clears the dark. */
  glow?: number
  /** How strongly the light breathes. 0 holds it steady, 1 is a lamp and 2 a fire. */
  flicker?: number
  /** Sparks rising from the light. */
  embers?: number
}

export const lamplight = '#ff9a51'
export const candle = '#ffdd87'
export const crystal = '#57e6ea'

/** Lights a frame can hold. Further lights are ignored. */
export const lightLimit = 96
/** The widest glow in pixels. A wider light is drawn at this size. */
export const lightRadius = 128
// The pool a light clears in the dark is wider than its glow.
const spread = 1.5

/** How far from its center a light can change a pixel. */
export const reachOf = (light: Light) => light.radius * spread

// World 4-04 breathes each light at two frequencies, offset by its position.
export function pulse(light: Light, time: number) {
  const phase = light.x
  const warm = (light.color ?? lamplight) === lamplight ? 0.06 : 0.035
  const breath = warm * Math.sin(time * 4 + phase) + 0.025 * Math.sin(time * 8 + phase)
  return 1 + (light.flicker ?? 1) * breath
}

/** Solid ground in some columns, from its top down. No light gets into it. */
export interface Earth {
  left: number
  right: number
  top: number
}

/** The parts of a square around a light that are not in the ground. */
function clear(earth: readonly Earth[], left: number, top: number, size: number) {
  const parts: { left: number; right: number; bottom: number }[] = []
  let from = left
  for (const solid of earth) {
    if (solid.right <= from || solid.left >= left + size) continue
    if (solid.left > from) parts.push({ left: from, right: solid.left, bottom: top + size })
    from = Math.min(left + size, solid.right)
    parts.push({
      left: Math.max(left, solid.left),
      right: from,
      bottom: Math.min(top + size, solid.top),
    })
  }
  if (from < left + size) parts.push({ left: from, right: left + size, bottom: top + size })
  return parts.filter(({ bottom }) => bottom > top)
}

const shade = '#0b1030'
// High quality breathes through three sizes as well as in brightness, which
// bounds the tiles a light needs. The pool in the dark holds steady.
const swell = (breath: number, high: boolean) =>
  high ? 1 + 0.06 * Math.max(-1, Math.min(1, Math.round((breath - 1) / 0.06))) : 1
const size = (radius: number) => Math.max(1, 2 * Math.round(radius / 2))

/** Night as one navy layer with a hole for every light, then banded glows in each light's color. */
export class Lamplight {
  private layer = new Overlay()
  private cache: ArtCache

  constructor(cache: ArtCache) {
    this.cache = cache
  }

  // Each size is painted once at full scale. Scaling one tile would let the
  // browser and the native player pick different bands at the edges.
  private tile(p: Pixels, color: string, radius: number) {
    return this.cache.tile(p, color + '/' + radius, 2 * radius, 2 * radius, (tile) =>
      bands(parseInt(color.slice(1, 7), 16), tile),
    )
  }

  /** Darken what is already drawn, clearing a stepped pool for each light. Empty pixels stay empty. */
  shade(p: Pixels, lights: readonly Light[], darkness: number, earth: readonly Earth[] = []) {
    if (darkness <= 0) return
    const { ctx } = p
    const { width, height } = ctx.canvas
    const layer = this.layer.begin(ctx.canvas)
    ctx.globalCompositeOperation = 'source-atop'
    ctx.globalAlpha = darkness
    if (layer) {
      layer.fillStyle = shade
      layer.fillRect(0, 0, width, height)
      layer.globalCompositeOperation = 'destination-out'
      for (const light of lights) {
        const r = size(reachOf(light))
        const hole = this.tile(p, '#ffffff', r)
        layer.globalAlpha = Math.min(1, light.power ?? 1)
        if (hole)
          layer.drawImage(hole, Math.round(light.x - p.originX) - r, Math.round(light.y - p.originY) - r)
      }
      layer.globalCompositeOperation = 'source-over'
      layer.globalAlpha = 1
      for (const { left, right, top } of earth)
        layer.fillRect(left - p.originX, top - p.originY, right - left, height)
      ctx.drawImage(layer.canvas, 0, 0)
    } else {
      ctx.fillStyle = shade
      ctx.fillRect(0, 0, width, height)
    }
    ctx.globalAlpha = 1
    ctx.globalCompositeOperation = 'source-over'
  }

  /** Add each light's banded color and its embers. `amount` is 0 by day outdoors. */
  glow(
    p: Pixels,
    lights: readonly Light[],
    amount: number,
    time: number,
    high: boolean,
    earth: readonly Earth[] = [],
  ) {
    if (amount <= 0) return
    const { ctx } = p
    for (const light of lights) {
      const strength = light.glow ?? 1
      if (strength <= 0) continue
      const color = light.color ?? lamplight
      const breath = pulse(light, time)
      const level = (light.power ?? 1) * strength * breath * amount
      for (const [scale, alpha] of high
        ? [
            [1, 0.34],
            [0.44, 0.2],
          ]
        : [[1, 0.4]]) {
        const r = size(light.radius * scale * swell(breath, high))
        const tile = this.tile(p, color, r)
        ctx.globalAlpha = Math.min(1, alpha * level)
        const [x, y] = [Math.round(light.x) - r, Math.round(light.y) - r]
        if (!tile) p.oval(color, light.x, light.y, r)
        else if (!earth.length) ctx.drawImage(tile, x - p.originX, y - p.originY)
        else
          for (const { left, right, bottom } of clear(earth, x, y, 2 * r)) {
            const [w, h] = [right - left, bottom - y]
            ctx.drawImage(tile, left - x, 0, w, h, left - p.originX, y - p.originY, w, h)
          }
      }
      ctx.globalAlpha = amount
      embers(p, light, time, high)
    }
    ctx.globalAlpha = 1
  }

  clear() {
    this.layer.clear()
  }
}

// Sparks rise and drift from the heart of a fire, cooling from gold to red.
function embers(p: Pixels, light: Light, time: number, high: boolean) {
  const count = Math.min(light.embers ?? 0, high ? 16 : 4)
  const seed = Math.round(light.x)
  for (let i = 0; i < count; i++) {
    const age = (noise(i, seed) + time * (0.45 + noise(i, seed + 1) * 0.3)) % 1
    const sway = Math.sin(time * 2.3 + i * 2.1) * (2 + age * light.radius * 0.12)
    const x = light.x + (noise(i, seed + 2) - 0.5) * light.radius * 0.2 + sway
    const y = light.y - age * light.radius * 0.7
    p.rect(age < 0.45 ? candle : age < 0.8 ? '#ff9a51' : '#c9533f', x, y)
  }
}
