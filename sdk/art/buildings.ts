import type { Palette } from './palette.ts'
import type { Pixels } from './pixels.ts'

export const ink = '#29233e'
export const wood = '#89484c'
export const trim = '#dd8b50'
export const gold = '#ffdc76'
export const amber = '#f3a14e'
const board = '#ab6254'
const pale = '#ead4a0'

/** The inks that shine. Unlit glass turns to slate and takes the night like anything else. */
export const shining: ReadonlySet<string> = new Set([gold, amber, '#fffcd1', '#fff5ce'])
export const glass = (lit: boolean) =>
  lit ? { pane: amber, shine: gold } : { pane: '#33405f', shine: '#5a6d8e' }

/** An upright timber with a pale cap, `half` pixels to either side of x. */
export function stake(p: Pixels, x: number, y: number, half: number, height: number) {
  p.rect(ink, x - half, y, 2 * half + 1, height)
  p.rect('#694459', x - half + 1, y, 2 * half - 1, height)
  p.rect('#bf7161', x - half + 1, y, half / 2, height)
  p.rect(ink, x - half - 1, y - 1, 2 * half + 3, 3)
  p.rect('#ffcc87', x - half, y, 2 * half + 1)
}

/** A timber leaning up and out from (x, y), one pixel at a time. */
export function strut(p: Pixels, x: number, y: number, side: number, run: number, thick = 6) {
  for (let i = 0; i < run; i++) {
    const left = x + side * i - 1
    p.rect(ink, left, y - i, 3, thick)
    p.rect('#925456', left, y - i + 1, 3, thick - 3)
    p.rect('#c17a63', left, y - i + 1, 3)
  }
}

/** Links from a plate at the top down to whatever hangs there, `half` pixels to either side of x. */
export function chain(p: Pixels, x: number, top: number, bottom: number, half = 1) {
  p.rect(ink, x - 3 * half + 1, top - 1, 6 * half - 1, 2 * half)
  p.rect(trim, x - 3 * half + 2, top + half - 2, 6 * half - 3)
  for (let y = top + 2 * half - 1; y < bottom; y++) {
    const link = (y - top) % (2 * half + 2)
    p.rect(ink, x - half, y, 2 * half + 1)
    if (link <= half) p.rect('#c9895d', x, y)
    else p.rect('#7b5a66', x - 1, y, 3)
    if (link === 4) p.rect(ink, x, y)
  }
}

type Building = (p: Pixels, x: number, y: number, lit: boolean) => void

export function entry(p: Pixels, x: number, y: number) {
  p.rect(ink, x - 11, y - 36, 22, 36)
  p.rect(wood, x - 8, y - 32, 16, 32)
  for (let i = -7; i < 8; i += 4) p.rect(board, x + i, y - 31, 2, 29)
  p.rect(ink, x - 8, y - 27, 7, 2)
  p.rect(ink, x - 8, y - 6, 7, 2)
  p.rect(gold, x + 4, y - 15, 2, 3)
  p.rect(pale, x - 13, y - 2, 26, 2)
}

/** How high the door of a room is. A grown person walks through with their hat on. */
export const doorHeight = 45
/** The door of a room, under an arch of pale stone. */
export function door(p: Pixels, x: number, y: number) {
  for (let up = 1; up <= doorHeight; up++) {
    const rise = up - doorHeight + 16
    const half = rise > 0 ? Math.round(Math.sqrt(16 * 16 - rise * rise)) : 16
    p.rect(ink, x - half, y - up, 2 * half + 1)
    if (up === doorHeight) continue
    p.rect(up % 9 ? '#ffcc87' : trim, x - half + 1, y - up, 2 * half - 1)
    if (half < 5 || up > doorHeight - 4) continue
    p.rect(ink, x - half + 4, y - up, 2 * half - 7)
    if (half < 7 || up > doorHeight - 5) continue
    p.rect('#5a3a4d', x - half + 5, y - up, 2 * half - 9)
    for (let i = -9; i <= 9; i += 6)
      if (Math.abs(i) < half - 5) {
        p.rect(wood, x + i - 1, y - up, 3)
        p.rect(board, x + i - 1, y - up)
      }
  }
  for (const up of [30, 11]) {
    p.rect(ink, x - 11, y - up, 17, 3)
    p.rect('#7b5a66', x - 11, y - up, 15)
  }
  p.rect(ink, x + 5, y - 22, 5, 6)
  p.rect(gold, x + 6, y - 21, 3, 3)
  p.rect(ink, x - 18, y - 2, 37, 2)
  p.rect(pale, x - 17, y - 2, 35)
}

/** Shades of one roof covering, from its joints to its sunlit edge. */
interface Tiles {
  shade: string
  joint: string
  sun: string
  course: string
  edge: string
}
const clay: Tiles = {
  shade: '#c1423d',
  joint: '#982d40',
  sun: '#fc8050',
  course: '#db5136',
  edge: '#ffbc6c',
}
const slate: Tiles = {
  shade: '#3d5077',
  joint: '#2f3c62',
  sun: '#6687a3',
  course: '#4b6789',
  edge: '#b9dcd6',
}
const thatch: Tiles = {
  shade: '#a8683f',
  joint: '#7d4a3c',
  sun: '#dca255',
  course: '#c08345',
  edge: '#ffdb91',
}

// One course of tiles, lit from the west.
function course(p: Pixels, x: number, y: number, half: number, i: number, tiles: Tiles) {
  p.rect(ink, x - half, y, 2 * half + 1, 5)
  p.rect(i % 5 ? tiles.shade : tiles.joint, x - half, y, 2 * half + 1)
  p.rect(i % 5 ? tiles.sun : tiles.course, x - half, y, half)
  p.rect(tiles.edge, x - half, y, 2)
}

export function roof(p: Pixels, x: number, y: number, half: number, tiles = clay) {
  for (let i = 0; i <= half; i++) course(p, x, y + i, i, i, tiles)
}

export function porthole(p: Pixels, x: number, y: number, lit: boolean) {
  const { pane, shine } = glass(lit)
  p.oval(ink, x, y, 8)
  p.oval(pane, x, y, 5)
  p.oval(shine, x, y - 1, 3)
  p.rect(wood, x - 1, y - 6, 2, 12)
}

/** A casement of two lights, `w` by `h` inside its frame, centered on x with its sill at y. */
function casement(p: Pixels, x: number, y: number, w: number, h: number, lit: boolean) {
  const { pane, shine } = glass(lit)
  const left = x - Math.floor(w / 2)
  p.rect(ink, left - 2, y - h - 2, w + 4, h + 4)
  p.rect(pane, left, y - h, w, h)
  p.rect(shine, left + 1, y - h + 1, w - 2, Math.floor(h / 3))
  p.rect(wood, x - 1, y - h, 2, h)
  p.rect(wood, left, y - Math.floor(h * 0.6), w, 2)
}

export function chimney(p: Pixels, x: number, y: number, height: number) {
  p.rect(ink, x - 6, y - height, 12, height)
  p.rect(wood, x - 4, y - height + 2, 8, height)
  p.rect(ink, x - 8, y - height - 2, 16, 5)
}

function siding(p: Pixels, x: number, y: number, half: number, height: number) {
  p.rect(ink, x - half - 3, y - height - 2, 2 * half + 7, height + 2)
  p.rect('#e2a769', x - half, y - height, 2 * half + 1, height - 4)
  for (let j = 6; j <= height - 6; j += 6) p.rect('#c9895d', x - half, y - j, 2 * half + 1)
}

const cottage: Building = (p, x, y, lit) => {
  siding(p, x, y, 31, 46)
  for (const side of [-1, 1]) {
    p.rect(wood, x + side * 30 - 2, y - 42, 5, 42)
    p.rect(trim, x + side * 30 - 2, y - 42, 1, 42)
    casement(p, x + side * 21, y - 15, 8, 14, lit)
  }
  chimney(p, x + 23, y - 48, 32)
  roof(p, x, y - 85, 41)
  porthole(p, x, y - 57, lit)
  entry(p, x, y)
}

// Lime plaster between dark timbers, on a sill of field stone.
function framed(p: Pixels, x: number, y: number, half: number, height: number, braces: number[]) {
  p.rect(ink, x - half - 3, y - height, 2 * half + 7, height)
  p.rect('#efd6a4', x - half, y - height + 2, 2 * half + 1, height - 2)
  p.rect('#d0a77f', x - half, y - height + 2, 2 * half + 1, 3)
  p.rect('#d0a77f', x + half - 3, y - height + 2, 4, height - 2)
  for (const side of [-1, 1]) {
    p.rect(wood, x + side * (half - 1) - 2, y - height, 5, height)
    p.rect(trim, x + side * (half - 1) - 2, y - height, 1, height)
    for (const at of braces)
      for (let i = 0; i < 12; i++) p.rect(wood, x + side * (at - i), y - height + 3 + i, 3, 2)
  }
  p.rect(wood, x - half, y - height, 2 * half + 1, 3)
  p.rect(trim, x - half, y - height, 2 * half + 1)
}

function plinth(p: Pixels, x: number, y: number, half: number, height: number) {
  p.rect(ink, x - half - 3, y - height, 2 * half + 7, height)
  p.rect('#735360', x - half - 1, y - height + 1, 2 * half + 3, height - 2)
  p.rect('#ba886e', x - half - 1, y - height + 1, 2 * half + 3)
  for (let row = 0; row * 7 < height - 2; row++)
    for (let i = -half + (row % 2 ? 5 : 0); i < half; i += 11)
      p.rect('#493752', x + i, y - 2 - row * 7 - 5, 1, 5)
  for (let j = 7; j < height - 2; j += 7) p.rect('#493752', x - half - 1, y - 2 - j, 2 * half + 3)
}

const barn: Building = (p, x, y, lit) => {
  framed(p, x, y, 31, 40, [29])
  plinth(p, x, y, 31, 9)
  for (const side of [-1, 1]) casement(p, x + side * 20, y - 14, 10, 12, lit)
  chimney(p, x - 22, y - 62, 24)
  // A gambrel falls gently from its ridge, then steeply to the eaves.
  for (let i = 0; i <= 38; i++) {
    const half = i < 13 ? 4 + Math.round(i * 1.75) : 27 + Math.round((i - 13) * 0.54)
    course(p, x, y - 80 + i, half, i, slate)
  }
  casement(p, x, y - 51, 12, 12, lit)
  p.rect(trim, x - 9, y - 49, 19, 2)
  entry(p, x, y)
}

const gabled: Building = (p, x, y, lit) => {
  // The hearth stack stands on the ground beside the house and passes the eaves.
  p.rect(ink, x + 21, y - 96, 14, 96)
  p.rect('#735360', x + 23, y - 94, 10, 93)
  p.rect('#ba886e', x + 23, y - 94, 3, 93)
  for (let j = 7; j < 92; j += 7) p.rect('#493752', x + 23, y - j, 10)
  p.rect(ink, x + 19, y - 99, 17, 5)
  p.rect('#ba886e', x + 21, y - 98, 13, 2)
  // Split logs dry in a rack under the west eaves.
  p.rect(ink, x - 34, y - 24, 14, 24)
  for (let row = 0; row < 5; row++)
    for (let i = 0; i < 3; i++) {
      p.rect(row % 2 ? '#c9895d' : trim, x - 33 + i * 4, y - 5 - row * 4, 3, 3)
      p.rect(wood, x - 32 + i * 4, y - 4 - row * 4)
    }
  for (let i = 0; i < 17; i++)
    p.rect(i % 5 ? thatch.sun : thatch.joint, x - 37 + i, y - 25 - i / 3, 1, 3)
  siding(p, x, y, 21, 52)
  plinth(p, x, y, 21, 12)
  for (const side of [-1, 1]) {
    p.rect(wood, x + side * 21 - 2, y - 50, 4, 38)
    casement(p, x + side * 16, y - 23, 6, 14, lit)
  }
  for (let i = 0; i <= 58; i++) course(p, x, y - 108 + i, Math.round(i * 0.52), i, thatch)
  casement(p, x, y - 58, 10, 14, lit)
  p.rect(trim, x - 8, y - 56, 17, 2)
  entry(p, x, y)
}

/** Three houses on one footing, so any of them stands where another did. */
export const houses: Record<string, Building> = { cottage, barn, gabled }
export const houseShapes = Object.keys(houses)

/** Openings a building shines through, from its center and base. */
export const panes: Record<string, readonly [dx: number, up: number, radius: number][]> = {
  cottage: [
    [0, 57, 30],
    [-21, 22, 26],
    [21, 22, 26],
  ],
  barn: [
    [0, 57, 30],
    [-20, 20, 26],
    [20, 20, 26],
  ],
  gabled: [
    [0, 65, 30],
    [-16, 30, 24],
    [16, 30, 24],
  ],
  tavern: [
    [-31, 24, 34],
    [31, 24, 34],
    [-28, 64, 26],
    [0, 64, 26],
    [28, 64, 26],
  ],
  hollow: [
    [-18, 45, 24],
    [11, 59, 24],
  ],
}

/** The height of the lowest eave, where a wall ends and a roof begins. */
export const eaves: Record<string, number> = { cottage: 40, barn: 37, gabled: 46, tavern: 75 }

/** Chimneys that smoke while someone is in. */
export const chimneys: Record<string, readonly [dx: number, up: number]> = {
  cottage: [23, 87],
  barn: [-22, 90],
  gabled: [28, 101],
  tavern: [-30, 128],
  hollow: [24, 139],
}

export const tavern: Building = (p, x, y, lit) => {
  chimney(p, x - 30, y - 94, 30)
  // Stone below, with broad windows either side of the door.
  plinth(p, x, y, 44, 44)
  for (const side of [-1, 1]) {
    casement(p, x + side * 31, y - 14, 20, 18, lit)
    p.rect(wood, x + side * 31 - 13, y - 13, 26, 4)
    p.rect(trim, x + side * 31 - 13, y - 13, 26)
    for (let i = -10; i < 11; i += 5) {
      p.rect('#3f8462', x + side * 31 + i, y - 15, 4, 3)
      p.rect(i % 2 ? '#ff8195' : gold, x + side * 31 + i + 1, y - 17, 2, 2)
    }
  }
  // The upper storey oversails on joist ends.
  framed(p, x, y - 42, 46, 38, [43, 17])
  p.rect(ink, x - 49, y - 45, 99, 5)
  p.rect(trim, x - 48, y - 44, 97, 2)
  for (let i = -45; i <= 45; i += 10) p.rect(wood, x + i, y - 41, 4, 4)
  for (const dx of [-28, 0, 28]) casement(p, x + dx, y - 56, 12, 14, lit)
  // A long hipped roof with a dormer over the door.
  for (let i = 0; i <= 30; i++) course(p, x, y - 110 + i, 26 + i, i, clay)
  p.rect(clay.edge, x - 26, y - 110, 53)
  roof(p, x, y - 112, 13)
  p.rect(ink, x - 9, y - 98, 19, 15)
  casement(p, x, y - 85, 9, 9, lit)
  entry(p, x, y)
  // The sign swings from an iron bracket bolted to the east wall.
  p.rect(ink, x + 47, y - 70, 4, 16)
  p.rect(ink, x + 47, y - 68, 23, 3)
  p.rect(trim, x + 50, y - 68, 19)
  for (let i = 0; i < 10; i++) p.rect(ink, x + 50 + i, y - 56 - i, 2, 2)
  for (const dx of [55, 66]) p.rect(ink, x + dx, y - 65, 1, 5)
  p.rect(ink, x + 51, y - 60, 20, 18)
  p.rect('#3a6f7c', x + 53, y - 58, 16, 14)
  p.rect('#57aeac', x + 53, y - 58, 16)
  p.rect(gold, x + 56, y - 53, 8, 8)
  p.rect(amber, x + 61, y - 53, 3, 8)
  p.rect('#fff5ce', x + 56, y - 55, 8, 3)
  p.rect(gold, x + 64, y - 51, 3)
  p.rect(gold, x + 66, y - 51, 1, 5)
  p.rect(gold, x + 64, y - 47, 3)
}

const fruit = ['#f9573b', '#ffc656', '#92bd53', '#ff8195']

export function stall(p: Pixels, x: number, y: number) {
  for (const dx of [-28, 24]) {
    p.rect(ink, x + dx, y - 42, 5, 42)
    p.rect(wood, x + dx + 1, y - 42, 3, 42)
    p.rect(trim, x + dx + 1, y - 42, 1, 42)
  }
  // Shade under the awning sets off the goods.
  p.rect('#46354c', x - 23, y - 40, 47, 22)
  for (const dx of [-15, -3, 9]) {
    p.rect(ink, x + dx, y - 38, 1, 5)
    p.oval(dx === -3 ? '#ffc656' : '#bc303e', x + dx, y - 30, 2, 4)
  }
  stallFront(p, x, y)
}

/** Height of the counter of a stall. */
export const stallTop = 19
/** The counter, the goods on it and the awning, which all come before whoever serves. */
export function stallFront(p: Pixels, x: number, y: number) {
  p.rect(ink, x - 30, y - 19, 61, 19)
  p.rect(wood, x - 28, y - 14, 57, 13)
  for (let i = -28; i < 28; i += 8) {
    p.rect(board, x + i, y - 14, 6, 13)
    p.rect(ink, x + i + 7, y - 14, 1, 13)
  }
  p.rect(trim, x - 30, y - 18, 61, 3)
  p.rect(pale, x - 30, y - 18, 61)
  for (let crate = 0; crate < 4; crate++) {
    const left = x - 26 + crate * 13
    p.rect(ink, left - 1, y - 24, 13, 6)
    for (let i = 0; i < 4; i++) {
      p.rect(fruit[crate], left + i * 3, y - 26 + (i % 2), 2, 3)
      p.rect('#fff4b7', left + i * 3, y - 26 + (i % 2))
    }
    p.rect(trim, left, y - 22, 11, 3)
  }
  // Striped canvas ends in a scalloped hem.
  for (let j = 0; j < 13; j++) {
    const half = 25 + Math.round(j * 0.7)
    p.rect(ink, x - half - 1, y - 54 + j, 2 * half + 3)
    for (let i = -half; i <= half; i++)
      p.rect(
        Math.floor((i * 33) / half + 33) % 14 < 7
          ? j < 3
            ? '#ff9251'
            : '#e2483b'
          : j < 3
            ? '#fff7dc'
            : '#f3dca9',
        x + i,
        y - 54 + j,
      )
  }
  for (let i = 0; i < 10; i++) {
    p.rect(ink, x - 34 + i * 7, y - 41, 6, 5)
    p.rect(i % 2 ? '#f3dca9' : '#bc303e', x - 34 + i * 7, y - 41, 5, 4)
  }
}

/** A tarred pile with a coil of rope, for the end of a pier. */
export function mooring(p: Pixels, x: number, y: number) {
  stake(p, x, y - 22, 4, 22)
  for (let j = 0; j < 3; j++) {
    p.rect(ink, x - 5, y - 14 + j * 3, 11, 3)
    p.rect(j % 2 ? '#c9895d' : pale, x - 5, y - 13 + j * 3, 11, 2)
  }
  p.line('#c9895d', x + 5, y - 7, x + 8, y - 1)
  p.rect(ink, x + 5, y - 2, 7, 2)
  p.rect(pale, x + 6, y - 2, 5)
}

/** A lantern standing on its own base, 17 pixels tall. */
export function lantern(p: Pixels, x: number, y: number, lit: boolean) {
  const { pane, shine } = glass(lit)
  p.rect(ink, x - 5, y - 2, 11, 2)
  p.rect(trim, x - 4, y - 2, 9)
  p.rect(ink, x - 4, y - 12, 9, 10)
  p.rect(pane, x - 3, y - 11, 7, 9)
  p.rect(shine, x - 2, y - 10, 5, 6)
  if (lit) p.rect('#fff5ce', x - 1, y - 8, 3, 4)
  p.rect(ink, x, y - 11, 1, lit ? 2 : 9)
  p.rect(ink, x - 5, y - 13, 11, 2)
  p.rect(trim, x - 4, y - 13, 9)
  p.rect(ink, x - 3, y - 15, 7, 2)
  p.rect(clay.sun, x - 2, y - 15, 4)
  p.rect(ink, x - 1, y - 17, 3, 2)
}

export function lamp(p: Pixels, x: number, y: number, lit: boolean) {
  p.rect(ink, x - 1, y - 42, 3, 42)
  p.rect(trim, x - 1, y - 32, 1, 28)
  p.rect(ink, x - 3, y - 3, 7, 3)
  p.rect(ink, x - 6, y - 49, 13, 17)
  if (lit) {
    p.rect(gold, x - 4, y - 47, 9, 13)
    p.rect('#fff5ce', x - 2, y - 45, 5, 10)
  } else {
    p.rect(glass(false).pane, x - 4, y - 47, 9, 13)
    p.rect(glass(false).shine, x - 3, y - 46, 2, 9)
    p.rect(ink, x, y - 39, 1, 4)
  }
  roof(p, x, y - 57, 7)
}

// One course of a round wall that narrows as it rises, lit from the west.
function drum(p: Pixels, x: number, y: number, w: number, sun: number, red = false) {
  p.rect(ink, x - w - 2, y, 2 * w + 4)
  p.rect(red ? '#b33242' : '#ae8f87', x - w, y, 2 * w)
  p.rect(red ? '#e95637' : '#f8d89d', x - w, y, w + sun + 3)
  p.rect(red ? '#ff9251' : '#fff2c6', x - w, y, sun)
}

export const tower: Building = (p, x, y, lit) => {
  const { shine } = glass(lit)
  for (let i = 0; i < 96; i++)
    drum(p, x, y - i - 1, 25 - Math.floor(i / 10), 4, Math.floor(i / 18) % 2 === 0)
  for (let i = 45; i <= 81; i += 18) {
    p.rect(ink, x - 3, y - i, 6, 10)
    p.rect(shine, x - 1, y - i + 2, 2, 6)
  }
  p.rect(ink, x - 24, y - 99, 48, 6)
  p.rect(trim, x - 24, y - 98, 48, 2)
  p.rect(ink, x - 15, y - 119, 30, 20)
  p.rect(lit ? gold : '#33405f', x - 12, y - 116, 24, 15)
  if (!lit) {
    // Cold panes around a dark lens.
    p.rect('#5a6d8e', x - 11, y - 115, 5, 9)
    p.rect('#49597a', x - 4, y - 112, 9, 10)
    p.rect('#7e93ab', x - 3, y - 111, 2, 7)
  }
  roof(p, x, y - 137, 17)
  entry(p, x, y)
}

export function mill(p: Pixels, x: number, y: number) {
  for (let i = 0; i < 58; i++) drum(p, x, y - i - 1, 14 - Math.floor(i / 9), 3)
  p.rect(ink, x - 3, y - 42, 6, 9)
  p.rect(gold, x - 1, y - 40, 2, 5)
  roof(p, x, y - 73, 12)
  p.rect(ink, x - 7, y - 20, 14, 20)
  p.rect(wood, x - 5, y - 18, 10, 18)
  p.rect(gold, x + 2, y - 9, 2, 2)
}

// An arched opening faced in dressed stone. Steps lead away into the dark.
function archway(
  p: Pixels,
  c: Palette,
  x: number,
  y: number,
  half: number,
  height: number,
  up: boolean,
) {
  for (let i = -half - 6; i <= half + 6; i++) {
    const outer = Math.round(Math.sqrt(1 - (i / (half + 7)) ** 2) * (half + 7))
    const top = height - half - 2 + outer
    p.rect(ink, x + i, y - top - 1, 1, top + 1)
    p.rect(i < -half + 2 ? '#ba886e' : c.stone, x + i, y - top, 1, top)
    if (Math.abs(i) > half) continue
    const inner = height - half + Math.round(Math.sqrt(1 - (i / (half + 1)) ** 2) * half) - 5
    p.rect('#14122b', x + i, y - inner, 1, inner)
  }
  for (const side of [-1, 1])
    for (let j = 8; j < height - half; j += 8) p.rect(ink, x + side * (half + 3) - 3, y - j, 7)
  for (let k = -2; k <= 2; k++) {
    const a = (k * Math.PI) / 7
    const cx = x + Math.sin(a) * (half + 3)
    const cy = y - height + half + 1 - Math.cos(a) * (half + 3)
    p.rect(ink, cx, cy - 2, 1, 4)
  }
  const treads = ['#7b5a66', '#5f4659', '#46354c', '#30273f']
  for (const [k, tread] of treads.entries()) {
    const w = half - 1 - k * (up ? 1 : 2)
    p.rect(tread, x - w, y - (k + 1) * (up ? 5 : 3), 2 * w + 1, up ? 4 : 2)
    if (k < 2) p.rect(k ? c.stone : '#ba886e', x - w, y - (k + 1) * (up ? 5 : 3), 2 * w + 1)
  }
}

// A bank of earth or rock that swells out of the ground around its opening.
function hillside(p: Pixels, c: Palette, x: number, y: number, interior: boolean) {
  for (let i = -38; i <= 38; i++) {
    const swell = 47 * Math.cos((i / 39) * (Math.PI / 2)) ** 0.62
    const h = Math.max(1, Math.round(swell + 2 * Math.sin(i * 0.9) + 1.5 * Math.sin(i * 0.37)))
    p.rect(interior ? ink : c.leaf, x + i, y - h - 1, 1, h + 1)
    p.rect(c.soil, x + i, y - h + (interior ? 1 : 5), 1, Math.max(0, h - (interior ? 1 : 5)))
    if (interior) p.rect(c.stone, x + i, y - h, 1, 2)
    else {
      p.rect(c.moss, x + i, y - h, 1, Math.min(h, 3 + (Math.abs(i * 7) % 3)))
      p.rect(c.grass, x + i, y - h - 1, 1, 2)
      if (i % 3 === 0) p.rect(c.sunlit, x + i, y - h - 2, 1, 2)
      if (i % 7 === 0) p.rect(c.grass, x + i, y - h - 4, 1, 4)
    }
  }
  for (const [dx, up, w] of [
    [-29, 9, 8],
    [-26, 21, 7],
    [25, 12, 9],
    [21, 30, 6],
    [30, 4, 6],
  ]) {
    p.rect(ink, x + dx - w / 2, y - up - 4, w, 6)
    p.rect(c.stone, x + dx - w / 2 + 1, y - up - 3, w - 2, 4)
    p.rect('#ba886e', x + dx - w / 2 + 1, y - up - 3, w - 3)
  }
  archway(p, c, x, y, 10, 33, false)
}

function stair(p: Pixels, c: Palette, x: number, y: number) {
  p.rect(ink, x - 24, y - 60, 49, 60)
  p.rect(c.soil, x - 22, y - 58, 45, 57)
  for (let row = 0; row < 8; row++) {
    const top = y - 57 + row * 7
    for (let i = row % 2 ? -22 : -17; i < 22; i += 11) {
      const left = Math.max(-22, i)
      p.rect(c.stone, x + left, top, Math.min(10, 23 - left), 6)
      p.rect('#ba886e', x + left, top, Math.min(5, 23 - left))
    }
  }
  p.rect(ink, x - 27, y - 65, 55, 7)
  p.rect(c.stone, x - 25, y - 64, 51, 4)
  p.rect('#dcb792', x - 25, y - 64, 51)
  archway(p, c, x, y, 11, 42, true)
}

// A low stone porch over steps that go down. Its plank door stands open.
function cellar(p: Pixels, c: Palette, x: number, y: number) {
  p.rect(ink, x - 22, y - 31, 45, 31)
  p.rect(c.stone, x - 20, y - 30, 41, 30)
  for (let row = 0; row < 5; row++) {
    p.rect(c.soil, x - 20, y - 6 - row * 6, 41)
    for (const side of [-1, 1]) p.rect(c.soil, x + side * (row % 2 ? 17 : 15), y - 5 - row * 6, 1, 5)
  }
  p.rect('#ba886e', x - 20, y - 30, 2, 30)
  for (let i = 0; i < 11; i++) course(p, x, y - 42 + i, 14 + i, i, slate)
  p.rect(slate.edge, x - 14, y - 42, 29)
  p.rect(ink, x - 14, y - 28, 29, 28)
  p.rect(trim, x - 14, y - 28, 29, 2)
  p.rect('#14122b', x - 12, y - 25, 25, 25)
  for (const [k, tread] of ['#8a6670', '#6b4f61', '#503c53', '#372c45'].entries()) {
    p.rect(tread, x - 11 + k * 2, y - 2 - k * 4, 23 - k * 4, 2)
    p.rect(ink, x - 11 + k * 2, y - k * 4, 23 - k * 4)
  }
  p.rect(ink, x - 21, y - 26, 10, 26)
  for (let i = 0; i < 4; i++) p.rect(i % 2 ? wood : board, x - 20 + i * 2, y - 25, 2, 24)
  for (const up of [21, 7]) p.rect(ink, x - 20, y - up, 8, 2)
  p.rect(gold, x - 13, y - 14, 1, 2)
}

// A timbered opening over a flight that goes down out of sight behind the edge of the floor.
function stairwell(p: Pixels, _: Palette, x: number, y: number) {
  p.rect(ink, x - 22, y - 45, 45, 45)
  p.rect('#1d1a33', x - 15, y - 38, 31, 38)
  // The far wall of the shaft sinks into the dark.
  for (const [j, shade] of ['#523445', '#452c40', '#38263b', '#2b2037'].entries()) {
    p.rect(shade, x - 15 + j, y - 38 + j * 8, 31 - 2 * j, 7)
    p.rect(ink, x - 15 + j, y - 31 + j * 8, 31 - 2 * j)
  }
  for (const side of [-1, 1]) {
    p.rect(wood, x + side * 18 - 2, y - 43, 5, 43)
    p.rect(trim, x + side * 18 - 2, y - 43, 1, 43)
    p.rect(ink, x + side * 18 - 2, y - 6, 5)
    // A handrail falls away from its newel, and the balusters with it.
    for (let i = 0; i <= 9; i++) {
      const top = y - 19 + Math.round(i * 1.7)
      if (i % 3 === 0) p.rect(wood, x + side * (13 - i), top, 1, y - top)
      p.rect(trim, x + side * (13 - i), top, 1, 2)
    }
    p.rect(ink, x + side * 14 - 1, y - 23, 4, 23)
    p.rect('#bf7161', x + side * 14, y - 21, 2, 21)
    p.rect('#ffcc87', x + side * 14, y - 22, 2)
  }
  p.rect(ink, x - 24, y - 48, 49, 8)
  p.rect(wood, x - 23, y - 46, 47, 4)
  p.rect(trim, x - 23, y - 47, 47)
  p.rect(ink, x - 13, y - 3, 27, 3)
  p.rect(pale, x - 13, y - 2, 27)
}

/** Plain ways in. None of them glows. */
export const entrances = {
  hillside,
  cellar,
  stair,
  stairwell,
} satisfies Record<string, (p: Pixels, c: Palette, x: number, y: number, interior: boolean) => void>
export const entranceShapes = Object.keys(entrances)
