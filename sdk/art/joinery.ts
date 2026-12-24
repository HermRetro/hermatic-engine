import type { Bounds } from '../world/types.ts'
import { ink } from './buildings.ts'
import { noise, Pixels } from './pixels.ts'
import { hex, nightShade, rgb } from './sky.ts'

export const peach = '#ffbd80'
export const cream = '#ffe9c0'
export const rose = '#c17a63'

/** Inks from the shade up to the lit edge. */
export type Ramp = readonly [dark: string, body: string, lit: string, edge: string]
export const oak: Ramp = ['#663445', '#87434a', '#a95a50', '#e78c5f']
export const slab: Ramp = ['#3b3555', '#574a6b', '#79637f', '#d7a08f']

/** Paints the outside of a building in the light of the hour. */
export class Dusk extends Pixels {
  private night: number
  private tones = new Map<string, string>()

  constructor(p: Pixels, night: number) {
    super(p.ctx, p.originX, p.originY)
    this.night = night
  }

  override rect(color: string, x: number, y: number, width = 1, height = 1) {
    if (this.night && color.length === 7) {
      let tone = this.tones.get(color)
      if (!tone) this.tones.set(color, (tone = hex(nightShade(rgb(color), this.night))))
      color = tone
    }
    super.rect(color, x, y, width, height)
  }
}

/** The columns something covers. */
export type Span = Pick<Bounds, 'left' | 'right'>

/** Visit every place `step` apart from one column to another that a tile can show. */
export function each(
  { left, right }: Span,
  from: number,
  to: number,
  step: number,
  visit: (x: number, i: number) => void,
) {
  for (let i = Math.max(0, Math.floor((left - from) / step) - 1); ; i++) {
    const x = from + i * step
    if (x >= Math.min(to, right + step)) return
    visit(x, i)
  }
}

/** A squared timber laid flat, with pegs along its face. */
export function beam(p: Pixels, x: number, y: number, width: number, [dark, body, , edge] = oak) {
  p.rect(ink, x, y, width, 9)
  p.rect(dark, x + 1, y + 1, width - 2, 6)
  p.rect(body, x + 1, y + 1, width - 2, 3)
  p.rect(edge, x + 2, y + 1, width - 4)
  for (let i = 4; i < width - 8; i += 19) {
    p.rect(ink, x + i, y + 3, 2, 2)
    p.rect(rose, x + i, y + 5, 2)
    p.rect(dark, x + i + 4, y + 2, 3 + noise(x + i, 5) * 6)
  }
}

/** An upright held in iron at its head and foot. */
export function post(p: Pixels, x: number, top: number, bottom: number, [dark, body, , edge] = oak) {
  p.rect(ink, x - 6, top, 13, bottom - top)
  p.rect(dark, x - 4, top, 9, bottom - top)
  p.rect(body, x - 4, top, 5, bottom - top)
  p.rect(edge, x - 4, top, 1, bottom - top)
  for (const y of [top + 6, bottom - 12]) {
    p.rect(ink, x - 6, y, 13, 8)
    p.rect('#413047', x - 5, y + 1, 11, 5)
    p.rect('#a96859', x - 4, y + 1, 6)
    p.rect(peach, x - 2, y + 3, 2)
  }
}

/** A knee from a post up to the beam over it. */
export function knee(p: Pixels, x: number, top: number, side: number, run: number, [dark, , lit] = oak) {
  for (const timber of [false, true])
    for (let i = 0; i <= run; i++) {
      const [at, y] = [x + side * i, top + run - i]
      if (timber) {
        p.rect(dark, at - 2, y - 1, 4, 5)
        p.rect(lit, at - 2, y - 1, 4, 2)
      } else p.rect(ink, at - 4, y - 3, 8, 9)
    }
}

/** Dressed stone in courses, each block lit along its top. */
export function blocks(
  p: Pixels,
  view: Bounds,
  { left, right, top, bottom }: Bounds,
  [joint, dark, body, lit]: Ramp,
  [width, height]: readonly [number, number] = [24, 12],
  seed = 0,
) {
  p.rect(joint, left, top, right - left, bottom - top)
  for (
    let row = Math.max(0, Math.floor((view.top - top) / height));
    top + row * height < Math.min(bottom, view.bottom);
    row++
  ) {
    const y = top + row * height
    const tall = Math.min(height - 1, bottom - y)
    each(view, left - (row % 2 ? width / 2 : 0), right, width, (x, i) => {
      const from = Math.max(left, x)
      const wide = Math.min(right, x + width - 1) - from
      if (wide < 2) return
      const grain = noise(i * 31 + row, seed)
      p.rect(grain < 0.6 ? dark : body, from, y, wide, tall)
      p.rect(grain < 0.8 ? body : lit, from + 1, y, wide - 2)
      if (tall < 7) return
      p.rect('#100e242f', from, y + tall - 2, wide, 2)
      p.rect(joint, from + 1 + grain * (wide - 4), y + 3 + grain * 3, 2, 2)
      if (grain > 0.86) p.rect(lit, from + 3, y + 4, wide * 0.3)
    })
  }
}

/** A string between two nails. Returns how low it hangs in each column. */
export function cord(p: Pixels, x: number, y: number, end: number, drop: number) {
  const at = (column: number) => Math.round(y + drop * Math.sin((Math.PI * (column - x)) / (end - x)))
  for (let i = x; i <= end; i++) {
    p.rect(ink, i, at(i), 1, 3)
    p.rect('#b77a60', i, at(i))
  }
  for (const nail of [x, end]) p.rect(peach, nail - 1, y - 1, 3, 2)
  return at
}
