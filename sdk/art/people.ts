import type { PlacedEntity } from '../world/types.ts'
import { ink, trim, wood } from './buildings.ts'
import type { ArtCache } from './cache.ts'
import {
  builds,
  compose,
  frameOf,
  framesIn,
  handOf,
  lengthOf,
  paintCells,
  ramp,
  recline,
  room,
  strideFrames,
  type Figure,
  type Stance,
} from './figure.ts'
import { sampleFooting, type Ground } from './footing.ts'
import { candle, type Light } from './light.ts'
import { activityOf, lookOf, type Activity, type Dressed } from './looks.ts'
import type { Palette } from './palette.ts'
import { noise, Pixels } from './pixels.ts'

/** Lanterns in the hand that a frame can hold, on top of `lightLimit`. */
export const lanternLimit = 12

/** What a person finds around them. */
export interface Surroundings {
  /** The painted ground in each column. */
  ground: Ground
  /** Height of the bench or bed at the spot, if there is one. */
  perch?: number
  /** The middle of the bed at the spot, and which way someone lies in it. */
  bed?: { x: number; dir: 1 | -1 }
  /** The level of the counter someone serves from behind. */
  counter?: number
  /** Where the nearest fire to cook at burns. */
  hearth?: number
  /** That fire is a stove, with the pot on its hob. */
  hob?: boolean
  /** Boards or stone, where nothing grows and a fire needs something under it. */
  floored?: boolean
  /** Whether furniture leaves the columns from one to another free. */
  clear?(from: number, to: number): boolean
  /** Turns a second kind of work at the same spot to the other side of it. */
  turned?: boolean
  /** Speaking in the open conversation. */
  talking?: boolean
  /** How far a step behind a counter has raised someone on their way along it. */
  raised?: number
  /** Going hand over hand up a ladder or a rope. */
  climbing?: boolean
  /** The level of open water in a column below a height, if a line dropped there, or over the side of a deck, would reach it. */
  water?: (x: number, above: number, aside: boolean) => number | undefined
}

interface Cast {
  x: number
  y: number
}

/** Everything about a person in one frame. */
export interface Bearing {
  look: Dressed
  stance: Stance
  activity: Activity
  frame: number
  dir: 1 | -1
  x: number
  y: number
  /** The bottom of the torso, which the legs hang from. */
  hip: number
  seated: boolean
  /** Raised off the ground by a seat or bed that is already there. */
  perch?: number
  /** The level of a counter that hides everything below it. */
  counter?: number
  climbing?: boolean
  /** Where a fishing line meets the water. */
  cast?: Cast
}

const sitting: ReadonlySet<Activity> = new Set(['sit', 'fish', 'mend', 'play-music'])
/** The ground that a thing worked at takes up before the person, in pixels from the spine. */
const plots: Partial<Record<Activity, readonly [from: number, to: number]>> = {
  cook: [4, 19],
  chop: [7, 21],
  tend: [7, 21],
  paint: [7, 22],
  lean: [1, 12],
  sweep: [1, 9],
}
/** Work that leaves both hands free to greet and talk with. */
const idle: ReadonlySet<Activity> = new Set(['stand', 'wave', 'cook', 'paint', 'lean'])
/** Half of a stride, from where a foot lands to where it lifts. */
const step = 8
// A step or riser taller than this belongs to another floor, unless a slope leads there.
const reachable = 10
/** The ground at a place near someone standing at (x, y). */
function groundNear(around: Surroundings, x: number, y: number, at: number) {
  const level = around.ground(at)
  return level !== undefined && near(level, y, at - x) ? level : y
}
const near = (level: number, y: number, dx: number) =>
  Math.abs(level - y) <= reachable + Math.abs(dx) / 2

/** Whether the same floor runs on under every column from one to another. */
function carries(around: Surroundings, x: number, y: number, from: number, to: number) {
  for (let at = Math.min(from, to); at <= Math.max(from, to); at++) {
    const level = around.ground(at)
    if (level === undefined || !near(level, y, at - x)) return false
  }
  return true
}

/** The nearest place that carries a base from end to end, so that none of it hangs over an edge. */
function settle(around: Surroundings, x: number, y: number, [from, to]: readonly [number, number]) {
  for (let step = 0; step <= 24; step++)
    for (const at of [x + step, x - step]) if (carries(around, x, y, at + from, at + to)) return at
}

/** The side with room for work: on the ground, then clear of furniture, then as preferred. */
function sideFor(
  around: Surroundings,
  x: number,
  y: number,
  plot: readonly [number, number],
  first: 1 | -1,
) {
  const [from, to] = plot
  const sides = ([first, -first] as (1 | -1)[]).filter((dir) =>
    carries(around, x, y, x + dir * from, x + dir * to),
  )
  return sides.find((dir) => around.clear?.(x + dir * from, x + dir * to) ?? true) ?? sides[0]
}

const phases = new Map<string, number>()
// Two people at the same work never move as one.
function phaseOf(id: string) {
  let phase = phases.get(id)
  if (phase === undefined) {
    let n = 7
    for (const char of id) n = Math.imul(n ^ char.codePointAt(0)!, 0x01000193)
    phase = Math.floor(noise(n, 11) * 1200)
    if (phases.size > 1024) phases.clear()
    phases.set(id, phase)
  }
  return phase
}

/** Decide how a person stands, from the simulation alone. `ticks` is 0 under reduced motion. */
export function bearingOf(actor: PlacedEntity, around: Surroundings, ticks: number): Bearing {
  let look = lookOf(actor)
  const walking = !!actor.walking && ticks > 0
  let activity = actor.walking && !walking ? 'stand' : activityOf(actor.activity)
  const phase = phaseOf(actor.id)
  let dir = actor.dir ?? -1
  let x = Math.round(actor.x)
  let y = Math.round(actor.y)
  const plot = walking ? undefined : plots[activity]
  if (plot) {
    let first: 1 | -1 = (phase % 2 === 0) === !!around.turned ? 1 : -1
    if (activity === 'sweep') first = dir
    if (activity === 'cook' && around.hearth !== undefined) first = around.hearth < x ? -1 : 1
    const side = sideFor(around, x, y, plot, first)
    // At the tip of a ledge there is no room for anything but the person.
    if (side) dir = side
    else activity = 'stand'
  }
  let cast: Cast | undefined
  if (!walking && activity === 'fish') {
    const found = castFrom(look, x, y, dir, around)
    if (found) ({ dir, cast } = found)
    else {
      // Away from the water the line stays wound on the rod.
      look = angler(look)
      activity = 'stand'
    }
  }
  let stance: Stance = 'activity'
  // Held still for reduced motion, they still hold on.
  const climbing = !!actor.walking && !!around.climbing
  if (climbing) stance = 'reach'
  else if (walking) stance = 'walk'
  else if (around.talking && (idle.has(activity) || activity === 'sit')) stance = 'talk'
  else if (actor.greeting && idle.has(activity)) stance = 'greet'
  else if (actor.working) stance = 'reach'
  let seated = !walking && sitting.has(activity)
  const lying = !walking && activity === 'sleep'
  const perch = seated || lying ? around.perch : undefined
  if (lying && around.bed) ({ x, dir } = around.bed)
  if ((seated || lying) && perch === undefined) {
    const long = lengthOf(look) + 3
    const base = seated ? ([-7, 7] as const) : dir > 0 ? ([-18, long] as const) : ([-long, 18] as const)
    const at = settle(around, x, y, base)
    if (at === undefined) {
      seated = false
      activity = 'stand'
    } else {
      y = groundNear(around, x, y, at)
      x = at
    }
  }
  const { leg } = builds[look.body]
  // A stool is as high as the hip, so the legs still reach the ground.
  const counter = !walking && activity === 'serve' ? around.counter : undefined
  // Behind a counter they stand on a step, so that it comes up to the waist.
  const hip =
    counter === undefined
      ? y - (around.raised ?? 0) - (perch ?? (seated ? Math.max(5, Math.min(6, leg)) : leg))
      : Math.min(y - leg, counter)
  let frame = 0
  if (climbing) frame = walking ? Math.floor(stride(y) / step) % framesIn(stance, activity) : 0
  else if (walking) frame = Math.floor(stride(x * dir) / 2) % strideFrames
  // The axe rests in the log while somebody passes.
  else if (activity === 'chop' && (actor.greeting || around.talking)) frame = 4
  else if (ticks) frame = frameOf(stance, activity, ticks + phase)
  return { look, stance, activity, frame, dir, x, y, hip, seated, perch, counter, climbing, cast }
}

const anglers = new WeakMap<Dressed, Dressed>()
function angler(look: Dressed) {
  let held = anglers.get(look)
  if (!held) anglers.set(look, (held = { ...look, prop: 'rod' }))
  return held
}

const stride = (distance: number) => ((distance % (2 * step)) + 2 * step) % (2 * step)

// Look for open water ahead of the rod and then behind, no further than a gentle throw. In the
// middle of a bridge the line goes over the side.
function castFrom(
  look: Dressed,
  x: number,
  y: number,
  facing: 1 | -1,
  { water }: Surroundings,
): { dir: 1 | -1; cast: Cast } | undefined {
  if (!water) return
  const { tip } = handOf(look, 'activity', 'fish', 0)
  for (const aside of [false, true])
    for (const dir of [facing, -facing as 1 | -1])
      for (let out = 2; out <= 58; out += 8) {
        const at = x + dir * (tip.x + out)
        const level = water(at, y - 24, aside)
        if (level !== undefined && level > y - 4) return { dir, cast: { x: at, y: level } }
      }
}

/** Paints from a person's own point of view: x counts forward from the spine. */
class Turned extends Pixels {
  private at: number
  private dir: 1 | -1

  constructor(p: Pixels, x: number, dir: 1 | -1) {
    super(p.ctx, p.originX, p.originY)
    this.at = x
    this.dir = dir
  }

  override rect(color: string, x: number, y: number, width = 1, height = 1) {
    x = Math.round(x)
    width = Math.round(width)
    super.rect(color, this.dir > 0 ? this.at + x : this.at - x - width + 1, y, width, height)
  }
}

interface Scene {
  p: Pixels
  /** The ground in each column forward from the spine. */
  ground: (dx: number) => number
  /** The highest ground under a base. */
  rest: (from: number, to: number) => number
}

function sceneOf(p: Pixels, { x, y, dir }: Bearing, around: Surroundings): Scene {
  const ground = (dx: number) => groundNear(around, x, y, x + dir * dx)
  return {
    p: new Turned(p, x, dir),
    ground,
    rest(from, to) {
      let top = Infinity
      for (let dx = from; dx <= to; dx++) top = Math.min(top, ground(dx))
      return top
    },
  }
}

const sole = '#241c33'
const leather = ramp('#7d4a41')

/** A boot whose sole follows the ground in every column, down to the lowest step it can bend to. */
function boot({ p, ground, rest }: Scene, ankle: number, lift: number, far: boolean) {
  const top = rest(ankle - 1, ankle + 2)
  for (let dx = ankle - 1; dx <= ankle + 2; dx++) {
    const y = Math.min(ground(dx), top + 2) - lift
    p.rect(sole, dx, y - 1)
    p.rect(
      far ? leather.dark : dx < ankle ? leather.light : leather.base,
      dx,
      top - lift - 2,
      1,
      y - 1 - (top - lift - 2),
    )
  }
  p.rect(sole, ankle - 2, top - lift - 2, 1, 2)
  return top - lift - 2
}

function shin(
  p: Pixels,
  color: string,
  from: number,
  hip: number,
  ankle: number,
  foot: number,
  bend: number,
) {
  const rows = foot - hip
  for (let y = 0; y < rows; y++) {
    const t = (y + 0.5) / rows
    const x = Math.round(from + (ankle - from) * t + bend * Math.sin(Math.PI * t))
    p.rect(ink, x - 1, hip + y, 4)
    p.rect(color, x, hip + y, 2)
  }
}

/** Both legs from the hip to wherever the ground is under each foot. */
function legs(scene: Scene, { look, stance, seated, climbing, x, y, hip, dir, activity }: Bearing) {
  const { p } = scene
  const { outfit, palette } = look
  const skirted = outfit === 'dress' || outfit === 'robe'
  const tone = ramp(skirted ? '#5a4257' : palette.bottom)
  if (seated) {
    // Thighs along the seat, then down to feet flat on the ground.
    for (const far of [true, false]) {
      const color = far ? tone.dark : tone.base
      const knee = far ? 5 : 4
      const foot = boot(scene, knee, 0, far)
      const start = hip - 1
      if (foot > start + 2) shin(p, color, knee, start + 2, knee, foot, 0)
      p.rect(ink, 0, start - 1, knee + 3, 5)
      p.rect(color, 0, start, knee + 2, 3)
    }
    return
  }
  const crossed = stance === 'activity' && activity === 'lean'
  for (const far of [true, false]) {
    let ankle = crossed ? (far ? -1 : -4) : far ? 1 : -3
    let lift = 0
    if (climbing) lift = stride(y + (far ? step : 0)) < step ? 4 : 0
    if (stance === 'walk') {
      // The planted foot stays where it is while the body passes over it.
      const at = stride(x * dir + (far ? step : 0))
      const swing = at - step
      ankle = (swing < 0 ? step / 2 - at : swing - step / 2) - 1
      lift = swing > 0 ? Math.round(2 * Math.sin((Math.PI * swing) / step)) : 0
    }
    const foot = boot(scene, ankle, lift, far)
    shin(
      p,
      far ? tone.dark : tone.base,
      far ? 0 : -2,
      Math.min(hip, foot - 1),
      ankle,
      foot,
      lift ? 1 : 0,
    )
  }
}

const board = ramp('#b86f4c')

function stool({ p, ground }: Scene, top: number) {
  for (const dx of [-5, 3]) {
    const foot = Math.max(ground(dx), ground(dx + 2))
    p.rect(ink, dx - 1, top + 2, 4, foot - top - 2)
    p.rect(wood, dx, top + 2, 2, foot - top - 2)
  }
  p.rect(ink, -7, top - 1, 14, 5)
  p.rect(board.base, -6, top, 12, 3)
  p.rect(board.light, -6, top, 12)
}

// A post at the height of the elbow, sunk into the ground.
function rail({ p, ground }: Scene, x: number, top: number) {
  const foot = Math.max(ground(x - 2), ground(x + 3))
  p.rect(ink, x - 2, top, 6, foot - top)
  p.rect(wood, x - 1, top + 1, 4, foot - top - 1)
  p.rect(trim, x - 1, top + 1, 1, foot - top - 1)
  p.rect(ink, x - 3, top, 8, 3)
  p.rect(trim, x - 2, top, 6, 2)
}

function easel({ p, ground, rest }: Scene, { look }: Bearing) {
  const base = rest(8, 20)
  for (const [from, to] of [
    [13, 9],
    [15, 19],
  ]) {
    const foot = ground(to)
    p.line(ink, from + 1, base - 24, to + 1, foot - 1)
    p.line(wood, from, base - 24, to, foot - 1)
  }
  p.rect(ink, 8, base - 22, 13, 13)
  p.rect('#fff5d9', 9, base - 21, 11, 11)
  p.rect('#8fc3c9', 10, base - 20, 9, 4)
  p.rect(look.palette.accent, 14, base - 19, 3, 3)
  p.rect('#5f8f6a', 10, base - 16, 9, 3)
  p.rect('#3f6b62', 10, base - 15, 5, 2)
  p.rect(ink, 7, base - 9, 15, 2)
  p.rect(trim, 8, base - 9, 13)
}

// An iron pot on three legs. Away from a hearth it stands over coals of its own, in a pan where
// they would burn the floor.
function pot({ p, ground, rest }: Scene, { frame }: Bearing, around: Surroundings, resting: boolean) {
  const floor = rest(5, 17)
  const fire = around.hearth === undefined
  const pan = fire && !!around.floored
  const base = floor - (pan ? 2 : 0)
  if (pan) p.rect(ink, 4, floor - 2, 15, 2)
  for (const dx of [6, 15]) p.rect(ink, dx, base - 5, 2, ground(dx) - base + 5)
  if (fire) {
    const up = pan ? 2 : 0
    const embers = resting ? '#8c8296' : '#e17c50'
    for (let dx = 8; dx < 15; dx++) p.rect(dx % 3 ? '#5a3040' : embers, dx, ground(dx) - up - 2, 1, 2)
    if (!resting) p.rect('#ffc95e', 9 + (frame % 3) * 2, base - 3, 1, 2)
  }
  p.oval(ink, 11, base - 7, 7, 4)
  p.oval('#4a4763', 11, base - 7, 6, 3)
  p.rect('#77749a', 6, base - 8, 2, 3)
  p.rect(ink, 4, base - 11, 15, 2)
  p.rect('#77749a', 5, base - 11, 13)
  p.rect('#d9924c', 8, base - 12, 7)
}

function block({ p, ground, rest }: Scene, { frame }: Bearing) {
  const base = rest(8, 20)
  for (let dx = 8; dx <= 20; dx++) {
    const foot = ground(dx)
    p.rect(dx === 8 || dx === 20 ? ink : wood, dx, base - 5, 1, foot - base + 5)
  }
  p.rect(ink, 8, base - 6, 13)
  p.rect(trim, 9, base - 5, 11)
  p.rect('#5f3540', 11, base - 3, 1, 3)
  p.rect('#5f3540', 16, base - 3, 1, 2)
  // The log opens where the blade has gone in.
  const split = frame > 2 && frame < 5 ? 1 : 0
  for (const [dx, width] of [
    [11 - split, 4],
    [15 + split, 3],
  ]) {
    p.rect(ink, dx - 1, base - 12, width + 2, 7)
    p.rect('#c98a55', dx, base - 11, width, 6)
    p.rect('#f0c98d', dx, base - 11, width)
  }
}

// Young shoots in the earth, or in a box of it on a floor.
function shoots({ p, ground, rest }: Scene, c: Palette, floored = false) {
  const base = rest(8, 20)
  if (floored) {
    for (let dx = 8; dx <= 20; dx++)
      p.rect(dx === 8 || dx === 20 ? ink : wood, dx, base - 5, 1, ground(dx) - base + 5)
    p.rect(ink, 8, base - 6, 13)
    p.rect('#5a3a3f', 9, base - 6, 11)
    p.rect(trim, 9, base - 5, 11)
  }
  for (const [dx, tall] of [
    [10, 4],
    [14, 6],
    [18, 4],
  ]) {
    const y = floored ? base - 6 : ground(dx)
    p.rect(c.leaf, dx, y - tall, 1, tall)
    p.rect(c.moss, dx - 2, y - tall, 2)
    p.rect(c.grass, dx + 1, y - tall - 1, 2)
  }
}

function drops({ p, ground }: Scene, { frame, hip, look }: Bearing, floored = false) {
  const spout = handOf(look, 'activity', 'tend', frame)
  const from = hip + spout.y + 3
  for (let i = 0; i < 3; i++) {
    const dx = spout.x + 9 + (i % 2)
    const y = from + i * 4 + frame * 2
    if (y < ground(dx) - (floored ? 7 : 1)) p.rect('#bfe9ee', dx, y, 1, 2)
  }
}

function line(p: Pixels, bearing: Bearing, time: number) {
  const { look, activity, frame, x, hip, dir, cast } = bearing
  if (!cast) return
  const { tip } = handOf(look, 'activity', activity, frame)
  const bob = Math.round(Math.sin(time * 2 + x) * 0.6)
  p.line('#d9d0cf', x + dir * tip.x, hip + tip.y, cast.x, cast.y - 2 + bob)
  p.rect('#fff5d9', cast.x - 1, cast.y - 2 + bob, 2, 1)
  p.rect('#e0483e', cast.x - 1, cast.y - 1 + bob, 2, 3)
  p.rect('#bfe9ee', cast.x - 4, cast.y + 1, 3)
  p.rect('#bfe9ee', cast.x + 2, cast.y + 1, 3)
}

// What stands behind the person at work.
function furnish(scene: Scene, bearing: Bearing) {
  const { look, activity, hip, seated, perch } = bearing
  if (seated && perch === undefined) stool(scene, hip)
  if (activity === 'paint') easel(scene, bearing)
  if (activity === 'lean') {
    const hand = handOf(look, 'activity', activity, 0)
    rail(scene, hand.x, hip + hand.y + 2)
  }
}

// What stands before them.
function lay(scene: Scene, c: Palette, bearing: Bearing, around: Surroundings, resting: boolean) {
  const { activity } = bearing
  if (activity === 'cook' && !around.hob) pot(scene, bearing, around, resting)
  if (activity === 'chop') block(scene, bearing)
  if (activity === 'tend') shoots(scene, c, around.floored)
}

/** Draws people. Each frame of each look is composed once and kept while it is used. */
export class People {
  private crowns = new Map<string, number>()
  private cache?: ArtCache
  constructor(cache?: ArtCache) {
    this.cache = cache
  }

  clear() {
    this.crowns.clear()
  }

  /** Draw what someone leaves at their place while they are elsewhere: `bearing` is how they would work there. */
  leave(p: Pixels, c: Palette, bearing: Bearing, around: Surroundings) {
    const scene = sceneOf(p, bearing, around)
    furnish(scene, bearing)
    lay(scene, c, bearing, around, true)
  }

  /** Draw one person and whatever they need for what they do. */
  draw(p: Pixels, c: Palette, bearing: Bearing, around: Surroundings, time: number) {
    const { look, stance, activity, frame, dir, x, perch, counter } = bearing
    const scene = sceneOf(p, bearing, around)
    const { climbing } = bearing
    const doing = stance === 'walk' || climbing ? undefined : activity
    if (doing === 'sleep') return this.sleep(p, bearing, around)
    if (counter !== undefined)
      return this.stamp(p, bearing, () => compose(look, stance, activity, frame))
    for (let dx = -8; dx <= 8; dx++)
      if (perch === undefined && !climbing && around.ground(x + dir * dx) !== undefined)
        scene.p.rect('#211d3640', dx, scene.ground(dx), 1, Math.abs(dx) < 6 ? 2 : 1)
    if (doing) furnish(scene, bearing)
    legs(scene, bearing)
    this.stamp(p, bearing, () => compose(look, stance, activity, frame))
    if (doing) lay(scene, c, bearing, around, false)
    if (doing === 'tend') drops(scene, bearing, around.floored)
    if (doing === 'fish') line(p, { ...bearing, x, dir }, time)
  }

  private key({ look, stance, activity, frame, dir, perch }: Bearing) {
    // Only a sleeper without a bed brings a roll to lie on.
    const roll = activity === 'sleep' && perch === undefined ? 'roll' : ''
    return ['person', keyOf(look), stance, activity, frame, dir, roll].join('/')
  }

  private image(p: Pixels, bearing: Bearing, figure: () => Figure) {
    return this.cache?.tile(p, this.key(bearing), room.width, room.height, (tile) =>
      paintCells(
        new Pixels(tile.getContext('2d') as Pixels['ctx'], -room.left, -room.top),
        figure().cells,
        0,
        0,
        bearing.dir,
      ),
    )
  }

  private stamp(p: Pixels, bearing: Bearing, figure: () => Figure) {
    const { x, hip, dir, counter = Infinity } = bearing
    const image = this.image(p, bearing, figure)
    const height = Math.min(room.height, counter - hip + room.top)
    if (!image) paintCells(p, figure().cells, x, hip, dir, { height })
    else
      p.ctx.drawImage(
        image,
        0,
        0,
        room.width,
        height,
        x - room.left - p.originX,
        hip - room.top - p.originY,
        room.width,
        height,
      )
  }

  // A sleeper and the roll they lie on bend with the ground.
  private sleep(p: Pixels, bearing: Bearing, around: Surroundings) {
    const { look, frame, x, y, dir, perch } = bearing
    const figure = () => recline(look, frame, perch === undefined)
    const image = this.image(p, bearing, figure)
    const level = (at: number) => (perch === undefined ? groundNear(around, x, y, at) : y)
    const lift = perch ?? 0
    const { runs } = sampleFooting(x - room.left, x + room.left, level)
    for (const run of runs) {
      const from = run.x - x + room.left
      const top = run.y - lift - room.top
      if (image)
        p.ctx.drawImage(
          image,
          from,
          0,
          run.width,
          room.height,
          run.x - p.originX,
          top - p.originY,
          run.width,
          room.height,
        )
      else paintCells(p, figure().cells, x, run.y - lift, dir, run)
    }
  }

  /** The light of a lantern in the hand. */
  lantern({ look, stance, activity, frame, x, hip, dir }: Bearing): Light | undefined {
    if (stance === 'activity' && activity === 'sleep') return
    const { tool, x: dx, y } = handOf(look, stance, activity, frame)
    if (tool !== 'lantern') return
    return { x: x + dir * (dx + 1), y: hip + y + 7, radius: 44, color: candle, power: 0.8 }
  }

  /** The top of a person's head, where the tail of a bubble ends. It keeps still while they nod. */
  crown(bearing: Bearing) {
    const { look, stance, activity, hip } = bearing
    const key = this.key({ ...bearing, frame: 0 })
    let crown = this.crowns.get(key)
    if (crown === undefined) {
      const lying = stance === 'activity' && activity === 'sleep'
      crown = lying ? 12 : compose(look, stance, activity, 0).crown
      if (this.crowns.size > 512) this.crowns.clear()
      this.crowns.set(key, crown)
    }
    return hip - crown
  }
}

const keys = new WeakMap<Dressed, string>()
function keyOf(look: Dressed) {
  let key = keys.get(look)
  if (!key) {
    const { body, hair, outfit, hat, prop, palette } = look
    const { skin, hair: tone, top, bottom, accent } = palette
    key = [body, hair, outfit, hat, prop, skin, tone, top, bottom, accent].join(',')
    keys.set(look, key)
  }
  return key
}

const crowds = new WeakMap<ArtCache, People>()
const crowd = new People()
/** One person on level ground, for a picture of a place rather than the place itself. */
export function person(
  p: Pixels,
  c: Palette,
  entity: PlacedEntity,
  time: number,
  level: number,
  cache?: ArtCache,
) {
  let people = cache ? crowds.get(cache) : crowd
  if (!people) crowds.set(cache!, (people = new People(cache)))
  const around = { ground: () => level }
  people.draw(p, c, bearingOf({ ...entity, y: level }, around, time * 120), around, time)
}
