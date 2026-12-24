import type { Environment } from '../simulation/types.ts'
import { glass, gold, ink } from './buildings.ts'
import type { ArtCache } from './cache.ts'
import { cream, Dusk, oak, peach } from './joinery.ts'
import type { Light } from './light.ts'
import { type Glazing, type Outlook, viewSize } from './outlook.ts'
import { noise, type Pixels } from './pixels.ts'

interface Pane {
  /** Half the width of the glass. */
  half: number
  tall: number
  /** Rows between the foot of the frame and the glass. */
  sill: number
  /** How far each row of the glass draws in from its full width, counted from the top. */
  inset?: (row: number) => number
}

const round = (r: number) => (row: number) =>
  r - Math.round(Math.sqrt(Math.max(0, r * r - (row - r + 0.5) ** 2)))

const panes: Record<string, Pane> = {
  window: { half: 15, tall: 34, sill: 6 },
  'tall-window': {
    half: 12,
    tall: 48,
    sill: 6,
    inset: (row) => (row < 12 ? round(12)(row) : 0),
  },
  'round-window': { half: 15, tall: 30, sill: 4, inset: round(15) },
  porthole: { half: 8, tall: 16, sill: 5, inset: round(8) },
  skylight: { half: 18, tall: 13, sill: 3, inset: (row) => 6 - Math.floor(row / 2) },
}

export const windowKinds = Object.keys(panes)
export const isWindow = (kind: string) => Object.hasOwn(panes, kind)

/** How far the frame and the sill reach to either side of the glass. */
const jamb = (kind: string) =>
  kind === 'window' || kind === 'tall-window' ? 5 : kind === 'porthole' ? 4 : 3

/** The size of a window with its frame and its sill. */
export function windowSize(kind: string) {
  const { half, tall, sill } = panes[kind]
  return { width: 2 * (half + jamb(kind)), height: tall + sill + (kind === 'porthole' ? 4 : 3) }
}

/** The glass row by row, as columns from the middle and a height above the foot of the frame. */
function rows(kind: string, visit: (left: number, up: number, width: number) => void) {
  const { half, tall, sill, inset } = panes[kind]
  for (let row = 0; row < tall; row++) {
    const cut = inset?.(row) ?? 0
    visit(cut - half, sill + tall - row, 2 * (half - cut))
  }
}

const brass = ['#7a4a50', '#a96859', '#dd8b50', gold] as const

function frame(p: Pixels, x: number, y: number, kind: string) {
  const { half, tall, sill } = panes[kind]
  const [dark, body, , edge] = kind === 'porthole' ? brass : oak
  const thick = kind === 'porthole' ? 4 : 3
  const top = y - sill - tall
  // The frame follows the glass, one ring at a time from the outside in.
  for (const [out, tone] of [
    [thick, ink],
    [thick - 1, dark],
    [thick - 2, body],
    [0, ''],
  ] as const) {
    for (let row = -out; row < tall + out; row++) {
      const within = Math.max(0, Math.min(tall - 1, row))
      const cut = panes[kind].inset?.(within) ?? 0
      // Rows past the ends of a round pane close over it.
      const past =
        panes[kind].inset && (row < 0 || row >= tall) ? Math.min(half - cut, Math.abs(row - within)) : 0
      const left = x - half + cut + past - out
      const wide = 2 * (half - cut - past + out)
      if (tone) p.rect(tone, left, top + row, wide)
      else p.ctx.clearRect(left - p.originX, top + row - p.originY, wide, 1)
    }
  }
  p.rect(
    edge,
    x - half + (panes[kind].inset?.(0) ?? 0),
    top - thick + 1,
    2 * (half - (panes[kind].inset?.(0) ?? 0)),
  )
  const bar = '#543548'
  const middle = kind === 'tall-window' ? 18 : Math.floor(tall / 2) - 1
  if (kind === 'porthole') {
    for (const [dx, dy] of [
      [-10, -1],
      [9, -1],
      [-1, -10],
      [-1, 9],
    ])
      p.rect(ink, x + dx, top + 8 + dy, 2, 2)
  } else {
    p.rect(bar, x - 1, top, 2, tall)
    if (kind === 'skylight') for (const dx of [-9, 8]) p.rect(bar, x + dx, top, 1, tall)
    else
      p.rect(
        bar,
        x - half + (panes[kind].inset?.(middle) ?? 0),
        top + middle,
        2 * (half - (panes[kind].inset?.(middle) ?? 0)),
        2,
      )
  }
  if (kind === 'window' || kind === 'tall-window') {
    p.rect(ink, x - half - 5, y - sill, 2 * half + 10, 5)
    p.rect(oak[2], x - half - 4, y - sill + 1, 2 * half + 8, 3)
    p.rect(peach, x - half - 4, y - sill + 1, 2 * half + 8)
    p.rect('#160f2850', x - half - 2, y - 1, 2 * half + 4)
  }
}

function stamp(p: Pixels, cache: ArtCache | undefined, kind: string, x: number, y: number) {
  const { half, tall, sill } = panes[kind]
  const [wide, high] = [half + 7, tall + sill + 5]
  if (cache)
    cache.stamp(p, 'frame/' + kind, x - wide, y - high, 2 * wide, high + 1, (b) =>
      frame(b, wide, high, kind),
    )
}

/** A window seen from outside, or in a picture of one. */
export function casing(p: Pixels, x: number, y: number, kind: string, lit: boolean, cache?: ArtCache) {
  const { pane, shine } = glass(lit)
  // Without a tile to cut it from, the frame is solid and the glass goes over it.
  if (!cache) {
    const { half, tall, sill } = panes[kind]
    p.rect(ink, x - half - 3, y - sill - tall - 3, 2 * half + 6, tall + sill + 2)
  }
  rows(kind, (left, up, width) => p.rect(up % 14 > 9 ? shine : pane, x + left, y - up, width))
  stamp(p, cache, kind, x, y)
}

interface Sight extends Glazing {
  outlook: Outlook
  /** What lies behind the wall is already painted, so the glass only opens it up. */
  open: boolean
  time: number
}

// Rain or snow close to the glass, which a small pane would otherwise seldom catch.
function falling({ p, storm, time, environment }: Sight, kind: string, x: number, y: number) {
  const { half, tall, sill, inset } = panes[kind]
  const wet = environment.rainIntensity > 0
  const long = wet ? 3 : 1
  for (let i = 0; i < storm * half; i++) {
    const row = Math.floor(
      (noise(i, x) * tall + time * (wet ? 60 + (i % 3) * 9 : 11 + (i % 3) * 4)) % tall,
    )
    const dx = Math.floor((noise(i, x + 1) * 2 - 1) * half)
    const cut = Math.max(inset?.(row) ?? 0, inset?.(Math.min(tall - 1, row + long - 1)) ?? 0)
    if (row + long > tall || dx < cut - half || dx >= half - cut) continue
    p.rect(wet ? '#c7faffa0' : cream, x + dx, y - sill - tall + row, 1, long)
  }
}

/** A window with the hour and the weather in it. */
export function glaze(sight: Sight, kind: string, x: number, y: number) {
  const { p, cache, outlook, open } = sight
  const { ctx } = p
  const { half, tall, sill } = panes[kind]
  if (open)
    rows(kind, (left, up, width) => ctx.clearRect(x + left - p.originX, y - up - p.originY, width, 1))
  else {
    ctx.save()
    ctx.beginPath()
    rows(kind, (left, up, width) => ctx.rect(x + left - p.originX, y - up - p.originY, width, 1))
    ctx.clip()
    outlook.paint(
      sight,
      x - viewSize.width / 2,
      y - sill - viewSize.height + Math.max(0, 8 - tall / 8),
      x,
    )
    ctx.restore()
  }
  falling(sight, kind, x, y)
  // A pale streak lies across the glass.
  rows(kind, (left, up, width) => {
    const at = Math.round((up - sill) * 0.6 - half * 0.4)
    const from = Math.max(left, at - 5)
    const to = Math.min(left + width, at)
    if (to > from) p.rect(cream + '1f', x + from, y - up, to - from)
  })
  stamp(p, cache, kind, x, y)
}

/** A roof that a skylight goes through. */
export interface Roofing {
  /** The underside of the beams below it. */
  ceiling: number
  /** How thick its covering is. */
  depth: number
  /** The top of the covering in a column. */
  edge(x: number): number
}

/** Glass let into the slope of a roof, over a boarded shaft down through the loft to the ceiling. */
export function skylight(p: Pixels, x: number, { ceiling, depth, edge }: Roofing, night: number) {
  p = new Dusk(p, night)
  const half = panes.skylight.half - 1
  for (let dx = -half - 3; dx <= half + 3; dx++) {
    const [at, top] = [x + dx, edge(x + dx)]
    const foot = top + depth
    const jamb = Math.abs(dx) > half
    if (foot < ceiling) {
      p.rect(jamb ? ink : dx % 6 ? '#8a5a5c' : '#6d3f4d', at, foot, 1, ceiling - foot)
      if (Math.abs(dx) === half + 2) p.rect(oak[2], at, foot, 1, ceiling - foot)
    }
    if (jamb || dx % 12 === 0) {
      p.rect(ink, at, top - 1, 1, depth + 2)
      if (Math.abs(dx) === half + 2) p.rect(oak[2], at, top, 1, depth)
    } else {
      p.ctx.clearRect(at - p.originX, top + 2 - p.originY, 1, depth - 4)
      if ((dx + 40) % 12 > 7) p.rect(cream + '1f', at, top + 2, 1, depth - 4)
      p.rect(ink, at, foot - 3, 1, 4)
    }
    p.rect(ink, at, top - 1, 1, 4)
    p.rect(peach, at, top)
    p.rect(oak[2], at, top + 1)
    p.rect(oak[2], at, foot - 2)
    // The trimmed edge of the hole in the ceiling.
    p.rect(ink, at, ceiling - 2, 1, 4)
    p.rect(peach, at, ceiling - 1)
    p.rect(oak[2], at, ceiling)
  }
}

/** Where the light of a window comes in, down to the floor under it. Glass in a roof lights the loft. */
export function paneOf(kind: string, x: number, level: number, floor: number) {
  const { half, tall, sill } = panes[kind]
  return { x, y: level - sill - Math.round(tall / 3), half, floor }
}

/** Daylight or moonlight that falls in, weaker through cloud. */
export function daylight(
  kind: string,
  x: number,
  y: number,
  { darkness }: Pick<Environment, 'darkness'>,
  storm: number,
): Light {
  const { half, tall, sill } = panes[kind]
  return {
    x,
    y: y - sill - Math.round(tall / 2),
    radius: 26 + half * 2,
    color: darkness > 0.5 ? '#90bafa' : '#ffd9a0',
    power: (darkness > 0.5 ? 0.45 : 0.7) * (1 - 0.4 * storm),
    glow: 0.45,
    flicker: 0,
  }
}
