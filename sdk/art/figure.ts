import { gold, ink, trim, wood } from './buildings.ts'
import type { Activity, Body, Dressed, Dyes, Hair, Hat, Outfit, Prop } from './looks.ts'
import { Pixels, type Sprite } from './pixels.ts'
import { hex, mix, rgb } from './sky.ts'

/** What the body is doing. `activity` stands for its own pose, and the others can be struck by anyone. */
export type Stance = 'activity' | 'walk' | 'talk' | 'greet' | 'reach' | 'turn'

/** The parts of a body that its clothes and pose hang on, in pixels. */
export interface Build {
  /** From the ground to the hip. */
  leg: number
  /** From the hip to the shoulder. */
  torso: number
  half: number
  /** How far the shoulders and head come before the hip. */
  stoop: number
}
export const builds: Record<Body, Build> = {
  slim: { leg: 6, torso: 6, half: 3, stoop: 0 },
  stout: { leg: 5, torso: 7, half: 5, stoop: 0 },
  tall: { leg: 8, torso: 8, half: 3, stoop: 0 },
  child: { leg: 4, torso: 4, half: 2, stoop: 0 },
  elder: { leg: 5, torso: 6, half: 3, stoop: 2 },
}

type Point = readonly [x: number, y: number]
/** One frame of a pose. Hands are measured from their own shoulder, facing right. */
interface Pose {
  near: Point
  far: Point
  /** Shoulders and head before the hip. */
  lean?: number
  nod?: Point
  /** Facing the viewer. */
  front?: boolean
  mouth?: boolean
  eyes?: 'down' | 'shut'
  tool?: Tool
}
type Tool = Prop | 'crate' | 'tray' | 'net' | 'ladle' | 'can' | 'brush' | 'chopper' | 'cast'

interface Motion {
  ticks: number
  frames: readonly Pose[]
}

const hang: Pick<Pose, 'near' | 'far'> = { near: [0, 4], far: [0, 4] }
const breath: Pose = { ...hang, nod: [0, 1] }
const reach = (x: number, y: number, more: Partial<Pose> = {}): Pose => ({
  near: [x, y],
  far: [0, 4],
  ...more,
})
const both = (x: number, y: number, more: Partial<Pose> = {}): Pose => ({
  near: [x + 1, y],
  far: [x - 2, y],
  ...more,
})

const waving: Motion = {
  ticks: 16,
  frames: [
    { near: [0, 4], far: [5, -4], front: true },
    { near: [0, 4], far: [7, -3], front: true },
    { near: [0, 4], far: [5, -4], front: true },
    { near: [0, 4], far: [5, -5], front: true },
  ],
}

const work: Record<Activity, Motion> = {
  // Now and then somebody with nothing to do looks round.
  stand: {
    ticks: 72,
    frames: [
      hang,
      breath,
      hang,
      breath,
      hang,
      breath,
      { ...hang, front: true },
      { ...breath, front: true },
    ],
  },
  sit: { ticks: 96, frames: [reach(4, 4, { far: [4, 4] }), reach(4, 5, { far: [4, 5], nod: [0, 1] })] },
  sleep: { ticks: 110, frames: [hang, breath] },
  fish: {
    ticks: 80,
    frames: [both(5, 3, { tool: 'cast' }), both(5, 3, { tool: 'cast', nod: [0, 1] })],
  },
  mend: {
    ticks: 26,
    frames: [
      { near: [4, 4], far: [5, 4], tool: 'net', eyes: 'down', nod: [1, 1] },
      { near: [3, 2], far: [5, 4], tool: 'net', eyes: 'down', nod: [1, 1] },
      { near: [2, 0], far: [5, 4], tool: 'net', eyes: 'down', nod: [1, 1] },
      { near: [3, 2], far: [5, 4], tool: 'net', eyes: 'down', nod: [1, 1] },
    ],
  },
  sweep: {
    ticks: 20,
    frames: [
      { near: [7, 3], far: [5, 0], tool: 'broom', lean: 1 },
      { near: [8, 3], far: [6, 0], tool: 'broom', lean: 1 },
      { near: [9, 2], far: [6, 0], tool: 'broom', lean: 1, nod: [0, 1] },
      { near: [7, 3], far: [5, 0], tool: 'broom', lean: 1 },
    ],
  },
  cook: {
    ticks: 22,
    frames: [
      reach(5, 1, { tool: 'ladle', lean: 1, eyes: 'down' }),
      reach(6, 2, { tool: 'ladle', lean: 1, eyes: 'down' }),
      reach(7, 1, { tool: 'ladle', lean: 1, eyes: 'down' }),
      reach(6, 0, { tool: 'ladle', lean: 1, eyes: 'down' }),
    ],
  },
  serve: {
    ticks: 90,
    frames: [both(5, 1, { tool: 'tray' }), both(5, 2, { tool: 'tray', nod: [0, 1] })],
  },
  read: {
    ticks: 130,
    frames: [
      both(4, 3, { tool: 'book', eyes: 'down', nod: [1, 0] }),
      both(4, 3, { tool: 'book', eyes: 'down', nod: [1, 1] }),
    ],
  },
  'play-music': {
    ticks: 18,
    frames: [
      { near: [1, 4], far: [6, 1], tool: 'lute' },
      { near: [1, 5], far: [6, 1], tool: 'lute', nod: [0, 1] },
      { near: [2, 5], far: [5, 0], tool: 'lute', nod: [0, 1] },
      { near: [1, 5], far: [5, 0], tool: 'lute' },
    ],
  },
  lean: {
    ticks: 110,
    frames: [reach(8, 1, { lean: 2 }), reach(8, 1, { lean: 2, nod: [0, 1] })],
  },
  carry: {
    ticks: 90,
    frames: [both(5, 3, { tool: 'crate' }), both(5, 3, { tool: 'crate', nod: [0, 1] })],
  },
  chop: {
    ticks: 14,
    frames: [
      both(1, -5, { tool: 'chopper', lean: -1 }),
      both(0, -6, { tool: 'chopper', lean: -1 }),
      both(4, -3, { tool: 'chopper', lean: 1 }),
      both(6, 3, { tool: 'chopper', lean: 2, nod: [0, 1] }),
      both(6, 3, { tool: 'chopper', lean: 2, nod: [0, 1] }),
      both(3, 1, { tool: 'chopper' }),
    ],
  },
  tend: {
    ticks: 34,
    frames: [
      both(5, 2, { tool: 'can', lean: 1, eyes: 'down' }),
      both(5, 3, { tool: 'can', lean: 1, eyes: 'down', nod: [0, 1] }),
    ],
  },
  paint: {
    ticks: 40,
    frames: [
      reach(5, 0, { tool: 'brush' }),
      reach(6, 1, { tool: 'brush' }),
      reach(6, 3, { tool: 'brush', nod: [0, 1] }),
      reach(5, 2, { tool: 'brush' }),
    ],
  },
  wave: waving,
}

/** Frames of a stride, spread evenly over its length. */
export const strideFrames = 8
const swings = [3, 2, 0, -2, -3, -2, 0, 2]

const gestures: Record<Exclude<Stance, 'activity' | 'walk'>, Motion> = {
  greet: waving,
  // Up to a lamp, or whatever else needs seeing to.
  reach: {
    ticks: 20,
    frames: [
      { near: [0, 4], far: [6, -10] },
      { near: [0, 4], far: [7, -11], nod: [0, -1] },
    ],
  },
  turn: {
    ticks: 99,
    frames: [
      { ...hang, front: true },
      { ...breath, front: true },
    ],
  },
  talk: {
    ticks: 22,
    frames: [
      reach(3, 3, { mouth: true }),
      reach(4, 1),
      reach(5, 0, { mouth: true, nod: [0, 1] }),
      reach(4, 1, { mouth: true }),
      reach(3, 3),
      { ...hang, mouth: true, nod: [0, 1] },
    ],
  },
}

// Where a hand goes to hold each thing between jobs.
const grips: Partial<Record<Prop, Point>> = {
  lantern: [6, 0],
  staff: [7, 2],
  basket: [4, 1],
  broom: [7, 3],
  rod: [6, 1],
  hammer: [6, 2],
  axe: [3, 1],
  book: [3, 3],
  mug: [6, 1],
  bucket: [3, 2],
  sack: [-1, 0],
}

const motionOf = (stance: Stance, activity: Activity) =>
  stance === 'activity' ? work[activity] : stance === 'walk' ? undefined : gestures[stance]

/** The frame a stance shows after a number of ticks. */
export function frameOf(stance: Stance, activity: Activity, tick: number) {
  const motion = motionOf(stance, activity)
  return motion ? Math.floor(tick / motion.ticks) % motion.frames.length : 0
}
export const framesIn = (stance: Stance, activity: Activity) =>
  motionOf(stance, activity)?.frames.length ?? strideFrames

const onTheWay: Partial<Record<Activity, Tool>> = {
  carry: 'crate',
  fish: 'rod',
  chop: 'axe',
  sweep: 'broom',
  tend: 'can',
  serve: 'tray',
}
/** How far each thing hangs below the hand. It never touches the ground it is carried over. */
const drops: Partial<Record<Tool, number>> = { lantern: 9, basket: 8, bucket: 8, can: 7 }
const heldLow: ReadonlySet<Tool> = new Set(['crate', 'tray'])

function poseOf(look: Dressed, stance: Stance, activity: Activity, frame: number): Pose {
  const { prop } = look
  if (stance === 'walk') {
    const swing = swings[frame % strideFrames]
    const nod: Point = [0, frame % 4 === 1 ? 1 : 0]
    const tool = onTheWay[activity] ?? prop
    if (tool && heldLow.has(tool)) return both(5, 3, { tool, nod })
    const pose: Pose = { near: [swing, 4], far: [-swing, 4], lean: 1, nod, tool }
    const grip = tool && grips[tool as Prop]
    return grip ? { ...pose, near: grip } : pose
  }
  const { frames } = motionOf(stance, activity)!
  const pose = frames[frame % frames.length]
  if (!prop || pose.tool) return pose
  // Whatever hangs from the near hand stays there while the other one waves.
  const busy =
    stance === 'talk' || (stance === 'activity' && activity !== 'stand' && activity !== 'wave')
  if (busy) return pose
  return { ...pose, near: grips[prop] ?? pose.near, tool: prop }
}

/** Room around the hip for the widest pose, hats and raised axes included. */
export const room = { left: 26, top: 40, width: 53, height: 56 }

type Cells = (string | undefined)[]
const at = (x: number, y: number) => (y + room.top) * room.width + x + room.left

function record(paint: (p: Pixels) => void): Cells {
  const cells: Cells = new Array(room.width * room.height)
  const ctx = {
    fillStyle: '',
    fillRect(x: number, y: number, width: number, height: number) {
      const right = Math.min(room.width, x + width)
      for (let j = Math.max(0, y); j < Math.min(room.height, y + height); j++)
        for (let i = Math.max(0, x); i < right; i++) cells[j * room.width + i] = ctx.fillStyle
    },
  }
  paint(new Pixels(ctx as unknown as Pixels['ctx'], -room.left, -room.top))
  return cells
}

const neighbors = [-1, 1, -room.width, room.width]

/** Layers of a figure, each inked where it lies over the ones before it. */
class Layers {
  readonly parts: Record<string, Cells> = {}
  readonly cells: Cells = new Array(room.width * room.height)

  add(name: string, paint: (p: Pixels) => void, edge?: string) {
    const part = record(paint)
    if (edge)
      for (let i = 0; i < part.length; i++)
        if (part[i])
          for (const step of neighbors)
            if (!part[i + step] && this.cells[i + step]) this.cells[i + step] = edge
    for (let i = 0; i < part.length; i++) if (part[i]) this.cells[i] = part[i]
    this.parts[name] = part
  }

  /** One dark line around everything, as World 4-04 draws its people. */
  finish() {
    const { cells } = this
    const line: number[] = []
    for (let i = room.width; i < cells.length - room.width; i++)
      if (!cells[i] && neighbors.some((step) => cells[i + step])) line.push(i)
    for (const i of line) cells[i] = ink
  }
}

const cream = rgb('#fff0c9')
const navy = rgb('#1b1c3b')
interface Ramp {
  light: string
  base: string
  dark: string
}
const ramps = new Map<string, Ramp>()
/** A dye with the light it takes from the west and the shade it falls to. */
export function ramp(color: string): Ramp {
  let known = ramps.get(color)
  if (!known) {
    const base = rgb(color)
    known = { light: hex(mix(base, cream, 0.32)), base: color, dark: hex(mix(base, navy, 0.4)) }
    if (ramps.size > 256) ramps.clear()
    ramps.set(color, known)
  }
  return known
}

/** A line of any thickness between two points. */
function limb(p: Pixels, color: string, from: Point, to: Point, width = 2) {
  const [x, y] = from
  const steps = Math.max(1, Math.abs(to[0] - x), Math.abs(to[1] - y))
  for (let i = 0; i <= steps; i++)
    p.rect(color, x + ((to[0] - x) * i) / steps, y + ((to[1] - y) * i) / steps, width, width)
}

// The torso from the shoulder to the hip and whatever falls below it.
type Tailor = (p: Pixels, build: Build, dyes: Dyes, lean: number, sway: number) => void

/** Fill one row either side of the spine, lit from the west. */
function row(p: Pixels, { light, base, dark }: Ramp, x: number, y: number, half: number, more = 0) {
  p.rect(base, x - half, y, 2 * half + more)
  p.rect(light, x - half, y)
  p.rect(dark, x + half + more - 1, y)
}

/** The spine bends from the hip to the shoulders. */
const spine = (build: Build, lean: number, y: number) => Math.round((lean * -y) / build.torso)

function shirt(p: Pixels, build: Build, color: string, lean: number) {
  const { torso, half } = build
  for (let y = -torso; y < 0; y++) {
    // A round belly, on those who have one.
    const belly = half > 4 && y > -torso + 2 && y < -1 ? 1 : 0
    const slope = y === -torso ? 1 : 0
    row(p, ramp(color), spine(build, lean, y), y, half - slope, belly)
  }
}

const outfits: Record<Outfit, Tailor> = {
  tunic(p, build, { top, accent }, lean) {
    shirt(p, build, top, lean)
    const { half } = build
    p.rect(ramp(accent).dark, -half, -1, 2 * half)
    p.rect(accent, 0, -1, 2)
    // It hangs a little below the belt.
    row(p, ramp(top), 0, 0, half)
  },
  vest(p, build, { top, accent }, lean) {
    const { torso, half } = build
    shirt(p, build, '#f3dfba', lean)
    for (let y = -torso; y < 0; y++) {
      const x = spine(build, lean, y)
      p.rect(top, x - half + (y === -torso ? 1 : 0), y, half)
      p.rect(ramp(top).light, x - half + (y === -torso ? 1 : 0), y)
      p.rect(ramp(top).dark, x + half - 1, y)
    }
    p.rect(accent, spine(build, lean, -torso + 1), -torso, 2, 2)
  },
  coat(p, build, { top, accent }, lean) {
    const { torso, half } = build
    shirt(p, build, top, lean)
    for (let y = 0; y < 3; y++) row(p, ramp(top), 0, y, half + (y > 0 ? 1 : 0))
    // Open at the front over whatever is worn below.
    for (let y = -torso + 1; y < 3; y++)
      p.rect(ramp(top).dark, spine(build, lean, Math.min(0, y)) + 1, y)
    p.rect(accent, spine(build, lean, -torso) - half + 1, -torso, 2 * half - 2)
    for (let y = -torso + 2; y < 0; y += 2) p.rect(gold, spine(build, lean, y) + 2, y)
  },
  dress(p, build, { top, accent }, lean, sway) {
    const { half, leg } = build
    shirt(p, build, top, lean)
    const fall = leg - 2
    for (let y = -1; y < fall; y++) {
      const flare = Math.round(((y + 1) / fall) * 3)
      row(p, ramp(top), Math.round((sway * (y + 1)) / fall), y, half + flare)
    }
    p.rect(accent, -half, -2, 2 * half)
    p.rect(accent, sway - half - 2, fall - 1, 2 * half + 4)
    p.rect(ramp(top).dark, sway, 1, 1, fall - 2)
  },
  apron(p, build, { top, bottom, accent }, lean) {
    const { torso, half } = build
    shirt(p, build, top, lean)
    for (let y = -torso + 2; y < 3; y++) {
      const x = spine(build, lean, Math.min(0, y))
      const bib = y < -2 ? 2 : half
      p.rect('#fff0d2', x + half - bib - 1, y, bib + 1)
      p.rect('#cdb7ae', x + half - 1, y)
    }
    for (let y = 0; y < 2; y++) p.rect(bottom, -half, y, half)
    p.rect(accent, -half, -2, 2 * half)
  },
  robe(p, build, { top, accent }, lean, sway) {
    const { half, leg, torso } = build
    shirt(p, build, top, lean)
    const fall = leg - 1
    for (let y = -1; y < fall; y++)
      row(p, ramp(top), Math.round((sway * y) / fall), y, half + Math.round(((y + 1) / fall) * 2))
    // A long stole down the front.
    for (let y = -torso + 1; y < fall - 1; y++) p.rect(accent, spine(build, lean, Math.min(0, y)) + 1, y)
    p.rect(ramp(top).dark, sway - half - 2, fall - 1, 2 * half + 4)
    p.rect(ramp(accent).dark, -half, -1, 2 * half)
  },
  overalls(p, build, { top, bottom, accent }, lean) {
    const { torso, half } = build
    shirt(p, build, top, lean)
    const x = spine(build, lean, -torso + 2)
    for (let y = -torso + 3; y < 1; y++)
      row(p, ramp(bottom), spine(build, lean, Math.min(0, y)), y, half)
    p.rect(bottom, x - half + 1, -torso, 1, 3)
    p.rect(bottom, x + half - 2, -torso, 1, 3)
    p.rect(accent, x + 1, -torso + 3, 2, 2)
  },
  cloak(p, build, { top, accent }, lean, sway) {
    const { torso, half, leg } = build
    const fall = leg - 3
    for (let y = -torso; y < fall; y++) {
      const t = (y + torso) / (torso + fall)
      row(
        p,
        ramp(top),
        spine(build, lean, Math.min(0, y)) + Math.round(sway * t),
        y,
        half + Math.round(t * 4 - 0.4),
      )
    }
    for (let y = -torso + 2; y < fall; y++)
      p.rect(ramp(top).dark, spine(build, lean, Math.min(0, y)) + 2 + Math.round((y + torso) / 5), y)
    p.rect(accent, spine(build, lean, -torso) - half, -torso, 2 * half + 1)
    p.rect(gold, spine(build, lean, -torso) + 1, -torso, 2)
  },
}

// Faces look to the right or at the viewer. The hair above them is drawn after.
const profile = [
  '..hhhhh.',
  '.hhhhhhh',
  'hhhhhsss',
  'hhhsssss',
  'hhsksskS',
  'hssksskS',
  '.sssssS.',
  '..sssS..',
]
const facing = [
  '..hhhh..',
  '.hhhhhh.',
  'hhhsshhh',
  'hssssssh',
  'hsksskSh',
  'hsksskSh',
  '.sssssS.',
  '..sssS..',
]
const bare = (rows: Sprite) => rows.map((line, j) => (j < 3 ? line.replaceAll('h', 's') : line))

type Barber = (p: Pixels, x: number, y: number, tone: Ramp, front: boolean, sway: number) => void
/** Hair that falls behind the shoulders. */
const locksBehind: Partial<Record<Hair, Barber>> = {
  long(p, x, y, { base, dark }, front, sway) {
    p.rect(dark, x - 5, y + 2, front ? 10 : 7, 8)
    p.rect(dark, x - 5 + sway, y + 10, front ? 10 : 6, 3)
    p.rect(base, x - 5, y + 2, 2, 9)
  },
  tail(p, x, y, { base, dark }, front, sway) {
    const from = x - (front ? 6 : 6)
    p.rect(base, from + 1, y + 2, 3, 3)
    p.rect(base, from - 1 + Math.sign(sway), y + 4, 3, 4)
    p.rect(dark, from - 2 + sway, y + 7, 3, 4)
  },
}
const crown: Barber = (p, x, y, { light }) => p.rect(light, x - 2, y, 4)
/** Hair over the head itself, in place of the plain crop. */
const locksOver: Partial<Record<Hair, Barber>> = {
  bob(p, x, y, { light, base, dark }, front) {
    p.rect(base, x - 3, y - 1, 6)
    p.rect(base, x - 5, y + 1, 2, 6)
    p.rect(dark, x - 5, y + 6, 3, 2)
    p.rect(base, x + (front ? 3 : 2), y, 2, front ? 6 : 2)
    if (front) p.rect(dark, x + 2, y + 6, 3, 2)
    p.rect(light, x - 3, y, 4)
  },
  long(p, x, y, { light, base }, front) {
    p.rect(base, x - 3, y - 1, 6)
    p.rect(base, x - 5, y + 1, 2, 8)
    if (front) p.rect(base, x + 3, y + 1, 2, 8)
    p.rect(light, x - 3, y, 4)
  },
  curly(p, x, y, { light, base, dark }, front) {
    p.oval(base, x - (front ? 1 : 2), y + 1, 5, 3)
    p.rect(base, x - 6, y + 2, 3, 5)
    if (front) p.rect(base, x + 3, y + 2, 3, 5)
    else p.rect(base, x + 2, y - 1, 2, 3)
    for (const [dx, dy] of [
      [-5, 1],
      [-2, -1],
      [1, -2],
      [-4, 5],
    ])
      p.rect(light, x + dx, y + dy, 2)
    for (const [dx, dy] of [
      [-3, 2],
      [0, 1],
      [-5, 4],
    ])
      p.rect(dark, x + dx, y + dy, 2)
  },
  bun(p, x, y, { light, base, dark }, front) {
    const left = x - (front ? 2 : 5)
    p.rect(base, left, y - 3, 4, 4)
    p.rect(light, left, y - 3, 2)
    p.rect(dark, left, y, 4)
    p.rect(light, x - 1, y, 3)
  },
}

function beard(p: Pixels, x: number, y: number, { base, dark }: Ramp, front: boolean) {
  const left = x - (front ? 3 : 1)
  p.rect(base, left - 1, y + 5)
  p.rect(base, left, y + 6, front ? 6 : 5, 2)
  p.rect(base, left + 1, y + 8, front ? 4 : 3, 2)
  p.rect(dark, left + 2, y + 9, 2)
}

function dome(
  p: Pixels,
  { light, base, dark }: Ramp,
  x: number,
  y: number,
  width: number,
  height: number,
) {
  p.rect(base, x, y + 1, width, height - 1)
  p.rect(base, x + 1, y, width - 2)
  p.rect(light, x + 1, y, Math.floor(width / 2))
  p.rect(light, x, y + 1)
  p.rect(dark, x + width - 1, y + 1, 1, height - 1)
}

const straw = ramp('#e3b04f')
/** Hats sit on the brow, over the hair. `y` is the crown of the head. */
const milliner: Record<Hat, (p: Pixels, x: number, y: number, dyes: Dyes, front: boolean) => void> = {
  cap(p, x, y, { accent }, front) {
    const tone = ramp(accent)
    dome(p, tone, x - 5, y - 1, 9, 4)
    p.rect(tone.dark, front ? x - 4 : x - 1, y + 3, front ? 8 : 7)
  },
  straw(p, x, y, { accent }) {
    dome(p, straw, x - 4, y - 3, 8, 5)
    p.rect(accent, x - 4, y + 1, 8)
    p.rect(straw.base, x - 8, y + 2, 16)
    p.rect(straw.light, x - 8, y + 2, 9)
    p.rect(straw.dark, x - 6, y + 3, 12)
  },
  brim(p, x, y, { accent }) {
    const felt = ramp('#3d3a55')
    dome(p, felt, x - 4, y - 5, 8, 7)
    p.rect(accent, x - 4, y, 8, 2)
    p.rect(felt.base, x - 8, y + 2, 16, 1)
    p.rect(felt.light, x - 8, y + 2, 6)
    p.rect(felt.dark, x - 5, y + 3, 10)
  },
  hood(p, x, y, { top }, front) {
    const { light, base, dark } = ramp(top)
    p.oval(base, x - (front ? 1 : 2), y + 2, 5, 4)
    p.rect(base, x - 6, y + 2, 3, 7)
    p.rect(dark, x - 5, y + 8, 4, 2)
    if (front) p.rect(base, x + 3, y + 2, 2, 7)
    else {
      // The point falls back behind the head.
      p.rect(base, x - 8, y + 1, 3, 2)
      p.rect(dark, x - 9, y + 2, 2, 2)
      p.rect(base, x + 2, y, 2, 2)
    }
    p.rect(light, x - 5, y - 1, 6)
    p.rect(dark, x - 3, y + 3, 1, 5)
  },
  knit(p, x, y, { accent }) {
    const tone = ramp(accent)
    dome(p, tone, x - 4, y - 2, 8, 5)
    for (let i = -4; i < 4; i += 2) p.rect(tone.light, x + i, y + 2)
    p.rect(tone.dark, x - 4, y + 1, 8)
    p.rect('#fff0d2', x - 2, y - 4, 3, 2)
  },
  kerchief(p, x, y, { accent }, front) {
    const tone = ramp(accent)
    dome(p, tone, x - 4, y - 1, 8, 4)
    p.rect(tone.base, x - 5, y + 1, 2, 6)
    if (front) p.rect(tone.base, x + 3, y + 2, 2, 5)
    else {
      p.rect(tone.base, x - 7, y + 5, 3, 2)
      p.rect(tone.dark, x - 8, y + 7, 2, 2)
    }
    for (const dx of [-3, 0, 2]) p.rect(tone.light, x + dx, y + 1)
  },
  tophat(p, x, y, { accent }) {
    const silk = ramp('#38334f')
    p.rect(silk.base, x - 4, y - 7, 8, 9)
    p.rect(silk.light, x - 4, y - 7, 2, 7)
    p.rect(silk.dark, x + 3, y - 7, 1, 8)
    p.rect(accent, x - 4, y - 1, 8, 2)
    p.rect(silk.base, x - 6, y + 1, 12)
    p.rect(silk.light, x - 6, y + 1, 4)
  },
}

function headOf(p: Pixels, look: Dressed, pose: Pose, x: number, y: number) {
  const { hair, hat, palette } = look
  const front = !!pose.front
  const skin = ramp(palette.skin)
  const tone = ramp(palette.hair)
  const crop: Sprite = front ? facing : profile
  const face = { s: palette.skin, S: skin.dark, k: ink }
  p.sprite(hair === 'bald' ? bare(crop) : crop, { ...face, h: tone.base }, x - 4, y)
  // A hood hides the hair, and any other hat all but the ends of it. Neither covers the face.
  const hidden = hat && hair === 'bun'
  if (hat !== 'hood') ((!hidden && locksOver[hair]) || crown)(p, x, y, tone, front, 0)
  else milliner.hood(p, x, y, palette, front)
  p.sprite(crop.slice(3), face, x - 4, y + 3)
  const eyes = front ? [x - 2, x + 1] : [x - 1, x + 2]
  if (pose.eyes)
    for (const eye of eyes) p.rect(palette.skin, eye, y + 4, 1, pose.eyes === 'shut' ? 2 : 1)
  if (pose.mouth) p.rect('#7a2f3c', front ? x - 1 : x, y + 6, 2)
  if (hair === 'beard') beard(p, x, y, tone, front)
  if (hat && hat !== 'hood') milliner[hat](p, x, y, palette, front)
}

/** Where a thing in the hand is, and how far below that the ground lies. */
interface Hold {
  x: number
  y: number
  ground: number
  dyes: Dyes
  /** Where the axe or the ladle is in its swing. */
  frame: number
}
const iron = ramp('#8a8aa6')
const oak = ramp('#b86f4c')

/** Things in the hand. Each passes under the fingers at (x, y). */
const tools: Record<Tool, (p: Pixels, hold: Hold) => void> = {
  lantern(p, { x, y }) {
    p.rect(ink, x, y + 1, 2, 2)
    p.rect(trim, x - 1, y + 3, 4)
    p.rect(gold, x - 1, y + 4, 4, 4)
    p.rect('#fff5ce', x, y + 5, 2, 2)
    p.rect(trim, x - 1, y + 8, 4)
  },
  staff(p, { x, y, ground }) {
    const top = y - 9
    p.rect(oak.base, x, top, 2, ground - top)
    p.rect(oak.light, x, top, 1, ground - top)
    p.rect(oak.light, x - 1, top - 1, 4, 2)
  },
  basket(p, { x, y, dyes }) {
    p.rect(oak.dark, x - 2, y + 1, 1, 3)
    p.rect(oak.dark, x + 3, y + 1, 1, 3)
    p.rect(oak.dark, x - 1, y, 4)
    p.rect(dyes.accent, x - 2, y + 2, 6, 2)
    p.rect(ramp(dyes.accent).light, x - 1, y + 2, 2)
    p.rect(oak.base, x - 3, y + 4, 8, 4)
    p.rect(oak.light, x - 3, y + 4, 8)
    for (let i = -2; i < 5; i += 2) p.rect(oak.dark, x + i, y + 6)
  },
  broom(p, { x, y, ground, frame }) {
    const lean = [0, 1, 2, -1][frame % 4]
    const top: Point = [x - 1 - lean, y - 8]
    const foot: Point = [x + 2 + lean, ground - 4]
    limb(p, oak.base, top, foot, 1)
    limb(p, oak.light, [top[0] + 1, top[1]], [foot[0] + 1, foot[1]], 1)
    for (let j = 0; j < 4; j++) {
      p.rect(straw.base, foot[0] - 1 - Math.floor(j / 2), foot[1] + j, 4 + j)
      p.rect(straw.dark, foot[0] + 1, foot[1] + j)
    }
    p.rect('#a3483f', foot[0] - 1, foot[1], 4)
  },
  rod(p, { x, y }) {
    limb(p, oak.base, [x - 1, y + 4], [x + 4, y - 18], 1)
    p.rect(iron.base, x, y + 2, 2, 2)
  },
  cast(p, { x, y }) {
    limb(p, oak.base, [x - 3, y + 2], [x + 6, y - 5], 2)
    limb(p, oak.light, [x + 6, y - 5], [x + rodTip[0], y + rodTip[1]], 1)
    p.rect(iron.base, x - 1, y + 2, 2, 2)
  },
  hammer(p, { x, y }) {
    p.rect(oak.base, x, y - 2, 2, 6)
    p.rect(iron.base, x - 2, y - 4, 6, 3)
    p.rect(iron.light, x - 2, y - 4, 6)
  },
  // Carried over the shoulder.
  axe(p, { x, y }) {
    axe(p, [x + 1, y + 1], [x - 8, y - 6])
  },
  chopper(p, { x, y, frame }) {
    // Up and back, over the shoulder, then down into the log.
    const [dx, dy] = (
      [
        [-5, -5],
        [-7, -3],
        [6, -6],
        [8, 2],
        [8, 2],
        [6, -4],
      ] as const
    )[frame % 6]
    axe(p, [x, y], [x + dx, y + dy])
  },
  book(p, { x, y, dyes }) {
    p.rect(ramp(dyes.accent).dark, x - 1, y - 3, 6, 5)
    p.rect('#fff5d9', x, y - 4, 5, 5)
    p.rect('#cdb7ae', x + 2, y - 4, 1, 5)
    p.rect(dyes.accent, x - 1, y + 1, 7)
  },
  mug(p, { x, y }) {
    p.rect(oak.base, x + 1, y - 3, 4, 5)
    p.rect(oak.light, x + 1, y - 3, 1, 5)
    p.rect('#fff5d9', x + 1, y - 4, 4)
  },
  bucket(p, { x, y }) {
    p.rect(iron.dark, x - 2, y + 1, 1, 3)
    p.rect(iron.dark, x + 3, y + 1, 1, 3)
    p.rect(iron.dark, x - 1, y, 4)
    p.rect(iron.base, x - 2, y + 3, 6, 5)
    p.rect(iron.light, x - 2, y + 3, 1, 5)
    p.rect('#6fb8c9', x - 1, y + 3, 4)
  },
  sack(p, { x, y }) {
    const cloth = ramp('#b99a72')
    p.oval(cloth.base, x - 4, y + 4, 4, 4)
    p.rect(cloth.light, x - 7, y + 2, 2, 3)
    p.rect(cloth.dark, x - 5, y + 7, 5)
    p.rect(cloth.dark, x - 2, y, 3, 2)
  },
  lute(p, { x, y, frame }) {
    // The neck runs forward to the far hand, and the strings cross under this one.
    limb(p, oak.dark, [x, y], [x + 8, y - 4 - (frame > 1 ? 1 : 0)], 2)
    p.oval(oak.base, x - 1, y + 1, 4, 3)
    p.rect(oak.light, x - 3, y - 1, 4)
    p.rect(ink, x, y + 1, 2, 2)
  },
  crate(p, { x, y }) {
    p.rect(oak.base, x - 2, y - 6, 11, 9)
    p.rect(oak.light, x - 2, y - 6, 11)
    p.rect(oak.dark, x - 2, y + 2, 11)
    p.rect(oak.dark, x - 1, y - 2, 9)
    p.rect(oak.dark, x + 3, y - 5, 1, 7)
  },
  tray(p, { x, y }) {
    p.rect(oak.base, x - 2, y - 1, 11, 2)
    p.rect(oak.light, x - 2, y - 1, 11)
    for (const dx of [0, 5]) {
      p.rect(straw.base, x + dx, y - 5, 3, 4)
      p.rect('#fff5d9', x + dx, y - 5, 3)
    }
  },
  net(p, { x, y }) {
    // Over the knees, with the thread drawn up to the needle.
    const lap = -3
    p.rect('#7fa39a', -2, lap, 10, 4)
    p.rect('#7fa39a', 5, lap + 3, 4, 4)
    for (let i = -2; i < 9; i++)
      for (let j = 0; j < 7; j++)
        if ((i + j) % 3 === 0 && (j < 4 || i > 4)) p.rect('#4d6b70', i, lap + j)
    p.line('#fff5d9', x + 1, y + 1, 4, lap)
    p.rect(iron.light, x + 1, y, 2)
  },
  ladle(p, { x, y, ground }) {
    limb(p, oak.light, [x, y - 1], [x + 1, ground - 9], 1)
  },
  can(p, { x, y, frame }) {
    const tip = frame % 2
    const zinc = ramp('#6c91af')
    p.rect(zinc.dark, x - 1, y - 1, 5)
    p.rect(zinc.base, x - 1, y + 1, 7, 5)
    p.rect(zinc.light, x - 1, y + 1, 7)
    limb(p, zinc.base, [x + 6, y + 4], [x + 9, y + 1 + tip], 1)
    p.rect(zinc.light, x + 9, y + tip, 1, 3)
  },
  brush(p, { x, y, dyes }) {
    limb(p, oak.light, [x, y + 1], [x + 4, y - 1], 1)
    p.rect(dyes.accent, x + 4, y - 2, 2, 2)
  },
}

function axe(p: Pixels, hand: Point, head: Point) {
  limb(p, oak.base, hand, head, 1)
  limb(p, oak.light, [hand[0], hand[1] - 1], [head[0], head[1] - 1], 1)
  const [x, y] = head
  p.rect(iron.base, x - 1, y - 1, 3, 5)
  p.rect(iron.light, x - 1, y + 2, 3, 2)
}

/** The end of a cast rod, from the hand. */
const rodTip: Point = [17, -13]

export interface Figure {
  cells: Cells
  /** Each layer by itself, before the line around the whole. */
  parts: Record<string, Cells>
  /** The top of the head, hat and hair included, above the hip. */
  crown: number
}

// Below the hip a tool reaches for the ground a pair of straight legs stands on.
function joints(look: Dressed, pose: Pose) {
  const build = builds[look.body]
  const lean = build.stoop + (pose.lean ?? 0)
  const y = -build.torso + 1
  const small = look.body === 'child'
  const arm = ([x, up]: Point): Point => (small ? [x, Math.round(up * 0.7)] : [x, up])
  const [near, far] = [pose.near, pose.far].map(arm)
  const nearShoulder: Point = [lean - Math.min(4, build.half), y]
  const farShoulder: Point = [lean + build.half - 2, y]
  return {
    build,
    lean,
    nearShoulder,
    farShoulder,
    nearHand: [
      nearShoulder[0] + near[0],
      Math.min(y + near[1], build.leg - 1 - ((pose.tool && drops[pose.tool]) ?? 0)),
    ] as Point,
    farHand: [farShoulder[0] + far[0], y + far[1]] as Point,
  }
}

function arm(p: Pixels, color: string, shoulder: Point, hand: Point) {
  const dx = hand[0] - shoulder[0]
  const dy = hand[1] - shoulder[1]
  // An arm too long for its reach bends at the elbow, down and back.
  const slack = Math.max(0, 6 - Math.hypot(dx, dy)) / 2
  const elbow: Point = [
    Math.round(shoulder[0] + dx / 2 - slack * 0.6),
    Math.round(shoulder[1] + dy / 2 + slack),
  ]
  limb(p, color, shoulder, elbow)
  limb(p, color, elbow, hand)
}

/** Compose a person around the hip, facing right. The legs are drawn apart, since they follow the ground. */
export function compose(look: Dressed, stance: Stance, activity: Activity, frame: number): Figure {
  const pose = poseOf(look, stance, activity, frame)
  const { build, lean, nearShoulder, farShoulder, nearHand, farHand } = joints(look, pose)
  const { palette, outfit, hair, hat } = look
  const [nodX, nodY] = pose.nod ?? [0, 0]
  const x = lean + Math.sign(build.stoop) + nodX
  const y = -build.torso - 8 + nodY + Math.sign(build.stoop)
  const sway = stance === 'walk' ? -Math.sign(swings[frame % strideFrames]) : 0
  const sleeve = ramp(outfit === 'vest' || outfit === 'cloak' ? '#f3dfba' : palette.top)
  const layers = new Layers()
  if (hat !== 'hood')
    layers.add('locks', (p) => locksBehind[hair]?.(p, x, y, ramp(palette.hair), !!pose.front, sway))
  const { tool } = pose
  // A thing only carried along hangs still. It moves in the work it is made for.
  const used = motionOf(stance, activity)?.frames[0].tool === tool
  const hold = {
    x: nearHand[0],
    y: nearHand[1],
    ground: build.leg,
    dyes: palette,
    frame: used ? frame : 0,
  }
  const slung = tool === 'sack' || tool === 'axe'
  layers.add('far arm', (p) => arm(p, sleeve.dark, farShoulder, farHand))
  if (tool && slung) layers.add('tool', (p) => tools[tool](p, hold), ink)
  layers.add('torso', (p) => outfits[outfit](p, build, palette, lean, sway))
  layers.add('head', (p) => headOf(p, look, pose, x, y), ink)
  if (tool && !slung) layers.add('tool', (p) => tools[tool](p, hold), ink)
  layers.add('far hand', (p) => p.rect(palette.skin, farHand[0], farHand[1], 2, 2))
  if (outfit === 'cloak' && !tool && Math.abs(nearHand[0] - nearShoulder[0]) < 4)
    layers.add('hand', () => {})
  else {
    layers.add('near arm', (p) => arm(p, sleeve.base, nearShoulder, nearHand), ramp(palette.top).dark)
    layers.add('hand', (p) => p.rect(palette.skin, nearHand[0], nearHand[1], 2, 2))
  }
  layers.finish()
  const first = layers.cells.findIndex(Boolean)
  return { cells: layers.cells, parts: layers.parts, crown: room.top - Math.floor(first / room.width) }
}

/** Where the hand is, and the end of whatever it holds out, from the hip and facing right. */
export function handOf(look: Dressed, stance: Stance, activity: Activity, frame: number) {
  const pose = poseOf(look, stance, activity, frame)
  const [x, y] = joints(look, pose).nearHand
  return { x, y, tool: pose.tool, tip: { x: x + rodTip[0], y: y + rodTip[1] } }
}

/** How far a sleeper reaches from the hip to the feet. */
export const lengthOf = ({ body }: Dressed) =>
  ({ slim: 15, stout: 15, tall: 18, child: 9, elder: 13 })[body]

/** A sleeper on their side under a blanket, on a roll of their own unless a bed is there. */
export function recline(look: Dressed, frame: number, roll: boolean): Figure {
  const { body, hair, palette } = look
  const layers = new Layers()
  const long = lengthOf(look)
  const high = body === 'stout' ? 8 : 6
  const wool = ramp(palette.accent)
  const tone = ramp(palette.hair)
  if (roll)
    layers.add('bed', (p) => {
      p.rect('#8d6a63', -17, -3, long + 20, 3)
      p.rect('#b58d7c', -17, -3, long + 20)
      p.rect('#5f4450', long + 1, -3, 2, 3)
    })
  layers.add(
    'head',
    (p) => {
      p.rect('#e9dcc9', -17, -6, 9, 3)
      p.rect('#fff5d9', -17, -6, 8)
      p.oval(hair === 'bald' ? palette.skin : tone.base, -12, -8, 4, 3)
      p.rect(palette.skin, -11, -9, 5, 5)
      p.rect(ramp(palette.skin).dark, -10, -5, 4)
      p.rect(ramp(palette.skin).dark, -9, -7, 3)
      if (hair === 'long' || hair === 'bob' || hair === 'tail') p.rect(tone.dark, -17, -6, 4, 3)
      if (hair === 'beard') p.rect(tone.base, -8, -7, 3, 4)
    },
    ink,
  )
  layers.add(
    'blanket',
    (p) => {
      for (let x = -6; x <= long; x++) {
        // Shoulder, waist and the rise of the feet. The breath lifts the first.
        const shoulder = x < 2 ? high + (frame % 2) : 0
        const feet = x > long - 4 && x < long ? 5 : 0
        const top = Math.max(shoulder - (x === -6 ? 1 : 0), 4, feet)
        p.rect(wool.base, x, -top, 1, top - 1)
        p.rect(wool.light, x, -top)
        if ((x + 30) % 6 === 0) p.rect(wool.dark, x, 1 - top, 1, top - 2)
      }
      p.rect('#fff0d2', -6, -high - (frame % 2) + 1, 2, high + (frame % 2) - 2)
    },
    ink,
  )
  layers.finish()
  // The line around it ends at the ground.
  layers.cells.fill(undefined, at(-room.left, 0))
  return { cells: layers.cells, parts: layers.parts, crown: 12 }
}

/**
 * Paint a figure's runs of color with its hip at (x, y), turned to face `dir`.
 * `within` keeps to a few columns of the world, or to the top rows of the figure.
 */
export function paintCells(
  p: Pixels,
  cells: Cells,
  x: number,
  y: number,
  dir: 1 | -1,
  within: { x?: number; width?: number; height?: number } = {},
) {
  const { x: from = x - room.left, width = room.width, height = room.height } = within
  for (let j = 0; j < height; j++)
    for (let i = 0; i < room.width;) {
      const start = i
      const color = cells[j * room.width + i++]
      while (i < room.width && cells[j * room.width + i] === color) i++
      if (!color) continue
      const at = x + (dir > 0 ? start - room.left : room.left - i + 1)
      const left = Math.max(at, from)
      const right = Math.min(at + i - start, from + width)
      if (left < right) p.rect(color, left, y + j - room.top, right - left)
    }
}
