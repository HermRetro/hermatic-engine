import { heightAt } from '../world/spatial.ts'
import { spans } from '../world/traits.ts'
import type { Bounds, CompiledWorld, Volume } from '../world/types.ts'
import type { Palette } from './palette.ts'
import type { Pixels } from './pixels.ts'
import { hex, mix, rgb } from './sky.ts'

/** Screen columns to paint, or the whole view. */
export interface Columns {
  left: number
  right: number
}

/** The parts of some columns that no pool fills down to the line. A pool has a surface of its own. */
export function beside(pools: readonly Volume[], { left, right }: Columns, line: number): Columns[] {
  let open = [{ left, right }]
  for (const { bounds } of pools) {
    if (bounds.bottom <= line) continue
    const [from, to] = [Math.ceil(bounds.left), Math.ceil(bounds.right)]
    open = open
      .flatMap(({ left, right }) => [
        { left, right: Math.min(right, from) },
        { left: Math.max(left, to), right },
      ])
      .filter(({ left, right }) => left < right)
  }
  return open
}

/** The tide across the foot of a region. Pass columns to wet only what stands in it. */
export function tidalWater(
  p: Pixels,
  line: number,
  time: number,
  c: Palette,
  { left, right }: Columns = { left: 0, right: p.ctx.canvas.width },
) {
  const { height } = p.ctx.canvas
  if (line >= height || right <= left) return
  p.rect('#15395893', left, line, right - left, height - line)
  for (let x = Math.floor(left / 4) * 4; x < right; x += 4) {
    const y = line + Math.round(1.5 * Math.sin(x / 13 + time * 2))
    const start = Math.max(x, left)
    const width = Math.min(x + 4, right) - start
    p.rect(c.sea, start, y, width, 5)
    if (Math.sin(x / 21 - time) > -0.3) p.rect(c.foam, start, y, width)
  }
}

/** Mist lying in the drops of a dry region, thicker with depth. Pass columns to sink only what stands in it. */
export function chasmMist(
  p: Pixels,
  line: number,
  time: number,
  c: Palette,
  { left, right }: Columns = { left: 0, right: p.ctx.canvas.width },
) {
  const { height } = p.ctx.canvas
  if (right <= left) return
  for (const [i, veil] of ['3c', '4c', '66', '8c'].entries()) {
    const top = line + 5 + i * 17
    if (top - 16 >= height) return
    // Each bank is darker than the one over it, down to where no light reaches.
    const color = hex(mix(rgb(c.haze), rgb(c.deep), i * 0.3)) + veil
    for (let x = Math.floor(left / 4) * 4; x < right; x += 4) {
      const billow =
        Math.sin(x / 27 + i * 2.1 + time * 0.2) + 0.6 * Math.sin(x / 11 + i * 4 - time * 0.13)
      const y = top - 2 * Math.round(2 + 3 * billow)
      const start = Math.max(x, left)
      p.rect(color, start, y, Math.min(x + 4, right) - start, height - y)
      // A checkered edge blends it into the air.
      for (const [dx, up] of [
        [0, 2],
        [2, 4],
      ])
        if (x + dx >= left && x + dx + 2 <= right) p.rect(color, x + dx, y - up, 2, 2)
    }
  }
}

// Standing water tints whatever is in it, the swimmer included. Each column
// stops at the bed, so the banks of a pool stay dry.
export function pool(
  p: Pixels,
  map: CompiledWorld,
  volume: Volume,
  view: Bounds,
  time: number,
  c: Palette,
) {
  const { bounds, region } = volume
  const left = Math.max(Math.ceil(bounds.left), view.left - 4)
  const right = Math.min(Math.ceil(bounds.right), view.right + 4)
  const bottom = Math.min(bounds.bottom, view.bottom)
  if (left >= right || bounds.top >= bottom) return
  const beds = map
    .surfacesIn(region, { left, right, top: map.regions.get(region)!.bounds.top, bottom: bounds.bottom })
    .filter((surface) => !spans(surface))
  const depth = (x: number) => {
    let floor = bottom
    for (const bed of beds)
      if (x >= bed.points[0][0] && x < bed.points.at(-1)![0])
        floor = Math.min(floor, Math.round(heightAt(bed, x)))
    return floor
  }
  for (let x = left; x < right;) {
    const floor = depth(x)
    let end = x + 1
    while (end < right && depth(end) === floor) end++
    if (floor > bounds.top) p.rect('#15395893', x, bounds.top, end - x, floor - bounds.top)
    x = end
  }
  for (let x = Math.floor(left / 4) * 4; x < right; x += 4) {
    const start = Math.max(x, left)
    const width = Math.min(x + 4, right) - start
    if (depth(start) <= bounds.top + 2) continue
    const y = bounds.top + Math.round(1.5 * Math.sin(x / 13 + time * 2))
    p.rect(c.sea, start, y, width, 3)
    if (Math.sin(x / 21 - time) > -0.3) p.rect(c.foam, start, y, width)
  }
}
