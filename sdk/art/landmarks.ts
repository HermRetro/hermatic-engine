import { drawBase, type Placement } from './placement.ts'
import { entranceIn, mouth, type Indoors } from './support.ts'
import { Sunk, type Footing } from './footing.ts'
import type { Bounds, PlacedEntity } from '../world/index.ts'
import type { ArtCache } from './cache.ts'
import type { Foliage, Palette } from './palette.ts'
import { settle } from './snow.ts'
import {
  chimneys,
  door,
  entrances,
  entranceShapes,
  gold,
  houses,
  houseShapes,
  ink,
  lamp,
  lantern,
  mill,
  mooring,
  roof,
  stall,
  tavern,
  tower,
  trim,
  wood,
} from './buildings.ts'
import {
  bed,
  bunk,
  coals,
  fireplace,
  flames,
  painting,
  paintingNames,
  pieces,
  plant,
  quiltNames,
  stocked,
  stove,
  table,
  tableShapes,
} from './furniture.ts'
import { hollow, snag, trees, treeShapes } from './trees.ts'
import { wildlife } from './actors.ts'
import { person } from './people.ts'
import { Mirrored, noise, Pixels } from './pixels.ts'
import { casing, isWindow } from './windows.ts'

/** The kinds `landmark` draws. Any other kind draws as a crystal. */
export const landmarkKinds = [
  'spawn',
  'habitat',
  'house',
  'door',
  'tower',
  'beacon',
  'npc',
  'wildlife',
  'tree',
  'checkpoint',
  'flag',
  'rock',
  'sign',
  'chest',
  'lamp',
  'boat',
  'bridge',
  'portal',
  'flower',
  'windmill',
  'well',
  'ruin',
  'tent',
  'cactus',
  'statue',
  'mushroom',
  'campfire',
  'fence',
  'barrel',
  'bed',
  'bench',
  'table',
  'hearth',
  'plant',
  'tavern',
  'stall',
  'mooring',
  'lantern',
  'entrance',
  'chair',
  'stool',
  'bunk',
  'bar',
  'shelf',
  'bookcase',
  'cupboard',
  'stove',
  'sink',
  'workbench',
  'loom',
  'desk',
  'wardrobe',
  'rug',
  'clock',
  'mirror',
  'painting',
  'hanging-herbs',
  'hanging-pots',
  'crate',
  'sacks',
  'piano',
  'cradle',
  'washing-line',
  'coat-hooks',
  'window',
  'tall-window',
  'round-window',
  'porthole',
  'skylight',
] as const

/** Named looks an entity's state can choose. The first is the usual one, except that houses, trees and beds vary by place. */
export const landmarkVariants: Record<string, readonly string[]> = {
  house: houseShapes,
  door: houseShapes,
  tree: [...treeShapes, 'hollow', 'snag'],
  hearth: ['brick', 'stone'],
  bed: quiltNames,
  bunk: quiltNames,
  painting: paintingNames,
  table: tableShapes,
  chair: ['right', 'left'],
  entrance: entranceShapes,
  sign: ['right', 'left'],
  pickup: ['crystal', 'coin'],
}

/** The trees that grow in a theme, the likelier ones more than once. Any other theme grows them all. */
const groves: Record<string, readonly string[]> = {
  forest: ['pine', 'oak', 'pine', 'poplar', 'pine'],
  alpine: ['pine'],
  desert: ['poplar', 'orchard', 'poplar'],
}

/** The look a kind takes here. A house, tree or bed without a chosen shape gets one from where it stands. */
export function variantOf(entity: PlacedEntity, interior: Indoors, seed: number, theme = '') {
  const { kind, x } = entity
  const names = landmarkVariants[kind]
  const chosen = entity.state?.variant
  if (!names) return undefined
  if (chosen !== undefined && names.includes(chosen)) return chosen
  if (kind === 'entrance') return entranceIn(interior)
  if (['pickup', 'table', 'chair', 'hearth', 'sign'].includes(kind)) return names[0]
  const wild = kind === 'tree' ? (Object.hasOwn(groves, theme) && groves[theme]) || treeShapes : names
  return wild[Math.floor(noise(Math.round(x), seed + 5) * wild.length)]
}

function flag(p: Pixels, x: number, y: number, time: number) {
  p.rect(ink, x, y - 29, 2, 29)
  p.rect(gold, x, y - 29, 2, 2)
  for (let i = 2; i <= 21; i++) {
    const dy = Math.round(2 * Math.sin(time * 4 - i / 3))
    p.rect(i < 9 ? '#f9573b' : '#bc303e', x + i, y - 26 + dy, 1, 10 - Math.max(0, i - 14))
    p.rect('#ffb85d', x + i, y - 26 + dy)
  }
}

// A gem set in a ring of small stones. It glints but never leaves the ground.
function crystal(p: Pixels, c: Palette, x: number, y: number, time: number) {
  for (let i = -9; i <= 9; i++) {
    const w = Math.round((9 - Math.abs(i)) * 0.6)
    p.rect(ink, x - w - 1, y - 11 + i, 2 * w + 3)
    p.rect('#197bd0', x - w, y - 11 + i, 2 * w + 1)
    p.rect('#52ffe0', x - w, y - 11 + i, w + 1)
  }
  p.rect('#d6fff2', x - 2, y - 14, 1, 5)
  p.rect(ink, x - 6, y - 4, 13, 4)
  for (const [dx, w] of [
    [-5, 4],
    [0, 3],
    [4, 2],
  ]) {
    p.rect(c.stone, x + dx, y - 3, w, 3)
    p.rect('#ba886e', x + dx, y - 3, w)
  }
  const glint = Math.floor(time * 1.6) % 3
  const [dx, up] = [
    [6, 16],
    [-5, 9],
    [2, 20],
  ][glint]
  p.rect('#fffdd8', x + dx, y - up - 2, 1, 5)
  p.rect('#fffdd8', x + dx - 2, y - up, 5)
}

// Coins are the one thing that hovers, as a sign that they can be taken in passing.
function coin(p: Pixels, x: number, y: number, time: number) {
  const middle = y - 13 + Math.sin(time * 3) * 2
  const w = Math.max(1, Math.round(5 * Math.abs(Math.cos(time * 2))))
  p.oval(ink, x, middle, w + 1, 7)
  p.oval('#e08a2e', x, middle, w, 6)
  p.oval(gold, x - (w > 2 ? 1 : 0), middle, Math.max(0, w - 1), 5)
  if (w > 3) p.rect('#c9702b', x, middle - 3, 1, 7)
}

function boat(p: Pixels, x: number, y: number, afloat: boolean) {
  p.rect(ink, x, y - 41, 2, 34)
  for (let j = 0; j < 28; j++) {
    p.rect(ink, x + 3, y - 40 + j, j * 0.7 + 2)
    p.rect(j > 18 && j < 22 ? '#e2483b' : '#ffe6ad', x + 3, y - 40 + j, j * 0.7 + 1)
  }
  if (!afloat) {
    // Out of the water a hull rests on chocks.
    for (const dx of [-15, 10]) {
      p.rect(ink, x + dx, y - 6, 6, 6)
      p.rect(wood, x + dx + 1, y - 5, 4, 5)
    }
    y -= 3
  }
  for (let j = 0; j < 11; j++) {
    const half = 26 - Math.round(j * j * 0.09) - Math.floor(j / 2)
    p.rect(ink, x - half, y - 10 + j, 2 * half + 1)
    if (j && j < 10) p.rect(j < 4 ? trim : j === 4 ? ink : wood, x - half + 1, y - 10 + j, 2 * half - 1)
  }
  p.rect('#ffcc87', x - 25, y - 9, 51)
}

function campfire(p: Pixels, c: Palette, x: number, y: number, time: number, lit: boolean) {
  p.rect(ink, x - 11, y - 3, 23, 3)
  for (let i = -10; i <= 6; i += 4) p.rect(i % 8 ? c.stone : '#ba886e', x + i, y - 2, 4, 2)
  p.line(ink, x - 8, y - 3, x + 7, y - 8)
  p.line(lit ? wood : '#493752', x - 8, y - 4, x + 7, y - 9)
  p.line(ink, x + 8, y - 3, x - 7, y - 8)
  p.line(lit ? wood : '#5f4659', x + 8, y - 4, x - 7, y - 9)
  if (!lit) {
    // Pale ash between charred ends.
    p.rect('#8c8296', x - 4, y - 4, 9, 2)
    p.rect('#b9aeb5', x - 2, y - 5, 4)
    return
  }
  for (let i = -1; i <= 1; i++) {
    const tall = 6 - Math.abs(i) * 2 + Math.sin(time * 9 + i * 2) * 1.5
    p.oval('#f9573b', x + i * 4, y - 8 - tall, 3, tall)
    p.oval('#ffb85d', x + i * 3, y - 7 - tall * 0.7, 2, tall * 0.7)
  }
  p.oval('#fff5ce', x, y - 9, 1, 3)
  for (let i = 0; i < 4; i++)
    p.rect(gold, x + Math.sin(time * 3 + i * 2) * 6, y - 18 - ((time * 14 + i * 6) % 20))
}

// Room for two or three, at the height of a stool.
function bench(p: Pixels, x: number, y: number) {
  for (const dx of [-21, 17]) {
    p.rect(ink, x + dx, y - 3, 5, 3)
    p.rect(wood, x + dx + 1, y - 3, 3, 3)
  }
  p.rect(ink, x - 25, y - 7, 50, 5)
  p.rect(wood, x - 24, y - 6, 48, 3)
  p.rect(trim, x - 24, y - 6, 48)
}

function rock(p: Pixels, x: number, y: number, c: Palette) {
  p.oval(c.soil, x, y - 6, 13, 5)
  p.rect(c.soil, x - 12, y - 4, 25, 4)
  p.oval(c.stone, x - 2, y - 7, 9, 5)
  p.rect('#ba886e', x - 7, y - 11, 9, 2)
}

// The board of a sign, with an arrow to the right.
function board(p: Pixels, x: number, y: number) {
  p.rect(ink, x - 13, y - 26, 27, 14)
  p.rect(trim, x - 11, y - 24, 23, 10)
  p.rect(wood, x - 6, y - 20, 12, 2)
  p.line(wood, x + 3, y - 23, x + 7, y - 19)
  p.line(wood, x + 3, y - 15, x + 7, y - 19)
}

function chest(p: Pixels, x: number, y: number) {
  p.rect(ink, x - 12, y - 16, 25, 16)
  p.rect(wood, x - 10, y - 14, 21, 12)
  p.rect(trim, x - 10, y - 14, 21, 4)
  p.rect(ink, x - 10, y - 10, 21, 2)
  for (let i = -8; i <= 8; i += 16) p.rect(gold, x + i, y - 14, 2, 12)
  p.rect(gold, x - 2, y - 11, 5, 6)
  p.rect(ink, x, y - 9, 1, 3)
}

function fence(p: Pixels, x: number, y: number) {
  for (const dy of [-13, -7]) {
    p.rect(ink, x - 24, y + dy - 1, 49, 4)
    p.rect(trim, x - 24, y + dy, 49, 2)
  }
  for (let i = -22; i <= 22; i += 22) {
    p.rect(ink, x + i - 3, y - 18, 6, 18)
    p.rect(wood, x + i - 2, y - 17, 4, 17)
    p.rect(trim, x + i - 2, y - 17, 1, 17)
  }
}

function barrel(p: Pixels, x: number, y: number) {
  p.rect(ink, x - 8, y - 19, 17, 19)
  p.rect(ink, x - 9, y - 15, 19, 11)
  p.rect(wood, x - 7, y - 18, 15, 17)
  p.rect('#ab6254', x - 8, y - 14, 5, 9)
  for (const dy of [-16, -5]) p.rect(gold, x - 7, y + dy, 15, 2)
  for (let i = -3; i <= 5; i += 4) p.rect(ink, x + i, y - 13, 1, 7)
}

function sails(p: Pixels, x: number, y: number, time: number) {
  for (let k = 0; k < 4; k++) {
    const angle = time * 0.7 + (k * Math.PI) / 2
    const dx = Math.cos(angle)
    const dy = Math.sin(angle)
    // Cloth hangs on the trailing side of each arm.
    for (let r = 9; r < 31; r++)
      p.line('#ffe6ad', x + dx * r, y + dy * r, x + dx * r - dy * 6, y + dy * r + dx * 6)
    p.line(wood, x + dx * 9 - dy * 6, y + dy * 9 + dx * 6, x + dx * 31 - dy * 6, y + dy * 31 + dx * 6)
    p.line(ink, x, y, x + dx * 32, y + dy * 32)
  }
  p.oval(ink, x, y, 3)
  p.rect(gold, x - 1, y - 1, 2, 2)
}

function well(p: Pixels, x: number, y: number, c: Palette) {
  for (const dx of [-11, 8]) {
    p.rect(ink, x + dx, y - 36, 4, 24)
    p.rect(wood, x + dx + 1, y - 35, 2, 23)
  }
  p.rect(ink, x, y - 32, 1, 13)
  p.rect(ink, x - 3, y - 20, 7, 6)
  p.rect(wood, x - 2, y - 19, 5, 4)
  p.rect(trim, x - 2, y - 19, 5)
  roof(p, x, y - 51, 16)
  p.rect(ink, x - 14, y - 14, 29, 14)
  p.rect(c.stone, x - 12, y - 12, 25, 12)
  p.rect('#ba886e', x - 12, y - 12, 25, 2)
  for (let j = 0; j < 3; j++) {
    p.rect(c.soil, x - 12, y - 8 + j * 4, 25)
    for (let i = j % 2 ? -8 : -4; i < 12; i += 8) p.rect(c.soil, x + i, y - 11 + j * 4, 1, 3)
  }
}

function column(p: Pixels, c: Palette, x: number, y: number, height: number, whole: boolean) {
  p.rect(ink, x - 7, y - height, 15, height)
  p.rect(c.stone, x - 5, y - height, 11, height)
  p.rect('#ba886e', x - 5, y - height, 3, height)
  p.rect(c.soil, x + 3, y - height, 3, height)
  for (let j = 9; j < height; j += 13) p.rect(c.soil, x - 5, y - j, 11)
  p.rect(ink, x - 9, y - 5, 19, 5)
  p.rect(c.stone, x - 8, y - 4, 17, 3)
  if (whole) {
    p.rect(ink, x - 9, y - height - 5, 19, 6)
    p.rect(c.stone, x - 8, y - height - 4, 17, 4)
    p.rect('#ba886e', x - 8, y - height - 4, 17)
  } else {
    // A broken shaft ends in a ragged edge.
    p.rect(ink, x - 7, y - height - 3, 6, 3)
    p.rect(c.stone, x - 5, y - height - 2, 3, 2)
    p.rect(ink, x + 2, y - height - 1, 6, 1)
  }
}

function ruin(p: Pixels, x: number, y: number, c: Palette) {
  column(p, c, x - 21, y, 52, true)
  column(p, c, x + 3, y, 52, true)
  column(p, c, x + 27, y, 23, false)
  p.rect(ink, x - 32, y - 68, 48, 11)
  p.rect(c.stone, x - 30, y - 66, 44, 7)
  p.rect('#ba886e', x - 30, y - 66, 44, 2)
  p.rect(c.soil, x - 30, y - 60, 44)
  p.rect(ink, x + 16, y - 68, 5, 6)
  p.rect(c.stone, x + 16, y - 66, 3, 3)
  for (const dx of [-27, -12, 5]) p.rect(c.moss, x + dx, y - 68, 9, 2)
  p.rect(c.moss, x - 24, y - 66, 2, 5)
  p.rect(c.grass, x - 26, y - 69, 4)
  p.rect(c.moss, x + 22, y - 27, 8, 2)
}

function tent(p: Pixels, x: number, y: number) {
  for (let i = 0; i <= 30; i++) {
    const w = Math.round(i * 0.78)
    p.rect(ink, x - w - 2, y - 30 + i, 2 * w + 5)
    if (i === 30) break
    p.rect('#c9895d', x - w, y - 30 + i, 2 * w + 1)
    p.rect('#e2a769', x - w, y - 30 + i, w + 1)
    p.rect('#ffe6ad', x - w, y - 30 + i, 2)
    if (i > 9 && i % 8 < 3) p.rect('#bc303e', x - w + 2, y - 30 + i, 2 * w - 3)
    const flap = Math.round((i - 11) * 0.3)
    if (flap > 0) p.rect(ink, x - flap, y - 30 + i, 2 * flap + 1)
  }
  p.rect(ink, x, y - 36, 1, 7)
  p.rect('#f9573b', x + 1, y - 36, 5, 3)
}

function cactus(p: Pixels, x: number, y: number, c: Palette) {
  const limb = (left: number, top: number, height: number) => {
    p.rect(ink, left - 1, top + 1, 8, height - 1)
    p.rect(ink, left, top, 6, 1)
    p.rect(c.moss, left, top + 1, 6, height - 1)
    p.rect(c.grass, left + 1, top + 1, 2, height - 2)
    p.rect(c.leaf, left + 4, top + 2, 2, height - 2)
  }
  p.rect(ink, x - 12, y - 21, 10, 7)
  p.rect(c.moss, x - 11, y - 20, 9, 5)
  p.rect(ink, x + 3, y - 27, 10, 7)
  p.rect(c.moss, x + 3, y - 26, 9, 5)
  limb(x - 13, y - 31, 15)
  limb(x + 7, y - 39, 17)
  limb(x - 3, y - 42, 42)
  p.rect('#ff8195', x - 1, y - 45, 3, 3)
  p.rect(gold, x, y - 44)
}

const toadstool = [
  '...kkkkk...',
  '.kkoorrrkk.',
  'kowrrrrwrrk',
  'korrrwrrrrk',
  'krrrrrrrwrk',
  '.kkkkkkkkk.',
  '....ksk....',
  '....ksk....',
  '....ksk....',
]
const button = ['..kkk..', '.korrk.', 'korwrrk', 'kkkkkkk', '..ksk..', '..ksk..']
const spotted = { k: ink, r: '#d22e3e', o: '#ff7641', w: '#fff4b7', s: '#fff3ce' }

function statue(p: Pixels, x: number, y: number, c: Palette) {
  // A robed figure narrows at the waist and spreads to the hem.
  for (let i = 0; i < 24; i++) {
    const w = i < 5 ? 6 : i < 11 ? 4 : 4 + Math.floor((i - 9) / 4)
    p.rect(ink, x - w - 2, y - 34 + i, 2 * w + 4)
    p.rect(c.stone, x - w, y - 34 + i, 2 * w)
    p.rect('#ba886e', x - w, y - 34 + i, 2)
    p.rect(c.soil, x + w - 3, y - 34 + i, 3)
  }
  p.oval(ink, x, y - 39, 5)
  p.oval(c.stone, x, y - 39, 3)
  p.rect('#ba886e', x - 3, y - 41, 2, 4)
  p.rect(c.soil, x - 4, y - 29, 9)
  p.rect(c.moss, x - 7, y - 35, 5, 2)
  p.rect(ink, x - 13, y - 12, 27, 12)
  p.rect(c.stone, x - 11, y - 10, 23, 10)
  p.rect('#ba886e', x - 11, y - 10, 23, 2)
  p.rect(c.soil, x - 11, y - 3, 23)
  p.rect(c.moss, x + 4, y - 12, 8, 2)
}

/** Puffs from a chimney of the building at (x, y), smaller when it stands far off. */
export function smoke(
  p: Pixels,
  x: number,
  y: number,
  time: number,
  [dx, up]: readonly [number, number],
  { scale = 1, color = '#fff4ca' } = {},
) {
  for (let i = 0; i < 3; i++) {
    const t = (time * 8 + i * 10) % 30
    const [left, top] = [(dx + t / 2) * scale, (up + t) * scale]
    p.oval(color + '51', x + left, y - top, (4 + t / 6) * scale, (3 + t / 9) * scale)
  }
}

/** How far the ground stands over a cave mouth at y, for each column of its mound. */
function risesBeside({ runs }: Footing, x: number, y: number) {
  const rises = Array<number>(81).fill(0)
  for (const run of runs)
    for (let at = run.x; at < run.x + run.width; at++)
      if (Math.abs(at - x) > mouth && Math.abs(at - x) <= 40) rises[at - x + 40] = Math.max(0, y - run.y)
  return rises
}

/**
 * Draw a built-in kind. `c` has the colors its land wears in this season, with `snowed` while snow
 * lies on everything out of doors.
 */
export function landmark(
  p: Pixels,
  c: Foliage,
  entity: PlacedEntity,
  time: number,
  interior: Indoors,
  seed: number,
  cache?: ArtCache,
  placement?: Placement | null,
  variant = variantOf(entity, interior, seed),
  burning = entity.state?.lit !== false,
  sway = 0,
) {
  const x = Math.round(entity.x)
  let y = placement?.level ?? Math.round(entity.y)
  const lit = entity.state?.lit !== false
  // A lamp or sign fixed to a wall or hung from a beam leaves its post behind.
  const fixed = placement?.mount && placement.mount.as !== 'stand'
  const suffix = lit ? '' : '/dark'
  if (placement) drawBase(p, c, placement)
  // Draw a fixed structure once and reuse the image wherever it stands.
  const stamp = (
    id: string,
    half: number,
    height: number,
    paint: (p: Pixels, x: number, y: number, c: Foliage) => void,
    below = 0,
  ) => {
    const [left, top, width, tall] = [x - half, y - height, 2 * half + 1, height + below + 1]
    const snowy = !interior && c.snowed
    const draw = (p: Pixels, x: number, y: number) => {
      paint(p, x, y, c)
      if (snowy) settle(p, x - half, y - height, width, tall, (b) => paint(b, x, y, c))
    }
    if (cache)
      cache.stamp(p, id + (snowy ? '/snow' : ''), left, top, width, tall, (b) => draw(b, half, height))
    else draw(p, x, y)
  }
  // The wind moves a crown more the higher it is, and never the trunk.
  const crown = (id: string, half: number, height: number, paint: Parameters<typeof stamp>[3]) => {
    const lean = Math.max(-2, Math.min(2, Math.round(sway * 2)))
    const image =
      lean && cache?.sprite(p, id, 2 * half + 1, height + 1, (b) => paint(b, half, height, c))
    if (!image) return stamp(id, half, height, paint)
    const cuts = [0, Math.round(height * 0.3), Math.round(height * 0.56), height + 1]
    for (const [i, shift] of [lean, Math.trunc(lean / 2), 0].entries()) {
      const [from, tall] = [cuts[i], cuts[i + 1] - cuts[i]]
      const [left, top] = [x - half + shift - p.originX, y - height + from - p.originY]
      p.ctx.drawImage(image, 0, from, image.width, tall, left, top, image.width, tall)
    }
  }
  switch (entity.kind) {
    case 'spawn':
    // An ecology draws what lives at its anchor.
    case 'habitat':
      return
    case 'house':
    case 'door':
      if (interior) door(p, x, y)
      else {
        stamp('house/' + variant + suffix, 41, 108, (b, bx, by) => houses[variant!](b, bx, by, lit))
        if (burning) smoke(p, x, y, time, chimneys[variant!])
      }
      break
    case 'tower':
    case 'beacon':
      stamp('tower' + suffix, 27, 137, (b, bx, by) => tower(b, bx, by, lit))
      if (lit) p.rect('#fffcd1', x - 8 + Math.sin(time) * 4, y - 116, 10, 15)
      for (let i = -6; i <= 6; i += 12) p.rect(wood, x + i, y - 117, 2, 17)
      flag(p, x, y - 136, time)
      break
    case 'npc':
      person(p, c, entity, time, y, cache)
      break
    case 'wildlife':
      wildlife(p, x, y, time, entity.dir)
      break
    case 'tree': {
      const growth = Math.floor(noise(x, seed) * 4)
      if (variant === 'hollow') {
        crown('hollow' + growth + suffix + c.grass, 66, 146, (b, bx, by) =>
          hollow(b, c, bx, by, seed + growth, lit),
        )
        if (burning) smoke(p, x, y, time, chimneys.hollow)
        break
      }
      // Dead wood is too stiff to sway.
      if (variant === 'snag')
        stamp('snag' + growth, 27, 84, (b, bx, by) => snag(b, bx, by, seed + growth))
      else
        crown('tree/' + variant + growth + c.grass, 54, 120, (b, bx, by) =>
          trees[variant!](b, c, bx, by, seed + growth),
        )
      break
    }
    case 'checkpoint':
    case 'flag':
      flag(p, x, y, time)
      break
    case 'rock':
      stamp('rock', 13, 13, rock)
      break
    case 'sign':
      if (!fixed) p.rect(ink, x - 2, y - 27, 5, 27)
      else y += 12
      stamp('sign/' + variant, 13, 27, (b, bx, by) =>
        board(variant === 'left' ? new Mirrored(b, bx) : b, bx, by),
      )
      break
    case 'chest':
      stamp('chest', 12, 17, chest)
      break
    case 'lamp':
      if (fixed) stamp('lantern' + suffix, 6, 18, (b, bx, by) => lantern(b, bx, by, lit))
      else stamp('lamp' + suffix, 8, 57, (b, bx, by) => lamp(b, bx, by, lit))
      break
    case 'boat':
      boat(p, x, y, !!placement?.afloat)
      break
    case 'bridge':
      if (placement?.deck) {
        // Draw a continuous walkable deck and a parallel handrail across each grade.
        for (const run of placement.deck.runs) {
          p.rect(wood, run.x, run.y - 3, run.width, 6)
          p.rect(trim, run.x, run.y - 3, run.width)
          p.rect(wood, run.x, run.y - 12, run.width, 3)
          for (let dx = -40; dx <= 40; dx += 20) {
            const start = Math.max(run.x, x + dx)
            const end = Math.min(run.x + run.width, x + dx + 4)
            if (end > start) p.rect(ink, start, run.y - 13, end - start, 19)
          }
        }
        break
      }
      p.rect(wood, x - 42, y - 3, 84, 6)
      p.rect(trim, x - 42, y - 3, 84)
      for (let j = -40; j <= 40; j += 20) p.rect(ink, x + j, y - 13, 4, 19)
      p.rect(wood, x - 40, y - 12, 83, 3)
      break
    case 'portal':
      p.oval(c.soil, x, y - 25, 19, 23)
      p.rect(c.soil, x - 19, y - 25, 39, 25)
      p.oval('#5d35bc', x, y - 25, 13, 16)
      p.rect('#5d35bc', x - 13, y - 25, 27, 25)
      for (let i = 0; i < 7; i++)
        p.rect('#fcbdff', x + Math.sin(time + i) * 11, y - 3 - ((time * 12 + i * 4) % 30), 2, 2)
      break
    case 'flower':
      p.rect(c.leaf, x, y - 11, 2, 11)
      if (c.bare) {
        // Only the stalk and its head of seed stand through the winter.
        p.rect(wood, x - 1, y - 13, 3, 3)
        if (c.snowed) p.rect(c.sunlit, x - 1, y - 14, 3)
        break
      }
      p.oval('#ff8195', x, y - 11, 4)
      p.oval(gold, x, y - 11, 2)
      break
    case 'windmill':
      stamp('windmill', 17, 73, mill)
      sails(p, x, y - 56, time)
      break
    case 'well':
      stamp('well', 17, 51, well)
      break
    case 'ruin':
      stamp('ruin' + c.moss, 36, 69, ruin)
      break
    case 'tent':
      stamp('tent', 26, 36, tent)
      break
    case 'cactus':
      stamp('cactus', 14, 45, cactus)
      break
    case 'statue':
      stamp('statue' + c.moss, 14, 45, statue)
      break
    case 'mushroom':
      p.sprite(toadstool, spotted, x - 9, y - 9)
      p.sprite(button, spotted, x + 3, y - 6)
      break
    case 'campfire':
      campfire(p, c, x, y, time, lit)
      break
    case 'fence':
      stamp('fence', 25, 19, fence)
      break
    case 'barrel':
      stamp('barrel', 9, 20, barrel)
      break
    case 'bed':
      stamp('bed/' + variant, 25, 22, (b, bx, by) => bed(b, bx, by, variant!))
      break
    case 'bench':
      stamp('bench', 25, 8, bench)
      break
    case 'table':
      stamp('table/' + variant, 26, 32, (b, bx, by) => table(b, bx, by, variant!))
      break
    case 'hearth':
      stamp('hearth/' + variant + suffix, 31, 67, (b, bx, by) =>
        fireplace(b, bx, by, lit, variant === 'stone'),
      )
      if (lit) flames(p, x, y, time)
      break
    case 'plant':
      stamp('plant', 13, 30, plant)
      break
    case 'tavern':
      stamp('tavern' + suffix, 72, 126, (b, bx, by) => tavern(b, bx, by, lit))
      if (burning) smoke(p, x, y, time, chimneys.tavern)
      break
    case 'stall':
      stamp('stall', 38, 55, stall)
      break
    case 'mooring':
      stamp('mooring', 12, 14, mooring)
      break
    case 'lantern':
      stamp('lantern' + suffix, 6, 18, (b, bx, by) => lantern(b, bx, by, lit))
      break
    case 'entrance': {
      const shape = variant as keyof typeof entrances
      const id = 'entrance/' + shape + (interior ? '/in' : c.grass)
      const rises = placement?.bank ? risesBeside(placement.feet[0], x, y) : []
      const set = rises.some((rise) => rise > 0)
      stamp(set ? [id, ...rises].join('/') : id, 40, 66, (b, bx, by) =>
        entrances[shape](set ? new Sunk(b, bx, by, rises) : b, c, bx, by, !!interior),
      )
      break
    }
    case 'bunk':
      stamp('bunk/' + variant, 25, 58, (b, bx, by) => bunk(b, bx, by, variant!))
      break
    case 'painting':
      stamp('painting/' + variant, 15, 23, (b, bx, by) => painting(b, bx, by, variant!))
      break
    case 'stove': {
      const pipe = placement?.headroom ?? 38
      stamp('stove' + suffix + pipe, 20, Math.max(40, pipe), (b, bx, by) => stove(b, bx, by, lit, pipe))
      if (lit) coals(p, x, y, time)
      break
    }
    default:
      if (Object.hasOwn(pieces, entity.kind)) {
        const [half, height, paint, below = 0] = pieces[entity.kind]
        // A few ways to fill a shelf are enough for any number of them.
        const fill = stocked.has(entity.kind) ? Math.floor(noise(x, seed) * 4) : 0
        const turned = variant === 'left'
        stamp(
          entity.kind + fill + (turned ? '/turned' : ''),
          half,
          height,
          (b, bx, by) => paint(turned ? new Mirrored(b, bx) : b, bx, by, fill * 97),
          below,
        )
        break
      }
      if (isWindow(entity.kind)) {
        casing(p, x, y, entity.kind, lit && !interior, cache)
        break
      }
      if (variant === 'coin') coin(p, x, y, time)
      else crystal(p, c, x, y, time)
  }
}

/** The room the mark of a prompt takes over something standing at (x, level). */
export const promptAt = (x: number, level: number): Bounds => ({
  left: x - 10,
  right: x + 10,
  top: level - 48,
  bottom: level - 14,
})

export function marker(
  p: Pixels,
  entity: Pick<PlacedEntity, 'x' | 'y'>,
  near: boolean,
  locked: boolean,
  time: number,
  level = entity.y,
) {
  const x = Math.round(entity.x)
  const y = Math.round(level - 36 + Math.sin(time * 4) * 2)
  const color = locked ? '#ff9874' : near ? '#fffbc6' : gold
  if (near) {
    p.oval(ink, x, y, 8)
    p.oval(color, x, y, 6)
    if (locked) {
      p.rect(ink, x - 2, y - 4, 5, 6)
      p.rect(color, x - 1, y - 3, 3, 3)
      p.rect(ink, x - 3, y, 7, 4)
    } else {
      p.rect(ink, x - 1, y - 4, 3, 5)
      p.rect(ink, x - 1, y + 2, 3, 2)
    }
  }
  for (let i = -4; i <= 4; i++) {
    const top = y + (near ? 11 : 0) - Math.abs(i)
    p.rect(ink, x + i, top, 1, 5)
    p.rect(color, x + i, top + 1, 1, 2)
  }
}
