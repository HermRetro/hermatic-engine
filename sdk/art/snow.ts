import { trace } from './outline.ts'
import type { Pixels } from './pixels.ts'

export const snowInks = { lit: '#f3f9ff', shade: '#c9d8ea' }

/** A drop between two columns that snow slides off. */
const steep = 3

/** Lay snow along the top of art drawn inside a box, thicker where that is level. */
export function settle(
  p: Pixels,
  left: number,
  top: number,
  width: number,
  height: number,
  paint: (p: Pixels) => void,
) {
  const cells = trace(width, height, left, top, paint)
  const tops = Array.from({ length: width }, (_, x) => {
    let y = 0
    while (y < height && !cells[y * width + x]) y++
    return y
  })
  for (const [i, y] of tops.entries()) {
    if (y >= height) continue
    const drops = [tops[i - 1], tops[i + 1]].map((side = height) => Math.abs(side - y))
    if (Math.min(...drops) >= steep) continue
    const deep = Math.max(...drops) === 0 ? 3 : 2
    p.rect(snowInks.lit, left + i, top + y - 1, 1, deep)
    p.rect(snowInks.shade, left + i, top + y + deep - 1)
  }
}
