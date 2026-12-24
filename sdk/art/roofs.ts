import { ink } from './buildings.ts'
import { beam, cream, each, peach, post } from './joinery.ts'
import type { Palette } from './palette.ts'
import { noise, type Pixels } from './pixels.ts'
import type { Bounds } from '../world/types.ts'
import { riseOf, wallDepth, type Plan, type Storey } from './plans.ts'

// One column of tiles with its rafter, from the top of the covering down.
function tile(p: Pixels, x: number, y: number, along: number) {
  p.rect(ink, x, y - 2, 1, 17)
  p.rect('#9f454b', x, y, 1, 8)
  p.rect(along % 36 < 12 ? '#da6953' : along % 36 < 24 ? '#c95d50' : '#b55752', x, y, 1, 5)
  p.rect(peach, x, y)
  if (along % 12 < 1) p.rect('#652c40', x, y + 1, 1, 8)
  p.rect('#87414b', x, y + 11, 1, 2)
}

/** Rafters and tiles over the top storey, with boards and a king post in the gable. */
function gable(p: Pixels, plan: Plan, { left, right, top }: Storey, view: Bounds) {
  const [from, to] = [left - wallDepth, right + wallDepth]
  const middle = (from + to) / 2
  const rise = riseOf(plan, right - left)
  const over = (x: number) =>
    top + 6 - Math.round(Math.min(rise, ((to - from) / 2 + 14 - Math.abs(x - middle)) * 0.4))
  for (let x = Math.max(from - 14, view.left - 1); x <= Math.min(to + 14, view.right + 1); x++) {
    const y = over(x)
    if (x >= from && x < to) {
      p.rect('#34203a', x, y, 1, top - y)
      p.rect((x - from) % 10 === 0 ? '#201932' : '#4d293f', x, y, 1, top - y)
      if ((x - from) % 10 === 1) p.rect('#6d3a48', x, y, 1, top - y)
    }
    tile(p, x, y - 8, Math.floor(Math.abs(x - middle)))
  }
  const ends = to - from > 2 * rise * 2.5 + 60 ? [from + rise * 2.5, to - rise * 2.5] : [middle]
  for (const x of ends.map(Math.round)) {
    for (const side of [-1, 1])
      for (let i = 0; i < rise * 1.5; i++) {
        const y = over(x) + 16 + Math.round(i * 0.62)
        if (y > top - 3) break
        p.rect('#251a32', x + side * i, y, 1, 6)
        p.rect('#6d3a48', x + side * i, y + 1, 1, 2)
      }
    post(p, x, over(x) + 6, top + 4)
  }
  beam(p, from - 5, top - 1, to - from + 10)
}

// A parapet under a coping, with a cornice where it meets the wall.
function flat(p: Pixels, plan: Plan, { left, right, top }: Storey, view: Bounds) {
  const [from, to] = [left - wallDepth - 4, right + wallDepth + 4]
  const iron = plan.material === 'brick'
  const wood = plan.material === 'ship'
  p.rect(ink, from, top - 14, to - from, 23)
  const [dark, body, lit] = wood
    ? ['#5e3142', '#8a4549', '#b5644f']
    : iron
      ? ['#663445', '#844451', '#a5594f']
      : ['#3a3355', '#51466c', '#746486']
  each(view, from + 1, to - 1, iron ? 12 : 22, (x, i) => {
    const w = Math.min(iron ? 11 : 21, to - 1 - x)
    p.rect(i % 3 ? body : lit, x, top - 9, w, 9)
    p.rect(lit, x, top - 9, w)
    p.rect(dark, x, top - 2, w, 2)
  })
  p.rect(ink, from - 3, top - 15, to - from + 6, 6)
  p.rect(lit, from - 2, top - 14, to - from + 4, 4)
  p.rect(peach, from - 2, top - 14, to - from + 4)
  if (iron) {
    // A riveted girder carries the roof.
    p.rect('#46506f', from + 1, top, to - from - 2, 8)
    p.rect('#a5b5c4', from + 1, top, to - from - 2)
    p.rect('#67758f', from + 1, top + 6, to - from - 2, 2)
    each(view, from + 6, to - 6, 8, (x) => p.rect('#2b3150', x, top + 3, 2, 2))
  } else beam(p, from, top - 1, to - from)
  if (!wood) return
  // Deck beams with the rail of the open deck over them.
  each(view, from + 14, to - 14, 34, (x) => {
    p.rect(ink, x - 2, top - 38, 5, 24)
    p.rect('#87434a', x - 1, top - 37, 3, 23)
    p.rect(peach, x - 1, top - 37, 1, 23)
  })
  beam(p, from + 4, top - 42, to - from - 8)
}

/** Glass on iron ribs over a ring of stone. The panes are left clear for the sky behind. */
function dome(p: Pixels, plan: Plan, { left, right, top }: Storey, view: Bounds) {
  const middle = (left + right) / 2
  const half = (right - left) / 2 + wallDepth - 4
  const height = riseOf(plan, right - left)
  const wide = (up: number) => half * Math.sqrt(Math.max(0, 1 - (up / height) ** 2))
  for (let up = Math.max(0, top - view.bottom); up <= Math.min(height, top - view.top); up++) {
    const w = wide(up)
    const at = top - up
    p.rect('#1a1b3a4d', middle - w, at, 2 * w)
    // Each light of glass catches the sky along one edge.
    if (up % 27 > 21) p.rect('#ffe9c016', middle - w, at, 2 * w)
    if (up && up % 38 < 4) {
      p.rect(ink, middle - w, at, 2 * w)
      if (up % 38 === 2) p.rect('#b37972', middle - w + 3, at, 2 * w - 6)
    }
  }
  // A rib spans every column it crosses on its way to the next row. The outlines go down first,
  // so that no row cuts into the one beside it where the ribs lie flat.
  const ribs = (
    visit: (left: number, at: number, width: number, up: number, outer: boolean) => void,
  ) => {
    for (let up = Math.max(0, top - view.bottom); up <= Math.min(height, top - view.top); up++)
      for (const n of [-1, -0.71, -0.33, 0.33, 0.71, 1]) {
        const outer = Math.abs(n) === 1
        const ends = [middle + n * wide(up), middle + n * wide(up + 1)]
        const left = Math.round(Math.min(...ends) - (outer ? 3 : 2))
        const right = Math.round(Math.max(...ends) + (outer ? 3 : 2))
        visit(left, top - up, right - left, up, outer)
      }
  }
  ribs((left, at, width) => p.rect(ink, left - 2, at - 1, width + 4, 3))
  ribs((left, at, width, up, outer) => {
    p.rect('#655679', left, at, width)
    p.rect(outer ? peach : '#ab7788', left, at)
    if (up % 19 < 3) p.rect('#b75f52', left - 1, at, width + 2)
  })
  p.rect(ink, middle - 12, top - height - 9, 25, 11)
  p.rect('#b75f52', middle - 10, top - height - 8, 21, 8)
  p.rect(peach, middle - 10, top - height - 8, 21)
  flat(p, plan, { left, right, top } as Storey, view)
}

// Clumps of leaves that close over the trunk, lit from the west.
function crown(p: Pixels, c: Palette, { left, right, top }: Storey, view: Bounds, seed: number) {
  const [from, to] = [left - 46, right + 46]
  const middle = (from + to) / 2
  p.rect('#38213a', left - wallDepth, top - 8, right - left + 2 * wallDepth, 14)
  // A clump reaches past its own step, into the tiles on both sides.
  const wide = { left: view.left - 45, right: view.right + 45 }
  const clumps = (visit: (x: number, y: number, rx: number, ry: number, id: number) => void) => {
    for (const [row, lift] of [30, 15, 0].entries())
      each(wide, from + 52 - row * 26, to - 52 + row * 26, 27, (at, i) => {
        const grain = (n: number) => noise(i * 5 + n, seed + row)
        const x = at + 6 + grain(0) * 16
        const y = top - 3 - lift + Math.abs(x - middle) * 0.05 + grain(1) * 10
        visit(x, y, 17 + grain(2) * 15, 10 + grain(3) * 6, i * 3 + row)
      })
  }
  // All of its shade lies behind all of its leaves, so the clumps run together into one crown.
  clumps((x, y, rx, ry) => p.oval(c.deep, x, y + 4, rx + 3, ry + 2))
  clumps((x, y, rx, ry, id) => {
    const grain = (n: number) => noise(id * 31 + n, seed + 4)
    p.oval(c.leaf, x, y, rx, ry)
    // Sprays break the edge below and the light above.
    for (let k = 0; k < 7; k++) {
      const dx = (grain(k) * 2 - 1) * rx * 0.9
      const edge = ry * Math.sqrt(1 - (dx / rx) ** 2)
      p.rect(c.leaf, x + dx, y + edge - 1, 3, 2 + grain(k + 7) * 4)
      p.rect(c.deep, x + dx * 0.8 + 2, y + edge * 0.55, 3 + (k % 3), 2)
    }
    p.oval(c.moss, x - rx * 0.2, y - ry * 0.45, rx * 0.72, ry * 0.45)
    for (let k = 0; k < 14; k++) {
      const [a, b] = [(grain(k + 14) - 0.62) * rx * 1.5, (grain(k + 28) - 0.8) * ry * 1.2]
      p.rect(k % 4 ? (k % 2 ? c.grass : c.moss) : c.sunlit, x + a, y + b, 2 + (k % 3), 1 + (k % 2))
    }
  })
  // Ivy trails from the crown down the inside of the trunk.
  each(view, left + 14, right, 58, (x, i) => {
    const long = 14 + noise(i, seed + 6) * 22
    for (let k = 0; k < long; k += 2) {
      p.rect(c.leaf, x + 2 * Math.sin(k / 5), top + 4 + k, 2, 2)
      if (k % 6 === 0) p.rect(c.moss, x + (k % 4 ? 2 : -3), top + 4 + k, 4, 2)
    }
  })
}

// Nothing over it but a course of capping stones.
function open(p: Pixels, _: Plan, { left, right, top }: Storey, view: Bounds) {
  each(view, left - wallDepth - 2, right + wallDepth + 2, 20, (x, i) => {
    const y = top - 3 - Math.round(noise(i, 71) * 5)
    p.rect(ink, x, y - 1, 21, 9)
    p.rect('#746486', x + 1, y, 18, 6)
    p.rect(cream, x + 1, y, 12)
  })
}

export function drawRoof(p: Pixels, c: Palette, plan: Plan, storey: Storey, view: Bounds, seed: number) {
  if (plan.material === 'tree') return crown(p, c, storey, view, seed)
  if (plan.roof === 'dome') return dome(p, plan, storey, view)
  ;({ gable, flat, none: open })[plan.roof](p, plan, storey, view)
}

/** A sloping roof over the part of a storey that the one above leaves uncovered, from its wall down to the eave. */
export function leanTo(p: Pixels, high: number, low: number, top: number, view: Bounds) {
  const width = Math.abs(high - low)
  const rise = Math.max(12, Math.min(46, Math.round(width * 0.34)))
  const side = low > high ? 1 : -1
  // It starts behind the wall of the storey beside it, so no sky shows between them.
  for (let i = -4; i <= width + 12; i++) {
    const x = high + side * i
    if (x < view.left - 1 || x > view.right + 1) continue
    const y = top + 4 - Math.round(rise * Math.min(1, Math.max(-0.2, 1 - i / width)))
    if (y < top) p.rect('#34203a', x, y, 1, top - y)
    tile(p, x, y - 10, i)
  }
}
