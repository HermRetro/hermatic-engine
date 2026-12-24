import type { Body, Bounds } from '../world/types.ts'
import { beasts, type Beast, type Part, type Pelt } from './bestiary.ts'
import type { ArtCache } from './cache.ts'
import type { Ground } from './footing.ts'
import { Pixels, wrap, type Sprite } from './pixels.ts'

/** What a body can be drawn doing. A body without its own art for one takes the nearest it has. */
export const creaturePoses = [
  'idle',
  'walk',
  'run',
  'sit',
  'rest',
  'sleep',
  'eat',
  'drink',
  'look',
  'perch',
  'swim',
  'takeoff',
  'flap',
  'glide',
  'land',
] as const
export type CreaturePose = (typeof creaturePoses)[number]

export interface Creature {
  body: Body
  pose: CreaturePose
  x: number
  /** The level under its feet. In the air, the level its feet would reach. */
  y: number
  dir?: 1 | -1
  /** 0.75 to 1.5 times its usual size. */
  size?: number
  palette?: Partial<Pelt>
  /** Sets it apart from others of its kind, so no two breathe together. */
  seed?: number
}

/** Poses a bird strikes in the air, where nothing carries it but its wings. */
const airborne: ReadonlySet<CreaturePose> = new Set(['takeoff', 'flap', 'glide', 'land'])
const lying: ReadonlySet<CreaturePose> = new Set(['rest', 'sleep'])
const down: ReadonlySet<CreaturePose> = new Set(['eat', 'drink'])
const pacing: ReadonlySet<CreaturePose> = new Set(['walk', 'run'])

const line = '#1a1a33'
const fixed: Record<string, string> = { k: line, e: line, y: '#ffbf58' }
const dyes: Record<string, keyof Pelt> = { c: 'coat', s: 'shade', l: 'light', b: 'belly', m: 'mark' }

// Any cell a body can reach lies within this of its feet.
const reach = 100
const wide = 2 * reach

/** Color keys in cells around the feet of a body, which stand on row 0. */
class Sheet {
  private cells = new Map<number, string>()

  get(x: number, y: number) {
    return this.cells.get((y + reach) * wide + x + reach)
  }

  /** Paint a block of cells, or only the empty ones among them. */
  rect(key: string, x: number, y: number, width = 1, height = 1, behind = false) {
    x = Math.round(x) + reach
    y = Math.round(y) + reach
    for (let row = y; row < y + height; row++)
      for (let at = row * wide + x; at < row * wide + x + width; at++)
        if (!behind || !this.cells.has(at)) this.cells.set(at, key)
  }

  sprite(rows: Sprite, x: number, y: number) {
    for (const [j, row] of rows.entries())
      for (const [i, key] of [...row].entries()) if (key !== '.') this.rect(key, x + i, y + j)
  }

  line(key: string, [x, y]: Point, [endX, endY]: Point, width = 1, behind = false) {
    const steps = Math.max(1, Math.abs(endX - x), Math.abs(endY - y))
    for (let i = 0; i <= steps; i++) {
      const t = i / steps
      this.rect(key, x + (endX - x) * t, y + (endY - y) * t, width, 1, behind)
    }
  }

  /** Let everything down into water that lies on row 0, which hides what goes under. */
  sink(by: number) {
    const above = [...this.cells].filter(([at]) => Math.floor(at / wide) - reach + by < 0)
    this.cells = new Map(above.map(([at, key]) => [at + by * wide, key]))
  }

  each(visit: (x: number, y: number, key: string) => void) {
    for (const [at, key] of this.cells) visit((at % wide) - reach, Math.floor(at / wide) - reach, key)
  }

  bounds() {
    const box = { left: reach, top: reach, right: -reach, bottom: -reach }
    this.each((x, y) => {
      box.left = Math.min(box.left, x)
      box.right = Math.max(box.right, x + 1)
      box.top = Math.min(box.top, y)
      box.bottom = Math.max(box.bottom, y + 1)
    })
    return box
  }
}
type Point = readonly [x: number, y: number]

/** One frame of a body, the cells it takes up and where its open eyes are. */
interface Frame {
  sheet: Sheet
  box: Bounds
  eyes: Point[]
}

/** How far a body has come: the part of its stride, slow frames in one place and beats of its wings. */
interface Beat {
  turn: number
  breath: number
  wing: number
}
const breaths = 24

const place = (sheet: Sheet, [rows, x, up]: Part, dx = 0, dy = 0) => sheet.sprite(rows, x + dx, dy - up)
// In whole pixels, so the same few frames come round again however far a body goes.
const strideOf = ({ gait, base, hops }: Beast, pose: CreaturePose, size: number) =>
  Math.round(
    size *
      (gait
        ? gait[pose === 'run' ? 'run' : 'walk']
        : hops
          ? (base[1] - base[0]) * (pose === 'run' ? 3 : 1.6)
          : 8),
  )

/** Whether a body keeps its feet under it, with legs drawn down to the ground. */
const upright = ({ gait, seated }: Beast, pose: CreaturePose) =>
  !!gait && !lying.has(pose) && pose !== 'swim' && !(pose === 'sit' && seated)

/** How high a hop has a body that hops, from 0 to 1. */
function hopping(beast: Beast, pose: CreaturePose, turn: number) {
  if (!beast.hops || !pacing.has(pose)) return 0
  const t = (turn - 0.25) / 0.65
  return t > 0 && t < 1 ? Math.sin(Math.PI * t) : 0
}

/** The body without its legs, on level ground. */
function trunk(sheet: Sheet, beast: Beast, pose: CreaturePose, { turn, breath }: Beat) {
  const { gait, neck } = beast
  if (lying.has(pose) && beast.lying) {
    place(sheet, beast.lying)
    // The back lifts a little with each breath.
    const [rows, x, up] = beast.lying
    if (breath % 4 > 1) sheet.sprite(rows.slice(0, 5), x, -up - 1)
    return
  }
  if (pose === 'sit' && beast.seated) return place(sheet, beast.seated)
  if (beast.leap && hopping(beast, pose, turn))
    return place(sheet, beast.wing ? beast.trunk : beast.leap)
  const eating = down.has(pose)
  // Between bites it lifts its head to chew.
  const nibble = eating ? (breath % 6 === 5 ? -2 : -(breath % 2)) : 0
  if (!gait) {
    if (eating && beast.bowed) return place(sheet, beast.bowed, 0, 0)
    return crowned(sheet, beast, pose, nibble)
  }
  const run = pose === 'run'
  const bob = run ? -Math.round(1.5 * Math.sin(turn * 2 * Math.PI)) : 0
  const lift = pose === 'look' ? 2 : 0
  const nod = pose === 'idle' && breath % 12 > 8 ? 1 : 0
  const wag = !run && breath < 12 && breath % 4 > 1 ? 1 : 0
  if (beast.tail) place(sheet, beast.tail, 0, bob + (run ? 2 : wag))
  if (neck) {
    const [x, y] = [neck.from[0], bob - neck.from[1]]
    const [toX, toY] = eating ? neck.bowed : neck.to
    const end = [toX + (run ? 3 : 0), bob - toY - lift + nibble] as const
    sheet.line('s', [x - 2, y + 2], [end[0] - 2, end[1] + 2], 5)
    sheet.line('c', [x, y + 1], [end[0], end[1] + 1], 5)
    sheet.line('l', [x - 1, y + 1], [end[0] - 1, end[1] + 1])
  }
  place(sheet, beast.trunk, 0, bob)
  if (eating) place(sheet, beast.bowed!, 0, nibble)
  else {
    // A short neck shows below a raised head.
    const settle = bob + (run ? 2 : nod)
    for (let up = neck ? lift : 0; up <= lift; up++) place(sheet, beast.head!, run ? 1 : 0, settle - up)
  }
}

/** The part of a body above the water it lies on, with nothing of it below. */
function afloat(sheet: Sheet, beast: Beast, { breath }: Beat) {
  const [rows, x, up] = beast.trunk
  if (beast.gait) {
    trunk(sheet, beast, 'swim', { turn: 0, breath: 0, wing: 0 })
    return sheet.sink(up - (breath % 8 < 4 ? 4 : 3))
  }
  const draft = beast.wing ? 3 : 4
  sheet.sprite(rows.slice(0, -draft), x, draft - rows.length + (breath % 8 < 4 ? 0 : 1))
}

/** A body whose head is the top of its trunk, which it raises, dips and draws in to sleep. */
function crowned(sheet: Sheet, { trunk, crown }: Beast, pose: CreaturePose, nibble: number) {
  const [rows, x, up] = trunk
  const [head, [dipX, dipY]] = [crown!.rows, crown!.dip]
  const [dx, dy] = down.has(pose)
    ? [dipX, Math.max(0, dipY + nibble)]
    : [0, pose === 'look' ? -1 : lying.has(pose) ? 1 : 0]
  sheet.sprite(rows.slice(head), x, head - up)
  if (dy < 0) sheet.sprite([rows[head - 1]], x, head - up - 1)
  sheet.sprite(rows.slice(0, head), x + dx, dy - up)
}

/** Where a foot is through its stride: planted while the body passes over it, then swung forward. */
function footfall(turn: number, stride: number, planted: number) {
  const half = (stride * planted) / 2
  if (turn < planted) return { dx: half - turn * stride, lift: 0 }
  const swing = (turn - planted) / (1 - planted)
  return { dx: 2 * half * swing - half, lift: Math.sin(Math.PI * swing) }
}

type Level = (x: number) => number

/** Legs from the hips to the ground that is really there, the far pair darker and behind. */
function legs(
  sheet: Sheet,
  beast: Beast,
  size: number,
  pose: CreaturePose,
  turn: number,
  hips: Level,
  ground: Level,
) {
  const { rear, fore, leg, hoof } = beast.gait!
  const stride = strideOf(beast, pose, size)
  const run = pose === 'run'
  // A walk lifts one foot at a time. A run gathers and reaches in pairs.
  const order = run ? [0.08, 0.58, 0, 0.5] : [0.5, 0, 0.25, 0.75]
  const longest = leg * size * 1.1
  for (const [i, after] of order.entries()) {
    const far = i < 2
    const front = i % 2 === 1
    const hip = Math.round(((front ? fore : rear) + (far ? 1 : -1)) * size)
    const { dx, lift } = pacing.has(pose)
      ? footfall(wrap(turn + after, 1), stride, run ? 0.4 : 0.62)
      : { dx: far ? 1 : 0, lift: 0 }
    const foot = hip + Math.round(Math.max(-longest, Math.min(longest, dx)))
    const sole = ground(foot) - 1 - Math.round(lift * (run ? 4 : 3) * size)
    const top = hips(hip) - Math.round(leg * size) - 1
    const knee = [
      Math.round((hip + foot) / 2) + (front ? (lift > 0 ? 2 : 0) : -1 - Math.round(lift)),
      Math.round(top + (sole - top) * 0.55),
    ] as const
    const [color, thick] = [far ? 's' : 'c', hoof ? 2 : Math.max(2, Math.round(2 * size))]
    sheet.line(color, [hip, top], knee, thick, far)
    sheet.line(color, knee, [foot, sole - 1], thick, far)
    const tall = hoof ? 2 : 1
    sheet.rect(hoof ? 'k' : 'm', foot, sole + 1 - tall, Math.round(3 * size), tall, far)
  }
}

/** Two toes and a shank to each foot of a bird, down to whatever it stands on. */
function claws(
  sheet: Sheet,
  beast: Beast,
  size: number,
  pose: CreaturePose,
  turn: number,
  ground: Level,
) {
  const { spread, shank } = beast.wing!
  const stride = strideOf(beast, pose, size)
  for (const [i, side] of [-spread, spread].entries()) {
    const { dx, lift } =
      pacing.has(pose) && !beast.hops ? footfall(wrap(turn + i / 2, 1), stride, 0.6) : { dx: 0, lift: 0 }
    const foot = Math.round(side * size + dx)
    const sole = ground(foot) - 1 - Math.round(2 * lift)
    sheet.line('y', [Math.round(side * size), -Math.round(shank * size) - 2], [foot, sole], 1, true)
    sheet.rect('y', foot - 1, sole, 3, 1, true)
  }
}

/** Both wings of a bird in the air. `raise` runs from 1 at the top of a beat to -1 at the bottom. */
function wings(sheet: Sheet, { wing }: Beast, raise: number, splay: number) {
  const { up, span, chord } = wing!
  for (const far of [true, false])
    for (let i = 0; i < span; i++) {
      const out = i / (span - 1)
      // It bends at the wrist, so the tip trails the beat, and the far wing shows over the near one.
      const bend = out < 0.45 ? out * 1.15 : 0.52 + (out - 0.45) * 0.7
      const rise = (raise * span + (far ? 4 : -3) * (1 - Math.abs(raise))) * bend
      const back = far ? 3 + splay * out : -out * (4 + splay) - Math.max(0, out - 0.45) * 5
      const width = Math.max(1, Math.round(chord * (1 - 0.65 * out * out)))
      for (let j = 0; j < width; j++) {
        const color = out > 0.78 ? 'k' : j === 0 ? 'l' : j >= width - 2 ? 's' : 'c'
        sheet.rect(far ? 's' : color, back + 2 - j, Math.round(j * 0.25 - rise) - up, 1, 1, far)
      }
    }
}

/** The steepest a body lies or sits. */
const steepest = 0.5

/** Paint one frame around the feet of a body, on ground given in rows below them. */
function compose(body: Body, pose: CreaturePose, beat: Beat, size: number, ground: Level): Frame {
  const beast = beasts[body]
  const flying = airborne.has(pose)
  const figure = new Sheet()
  if (flying && beast.wing) {
    const raise =
      pose === 'glide'
        ? 0.45
        : pose === 'land'
          ? 0.9 - 0.3 * (beat.wing % 2)
          : Math.cos((beat.wing * Math.PI) / 2)
    place(figure, beast.leap!)
    wings(figure, beast, raise, pose === 'glide' ? 8 : 0)
  } else if (pose === 'swim') afloat(figure, beast, beat)
  else trunk(figure, beast, pose, beat)

  // On its feet a body tilts with the slope. Sitting or lying down, it follows it.
  const legged = upright(beast, pose)
  const { gait, base } = beast
  const [left, right] = (legged ? [gait!.rear, gait!.fore] : base).map((x) => x * size)
  const [from, to] = [ground(Math.round(left)), ground(Math.round(right))]
  // A head beyond the feet keeps to the line of the back, but one at the grass has to reach it.
  const far = down.has(pose) ? 2 : 1.4
  // Sitting on a bank it leans no further than a body can, and rests on the lower end of itself.
  const across = right - left
  const tilt = Math.max(-steepest, Math.min(steepest, (to - from) / across))
  const low = Math.max(from, to - tilt * across)
  const lean = (x: number) => {
    if (flying) return 0
    const at = Math.max(left, Math.min(right, x))
    if (!legged)
      return Math.abs(to - from) > steepest * across
        ? Math.round(low + tilt * (at - left))
        : ground(Math.round(at))
    return Math.round(from + (to - from) * Math.max(-0.4, Math.min(far, (x - left) / (right - left))))
  }

  // Scale before the line goes round it, so every size is drawn in the same pixels.
  const sheet = new Sheet()
  const eyes: Point[] = []
  const drawn = figure.bounds()
  for (let y = Math.floor(drawn.top * size); y < drawn.bottom * size; y++)
    for (let x = Math.floor(drawn.left * size); x < drawn.right * size; x++) {
      const key = figure.get(Math.floor((x + 0.5) / size), Math.floor((y + 0.5) / size))
      if (key) sheet.rect(key === 'e' ? 'c' : key, x, y + lean(x) - 1)
    }
  figure.each((x, y, key) => {
    if (key !== 'e') return
    const eye = [Math.floor((x + 0.5) * size), 0]
    eye[1] = Math.floor((y + 0.5) * size) + lean(eye[0]) - 1
    if (pose === 'sleep') sheet.rect('k', eye[0] - 1, eye[1], 2)
    else {
      sheet.rect('e', eye[0], eye[1])
      eyes.push([eye[0], eye[1]])
    }
  })
  if (legged) legs(sheet, beast, size, pose, beat.turn, lean, ground)
  else if (beast.wing) {
    if (!flying && pose !== 'swim') claws(sheet, beast, size, pose, beat.turn, ground)
    // Feet come down before it lands, and leave last.
    else if (pose === 'takeoff' || pose === 'land') claws(sheet, beast, size, pose, 0, () => 1)
  }
  return { sheet, box: sheet.bounds(), eyes }
}

/** Paint a frame with the dark line around it that everything in the world has. */
function ink(p: Pixels, { sheet }: Frame, pelt: Pelt, x: number, y: number, flip: boolean) {
  const cell = (color: string, dx: number, dy: number) => p.rect(color, x + (flip ? -dx : dx), y + dy)
  sheet.each((dx, dy) => {
    for (const [i, j] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ])
      if (!sheet.get(dx + i, dy + j)) cell(line, dx + i, dy + j)
  })
  sheet.each((dx, dy, key) => cell(dyes[key] ? pelt[dyes[key]] : fixed[key], dx, dy))
}

/** Frames worked out lately. They hold no color, so a palette costs a tile and not a frame. */
const frames = new Map<string, Frame>()

/**
 * Draw a creature with its feet on the ground of every column under it. Returns its open eyes in
 * world pixels, for the shine of a lamp.
 */
export function creature(
  p: Pixels,
  { body, pose, x, y, dir = 1, size = 1, palette, seed = 0 }: Creature,
  tick: number,
  ground?: Ground,
  cache?: ArtCache,
): Point[] {
  const beast = beasts[body]
  x = Math.round(x)
  y = Math.round(y)
  const flip = dir < 0
  const level = (dx: number) => (ground?.(x + (flip ? -dx : dx)) ?? y) - y
  const flying = airborne.has(pose)
  const own = tick + (seed % 997)
  // A stride goes by the ground it covers, so a planted foot never slides.
  const stride = strideOf(beast, pose, size)
  const paces = pacing.has(pose)
  const beat: Beat = {
    turn: paces ? wrap(x * dir, stride) / stride : 0,
    breath: flying || paces ? 0 : Math.floor(own / 30) % breaths,
    wing: flying && pose !== 'glide' ? Math.floor(own / 7) % 4 : 0,
  }
  // On an even slope the ground under a stride is a line, which few places differ in. No foot hovers
  // over it, and none sinks in by more than a pixel.
  const [rear, fore] = beast.gait ? [beast.gait.rear, beast.gait.fore] : beast.base
  const [from, to] = [Math.floor(rear * size - stride / 3), Math.ceil(fore * size + stride / 3)]
  const [start, end] = [level(from), level(to)]
  const ramp = (dx: number) => Math.ceil(start + ((end - start) * (dx - from)) / (to - from))
  const under = (left: number, right: number) =>
    Array.from({ length: right - left + 1 }, (_, i) => level(left + i))
  const even = paces && under(from, to).every((y, i) => [0, 1].includes(ramp(from + i) - y))
  const half = Math.ceil(20 * size)
  const slope = flying ? [] : even ? [start, end] : under(-half, half)
  const key = [body, pose, size, ...Object.values(beat), slope.some(Boolean) && slope].join('/')
  let frame = frames.get(key)
  if (!frame) {
    frame = compose(body, pose, beat, size, even ? ramp : level)
    if (frames.size >= 256) frames.delete(frames.keys().next().value!)
    frames.set(key, frame)
  }
  const drawn = frame
  const pelt = { ...beast.pelt, ...palette }
  const top = y - Math.round(hopping(beast, pose, beat.turn) * (pose === 'run' ? 8 : 4) * size)
  const id = 'creature/' + key + flip + Object.values(pelt)
  // The line round a body takes one more pixel on every side.
  const { box } = drawn
  const [middle, foot] = [flip ? box.right : 1 - box.left, 1 - box.top]
  const tile = cache?.tile(p, id, box.right - box.left + 2, box.bottom - box.top + 2, (canvas) =>
    ink(new Pixels(canvas.getContext('2d') as Pixels['ctx']), drawn, pelt, middle, foot, flip),
  )
  if (tile) p.ctx.drawImage(tile, x - p.originX - middle, top - p.originY - foot)
  else ink(p, drawn, pelt, x, top, flip)
  return drawn.eyes.map(([dx, dy]) => [x + (flip ? -dx : dx), top + dy])
}
