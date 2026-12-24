import { gold, ink, trim, wood } from './buildings.ts'
import { cord, cream, oak, peach, type Ramp } from './joinery.ts'
import type { Palette } from './palette.ts'
import { noise, type Pixels } from './pixels.ts'

/** Quilts to choose from: the cloth, its shade and the stitching. */
const quilts = {
  teal: ['#3f8f8a', '#2c6a70', '#ffd98f'],
  red: ['#b5453f', '#842f3d', '#ffc98a'],
  gold: ['#d1913f', '#a3663a', '#fff0c4'],
  blue: ['#5f86a0', '#46667f', '#d8ecf0'],
} as const
export const quiltNames = Object.keys(quilts)
export const tableShapes = ['meal', 'desk', 'bare']

// A turned post with a knob on it.
function post(p: Pixels, x: number, y: number, up: number) {
  p.rect(ink, x, y - up, 5, up)
  p.rect(wood, x + 1, y - up + 1, 3, up - 1)
  p.rect(trim, x + 1, y - up + 1, 1, up - 1)
  p.rect(ink, x, y - 4, 5)
  p.rect(ink, x, y - up - 5, 5, 6)
  p.rect(ink, x - 1, y - up - 4, 7, 4)
  p.rect(trim, x, y - up - 4, 5, 4)
  p.rect('#ffbd80', x + 1, y - up - 4, 2, 2)
}

// A made mattress on its rail, with the quilt hanging over it. The pillow is on the left.
function bedding(p: Pixels, x: number, y: number, quilt: string) {
  const [cloth, shade, stitch] = quilts[quilt as keyof typeof quilts] ?? quilts.blue
  p.rect(ink, x - 21, y - 11, 42, 9)
  p.rect(wood, x - 20, y - 6, 40, 3)
  p.rect(trim, x - 20, y - 6, 40)
  p.rect('#d9cdb4', x - 18, y - 10, 38, 4)
  // The pillow, and the sheet turned down over the quilt.
  p.rect(ink, x - 18, y - 13, 12, 2)
  p.rect('#fff5d9', x - 18, y - 12, 11, 4)
  p.rect('#d9cdb4', x - 18, y - 9, 11)
  p.rect('#efe6cf', x - 7, y - 10, 3, 6)
  p.rect(cloth, x - 4, y - 10, 22, 6)
  p.rect(shade, x - 4, y - 5, 22)
  for (let i = 0; i < 22; i++) p.rect(stitch, x - 4 + i, y - 8 + [0, 1, 2, 1][i % 4])
  for (let i = 1; i < 22; i += 3) p.rect(shade, x - 4 + i, y - 4)
}

/** A bed as long as someone lying down. */
export function bed(p: Pixels, x: number, y: number, quilt: string) {
  bedding(p, x, y, quilt)
  post(p, x - 23, y, 16)
  post(p, x + 18, y, 12)
}

/** What a fireplace is built of: three blocks, their lit edge and the arch over the mouth. */
const hearths = {
  brick: ['#8a4b4c', '#a35a52', '#96504e', '#c4775c', '#d08a63'],
  stone: ['#51466c', '#655478', '#5b4d70', '#9c7d8d', '#b9a0a6'],
}

function candle(p: Pixels, x: number, y: number, lit: boolean) {
  p.rect(ink, x - 1, y - 7, 4, 7)
  p.rect('#fff0d2', x, y - 6, 2, 5)
  p.rect(trim, x - 1, y - 1, 4)
  if (lit) {
    p.rect('#ffb85d', x, y - 9, 2, 2)
    p.rect('#fff5ce', x, y - 10)
  }
}

/** A brick fireplace under a mantel, its flue inside the wall. `flames` are drawn over it. */
export function fireplace(p: Pixels, x: number, y: number, lit: boolean, stony = false) {
  const [first, second, third, edge, arch] = hearths[stony ? 'stone' : 'brick']
  const tones = [first, second, third]
  p.rect(ink, x - 26, y - 41, 53, 41)
  for (let row = 0; row < 9; row++)
    for (let i = row % 2 ? -28 : -24; i < 25; i += 8) {
      const left = Math.max(-25, i)
      const right = Math.min(25, i + 6)
      const top = y - 38 + row * 4
      p.rect(tones[(row * 5 + i + 40) % 3], x + left, top, right - left + 1, 3)
      p.rect(edge, x + left, top, right - left + 1)
    }
  // The mouth, under an arch of upright bricks.
  for (let i = -20; i <= 20; i++) {
    const rise = Math.round(Math.sqrt(20 * 20 - i * i) * 0.7)
    const inside = Math.abs(i) <= 16 ? Math.round(Math.sqrt(16 * 16 - i * i) * 0.7) : -1
    p.rect(ink, x + i, y - 16 - rise, 1, 16 + rise)
    if (i % 4) p.rect(arch, x + i, y - 15 - rise, 1, 13 + rise)
    if (inside >= 0) {
      p.rect(ink, x + i, y - 15 - inside, 1, 13 + inside)
      p.rect(lit ? '#4a2234' : '#2a2036', x + i, y - 14 - inside, 1, 12 + inside)
    }
  }
  // Soot on the bricks at the back of it.
  for (const [dx, up] of [
    [-9, 13],
    [3, 13],
    [-3, 17],
    [-13, 9],
    [9, 9],
  ])
    p.rect(lit ? '#6a2f3c' : '#372b45', x + dx, y - up, 5)
  // Logs on the irons, or the ash they leave.
  p.rect(ink, x - 13, y - 6, 27, 4)
  if (lit) {
    p.rect('#7a3d38', x - 12, y - 5, 25, 2)
    for (const dx of [-10, -4, 2, 8]) p.rect('#e17c50', x + dx, y - 4, 3)
  } else {
    p.rect('#8c8296', x - 11, y - 4, 23, 2)
    p.rect('#b9aeb5', x - 7, y - 5, 14)
  }
  // The hearthstone and the mantel.
  p.rect(ink, x - 29, y - 3, 59, 3)
  p.rect(edge, x - 28, y - 2, 57)
  p.rect('#7a4a50', x - 28, y - 1, 57)
  p.rect(ink, x - 30, y - 44, 61, 6)
  p.rect(wood, x - 29, y - 42, 59, 3)
  p.rect(trim, x - 29, y - 43, 59, 2)
  p.rect('#ffbd80', x - 29, y - 43, 59)
  for (const dx of [-24, 22]) candle(p, x + dx, y - 44, lit)
  // A clock with a round face. Its hands are drawn over it.
  p.rect(ink, x - 9, y - 47, 19, 4)
  p.rect(trim, x - 8, y - 46, 17, 2)
  p.oval(ink, x, y - dials.hearth, 10)
  p.oval('#ab6254', x, y - dials.hearth, 9)
  p.oval(gold, x, y - dials.hearth, 8)
  p.oval('#fff5d9', x, y - dials.hearth, 7)
  for (const [dx, dy] of [
    [0, -6],
    [6, 0],
    [0, 6],
    [-6, 0],
  ])
    p.rect('#a96859', x + dx, y - dials.hearth + dy)
}

/** How far up the face of each clock is. */
const dials = { clock: 45, hearth: 55 }
export const hasDial = (kind: string): kind is keyof typeof dials => Object.hasOwn(dials, kind)

/** The fire in the mouth of a fireplace, with sparks going up it. */
export function flames(p: Pixels, x: number, y: number, time: number) {
  for (let i = -3; i <= 3; i++) {
    const tall = 7 - Math.abs(i) * 1.5 + Math.sin(time * 8 + i * 2.3) * 1.2
    p.oval('#f9573b', x + i * 3.4, y - 6 - tall, 2, tall)
    p.oval('#ffb85d', x + i * 2.6, y - 5 - tall * 0.7, 1, tall * 0.7)
  }
  for (const dx of [-2, 1]) p.oval('#fff5ce', x + dx, y - 7, 1, 2)
  for (let i = 0; i < 3; i++)
    p.rect(gold, x + Math.sin(time * 2 + i * 3) * 8, y - 13 - ((time * 9 + i * 4) % 10))
}

/** A table at the height of a sitter's chest, laid for a meal, covered in papers or bare. */
export function table(p: Pixels, x: number, y: number, shape: string) {
  for (const dx of [-20, 16]) {
    p.rect(ink, x + dx, y - 13, 5, 13)
    p.rect(wood, x + dx + 1, y - 12, 3, 11)
    p.rect(trim, x + dx + 1, y - 12, 1, 11)
    p.rect(ink, x + dx - 1, y - 8, 7, 2)
  }
  p.rect(ink, x - 16, y - 5, 33, 3)
  p.rect(wood, x - 16, y - 4, 33)
  p.rect(ink, x - 25, y - 17, 51, 6)
  p.rect(wood, x - 24, y - 14, 49, 2)
  p.rect(trim, x - 24, y - 16, 49, 2)
  p.rect('#ffbd80', x - 24, y - 16, 49)
  const top = y - 17
  if (shape === 'meal') {
    // A jug, a loaf on its board and a bowl.
    p.rect(ink, x - 19, top - 9, 7, 9)
    p.rect('#4f9a96', x - 18, top - 8, 5, 7)
    p.rect('#9fd6c9', x - 18, top - 8, 1, 6)
    p.rect(ink, x - 12, top - 6, 2, 4)
    p.rect(trim, x - 7, top - 1, 15)
    p.oval(ink, x, top - 4, 6, 3)
    p.oval('#c98042', x, top - 4, 5, 2)
    for (const dx of [-3, 0, 3]) p.rect('#ffd98f', x + dx, top - 6, 1, 2)
    p.rect(ink, x + 11, top - 5, 10, 5)
    p.rect('#e2483b', x + 12, top - 4, 8, 2)
    p.rect('#fff5d9', x + 12, top - 5, 8)
    p.rect('#a3483f', x + 13, top - 2, 6)
  } else if (shape === 'desk') {
    // An open scroll, held down by a bottle of ink with its quill.
    p.rect(ink, x - 17, top - 3, 24, 3)
    p.rect('#fff5d9', x - 16, top - 2, 22, 2)
    p.rect('#fff5d9', x - 17, top - 4, 3, 3)
    p.rect('#fff5d9', x + 4, top - 4, 3, 3)
    p.rect('#cdb7ae', x - 12, top - 1, 14)
    p.rect(ink, x + 12, top - 6, 7, 6)
    p.rect('#4f9a96', x + 13, top - 5, 5, 5)
    p.line('#cdb7ae', x + 15, top - 7, x + 19, top - 14)
    p.line('#fff5d9', x + 16, top - 8, x + 20, top - 15)
  }
}

/** A bush of leaves in a clay pot. */
export function plant(p: Pixels, x: number, y: number, c: Palette) {
  p.rect(ink, x - 5, y - 8, 11, 8)
  p.rect('#b8623f', x - 4, y - 7, 9, 6)
  p.rect('#e08a52', x - 4, y - 7, 3, 6)
  p.rect(ink, x - 7, y - 11, 15, 4)
  p.rect('#e08a52', x - 6, y - 10, 13, 2)
  p.rect('#ffbd80', x - 6, y - 10, 13)
  p.rect(ink, x, y - 14, 1, 4)
  for (const [dx, up, rx, ry] of [
    [-6, 15, 5, 3],
    [6, 15, 5, 3],
    [-3, 20, 6, 4],
    [4, 21, 5, 4],
    [0, 25, 4, 3],
  ]) {
    p.oval(ink, x + dx, y - up, rx + 1, ry + 1)
    p.oval(c.leaf, x + dx, y - up, rx, ry)
  }
  for (const [dx, up, width] of [
    [-9, 16, 5],
    [4, 17, 5],
    [-7, 22, 6],
    [2, 23, 5],
    [-2, 27, 4],
  ]) {
    p.rect(c.moss, x + dx, y - up, width, 2)
    p.rect(c.grass, x + dx + 1, y - up, 2)
  }
}

const iron: Ramp = ['#2b3150', '#46506f', '#67758f', '#a5b5c4']
const pine: Ramp = ['#7d4a41', '#b5644f', '#d07c5a', '#ffbd80']
const cloths = ['#b5453f', '#3f8f8a', '#d1913f', '#5f86a0', '#8a5a7c']
const spines = ['#804359', '#4c7685', '#b36c43', '#dd9458', '#574a6b', '#3f8f8a']

/** A solid piece with its edges lit from above and the left. */
function slab(p: Pixels, x: number, y: number, w: number, h: number, [dark, body, lit, edge] = oak) {
  p.rect(ink, x, y, w, h)
  p.rect(body, x + 1, y + 1, w - 2, h - 2)
  if (h > 5) p.rect(dark, x + 1, y + h - 3, w - 2, 2)
  if (h > 5) p.rect(lit, x + 1, y + 1, 1, h - 2)
  p.rect(edge, x + 1, y + 1, w - 2)
}

// A door or drawer front set into a piece, with its knob.
function panel(
  p: Pixels,
  x: number,
  y: number,
  w: number,
  h: number,
  knob: number,
  [dark, body, lit] = oak,
) {
  p.rect(ink, x, y, w, h)
  p.rect(body, x + 1, y + 1, w - 2, h - 2)
  p.rect(lit, x + 1, y + 1, w - 2)
  if (h > 9) {
    p.rect(dark, x + 3, y + 4, w - 6, h - 8)
    p.rect(lit, x + 3, y + h - 5, w - 6)
  }
  p.rect(gold, x + knob, y + Math.floor(h / 2) - 1, 2, 2)
}

function legs(p: Pixels, y: number, tall: number, ...at: number[]) {
  for (const x of at) {
    p.rect(ink, x, y - tall, 4, tall)
    p.rect(oak[1], x + 1, y - tall, 2, tall - 1)
    p.rect(oak[3], x + 1, y - tall, 1, tall - 1)
  }
}

// A row of books on the shelf at y, with a gap or a leaning one here and there.
export function books(p: Pixels, x: number, y: number, width: number, tall: number, seed: number) {
  for (let at = 0, i = 0; at < width - 3; i++) {
    const grain = noise(i, seed)
    const w = 3 + Math.floor(noise(i, seed + 1) * 3)
    if (grain > 0.12) {
      const h = tall - 3 + Math.floor(grain * 4)
      p.rect(spines[Math.floor(noise(i, seed + 2) * spines.length)], x + at, y - h, w - 1, h)
      p.rect('#efb970', x + at, y - h + 2, w - 1)
    }
    at += w
  }
}

export function jar(p: Pixels, x: number, y: number, i: number) {
  p.rect(ink, x, y - 9, 7, 9)
  p.rect(cloths[i % cloths.length], x + 1, y - 7, 5, 6)
  p.rect(cream, x + 1, y - 9, 5, 2)
  p.rect('#efb970', x + 1, y - 6, 1, 5)
}

export function plate(p: Pixels, x: number, y: number, i: number) {
  p.oval(ink, x, y - 5, 5)
  p.oval('#d9cdb4', x, y - 5, 4)
  p.oval(i % 2 ? '#4c7685' : '#b36c43', x, y - 5, 2)
  p.rect('#fff5d9', x - 2, y - 8, 2)
}

function tankard(p: Pixels, x: number, y: number) {
  p.rect(ink, x, y - 7, 7, 7)
  p.rect('#c9895d', x + 1, y - 5, 4, 4)
  p.rect('#fff5d9', x + 1, y - 7, 4, 2)
}

type Piece = (p: Pixels, x: number, y: number, seed: number) => void

const chair: Piece = (p, x, y) => {
  legs(p, y, 7, x - 6, x + 3)
  p.rect(ink, x - 3, y - 4, 7, 2)
  slab(p, x - 7, y - 24, 4, 24)
  for (const up of [21, 16]) {
    p.rect(ink, x - 4, y - up - 1, 3, 4)
    p.rect(oak[2], x - 4, y - up, 2, 2)
  }
  slab(p, x - 7, y - 8, 15, 4)
  p.rect(cloths[0], x - 3, y - 8, 10, 2)
  p.rect('#ff9d76', x - 3, y - 8, 10)
}

const stool: Piece = (p, x, y) => {
  legs(p, y, 7, x - 5, x + 2)
  p.rect(ink, x - 2, y - 4, 5, 2)
  slab(p, x - 6, y - 9, 13, 4)
}

/** Two beds, one over the other. */
export function bunk(p: Pixels, x: number, y: number, quilt: string) {
  bedding(p, x, y, quilt)
  bedding(p, x, y - 30, quilt === 'red' ? 'blue' : 'red')
  // The ladder hooks over the upper rail.
  for (const dx of [7, 15]) {
    p.rect(ink, x + dx - 1, y - 45, 4, 45)
    p.rect(trim, x + dx, y - 44, 2, 44)
  }
  for (let up = 6; up < 42; up += 8) p.rect('#ffbd80', x + 9, y - up, 6, 2)
  post(p, x - 23, y, 52)
  post(p, x + 18, y, 52)
}

const bar: Piece = (p, x, y) => {
  p.rect(ink, x - 40, y - 19, 81, 19)
  for (let i = 0; i < 5; i++) {
    slab(p, x - 39 + i * 16, y - 16, 15, 14)
    p.rect(oak[0], x - 36 + i * 16, y - 12, 9, 6)
    p.rect(oak[2], x - 36 + i * 16, y - 7, 9)
  }
  p.rect(ink, x - 40, y - 2, 81, 2)
  // A brass rail for the feet.
  p.rect('#a96859', x - 41, y - 4, 83)
  p.rect(gold, x - 41, y - 5, 83)
  slab(p, x - 42, y - 21, 85, 5, pine)
  p.rect(cream, x - 41, y - 21, 83)
  // Taps on a brass column, and what was last poured.
  p.rect(ink, x - 3, y - 32, 7, 11)
  p.rect(gold, x - 2, y - 31, 5, 10)
  p.rect('#a96859', x + 1, y - 31, 2, 10)
  p.rect(ink, x - 7, y - 30, 15, 3)
  p.rect(gold, x - 6, y - 30, 13)
  for (const dx of [-6, 5]) p.rect(cloths[0], x + dx, y - 34, 2, 4)
  for (const dx of [-37, 31]) tankard(p, x + dx, y - 21)
}

const shelf: Piece = (p, x, y, seed) => {
  for (const dx of [-14, 11]) {
    p.rect(ink, x + dx - 1, y - 5, 5, 5)
    p.rect(iron[2], x + dx, y - 5, 2, 4)
  }
  slab(p, x - 19, y - 8, 39, 4)
  for (let i = 0; i < 4; i++) {
    const at = x - 14 + i * 9
    if (noise(i, seed) < 0.4) plate(p, at, y - 8, i)
    else jar(p, at - 3, y - 8, i + Math.floor(noise(i, seed + 1) * 5))
  }
}

const bookcase: Piece = (p, x, y, seed) => {
  p.rect(ink, x - 19, y - 56, 39, 56)
  p.rect('#2b1932', x - 17, y - 53, 35, 51)
  for (let row = 0; row < 4; row++) {
    const at = y - 5 - row * 12
    books(p, x - 15, at, 32, 9, seed + row * 9)
    p.rect(ink, x - 17, at, 35, 4)
    p.rect(oak[2], x - 17, at + 1, 35)
    p.rect(peach, x - 17, at, 35)
  }
  for (const dx of [-18, 15]) slab(p, x + dx - 1, y - 55, 5, 55)
  slab(p, x - 20, y - 58, 41, 5, pine)
}

const cupboard: Piece = (p, x, y, seed) => {
  p.rect(ink, x - 18, y - 52, 37, 52)
  p.rect('#2b1932', x - 16, y - 49, 33, 26)
  for (const [row, at] of [y - 37, y - 25].entries()) {
    for (let i = 0; i < 3; i++)
      if (noise(i + row * 3, seed) < 0.6) plate(p, x - 9 + i * 9, at, i + row)
      else jar(p, x - 12 + i * 9, at, i + row)
    p.rect(peach, x - 16, at, 33)
    p.rect(oak[1], x - 16, at + 1, 33)
  }
  for (const dx of [-18, 15]) slab(p, x + dx, y - 52, 4, 30)
  slab(p, x - 19, y - 54, 39, 5, pine)
  slab(p, x - 19, y - 24, 39, 4, pine)
  panel(p, x - 17, y - 20, 18, 17, 13)
  panel(p, x, y - 20, 18, 17, 3)
  legs(p, y, 3, x - 17, x + 14)
}

const wardrobe: Piece = (p, x, y) => {
  legs(p, y, 4, x - 16, x + 13)
  slab(p, x - 17, y - 56, 35, 53)
  for (const [at, knob] of [
    [x - 15, 12],
    [x + 1, 2],
  ]) {
    panel(p, at, y - 53, 16, 38, knob)
    p.rect(oak[3], at + 3, y - 50, 1, 32)
  }
  panel(p, x - 15, y - 14, 32, 9, 15)
  slab(p, x - 18, y - 60, 37, 5, pine)
}

/** An iron range. `pipe` is how far up the ceiling is, where its flue goes through. */
export function stove(p: Pixels, x: number, y: number, lit: boolean, pipe: number) {
  p.rect(ink, x + 7, y - pipe, 9, pipe - 26)
  p.rect(iron[1], x + 8, y - pipe, 7, pipe - 26)
  p.rect(iron[3], x + 9, y - pipe, 1, pipe - 26)
  for (let up = 44; up < pipe; up += 21) p.rect(ink, x + 6, y - up, 11, 2)
  p.rect(ink, x + 5, y - pipe, 13, 4)
  p.rect(iron[2], x + 6, y - pipe + 1, 11, 2)
  for (const dx of [-15, 11]) p.rect(ink, x + dx, y - 5, 5, 5)
  slab(p, x - 17, y - 26, 35, 23, iron)
  p.rect(ink, x - 13, y - 21, 18, 15)
  p.rect(iron[2], x - 12, y - 20, 16, 13)
  p.rect(ink, x - 10, y - 18, 12, 9)
  p.rect(lit ? '#7a2f38' : '#2a2036', x - 9, y - 17, 10, 7)
  for (let i = 0; i < 4; i++) p.rect(ink, x - 7 + i * 3, y - 18, 1, 9)
  panel(p, x + 7, y - 21, 9, 15, 2, iron)
  slab(p, x - 18, y - 29, 37, 4, iron)
  // A kettle and a stewpot keep warm on the hob.
  p.oval(ink, x - 10, y - 33, 6, 4)
  p.oval('#b36c43', x - 10, y - 33, 5, 3)
  p.rect('#ffbd80', x - 13, y - 35, 3, 2)
  p.rect(ink, x - 13, y - 39, 7, 2)
  p.rect(ink, x - 4, y - 35, 2, 2)
  p.rect(ink, x + 1, y - 34, 5, 5)
}

/** Coals behind the bars of a stove. */
export function coals(p: Pixels, x: number, y: number, time: number) {
  for (let i = 0; i < 3; i++) {
    const tall = 3 + Math.round(1.4 * Math.sin(time * 7 + i * 2.1))
    p.rect('#f9573b', x - 9 + i * 3, y - 10 - tall, 2, tall)
    p.rect('#ffb85d', x - 9 + i * 3, y - 11, 2)
  }
}

const sink: Piece = (p, x, y) => {
  slab(p, x - 16, y - 17, 33, 17)
  panel(p, x - 14, y - 13, 14, 12, 10)
  panel(p, x + 1, y - 13, 14, 12, 2)
  slab(p, x - 18, y - 21, 37, 7, ['#574a6b', '#8a7a92', '#b9a6b0', cream])
  p.rect(ink, x - 9, y - 21, 20, 2)
  p.rect('#5f9fae', x - 8, y - 20, 18)
  // A hand pump, and plates left to dry.
  p.rect(ink, x + 12, y - 31, 5, 10)
  p.rect(iron[2], x + 13, y - 30, 2, 9)
  p.rect(ink, x + 5, y - 29, 9, 3)
  p.rect(iron[3], x + 6, y - 28, 8)
  p.rect(ink, x + 14, y - 33, 6, 2)
  for (const dx of [-15, -12]) {
    p.rect(ink, x + dx - 1, y - 27, 3, 6)
    p.rect('#d9cdb4', x + dx, y - 26, 1, 5)
  }
}

const workbench: Piece = (p, x, y) => {
  legs(p, y, 18, x - 25, x + 21)
  p.rect(ink, x - 22, y - 6, 44, 4)
  p.rect(oak[2], x - 22, y - 5, 44, 2)
  panel(p, x - 9, y - 17, 19, 7, 8)
  // A saw hangs from the side of the bench and offcuts lie on the stretcher.
  p.rect(ink, x + 13, y - 16, 6, 4)
  for (let i = 0; i < 7; i++) p.rect(iron[3], x + 14, y - 12 + i, 5 - i * 0.6)
  for (const [dx, w] of [
    [-18, 13],
    [-15, 9],
  ])
    slab(p, x + dx, y - (w > 10 ? 9 : 12), w, 4, pine)
  slab(p, x - 28, y - 22, 57, 6, pine)
  p.rect(cream, x - 27, y - 22, 55)
  // The vice, a plane on its shaving and a mallet.
  p.rect(ink, x - 27, y - 26, 7, 12)
  p.rect(iron[2], x - 26, y - 25, 2, 10)
  p.rect(iron[3], x - 23, y - 25, 2, 10)
  p.rect(ink, x - 30, y - 19, 4, 2)
  p.rect(ink, x - 8, y - 26, 13, 4)
  p.rect(trim, x - 7, y - 25, 11, 2)
  p.rect(ink, x - 5, y - 29, 3, 4)
  p.rect(cream, x + 6, y - 24, 3, 2)
  p.rect(ink, x + 15, y - 27, 9, 5)
  p.rect(oak[3], x + 16, y - 26, 7, 3)
  p.rect(ink, x + 10, y - 24, 6, 2)
}

const loom: Piece = (p, x, y) => {
  for (const dx of [-22, 18]) slab(p, x + dx, y - 50, 5, 50)
  p.rect('#2b1932', x - 17, y - 43, 35, 34)
  for (let i = -16; i < 18; i += 3) p.rect('#ead4a0', x + i, y - 44, 1, 36)
  // The cloth grows up from the breast beam in bands.
  for (const [k, tone] of ['#b5453f', '#d1913f', '#3f8f8a', '#d1913f', '#b5453f', '#5f86a0'].entries()) {
    p.rect(tone, x - 17, y - 12 - k * 3, 35, 3)
    for (let i = k % 2; i < 35; i += 4) p.rect('#ffe9c060', x - 17 + i, y - 11 - k * 3, 2)
  }
  for (const up of [47, 32]) slab(p, x - 23, y - up, 47, 4)
  slab(p, x - 23, y - 10, 47, 5, pine)
  p.rect(ink, x - 5, y - 30, 11, 3)
  p.rect(gold, x - 4, y - 29, 9)
  for (const dx of [-11, 5]) {
    p.rect(ink, x + dx, y - 5, 7, 3)
    p.rect(trim, x + dx + 1, y - 5, 5)
  }
}

const desk: Piece = (p, x, y) => {
  legs(p, y, 15, x - 21)
  p.rect(ink, x - 20, y - 5, 26, 3)
  p.rect(oak[1], x - 20, y - 4, 26)
  slab(p, x + 4, y - 15, 18, 15)
  for (const up of [14, 9]) panel(p, x + 5, y - up, 16, 6, 7)
  legs(p, y, 3, x + 4, x + 18)
  slab(p, x - 23, y - 19, 47, 5, pine)
  p.rect(cream, x - 22, y - 19, 45)
  // An open letter, ink with its quill, and the books it came out of.
  p.rect(ink, x - 9, y - 21, 17, 2)
  p.rect('#fff5d9', x - 8, y - 21, 15)
  p.rect(ink, x + 11, y - 25, 7, 6)
  p.rect('#4f9a96', x + 12, y - 24, 5, 4)
  p.line('#fff5d9', x + 14, y - 26, x + 19, y - 33)
  for (const [k, tone] of [spines[0], spines[1], spines[3]].entries()) {
    p.rect(ink, x - 21 + k, y - 22 - k * 3, 11, 3)
    p.rect(tone, x - 20 + k, y - 22 - k * 3, 9, 2)
  }
}

// It lies flat, and its near edge shows on the face of the floor.
const rug: Piece = (p, x, y) => {
  p.rect(ink, x - 31, y - 1, 63, 6)
  p.rect('#ff9d76', x - 30, y - 1, 61)
  p.rect(cloths[0], x - 30, y, 61, 4)
  for (let i = -28; i < 29; i += 8) {
    p.rect(cloths[2], x + i, y + 1, 5, 2)
    p.rect(cream, x + i + 2, y + 1, 1, 2)
  }
  for (const dx of [-33, 32]) for (const up of [0, 2, 4]) p.rect(cream, x + dx, y + up - 1, 2)
}

const clock: Piece = (p, x, y) => {
  slab(p, x - 8, y - 6, 17, 6, pine)
  slab(p, x - 6, y - 37, 13, 32)
  p.rect(ink, x - 3, y - 34, 7, 24)
  p.rect('#5a3344', x - 2, y - 33, 5, 22)
  slab(p, x - 8, y - 53, 17, 17)
  p.oval(ink, x, y - 45, 6)
  p.oval(gold, x, y - 45, 5)
  p.oval('#fff5d9', x, y - 45, 4)
  slab(p, x - 9, y - 56, 19, 4, pine)
}

/** The hands of a clock at an hour of the day, and the pendulum of one that has it. */
export function hands(
  p: Pixels,
  x: number,
  y: number,
  kind: keyof typeof dials,
  hour: number,
  time: number,
) {
  const [face, long] = [y - dials[kind], kind === 'clock' ? 3 : 5]
  for (const [turn, reach, color] of [
    [hour / 12, long - (kind === 'clock' ? 1 : 2), ink],
    [hour, long, '#7a3d48'],
  ] as const) {
    const angle = turn * 2 * Math.PI
    p.line(color, x, face, x + Math.sin(angle) * reach, face - Math.cos(angle) * reach)
  }
  if (kind !== 'clock') return
  const swing = Math.round(1.4 * Math.sin(time * Math.PI))
  p.line(gold, x, y - 33, x + swing, y - 18)
  p.oval(gold, x + swing, y - 16, 1)
}

const mirror: Piece = (p, x, y) => {
  p.rect(ink, x - 1, y - 28, 3, 3)
  p.rect(gold, x, y - 28)
  p.oval(ink, x, y - 13, 8, 12)
  p.oval(pine[3], x, y - 13, 7, 11)
  p.oval(pine[1], x, y - 13, 6, 10)
  p.oval('#5a6d8e', x, y - 13, 5, 9)
  p.line('#b9dcd6', x - 3, y - 9, x + 2, y - 19)
  p.line('#b9dcd6', x - 1, y - 7, x + 4, y - 16)
}

/** What a painting shows. */
export const paintingNames = ['sea', 'hills', 'portrait']
export function painting(p: Pixels, x: number, y: number, subject: string) {
  p.rect(ink, x, y - 22, 1, 3)
  p.rect(gold, x, y - 22)
  for (let i = 1; i < 6; i++)
    for (const side of [-1, 1]) p.rect(ink, x + side * i, y - 22 + (i >> 1) + 1)
  slab(p, x - 14, y - 19, 29, 19, ['#a96859', '#dd8b50', '#ffbd80', '#ffdc76'])
  const [left, top] = [x - 11, y - 16]
  p.rect(ink, left - 1, top - 1, 25, 15)
  p.rect('#f0b27a', left, top, 23, 13)
  p.rect('#ffdb91', left, top + 3, 23, 3)
  if (subject === 'sea') {
    p.rect('#3a7f92', left, top + 7, 23, 6)
    p.rect('#9fd6c9', left, top + 7, 23)
    for (let j = 0; j < 7; j++) p.rect('#fff5d9', left + 12, top + 1 + j, 1 + j * 0.7)
    p.rect('#7a3d48', left + 7, top + 8, 12, 2)
  } else if (subject === 'hills') {
    for (let i = 0; i < 23; i++) {
      const far = 5 + Math.abs(((i + 4) % 16) - 8)
      p.rect('#8a5a7c', left + i, top + far - 2, 1, 13 - far + 2)
      const near = 8 + Math.round(2 * Math.sin(i / 3))
      p.rect('#3f8462', left + i, top + near, 1, 13 - near)
    }
    p.oval('#fff5ce', left + 17, top + 3, 2)
  } else {
    p.rect('#4c5a78', left, top, 23, 13)
    p.oval('#f0b98d', left + 11, top + 5, 3, 4)
    p.rect('#5a3344', left + 8, top + 1, 7, 2)
    p.rect('#b5453f', left + 6, top + 9, 11, 4)
    p.rect(cream, left + 10, top + 9, 3)
  }
}

/** Herbs hung head down: a tied neck, then loose stalks that part and end in leaves of any length. */
export function bundle(p: Pixels, x: number, y: number, tall: number, k: number) {
  p.rect('#b77a60', x, y, 1, 4)
  for (let i = -2; i <= 2; i++) {
    const grain = noise(i + k * 9, 17)
    const long = tall - 1 - Math.abs(i) + Math.round(grain * 4)
    const lean = (up: number) =>
      x + Math.round((i * 2.4 * up) / long + (up > long / 2 ? grain - 0.5 : 0))
    for (let up = 0; up < long; up++) p.rect('#4b5a48', lean(up), y + 3 + up)
    // Leaves stand off the stalk, one side and then the other, with gaps between.
    for (let j = 2; j < long; j += 3) {
      const side = (j + i) % 2 ? -1 : 1
      const leaf = i % 2 ? '#54806a' : '#859d60'
      p.rect('#2c4a48', lean(j) + (side < 0 ? -2 : 0), y + 4 + j, 3, 2)
      p.rect(leaf, lean(j) + (side < 0 ? -2 : 0), y + 3 + j, 3, 2)
      p.rect('#a9c06e', lean(j) + side, y + 3 + j)
    }
    if (grain > 0.4) p.rect(i % 2 ? '#e5795d' : '#dfb75e', lean(long), y + 2 + long, 2, 2)
  }
  p.rect('#bf7161', x - 1, y + 3, 3, 2)
  p.rect('#ffcc87', x - 1, y + 3)
}

const herbs: Piece = (p, x, y) => {
  const at = cord(p, x - 15, y - 19, x + 15, 3)
  for (const [k, dx] of [-10, 0, 10].entries())
    bundle(p, x + dx, at(x + dx) + 1, y - at(x + dx) - [5, 6, 4][k], k)
}

const pots: Piece = (p, x, y) => {
  slab(p, x - 19, y - 20, 39, 4, iron)
  for (const [k, dx] of [-13, 0, 13].entries()) {
    p.rect(iron[3], x + dx, y - 16, 1, 3)
    if (k === 1) {
      p.rect(ink, x + dx - 1, y - 14, 3, 7)
      p.oval(ink, x + dx, y - 5, 6, 5)
      p.oval('#4a4763', x + dx, y - 5, 5, 4)
      p.oval('#77749a', x + dx - 1, y - 6, 3, 2)
      continue
    }
    p.rect(ink, x + dx - 6, y - 13, 13, 9)
    p.rect('#b36c43', x + dx - 5, y - 12, 11, 7)
    p.rect('#ffbd80', x + dx - 5, y - 12, 11)
    p.rect('#efa060', x + dx - 5, y - 12, 2, 7)
  }
}

const crate: Piece = (p, x, y) => {
  slab(p, x - 10, y - 18, 21, 18, pine)
  for (const up of [13, 7]) p.rect(pine[0], x - 9, y - up, 19)
  for (let i = 0; i < 13; i++) p.rect(oak[2], x - 7 + i, y - 15 + i, 3)
  for (const dx of [-10, 7]) slab(p, x + dx, y - 18, 4, 18)
  slab(p, x - 10, y - 18, 21, 4)
}

const sacks: Piece = (p, x, y) => {
  for (const [dx, up, tall] of [
    [7, 0, 13],
    [-7, 0, 15],
  ]) {
    p.oval(ink, x + dx, y - up - 6, 8, 6)
    p.oval('#d99a5c', x + dx, y - up - 6, 7, 5)
    p.rect('#f0c080', x + dx - 5, y - up - 9, 4, 5)
    p.rect(ink, x + dx - 3, y - tall - 2, 7, 5)
    p.rect('#ffdb91', x + dx - 2, y - tall - 1, 5, 2)
    p.rect('#a5594f', x + dx - 3, y - tall + 2, 7)
    for (let j = 0; j < 5; j++) p.rect('#a5594f', x + dx, y - 9 + j)
    for (const j of [0, 2]) for (const side of [-1, 1]) p.rect('#a5594f', x + dx + side * 2, y - 9 + j)
    p.rect(ink, x + dx - 6, y - 1, 13)
  }
}

const piano: Piece = (p, x, y) => {
  legs(p, y, 14, x - 23, x + 19)
  slab(p, x - 23, y - 36, 47, 34, ['#3c2238', '#5e3142', '#87434a', '#c17a63'])
  panel(p, x - 20, y - 33, 41, 13, 20, ['#3c2238', '#6d3f4d', '#a95a50', '#c17a63'])
  // Music on the desk, and candles in brackets.
  p.rect('#fff5d9', x - 7, y - 32, 15, 8)
  for (let j = 0; j < 3; j++) p.rect('#8a5a7c', x - 5, y - 30 + j * 2, 11)
  for (const dx of [-17, 15]) {
    p.rect(gold, x + dx - 1, y - 24, 4)
    p.rect('#fff0d2', x + dx, y - 29, 2, 5)
  }
  slab(p, x - 25, y - 19, 51, 7, ['#3c2238', '#5e3142', '#87434a', '#c17a63'])
  p.rect('#fff5d9', x - 22, y - 18, 45, 3)
  for (let i = -20; i < 22; i += 3)
    if ((i + 20) % 21 !== 6 && (i + 20) % 21 !== 15) p.rect(ink, x + i, y - 18, 1, 2)
  slab(p, x - 25, y - 38, 51, 4, pine)
  for (const dx of [-4, 1]) p.rect(gold, x + dx, y - 3, 3)
}

const cradle: Piece = (p, x, y) => {
  // Two rockers touch the floor in the middle.
  for (let i = -12; i <= 12; i++) {
    const up = Math.round((i / 12) ** 2 * 3)
    p.rect(ink, x + i, y - 2 - up, 1, 2)
    p.rect(trim, x + i, y - 2 - up)
  }
  for (const dx of [-9, 7]) p.rect(ink, x + dx, y - 6, 3, 4)
  slab(p, x - 13, y - 13, 27, 8)
  for (let i = -10; i < 12; i += 5) p.rect(oak[0], x + i, y - 11, 1, 5)
  slab(p, x - 14, y - 18, 4, 14, pine)
  p.rect('#fff5d9', x - 10, y - 15, 7, 3)
  p.rect(cloths[1], x - 3, y - 15, 15, 5)
  p.rect('#9fd6c9', x - 3, y - 15, 15)
  slab(p, x + 11, y - 15, 3, 11, pine)
}

const washing: Piece = (p, x, y) => {
  const at = cord(p, x - 35, y - 25, x + 35, 4)
  for (const [k, dx] of [-27, -9, 9, 25].entries()) {
    const top = at(x + dx) + 1
    const w = [13, 9, 15, 8][k]
    const long = y - top - [0, 7, 3, 5][k]
    p.rect(ink, x + dx - w / 2 - 1, top, w + 2, long)
    p.rect(['#d9cdb4', cloths[0], '#efe6cf', cloths[3]][k], x + dx - w / 2, top, w, long - 1)
    p.rect('#fff5d9', x + dx - w / 2, top, 2, long - 1)
    p.rect('#29233e30', x + dx + 1, top + 3, 1, long - 4)
    for (const side of [-1, 1]) p.rect(trim, x + dx + side * (w / 2 - 2), top - 2, 1, 4)
  }
}

const coats: Piece = (p, x, y) => {
  slab(p, x - 17, y - 22, 35, 5)
  for (const dx of [-14, 13]) p.rect(ink, x + dx, y - 21, 2, 2)
  for (const dx of [-10, 1, 11]) {
    p.rect(gold, x + dx, y - 18, 2, 3)
  }
  for (let j = 0; j < 15; j++) {
    const w = 3 + Math.min(2, j) + Math.floor(j / 6)
    p.rect(ink, x - 9 - w - 1, y - 16 + j, 2 * w + 2)
    if (j < 14) p.rect('#3f5a78', x - 9 - w, y - 16 + j, 2 * w)
    p.rect('#7fa0bd', x - 9 - w, y - 16 + j, 2)
  }
  // A straw hat and a scarf.
  p.oval(ink, x + 2, y - 13, 6, 3)
  p.oval('#ead4a0', x + 2, y - 13, 5, 2)
  p.oval('#ffdb91', x + 2, y - 14, 3, 2)
  p.rect(ink, x + 9, y - 16, 6, 14)
  p.rect(cloths[0], x + 10, y - 16, 4, 13)
  for (const j of [4, 8]) p.rect(cream, x + 10, y - 16 + j, 4)
}

/** Pieces that look the same wherever they stand, by kind: half their width, their height, their painter and how far they reach below their foot. */
export const pieces: Record<
  string,
  readonly [half: number, height: number, paint: Piece, below?: number]
> = {
  chair: [9, 25, chair],
  stool: [8, 10, stool],
  bar: [43, 35, bar],
  shelf: [21, 20, shelf],
  bookcase: [21, 59, bookcase],
  cupboard: [20, 55, cupboard],
  sink: [20, 34, sink],
  workbench: [31, 30, workbench],
  loom: [24, 51, loom],
  desk: [24, 34, desk],
  wardrobe: [19, 61, wardrobe],
  rug: [34, 2, rug, 5],
  clock: [10, 57, clock],
  mirror: [9, 29, mirror],
  'hanging-herbs': [16, 21, herbs],
  'hanging-pots': [20, 21, pots],
  crate: [11, 19, crate],
  sacks: [16, 18, sacks],
  piano: [26, 39, piano],
  cradle: [15, 19, cradle],
  'washing-line': [36, 27, washing],
  'coat-hooks': [18, 23, coats],
}
/** Pieces stocked differently in each place. */
export const stocked: ReadonlySet<string> = new Set(['shelf', 'bookcase', 'cupboard'])
