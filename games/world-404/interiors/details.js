import { emit } from '../lighting/lights.js'
import { warm, cool as cyan } from '../../../engine/rendering/batch.js'
import { ink, plum, violet, rose, red, peach, cream } from '../brush.js'

const S = Math.sin,
  C = Math.cos
export function glow({ ctx, disk }, x, y, radius, cool = false) {
  emit(ctx, x, y, radius * 1.7, cool ? cyan : warm, 0.86)
  for (const size of [1, 0.76, 0.48, 0.28]) {
    disk(cool ? '#62faff13' : '#ffac4814', x, y, radius * size)
  }
}
export function lamp(b, x, y, t, length = 22) {
  const { d, line } = b
  line(ink, x, y - length, x, y, 2)
  for (let i = 0; i < length; i += 5) d(rose, x, y - i, 1, 2)
  d(ink, x - 6, y - 3, 13, 18)
  d(red, x - 5, y - 2, 11, 16)
  d(peach, x - 4, y, 9, 11)
  d(cream, x - 2, y + 1, 5, 8)
  d(ink, x - 7, y - 2, 15, 2)
  d(ink, x - 6, y + 11, 13, 2)
  glow(b, x, y + 5, 23 + S(4 * t + x) * 2)
}
export function star({ d }, x, y, size = 3, color = cream) {
  d(color, x - size, y, 2 * size + 1)
  d(color, x, y - size - 1, 1, 2 * size + 3)
  if (size >= 3) d(color, x - 1, y - 1, 3, 3)
}
export function arch({ d, disk }, x, y, stone = false) {
  function frame(r, c) {
    disk(c, x, y - 39, r)
    d(c, x - r, y - 39, r * 2 + 1, 39)
  }
  frame(25, ink)
  frame(22, stone ? violet : red)
  frame(20, stone ? '#a78b98' : peach)
  frame(18, ink)
  for (let i = -15; i <= 15; i += 5) {
    const h = 36 + Math.sqrt(256 - i * i)
    d('#513045', x + i - 1, y - h, 4, h)
    d('#904659', x + i - 1, y - h, 1, h)
  }
  for (const j of [8, 34]) d(ink, x - 16, y - j, 33, 3)
  d(peach, x + 9, y - 24, 3, 4)
  d(cream, x + 9, y - 24, 2, 1)
  d('#ad6e62', x - 22, y - 3, 45, 3)
  d(peach, x - 22, y - 3, 45)
}
export function walkway({ d, rnd }, floor, stone = false) {
  const x = floor.left - 20,
    y = floor.y,
    w = floor.right - floor.left + 40
  d(ink, x - 2, y, w + 4, 18)
  for (let i = 0; i < w; i += 24) {
    const width = Math.min(23, w - i)
    d(stone ? plum : '#532e43', x + i, y, width, 13)
    d(stone ? violet : red, x + i, y + 2, width, 5)
    d(stone ? '#bd9294' : rose, x + i, y + 1, width, 3)
    d(peach, x + i, y, width, 2)
    if (width > 12) {
      d(cream, x + i + 1, y, 4 + rnd() * 6)
      d(ink, x + i + 3, y + 5, 2, 2)
      d(rose, x + i + 3, y + 7, 2)
    }
  }
}
export function staircase({ d, line }, link) {
  const { x, run, top, bottom } = link
  const y = top.y
  d(ink, x - 17, y, 35, 16)
  if (run) {
    for (let i = 0; i < 18; i++) {
      const a = x + (run * i) / 18
      d('#181931', a - 15, y + i * 8, 31, 14)
      d(violet, a - 14, y + i * 8, 29, 6)
      d('#f4af7b', a - 14, y + i * 8, 29, 2)
    }
    line('#e8a674', x - 12, y - 14, x + run - 12, bottom.y - 14, 2)
  } else {
    for (const side of [-11, 10]) {
      d(ink, x + side - 1, y - 9, 5, 153)
      d('#a35d51', x + side, y - 8, 3, 152)
      d(peach, x + side, y - 8, 1, 152)
    }
    for (let i = 0; i < 144; i += 9) {
      d(ink, x - 12, y + i, 25, 5)
      d(rose, x - 11, y + i, 23, 3)
      d(peach, x - 10, y + i, 21)
    }
  }
}
export function shelf({ d }, x, y, rows = 3) {
  const w = 48
  d(ink, x - w / 2 - 3, y - rows * 19 - 7, w + 6, rows * 19 + 7)
  d('#6b3a45', x - w / 2 - 1, y - rows * 19 - 5, w + 2, rows * 19 + 5)
  for (let j = 0; j < rows; j++) {
    const a = y - j * 19
    d('#291e37', x - 22, a - 19, 44, 17)
    for (let i = 0; i < 8; i++) {
      const h = 7 + ((i * 3 + j * 7) % 9)
      d([rose, '#519591', red, '#c5895b', violet][(i + j * 2) % 5], x - 20 + i * 5, a - 3 - h, 4, h)
      d(peach, x - 20 + i * 5, a - 2 - h, 3)
    }
    d(rose, x - 24, a - 3, w, 2)
  }
  d(peach, x - 24, y - rows * 19 - 5, w)
}
export function gear({ d, disk, line }, x, y, r, angle, brass = true) {
  const shade = brass ? '#824253' : '#343655',
    metal = brass ? '#dc845d' : '#747596',
    light = brass ? peach : '#afb8d0'
  const teeth = Math.max(8, Math.round(r / 2))
  for (let i = 0; i < teeth; i++) {
    const a = angle + (i * Math.PI * 2) / teeth
    const u = x + r * C(a) - 3,
      v = y + r * S(a) - 3
    d(ink, u - 1, v - 1, 9, 9)
    d(shade, u, v, 7, 7)
    d(metal, u, v, 6, 5)
    d(light, u, v, 5)
  }
  disk(ink, x, y, r)
  disk(light, x, y - 1, r - 2)
  disk(shade, x, y + 1, r - 3)
  disk(metal, x, y, r - 5)
  disk('#251e36', x, y, r * 0.69)
  for (let i = 0; i < 6; i++) {
    const a = angle + (i * Math.PI) / 3
    line(metal, x - 1, y - 1, x - 1 + r * 0.8 * C(a), y - 1 + r * 0.8 * S(a), 3)
  }
  disk(ink, x, y, 7)
  disk(metal, x, y, 5)
  d(cream, x - 3, y - 3, 3, 2)
  disk(ink, x, y, 2)
}
export function lever({ d, line, disk }, x, y, on) {
  d(ink, x - 15, y - 18, 31, 18)
  d(violet, x - 13, y - 15, 27, 14)
  d(rose, x - 14, y - 16, 29, 3)
  d(peach, x - 14, y - 16, 29)
  const end = x + (on ? 12 : -12)
  line(ink, x - 2, y - 10, end - 2, y - 38, 6)
  line(peach, x, y - 10, end, y - 38, 2)
  disk(ink, end, y - 38, 7)
  disk(on ? '#88ffe1' : '#f77355', end, y - 38, 5)
  d(cream, end - 3, y - 41, 4, 2)
}
export function tent({ d, line }, x, y, shade = red) {
  for (let i = 0; i < 40; i++) {
    const w = i * 0.65
    d(ink, x - w - 2, y - 40 + i, 2 * w + 38, 3)
    d(shade, x - w, y - 40 + i, 2 * w + 34)
    d('#543448', x - w, y - 40 + i, w * 2)
    d('#1d1d38', x - w * 0.57, y - 40 + i, w * 1.14)
    d(rose, x + w, y - 40 + i, 2)
  }
  for (const dir of [-1, 1]) line(peach, x, y - 44, x + dir * 30, y - 1, 2)
  line(peach, x, y - 41, x + 34, y - 41)
}
