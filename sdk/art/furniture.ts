import { gold, ink, trim, wood } from './buildings.ts'
import type { Palette } from './palette.ts'
import type { Pixels } from './pixels.ts'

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

/** A made bed as long as someone lying down, its quilt hanging over the rail. The pillow is on the left. */
export function bed(p: Pixels, x: number, y: number, quilt: string) {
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
  post(p, x - 23, y, 16)
  post(p, x + 18, y, 12)
}

const brick = ['#8a4b4c', '#a35a52', '#96504e']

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
export function fireplace(p: Pixels, x: number, y: number, lit: boolean) {
  p.rect(ink, x - 26, y - 37, 53, 37)
  for (let row = 0; row < 8; row++)
    for (let i = row % 2 ? -28 : -24; i < 25; i += 8) {
      const left = Math.max(-25, i)
      const right = Math.min(25, i + 6)
      const top = y - 35 + row * 4
      p.rect(brick[(row * 5 + i + 40) % 3], x + left, top, right - left + 1, 3)
      p.rect('#c4775c', x + left, top, right - left + 1)
    }
  // The mouth, under an arch of upright bricks.
  for (let i = -15; i <= 15; i++) {
    const rise = Math.round(Math.sqrt(15 * 15 - i * i) * 0.55)
    const inside = Math.abs(i) <= 12 ? Math.round(Math.sqrt(12 * 12 - i * i) * 0.55) : -1
    p.rect(ink, x + i, y - 17 - rise, 1, 17 + rise)
    if (i % 4) p.rect('#d08a63', x + i, y - 16 - rise, 1, 14 + rise)
    if (inside >= 0) {
      p.rect(ink, x + i, y - 15 - inside, 1, 13 + inside)
      p.rect(lit ? '#4a2234' : '#2a2036', x + i, y - 14 - inside, 1, 12 + inside)
    }
  }
  // Logs on the irons, or the ash they leave.
  p.rect(ink, x - 9, y - 6, 19, 4)
  if (lit) {
    p.rect('#7a3d38', x - 8, y - 5, 17, 2)
    for (const dx of [-6, -1, 4]) p.rect('#e17c50', x + dx, y - 4, 3)
  } else {
    p.rect('#8c8296', x - 7, y - 4, 15, 2)
    p.rect('#b9aeb5', x - 4, y - 5, 8)
  }
  // The hearthstone and the mantel.
  p.rect(ink, x - 29, y - 3, 59, 3)
  p.rect('#c4775c', x - 28, y - 2, 57)
  p.rect('#7a4a50', x - 28, y - 1, 57)
  p.rect(ink, x - 30, y - 41, 61, 6)
  p.rect(wood, x - 29, y - 39, 59, 3)
  p.rect(trim, x - 29, y - 40, 59, 2)
  p.rect('#ffbd80', x - 29, y - 40, 59)
  for (const dx of [-24, 21]) candle(p, x + dx, y - 41, lit)
  // A clock with a round face.
  p.rect(ink, x - 8, y - 43, 17, 3)
  p.rect(wood, x - 7, y - 43, 15, 2)
  p.oval(ink, x, y - 49, 7)
  p.oval(gold, x, y - 49, 6)
  p.oval('#fff5d9', x, y - 49, 5)
  p.rect(ink, x, y - 53, 1, 5)
  p.rect(ink, x, y - 49, 4)
}

/** The fire in the mouth of a fireplace, with sparks going up it. */
export function flames(p: Pixels, x: number, y: number, time: number) {
  for (let i = -2; i <= 2; i++) {
    const tall = 5 - Math.abs(i) + Math.sin(time * 8 + i * 2.3) * 1.2
    p.oval('#f9573b', x + i * 3, y - 6 - tall, 2, tall)
    p.oval('#ffb85d', x + i * 2, y - 5 - tall * 0.7, 1, tall * 0.7)
  }
  p.oval('#fff5ce', x, y - 7, 1, 2)
  for (let i = 0; i < 2; i++)
    p.rect(gold, x + Math.sin(time * 2 + i * 3) * 5, y - 12 - ((time * 9 + i * 4) % 8))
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
