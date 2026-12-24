import { Pixels } from './pixels.ts'
import type { Palette } from './palette.ts'

export type Ground = (x: number) => number | undefined
export interface Footing {
  /** Equal-height spans in world pixels. Missing ground never contributes a span. */
  runs: { x: number; y: number; width: number }[]
  top: number
  bottom: number
  unsupported: number
}

/** Sample the bearing surface once, including both edges of the footprint. */
export function sampleFooting(left: number, right: number, ground: Ground): Footing {
  if (
    !Number.isSafeInteger(left) ||
    !Number.isSafeInteger(right) ||
    right < left ||
    right - left >= 4096
  )
    throw new RangeError('Use an inclusive footprint of 1–4096 integer columns.')
  const runs: Footing['runs'] = []
  let top = Infinity,
    bottom = -Infinity,
    unsupported = 0
  for (let x = left; x <= right; x++) {
    const height = ground(x)
    if (height === undefined) {
      unsupported++
      continue
    }
    if (!Number.isFinite(height)) throw new RangeError('Expected a finite ground height.')
    const y = Math.round(height)
    const last = runs.at(-1)
    if (last && last.y === y && last.x + last.width === x) last.width++
    else runs.push({ x, y, width: 1 })
    top = Math.min(top, y)
    bottom = Math.max(bottom, y)
  }
  return { runs, top, bottom, unsupported }
}

/** Trim a private scenery layer to the terrain. Never clear the destination scene. */
export function trimFooting(ctx: Pixels['ctx'], footing: Footing, bottom: number) {
  for (const { x, y, width } of footing.runs) if (y < bottom) ctx.clearRect(x, y, width, bottom - y)
}

/** Paints only what stands clear of rising ground. `rises` has its height over y for the columns around x. */
export class Sunk extends Pixels {
  private x: number
  private y: number
  private rises: readonly number[]

  constructor(p: Pixels, x: number, y: number, rises: readonly number[]) {
    super(p.ctx, p.originX, p.originY)
    this.x = x - (rises.length - 1) / 2
    this.y = y
    this.rises = rises
  }

  override rect(color: string, x: number, y: number, width = 1, height = 1) {
    ;[x, y, width, height] = [x, y, width, height].map(Math.round)
    for (let at = x; at < x + width; at++) {
      const ground = this.y - (this.rises[at - this.x] ?? 0)
      const tall = this.rises[at - this.x] ? Math.min(height, ground - y) : height
      if (tall > 0) super.rect(color, at, y, 1, tall)
    }
  }
}

/** Continue the sill down to each contact, leaving intentional gaps between supports open. */
export function foundation(
  p: Pixels,
  footing: Footing,
  level: number,
  colors: Pick<Palette, 'deep' | 'soil' | 'stone'>,
) {
  for (const { x, y, width } of footing.runs) {
    const depth = y - level
    if (depth <= 0) continue
    p.rect(colors.deep, x, level, width, depth)
    if (depth > 2) p.rect(colors.soil, x, level + 1, width, depth - 2)
    if (depth > 4) p.rect(colors.stone, x, level + 1, width)
    // Only the exposed upper courses need detail, even on a huge cliff.
    for (let j = 6; j < Math.min(depth - 1, 32); j += 6) p.rect(colors.deep, x, level + j, width)
  }
}
