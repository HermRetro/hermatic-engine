import { drawBase, type Placement } from './placement.ts'
import type { PlacedEntity } from '../world/index.ts'
import type { ArtCache } from './cache.ts'
import type { Palette } from './palette.ts'
import { villager, wildlife } from './actors.ts'
import { noise, Pixels } from './pixels.ts'

const ink = '#29233e'
const wood = '#89484c'
const trim = '#dd8b50'
const gold = '#ffdc76'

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
    p.rect(gold, x + i * 0.7 - 4, y - 29, 8, 14)
    p.rect(wood, x + i * 0.7 - 1, y - 29, 2, 14)
    p.rect(wood, x + i * 0.7 - 4, y - 23, 8, 2)
  }
  p.rect(ink, x + 17, y - 80, 12, 32)
  p.rect(wood, x + 19, y - 78, 8, 32)
  p.rect(ink, x + 15, y - 82, 16, 5)
  roof(p, x, y - 85, 41)
  p.oval(ink, x, y - 57, 8)
  p.oval(gold, x, y - 57, 5)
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
      return
    case 'house':
    case 'door':
      if (interior) door(p, x, y)
      else {
        if (cache) cache.stamp(p, 'house', x - 41, y - 85, 83, 86, (b) => house(b, 41, 85))
        else house(p, x, y)
        for (let i = 0; i < 3; i++) {
          const t = (time * 8 + i * 10) % 30
          p.oval('#fff4ca51', x + 23 + t / 2, y - 87 - t, 4 + t / 6, 3 + t / 9)
        }
      }
      break
    case 'tower':
    case 'beacon':
      if (cache) cache.stamp(p, 'tower', x - 27, y - 137, 55, 138, (b) => tower(b, 27, 137))
      else tower(p, x, y)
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
      if (cache)
        cache.stamp(p, 'tree' + variant, x - 52, y - 115, 105, 116, (b) =>
          tree(b, c, 52, 115, seed + variant),
        )
      else tree(p, c, x, y, seed + variant)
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
    default:
      crystal(p, x, y, time)
  }
}

export function marker(
  p: Pixels,
  entity: PlacedEntity,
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
