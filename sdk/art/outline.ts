import { Pixels } from './pixels.ts'

/**
 * Run a painter in script and mark every opaque cell it covers, so the shape
 * of art is known without reading pixels back from a canvas.
 */
export function trace(
  width: number,
  height: number,
  left: number,
  top: number,
  paint: (p: Pixels) => void,
) {
  const cells = new Uint8Array(width * height)
  const ctx = {
    fillStyle: '',
    fillRect(x: number, y: number, w: number, h: number) {
      // Smoke, shadows and other veils are no part of the shape.
      if (ctx.fillStyle.length > 7) return
      const from = Math.max(0, x)
      const to = Math.min(width, x + w)
      if (from >= to) return
      for (let row = Math.max(0, y); row < Math.min(height, y + h); row++)
        cells.fill(1, row * width + from, row * width + to)
    },
  }
  paint(new Pixels(ctx as unknown as Pixels['ctx'], left, top))
  return cells
}

const width = 80
const height = 72

/** Draw a one pixel line around a figure whose feet are at (x, y). A standing figure keeps its soles on the ground. */
export function outline(
  p: Pixels,
  color: string,
  x: number,
  y: number,
  standing: boolean,
  paint: (p: Pixels) => void,
) {
  const left = x - width / 2
  const top = y - height + 8
  const cells = trace(width, height, left, top, paint)
  const last = standing ? y - top : height - 1
  const edge = (i: number, j: number) => {
    const at = j * width + i
    return !cells[at] && !!(cells[at - 1] || cells[at + 1] || cells[at - width] || cells[at + width])
  }
  for (let j = 1; j < last; j++)
    for (let i = 1; i < width - 1; i++) {
      if (!edge(i, j)) continue
      const start = i
      while (i < width - 1 && edge(i, j)) i++
      p.rect(color, left + start, top + j, i - start)
    }
}
