import type { Bounds, Room } from '../world/types.ts'
import { ink } from './buildings.ts'
import { beam, blocks, each, knee, peach, post, slab, type Ramp, type Span } from './joinery.ts'
import { noise, type Pixels } from './pixels.ts'

/** The back wall of one storey, from the face of one end wall to the other. */
export interface Wall extends Bounds {
  p: Pixels
  /** The part a tile shows. */
  view: Bounds
  seed: number
  /** Where uprights stand, clear of doors, windows and stairs. */
  posts: number[]
  paper?: string
}

const iron: Ramp = ['#2b3150', '#46506f', '#67758f', '#a5b5c4']
const violet: Ramp = ['#3a3355', '#51466c', '#746486', '#cf9484']
const cellar: Ramp = ['#1f1c36', '#2c2641', '#40334e', '#5b4358']
const masonry: Ramp = ['#25223f', '#332e4f', '#494063', '#655478']
const brickwork: Ramp = ['#4a293f', '#663445', '#844451', '#a5594f']

/** Patterns a wall can be papered with, each a ground and two inks for its motif. */
const papers = {
  rose: ['#5c2f47', '#9a4a55', '#d98a68'],
  sage: ['#33474b', '#527061', '#9fae6d'],
  navy: ['#2b3357', '#48588a', '#c9a06b'],
  gold: ['#6d4544', '#a56c4a', '#e5b063'],
  plum: ['#46305a', '#6d4a7c', '#c186a0'],
} as const
export const wallpapers = Object.keys(papers)

/** The materials that take a wallpaper. */
export const papered: readonly Room['material'][] = ['timber', 'plaster']

function hang({ p, view, left, right }: Wall, paper: string, top: number, bottom: number) {
  const [ground, leaf, bloom] = papers[paper as keyof typeof papers] ?? papers.rose
  p.rect(ground, left, top, right - left, bottom - top)
  each(view, left + 3, right, 16, (x, i) => {
    p.rect(leaf + '58', x + 7, top, 2, bottom - top)
    for (let y = top + 6 + (i % 2) * 8; y < bottom - 6; y += 16) {
      p.rect(leaf, x - 2, y, 5)
      p.rect(leaf, x, y - 2, 1, 5)
      p.rect(bloom, x - 1, y - 1, 3, 2)
      p.rect(leaf, x - 1, y + 3, 1, 2)
    }
  })
  p.rect('#1d152d38', left, top, right - left, 4)
}

/** Upright boards under a rail. */
export function wainscot(
  { p, view, left, right, bottom }: Pick<Wall, 'p' | 'bottom'> & Span & { view: Span },
  height = 26,
) {
  p.rect('#3c2238', left, bottom - height, right - left, height)
  each(view, left, right, 9, (x) => {
    p.rect('#65394a', x + 1, bottom - height + 4, Math.min(8, right - x - 1), height - 4)
    p.rect('#8a4d50', x + 1, bottom - height + 4, 1, height - 4)
  })
  p.rect(ink, left, bottom - height - 1, right - left, 4)
  p.rect('#a95a50', left, bottom - height, right - left, 2)
  p.rect('#d98a62', left, bottom - height, right - left)
  p.rect(ink, left, bottom - 4, right - left, 4)
  p.rect('#87434a', left, bottom - 3, right - left, 2)
}

// Boards laid level, with knots, joints and pegs.
function timber(wall: Wall) {
  const { p, view, seed, left, right, top, bottom, posts, paper } = wall
  p.rect('#2b1932', left, top, right - left, bottom - top)
  for (let y = bottom - 10, row = 0; y > top - 10; y -= 10, row++) {
    if (y > view.bottom || y < view.top - 10) continue
    p.rect(noise(row, seed) < 0.5 ? '#522d41' : '#5c3143', left, y, right - left, 9)
    p.rect('#7a3f4c', left, y, right - left)
    each(view, left, right - 19, 17, (x, i) => {
      const grain = noise(i * 13 + row, seed + 1)
      p.rect('#3a2340', x, y + 2 + grain * 6, 2 + noise(i + row * 7, seed + 2) * 12)
      p.rect('#6d3a48', x + grain * 9, y + 2 + noise(i + row * 5, seed + 3) * 4, 5)
    })
    each(view, left + 26 + noise(row, seed + 4) * 50, right - 4, 78, (x) => {
      p.rect('#2b1932', x, y, 2, 10)
      p.rect('#91484d', x - 3, y + 4, 2)
      p.rect('#91484d', x + 4, y + 4, 2)
    })
  }
  if (paper) hang(wall, paper, top, bottom)
  if (paper) wainscot(wall)
  for (const x of posts) {
    for (const side of [-1, 1]) knee(p, x, top + 2, side, 25)
    post(p, x, top, bottom)
  }
}

// Dressed courses between columns, with blind arches in the bays.
function stone({ p, view, seed, left, right, top, bottom, posts }: Wall) {
  blocks(p, view, { left, right, top, bottom }, masonry, [24, 12], seed)
  const uprights = [left, ...posts, right]
  for (const [k, from] of uprights.entries()) {
    const to = uprights[k + 1]
    if (to === undefined || to - from < 70) continue
    const [middle, half] = [Math.round((from + to) / 2), Math.floor((to - from) / 2) - 14]
    // An arch stands out over each bay.
    for (let i = -half - 5; i <= half + 5; i++) {
      const lift = (r: number) => Math.round(Math.sqrt(Math.max(0, 1 - (i / r) ** 2)) * 24)
      const outer = top + 36 - lift(half + 6)
      const inner = Math.abs(i) <= half ? top + 38 - lift(half + 1) : top + 44
      p.rect(masonry[0], middle + i, outer - 1, 1, inner - outer + 2)
      p.rect(i % 9 ? violet[1] : masonry[0], middle + i, outer, 1, inner - outer)
      if (i % 9) p.rect('#9c7d8d', middle + i, outer)
    }
  }
  for (const x of posts) {
    p.rect(ink, x - 7, top, 15, bottom - top)
    p.rect(violet[1], x - 5, top, 11, bottom - top)
    p.rect(violet[2], x - 5, top, 4, bottom - top)
    p.rect('#c08a80', x - 4, top, 1, bottom - top)
    p.rect(violet[0], x + 4, top, 2, bottom - top)
    for (const [y, half] of [
      [top + 9, 9],
      [top + 36, 8],
      [bottom - 18, 8],
      [bottom - 8, 10],
    ]) {
      p.rect(ink, x - half, y, 2 * half + 1, 8)
      p.rect('#ad6461', x - half + 1, y + 1, 2 * half - 1, 5)
      p.rect(peach, x - half + 1, y + 1, 2 * half - 1)
    }
  }
}

// Lime plaster between dark studs and rails, braced corner to corner.
function plaster(wall: Wall) {
  const { p, view, seed, left, right, top, bottom, posts, paper } = wall
  const rail = top + Math.round((bottom - top) * 0.36)
  p.rect('#94666a', left, top, right - left, bottom - top)
  for (let y = Math.max(top, Math.floor(view.top / 5) * 5); y < Math.min(bottom, view.bottom); y += 5)
    each(view, left, right - 14, 13, (x, i) => {
      const grain = noise(i * 17 + y, seed)
      if (grain < 0.3) p.rect('#86595f', x + grain * 20, y + grain * 6, 4 + grain * 20, 2)
      if (grain > 0.8) p.rect('#a47672', x + grain * 6, y + 1, 7 * grain, 2)
    })
  if (paper) hang(wall, paper, rail, bottom)
  p.rect('#5d374c50', left, top, right - left, 12)
  const uprights = [left - 2, ...posts, right + 2]
  for (const [k, from] of uprights.entries()) {
    const to = uprights[k + 1]
    if (to === undefined) break
    // Crossed braces fill the panels over the rail.
    for (let x = from; x <= to; x++) {
      const y = Math.round(((x - from) / (to - from)) * (rail - top - 12))
      for (const at of [top + 8 + y, rail - 4 - y]) {
        p.rect(ink, x, at - 3, 1, 8)
        p.rect('#643a4b', x, at - 2, 1, 6)
        p.rect('#94554f', x, at - 2)
      }
    }
  }
  beam(p, left, rail, right - left, ['#4e2c42', '#643a4b', '#7b4650', '#a4684f'])
  wainscot(wall)
  for (const x of posts) post(p, x, top, bottom, ['#4e2c42', '#6d3f4d', '#8d5150', '#bd7759'])
}

// Small bond over relieving arches, on iron columns under a riveted girder.
function brick({ p, view, seed, left, right, top, bottom, posts }: Wall) {
  blocks(p, view, { left, right, top, bottom }, brickwork, [12, 6], seed)
  each(view, left + 34, right - 30, 68, (x, i) => {
    if (posts.some((at) => Math.abs(at - x) < 24)) return
    for (let k = -20; k <= 20; k++) {
      const y = top + 34 - Math.round(Math.sqrt(1 - (k / 24) ** 2) * 14)
      p.rect(brickwork[0], x + k, y - 1, 1, 9)
      if (k % 4) p.rect(i % 2 ? '#b5654f' : '#a95a50', x + k, y, 1, 7)
      if (k % 4) p.rect('#d98a62', x + k, y)
    }
  })
  // Plates at the ends of the tie rods.
  each(view, left + 34, right - 20, 136, (x) => {
    const y = top + 48
    p.rect(ink, x - 5, y - 1, 11, 3)
    p.rect(ink, x - 1, y - 5, 3, 11)
    p.rect(iron[2], x - 4, y, 9)
    p.rect(iron[2], x, y - 4, 1, 9)
    p.rect(iron[3], x, y)
  })
  for (const x of posts) {
    p.rect(ink, x - 4, top, 9, bottom - top)
    p.rect(iron[1], x - 3, top, 7, bottom - top)
    p.rect(iron[2], x - 2, top, 2, bottom - top)
    p.rect(iron[3], x - 2, top, 1, bottom - top)
    for (const side of [-1, 1])
      for (let i = 0; i < 13; i++) {
        p.rect(ink, x + side * (4 + i), top + 8, 1, 14 - i)
        if (i % 4) p.rect(iron[1], x + side * (4 + i), top + 9, 1, 11 - i)
      }
    for (const [y, half] of [
      [top + 22, 6],
      [bottom - 6, 7],
    ]) {
      p.rect(ink, x - half - 1, y, 2 * half + 3, 6)
      p.rect(iron[1], x - half, y + 1, 2 * half + 1, 4)
      p.rect(iron[3], x - half, y + 1, 2 * half + 1)
    }
  }
}

// Strakes on curved frames, with pitch in the seams.
function ship({ p, view, seed, left, right, top, bottom }: Wall) {
  p.rect('#251b34', left, top, right - left, bottom - top)
  for (let y = bottom - 9, row = 0; y > top - 9; y -= 9, row++) {
    // The planking turns paler where the hull leans out toward the light.
    const tone = ['#46303f', '#513543', '#5e3b46', '#694149'][Math.min(3, Math.floor(row / 3))]
    p.rect(tone, left, y, right - left, 8)
    p.rect('#7d4e4e', left, y, right - left)
    each(view, left + noise(row, seed) * 60, right - 4, 88, (x) => {
      p.rect('#251b34', x, y, 1, 8)
      for (const dx of [-4, 3]) for (const dy of [2, 5]) p.rect('#a5654f', x + dx, y + dy)
    })
  }
  each(view, left + 20, right - 10, 44, (x) => {
    for (let y = top; y < bottom; y++) {
      const bend = Math.round(5 * Math.sin((Math.PI * (y - top)) / (bottom - top)))
      p.rect(ink, x - 4 - bend, y, 10)
      p.rect('#6d3f45', x - 3 - bend, y, 8)
      p.rect('#955a4f', x - 3 - bend, y, 4)
      p.rect('#cf8760', x - 3 - bend, y)
      if ((y - top) % 18 === 9) p.rect(ink, x + 1 - bend, y, 2, 2)
    }
  })
  // A stringer ties the frames together.
  beam(p, left, bottom - 9, right - left, ['#4f3040', '#6d3f45', '#955a4f', '#cf8760'])
}

// The hollow of a living trunk: grain that wanders, old rings and shelves of fungus.
function tree({ p, view, seed, left, right, top, bottom, posts }: Wall) {
  p.rect('#38213a', left, top, right - left, bottom - top)
  each(view, left, right, 5, (x, i) => {
    const grain = noise(i, seed)
    const tone = grain < 0.35 ? '#4b2b40' : grain < 0.75 ? '#613645' : '#7a4549'
    for (let y = Math.max(top, view.top); y < Math.min(bottom, view.bottom); y += 4) {
      const sway = Math.round(3 * Math.sin(y / 17 + i * 0.7) + 2 * Math.sin(y / 7 + i))
      p.rect(tone, x + sway, y, 3, 4)
      if (grain > 0.55) p.rect('#96584f', x + sway, y, 1, noise(i * 7 + y, seed + 1) < 0.7 ? 4 : 1)
    }
  })
  each(view, left + 40, right - 30, 104, (x, i) => {
    const y = Math.round(top + 34 + noise(i, seed + 2) * 22)
    for (const [r, tone] of [
      [15, '#38213a'],
      [13, '#8a4f4c'],
      [10, '#5a3344'],
      [8, '#a5654f'],
      [5, '#5a3344'],
      [3, '#c5825c'],
    ] as const)
      p.oval(tone, x, y, r, r * 0.8)
  })
  // The fungus keeps clear of what stands or hangs before the wall.
  for (const at of posts)
    for (let k = 0; k < 3; k++) {
      const [x, y] = [at + (k % 2) * 5 - 2, bottom - 58 + k * 11]
      const half = 4 + k
      for (let j = 0; j < 5; j++) {
        const w = Math.round(half * Math.sqrt(1 - (j / 5) ** 2))
        p.rect(ink, x - w - 1, y + j, 2 * w + 3, 2)
        p.rect(['#ffe0a0', '#e0a06a', '#c5825c', '#8a4f4c', '#5a3344'][j], x - w, y + j, 2 * w + 1)
      }
    }
}

type Built = Exclude<Room['material'], 'cave'>

/** Each material is built in its own way. */
export const walls: Record<Built, (wall: Wall) => void> = { timber, stone, plaster, brick, ship, tree }

/** The walls under the ground, whatever stands over them. */
export function vault(wall: Wall) {
  const { p, view, seed, left, right, top, bottom, posts } = wall
  blocks(p, view, { left, right, top, bottom }, cellar, [24, 12], seed + 3)
  for (const x of posts) {
    for (const side of [-1, 1]) knee(p, x, top + 2, side, 20)
    post(p, x, top, bottom)
  }
  // Roots find their way between the stones.
  each(view, left + 22, right - 12, 47, (x, i) => {
    if (posts.some((at) => Math.abs(at - x) < 12)) return
    const long = 8 + noise(i, seed + 5) * 20
    for (let k = 0; k < long; k += 3)
      p.rect(k % 2 ? '#c06a55' : '#8a4650', x + 2 * Math.sin(k), top + 9 + k, 2, 3)
  })
}

/** The cut face of an end wall. */
export function pier(wall: Wall, material: Built, under: boolean, from: number, to: number) {
  const { p, view, seed, top, bottom } = wall
  const middle = Math.round((from + to) / 2)
  if (under || material === 'stone' || material === 'brick') {
    const ramp: Ramp = under
      ? ['#25223f', '#40334e', '#5b4358', '#7a5562']
      : material === 'stone'
        ? [violet[0], violet[1], violet[2], '#a08395']
        : ['#4a293f', '#7a3d48', '#9d5250', '#d07c5a']
    p.rect(ink, from - 1, top, to - from + 2, bottom - top)
    return blocks(
      p,
      view,
      { left: from, right: to, top, bottom },
      ramp,
      material === 'brick' && !under ? [9, 6] : [18, 12],
      seed + 9,
    )
  }
  if (material === 'plaster')
    return post(p, middle, top, bottom, ['#4e2c42', '#6d3f4d', '#8d5150', '#bd7759'])
  if (material === 'timber') return post(p, middle, top, bottom)
}

/** The floor people walk on, on the collision plane, with its joints and joists. */
export function floor(
  p: Pixels,
  view: Bounds,
  { left, right, y }: { left: number; right: number; y: number },
  material: Room['material'],
  { solid, seed }: { solid: boolean; seed: number },
) {
  const stony = material === 'stone' || material === 'brick' || solid
  const [dark, body, lit, edge] = stony ? slab : (['#5e3142', '#8a4549', '#b5644f', '#d77e5b'] as Ramp)
  p.rect(ink, left - 1, y, right - left + 2, 16)
  const step = material === 'brick' && !solid ? 16 : 24
  each(view, left, right, step, (x, i) => {
    const w = Math.min(step, right - x)
    p.rect(dark, x, y, w, 13)
    p.rect(body, x, y + 1, w - 1, 7)
    p.rect(lit, x, y + 1, w - 1, 3)
    p.rect(stony ? '#fac498' : peach, x, y, w)
    p.rect(edge, x, y + 1, w - 1)
    p.rect('#ffe9c0', x, y, Math.min(w, 3 + noise(i, seed) * 8))
    if (w < 12) return
    p.rect(ink, x + 2, y + 5, 2, 2)
    p.rect('#c17a63', x + 2, y + 7, 2)
    p.rect(ink, x + w - 1, y + 4, 1, 9)
    for (let k = 0; k < 3; k++)
      p.rect(dark, x + 5 + noise(i * 3 + k, seed) * (w - 10), y + 5 + k * 2, 2 + noise(k + i, seed) * 3)
  })
}
