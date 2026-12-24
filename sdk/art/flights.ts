import { flightsOf, openingOf, walked, type Flight } from '../world/flights.ts'
import type { Bounds, CompiledWorld, PlacedEntity } from '../world/types.ts'
import { chain, ink, stake, trim, wood } from './buildings.ts'
import type { ArtCache } from './cache.ts'
import { peach } from './joinery.ts'
import type { Palette } from './palette.ts'
import { Pixels } from './pixels.ts'

/** A way between two floors that is climbed in place. */
export interface Climb extends Pick<Flight, 'id' | 'via'> {
  foot: PlacedEntity
  head: PlacedEntity
  /** The columns of the floor at its head where nothing may stand. */
  opening?: readonly [from: number, to: number]
}

/** The level of whatever is solid under a tread in one column. */
type Ground = (x: number, y: number) => number

/** Half the width of a tread. */
const half = 14
// How far each reaches to either side of its line.
const reach: Record<Climb['via'], number> = {
  stairs: half + 1,
  steps: half + 1,
  lift: half + 5,
  ladder: 12,
  rope: 12,
  vine: 12,
}

/** The climbs of a region, from its links that join two of its own floors. */
export function climbsIn(map: CompiledWorld, region: string): Climb[] {
  const found: Climb[] = []
  for (const flight of flightsOf(map).values()) {
    const { id, via, lower, upper } = flight
    const rise = lower.y - upper.y
    if (lower.region !== region || rise < 4) continue
    const { left, right } = openingOf(flight)
    found.push({
      id,
      via,
      foot: lower,
      head: upper,
      opening:
        via === 'steps' || rise < 40
          ? undefined
          : [Math.round(left) - reach[via], Math.round(right) + reach[via]],
    })
  }
  return found
}

/** The part of the upper floor that is cut away. A flight comes up in front of the rest. */
export const wellOf = ({ via, head }: Climb) =>
  [Math.round(head.x) - reach[via], Math.round(head.x) + reach[via] + 1] as const

const treadCount = (via: Climb['via'], rise: number) =>
  Math.max(1, Math.round(rise / (via === 'steps' ? 6 : 7)))

/** The treads of a flight from the lowest up. The last one is level with the floor at its head. */
export function treadsOf({ foot, head, via }: Pick<Climb, 'foot' | 'head' | 'via'>) {
  const rise = foot.y - head.y
  const count = treadCount(via, rise)
  const run = Math.abs(head.x - foot.x) / count
  const wide = Math.max(half, Math.ceil(run / 2) + 2)
  return Array.from({ length: count }, (_, i) => ({
    x: Math.round(foot.x + ((head.x - foot.x) * (i + 1)) / count),
    y: Math.round(foot.y - (rise * (i + 1)) / count),
    half: wide,
  }))
}

function stairs(p: Pixels, climb: Climb) {
  const [x1, y1, x2, y2] = [climb.foot.x, climb.foot.y, climb.head.x, climb.head.y].map(Math.round)
  const treads = treadsOf(climb)
  const side = x2 < x1 ? 1 : -1
  // From the head down, so that each tread stands before the one over it.
  for (const { x, y, half } of [...treads].reverse()) {
    p.rect(ink, x - half, y, 2 * half + 1, Math.min(15, y1 - y))
    p.rect('#443c5c', x - half + 1, y + 2, 2 * half - 1, 4)
    p.rect('#63557a', x - half + 1, y + 1, 2 * half - 1, 3)
    p.rect(peach, x - half + 1, y, 2 * half - 1)
    p.rect('#e59a70', x - half + 1, y + 1, 2 * half - 1)
  }
  // The rail runs along the open side, on balusters that stand on the treads.
  const level = (x: number) =>
    x1 === x2 ? y1 : y1 + (y2 - y1) * Math.max(0, Math.min(1, (x - x1) / (x2 - x1)))
  const [start, end] = [x1 + side * (half - 2), x2 + side * (half - 2)]
  const over = (x: number) => Math.round(level(x - side * (half - 2)) - 17)
  if (Math.abs(end - start) < 8) return
  for (const [i, { x, y }] of treads.entries()) {
    const at = x + side * (half - 3)
    if (i % 2 === 0) p.rect('#8d5450', at, over(at), 1, y - over(at))
  }
  const [from, to] = [Math.min(start, end), Math.max(start, end)]
  const steep = Math.ceil((y1 - y2) / (to - from)) + 1
  for (let x = from; x <= to; x++) {
    p.rect(ink, x, over(x) - 1, 1, steep + 3)
    p.rect('#e8a674', x, over(x), 1, steep)
  }
  for (const [x, y] of [
    [start, y1],
    [end, y2],
  ]) {
    p.rect(ink, x - 3, y - 22, 7, 22)
    p.rect(wood, x - 2, y - 20, 5, 20)
    p.rect('#c17a63', x - 2, y - 20, 2, 20)
    p.rect(ink, x - 4, y - 23, 9, 4)
    p.rect(peach, x - 3, y - 22, 7)
  }
}

// Solid to the ground, like the steps of a bank or a church. Each column goes down as far as the land there.
function steps(p: Pixels, c: Palette, climb: Climb, ground: Ground) {
  const top = Math.round(climb.head.y)
  const rising = Math.sign(climb.head.x - climb.foot.x)
  for (const { x, y, half } of treadsOf(climb).reverse())
    for (let at = x - half; at <= x + half; at++) {
      const deep = ground(at, y) - y
      // Where the land rises over a tread, the bank hides it.
      if (deep < 0) continue
      // A step runs on into the ones over it.
      const edge = Math.abs(at - x) === half && (y === top || Math.sign(at - x) !== rising)
      p.rect(edge ? ink : c.soil, at, y, 1, deep + 2)
      p.rect(ink, at, y + deep + 2)
      if (edge) continue
      // Laid in courses, whose joints run on from one step into the next.
      for (let row = Math.ceil((y + 5) / 9); row * 9 < y + deep; row++) {
        p.rect(ink, at, row * 9)
        if ((at + (row % 2 ? 7 : 0)) % 14 === 0)
          p.rect(ink, at, row * 9, 1, Math.min(9, y + deep - row * 9))
      }
      p.rect(c.stone, at, y, 1, Math.min(4, deep))
      p.rect('#dcb792', at, y)
    }
}

/** How high the feet of someone part of the way up are: on the nearest tread, or anywhere on a ladder. */
export function footOn(flight: Flight, at: number) {
  const { via, lower, upper } = flight
  const rise = lower.y - upper.y
  if (!walked(via)) return lower.y - rise * at
  const count = treadCount(via, rise)
  return Math.round(lower.y - (rise * Math.round(at * count)) / count)
}

/** The middle of a climb in each row from its head down to its foot. */
function rows({ foot, head }: Climb, visit: (x: number, y: number, i: number) => void, above = 0) {
  const rise = Math.round(foot.y - head.y)
  for (let i = -above; i < rise; i++)
    visit(Math.round(head.x + ((foot.x - head.x) * Math.max(0, i)) / rise), Math.round(head.y) + i, i)
}

function ladder(p: Pixels, _: Palette, climb: Climb) {
  rows(
    climb,
    (x, y) => {
      for (const side of [-11, 8]) {
        p.rect(ink, x + side - 1, y, 5)
        p.rect('#a35d51', x + side, y, 3)
        p.rect(peach, x + side, y)
      }
    },
    16,
  )
  rows(climb, (x, y, i) => {
    if (i % 8 !== 3) return
    p.rect(ink, x - 9, y - 1, 19, 4)
    p.rect('#c17a63', x - 8, y, 17, 2)
    p.rect(peach, x - 8, y, 17)
  })
}

// Both hang from a post that stands on the floor at their head.
function hanging(p: Pixels, c: Palette, climb: Climb) {
  const [x, y] = [Math.round(climb.head.x), Math.round(climb.head.y)]
  if (climb.via === 'rope') {
    stake(p, x - 9, y - 16, 2, 16)
    for (let i = 0; i < 9; i++) p.rect(i % 2 ? '#c9895d' : '#ead4a0', x - 8 + i, y - 11 + i, 2, 2)
  }
  rows(climb, (x, y, i) => {
    if (climb.via === 'rope') {
      p.rect(ink, x - 1, y, 4)
      p.rect(i % 4 < 2 ? '#c9895d' : '#ead4a0', x, y, 2)
      if (i % 16 === 8) {
        p.rect(ink, x - 2, y - 2, 6, 5)
        p.rect('#ead4a0', x - 1, y - 1, 4, 3)
      }
      return
    }
    for (const [k, sway] of [-3, 2].entries()) {
      const at = x + sway + Math.round(2 * Math.sin(i / 7 + k * 2))
      p.rect(c.leaf, at - 1, y, 3)
      p.rect(c.moss, at, y)
      if ((i + k * 5) % 9 === 0) {
        p.rect(c.moss, at + (k ? 1 : -4), y, 4, 2)
        p.rect(c.grass, at + (k ? 2 : -4), y - 1, 3)
      }
    }
  })
}

// Two guides under a wheel, with the cable between them. The car rides in front.
function lift(p: Pixels, _: Palette, climb: Climb) {
  const x = Math.round(climb.head.x)
  const [top, bottom] = [Math.round(climb.head.y) - 42, Math.round(climb.foot.y)]
  for (const side of [-17, 14]) {
    p.rect(ink, x + side - 1, top, 6, bottom - top)
    p.rect(wood, x + side, top, 4, bottom - top)
    p.rect(trim, x + side, top, 1, bottom - top)
  }
  p.rect(ink, x - 21, top - 5, 43, 8)
  p.rect(wood, x - 20, top - 4, 41, 5)
  p.rect(trim, x - 20, top - 4, 41)
  p.oval(ink, x, top + 4, 7)
  p.oval('#76677e', x, top + 4, 5)
  p.oval(ink, x, top + 4, 2)
}

/** The car of a lift, hung from its wheel and level with a floor at y. */
export function car(p: Pixels, { head }: Climb, y: number) {
  const x = Math.round(head.x)
  const top = Math.round(head.y) - 34
  y = Math.round(y)
  chain(p, x, top, y - 30)
  p.rect(ink, x - 13, y - 31, 27, 3)
  for (const side of [-13, 11]) {
    p.rect(ink, x + side, y - 30, 3, 30)
    p.rect('#a35d51', x + side + 1, y - 29, 1, 28)
  }
  p.rect(ink, x - 14, y, 29, 5)
  p.rect(wood, x - 13, y + 1, 27, 3)
  p.rect(peach, x - 13, y, 27)
}

const painters: Record<Climb['via'], (p: Pixels, c: Palette, climb: Climb, ground: Ground) => void> = {
  stairs: (p, _, climb) => stairs(p, climb),
  steps,
  ladder,
  rope: hanging,
  vine: hanging,
  lift,
}

/** Whether any part of a climb lies in a view. */
export const showsIn = ({ foot, head }: Climb, { left, top, right, bottom }: Bounds) =>
  Math.min(foot.x, head.x) - 30 < right &&
  Math.max(foot.x, head.x) + 30 > left &&
  head.y - 50 < bottom &&
  foot.y + 8 > top

/** Paint a climb. `ground` finds what solid steps stand on, and is the level of their foot unless given. */
export function drawClimb(
  p: Pixels,
  c: Palette,
  climb: Climb,
  ground: Ground = () => Math.round(climb.foot.y),
) {
  painters[climb.via](p, c, climb, ground)
}

/** Paint the climbs of a room, which stand before its walls and whatever hangs there. */
export function drawClimbs(p: Pixels, c: Palette, cache: ArtCache, climbs: Climb[], view: Bounds) {
  for (const climb of climbs) {
    if (!showsIn(climb, view)) continue
    const [left, right] = [Math.min(climb.foot.x, climb.head.x), Math.max(climb.foot.x, climb.head.x)]
    const [x, y] = [Math.round(left) - 30, Math.round(climb.head.y) - 50]
    const [width, height] = [Math.round(right) - x + 30, Math.round(climb.foot.y) - y + 8]
    cache.stamp(p, 'climb/' + climb.id, x, y, width, height, (b) =>
      drawClimb(new Pixels(b.ctx, b.originX + x, b.originY + y), c, climb),
    )
  }
}
