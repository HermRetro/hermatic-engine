import { drawBase, type Placement } from './placement.ts'
import type { PlacedEntity } from '../world/index.ts'
import type { ArtCache } from './cache.ts'
import type { Palette } from './palette.ts'
import { villager, wildlife } from './actors.ts'
import { noise, Pixels } from './pixels.ts'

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
] as const

const ink = '#29233e'
const wood = '#89484c'
const trim = '#dd8b50'
const gold = '#ffdc76'
const amber = '#f3a14e'

function door(p: Pixels, x: number, y: number) {
  p.rect(ink, x - 11, y - 36, 22, 36)
  p.rect(wood, x - 8, y - 32, 16, 32)
  for (let i = -7; i < 8; i += 4) p.rect('#ab6254', x + i, y - 31, 2, 29)
  p.rect(ink, x - 8, y - 27, 7, 2)
  p.rect(ink, x - 8, y - 6, 7, 2)
  p.rect(gold, x + 4, y - 15, 2, 3)
  p.rect('#ead4a0', x - 13, y - 2, 26, 2)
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

function roof(p: Pixels, x: number, y: number, half: number) {
  for (let i = 0; i <= half; i++) {
    p.rect(ink, x - i, y + i, 2 * i + 1, 5)
    p.rect(i % 5 ? '#c1423d' : '#982d40', x - i, y + i, 2 * i + 1)
    p.rect(i % 5 ? '#fc8050' : '#db5136', x - i, y + i, i)
    p.rect('#ffbc6c', x - i, y + i, 2)
  }
}

function house(p: Pixels, x: number, y: number) {
  p.rect(ink, x - 34, y - 48, 69, 48)
  p.rect('#e2a769', x - 31, y - 46, 63, 42)
  for (let j = 6; j <= 40; j += 6) p.rect('#c9895d', x - 31, y - j, 63)
  for (let i = -30; i <= 30; i += 60) {
    p.rect(wood, x + i - 2, y - 42, 5, 42)
    p.rect(trim, x + i - 2, y - 42, 1, 42)
    p.rect(ink, x + i * 0.7 - 6, y - 31, 12, 18)
    p.rect(amber, x + i * 0.7 - 4, y - 29, 8, 14)
    p.rect(gold, x + i * 0.7 - 3, y - 28, 6, 4)
    p.rect(wood, x + i * 0.7 - 1, y - 29, 2, 14)
    p.rect(wood, x + i * 0.7 - 4, y - 23, 8, 2)
  }
  p.rect(ink, x + 17, y - 80, 12, 32)
  p.rect(wood, x + 19, y - 78, 8, 32)
  p.rect(ink, x + 15, y - 82, 16, 5)
  roof(p, x, y - 85, 41)
  p.oval(ink, x, y - 57, 8)
  p.oval(amber, x, y - 57, 5)
  p.oval(gold, x, y - 58, 3)
  p.rect(wood, x - 1, y - 63, 2, 12)
  door(p, x, y)
}

function tower(p: Pixels, x: number, y: number) {
  for (let i = 0; i < 96; i++) {
    const w = 25 - Math.floor(i / 10)
    const red = Math.floor(i / 18) % 2 === 0
    p.rect(ink, x - w - 2, y - i, 2 * w + 4)
    p.rect(red ? '#b33242' : '#ae8f87', x - w, y - i, 2 * w)
    p.rect(red ? '#e95637' : '#f8d89d', x - w, y - i, w + 7)
    p.rect(red ? '#ff9251' : '#fff2c6', x - w, y - i, 4)
  }
  for (let i = 45; i <= 81; i += 18) {
    p.rect(ink, x - 3, y - i, 6, 10)
    p.rect(gold, x - 1, y - i + 2, 2, 6)
  }
  p.rect(ink, x - 24, y - 99, 48, 6)
  p.rect(trim, x - 24, y - 98, 48, 2)
  p.rect(ink, x - 15, y - 119, 30, 20)
  p.rect(gold, x - 12, y - 116, 24, 15)
  roof(p, x, y - 137, 17)
  door(p, x, y)
}

function tree(p: Pixels, c: Palette, x: number, y: number, seed: number) {
  const h = 56 + Math.round(noise(0, seed) * 22)
  p.rect(ink, x - 6, y - h, 12, h)
  p.rect(wood, x - 5, y - h, 4, h)
  p.line(ink, x - 10, y, x - 5, y - 8)
  p.line(ink, x + 9, y, x + 4, y - 8)
  for (let j = 0; j < 8; j++) {
    const dx = Math.round(Math.sin(j * 4) * (33 - j * 3))
    const dy = 16 - j * 5
    const bx = x + dx,
      by = y - h + dy
    for (let k = -2; k <= 2; k++) p.line(ink, x + k, y - h + 31, bx + k, by)
    p.oval(c.leaf, bx, by, 19, 15)
    p.oval(c.moss, bx - 4, by - 6, 17, 10)
    for (let k = 0; k < 12; k++) {
      const a = bx + (noise(j * 12 + k, seed) - 0.6) * 34
      const b = by + (noise(j * 12 + k, seed + 1) - 0.83) * 18
      p.rect(k % 4 ? c.grass : c.sunlit, a, b, 4, 2)
    }
  }
}

function crystal(p: Pixels, x: number, y: number, time: number) {
  const top = y - 16 + Math.sin(time * 3) * 2
  for (let i = -8; i <= 8; i++) {
    const w = Math.round((8 - Math.abs(i)) * 0.65)
    p.rect(ink, x - w - 1, top + i, 2 * w + 3)
    p.rect('#197bd0', x - w, top + i, 2 * w + 1)
    p.rect('#52ffe0', x - w, top + i, w + 1)
  }
  p.rect('#fffdd8', x - 2, top - 4, 2, 4)
  p.rect('#fffdd8', x + 8, top - 7, 1, 5)
  p.rect('#fffdd8', x + 6, top - 5, 5)
}

function mill(p: Pixels, x: number, y: number) {
  for (let i = 0; i < 58; i++) {
    const w = 14 - Math.floor(i / 9)
    p.rect(ink, x - w - 2, y - i, 2 * w + 4)
    p.rect('#ae8f87', x - w, y - i, 2 * w)
    p.rect('#f8d89d', x - w, y - i, w + 4)
    p.rect('#fff2c6', x - w, y - i, 3)
  }
  p.rect(ink, x - 3, y - 42, 6, 9)
  p.rect(gold, x - 1, y - 40, 2, 5)
  roof(p, x, y - 73, 12)
  p.rect(ink, x - 7, y - 20, 14, 20)
  p.rect(wood, x - 5, y - 18, 10, 18)
  p.rect(gold, x + 2, y - 9, 2, 2)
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

function well(p: Pixels, c: Palette, x: number, y: number) {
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

function ruin(p: Pixels, c: Palette, x: number, y: number) {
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

function cactus(p: Pixels, c: Palette, x: number, y: number) {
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

function statue(p: Pixels, c: Palette, x: number, y: number) {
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

/** Draw a fixed structure once and reuse the image wherever it stands. */
function stamped(
  p: Pixels,
  cache: ArtCache | undefined,
  id: string,
  x: number,
  y: number,
  half: number,
  height: number,
  paint: (p: Pixels, x: number, y: number) => void,
) {
  if (cache)
    cache.stamp(p, id, x - half, y - height, 2 * half + 1, height + 1, (b) => paint(b, half, height))
  else paint(p, x, y)
}

export function landmark(
  p: Pixels,
  c: Palette,
  entity: PlacedEntity,
  time: number,
  interior: boolean,
  seed: number,
  cache?: ArtCache,
  placement?: Placement | null,
) {
  const x = Math.round(entity.x),
    y = placement?.level ?? Math.round(entity.y)
  if (placement) drawBase(p, c, placement)
  switch (entity.kind) {
    case 'spawn':
    // An ecology draws what lives at its anchor.
    case 'habitat':
      return
    case 'house':
    case 'door':
      if (interior) door(p, x, y)
      else {
        stamped(p, cache, 'house', x, y, 41, 85, house)
        for (let i = 0; i < 3; i++) {
          const t = (time * 8 + i * 10) % 30
          p.oval('#fff4ca51', x + 23 + t / 2, y - 87 - t, 4 + t / 6, 3 + t / 9)
        }
      }
      break
    case 'tower':
    case 'beacon':
      stamped(p, cache, 'tower', x, y, 27, 137, tower)
      p.rect('#fffcd1', x - 8 + Math.sin(time) * 4, y - 116, 10, 15)
      for (let i = -6; i <= 6; i += 12) p.rect(wood, x + i, y - 117, 2, 17)
      flag(p, x, y - 136, time)
      break
    case 'npc':
      villager(p, x, y, time, entity.dir)
      break
    case 'wildlife':
      wildlife(p, x, y, time, entity.dir)
      break
    case 'tree': {
      const variant = Math.floor(noise(x, seed) * 8)
      stamped(p, cache, 'tree' + variant, x, y, 52, 115, (b, bx, by) =>
        tree(b, c, bx, by, seed + variant),
      )
      break
    }
    case 'checkpoint':
    case 'flag':
      flag(p, x, y, time)
      break
    case 'rock':
      p.oval(c.soil, x, y - 4, 13, 6)
      p.oval(c.stone, x - 2, y - 7, 9, 5)
      p.rect('#ba886e', x - 7, y - 11, 9, 2)
      break
    case 'sign':
      p.rect(ink, x - 2, y - 27, 5, 27)
      p.rect(ink, x - 13, y - 26, 27, 14)
      p.rect(trim, x - 11, y - 24, 23, 10)
      p.rect(wood, x - 6, y - 20, 12, 2)
      p.line(wood, x + 3, y - 23, x + 7, y - 19)
      p.line(wood, x + 3, y - 15, x + 7, y - 19)
      break
    case 'chest':
      p.rect(ink, x - 12, y - 16, 25, 16)
      p.rect(wood, x - 10, y - 14, 21, 12)
      p.rect(trim, x - 10, y - 14, 21, 4)
      p.rect(ink, x - 10, y - 10, 21, 2)
      for (let i = -8; i <= 8; i += 16) p.rect(gold, x + i, y - 14, 2, 12)
      p.rect(gold, x - 2, y - 11, 5, 6)
      p.rect(ink, x, y - 9, 1, 3)
      break
    case 'lamp':
      p.rect(ink, x - 1, y - 42, 3, 42)
      p.rect(ink, x - 6, y - 49, 13, 17)
      p.rect(gold, x - 4, y - 47, 9, 13)
      p.rect('#fff5ce', x - 2, y - 45, 5, 10)
      roof(p, x, y - 57, 7)
      break
    case 'boat':
      p.rect(ink, x, y - 41, 2, 39)
      for (let j = 0; j < 28; j++) p.rect('#ffe6ad', x + 3, y - 40 + j, j * 0.7 + 1)
      for (let j = 0; j < 10; j++) p.rect(j < 3 ? trim : wood, x - 25 + j, y - 10 + j, 50 - 2 * j)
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
      p.oval('#ff8195', x, y - 11, 4)
      p.oval(gold, x, y - 11, 2)
      break
    case 'windmill':
      stamped(p, cache, 'windmill', x, y, 17, 73, mill)
      sails(p, x, y - 56, time)
      break
    case 'well':
      stamped(p, cache, 'well', x, y, 17, 51, (b, bx, by) => well(b, c, bx, by))
      break
    case 'ruin':
      stamped(p, cache, 'ruin', x, y, 36, 69, (b, bx, by) => ruin(b, c, bx, by))
      break
    case 'tent':
      stamped(p, cache, 'tent', x, y, 26, 36, tent)
      break
    case 'cactus':
      stamped(p, cache, 'cactus', x, y, 14, 45, (b, bx, by) => cactus(b, c, bx, by))
      break
    case 'statue':
      stamped(p, cache, 'statue', x, y, 14, 45, (b, bx, by) => statue(b, c, bx, by))
      break
    case 'mushroom':
      p.sprite(toadstool, spotted, x - 9, y - 9)
      p.sprite(button, spotted, x + 3, y - 6)
      break
    case 'campfire':
      p.rect(ink, x - 11, y - 3, 23, 3)
      for (let i = -10; i <= 6; i += 4) p.rect(i % 8 ? c.stone : '#ba886e', x + i, y - 2, 4, 2)
      p.line(ink, x - 8, y - 3, x + 7, y - 8)
      p.line(wood, x - 8, y - 4, x + 7, y - 9)
      p.line(ink, x + 8, y - 3, x - 7, y - 8)
      p.line(wood, x + 8, y - 4, x - 7, y - 9)
      for (let i = -1; i <= 1; i++) {
        const tall = 6 - Math.abs(i) * 2 + Math.sin(time * 9 + i * 2) * 1.5
        p.oval('#f9573b', x + i * 4, y - 8 - tall, 3, tall)
        p.oval('#ffb85d', x + i * 3, y - 7 - tall * 0.7, 2, tall * 0.7)
      }
      p.oval('#fff5ce', x, y - 9, 1, 3)
      for (let i = 0; i < 4; i++)
        p.rect(gold, x + Math.sin(time * 3 + i * 2) * 6, y - 18 - ((time * 14 + i * 6) % 20))
      break
    case 'fence':
      for (const dy of [-13, -7]) {
        p.rect(ink, x - 24, y + dy - 1, 49, 4)
        p.rect(trim, x - 24, y + dy, 49, 2)
      }
      for (let i = -22; i <= 22; i += 22) {
        p.rect(ink, x + i - 3, y - 18, 6, 18)
        p.rect(wood, x + i - 2, y - 17, 4, 17)
        p.rect(trim, x + i - 2, y - 17, 1, 17)
      }
      break
    case 'barrel':
      p.rect(ink, x - 8, y - 19, 17, 19)
      p.rect(ink, x - 9, y - 15, 19, 11)
      p.rect(wood, x - 7, y - 18, 15, 17)
      p.rect('#ab6254', x - 8, y - 14, 5, 9)
      for (const dy of [-16, -5]) p.rect(gold, x - 7, y + dy, 15, 2)
      for (let i = -3; i <= 5; i += 4) p.rect(ink, x + i, y - 13, 1, 7)
      break
    default:
      crystal(p, x, y, time)
  }
}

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
