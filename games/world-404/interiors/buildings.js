import { ink, plum, rose, red, peach, cream } from '../brush.js'
import { gear, glow, lamp, lever, shelf, star, walkway } from './details.js'

const S = Math.sin
function windowPane({ d, disk, pine }, x, y, night) {
  d(ink, x - 27, y - 64, 55, 67)
  d('#985465', x - 25, y - 62, 51, 62)
  const sky = night
    ? ['#242c52', '#424879', '#676498', '#9581ac']
    : ['#76577a', '#b06b78', '#ec9268', '#ffd18d']
  for (let i = 0; i < 4; i++) d(sky[i], x - 23, y - 60 + i * 14, 47, 14)
  disk(cream, x + 10, y - 40, 8)
  if (night) disk(sky[1], x + 7, y - 42, 7)
  for (let i = 0; i < 5; i++) pine(x - 18 + i * 9, y - 5, 13 + ((i * 17) % 24), plum)
  d('#362037', x - 1, y - 61, 3, 59)
  d('#362037', x - 24, y - 35, 49, 3)
  d(rose, x - 30, y - 4, 61, 5)
  d(peach, x - 30, y - 4, 61, 1)
}
function trunk({ d }, x, y) {
  d(ink, x - 23, y - 24, 47, 24)
  d('#a45848', x - 21, y - 22, 43, 20)
  d('#6a3743', x - 21, y - 14, 43, 12)
  for (const n of [-17, 14]) d('#51334a', x + n, y - 22, 4, 20)
  d(peach, x - 21, y - 22, 43, 1)
  d(ink, x - 21, y - 15, 43, 2)
  d(peach, x - 3, y - 17, 7, 7)
  d(ink, x, y - 15, 2, 3)
}
function desk({ d, line }, x, y) {
  for (const n of [-31, 26]) d('#723a48', x + n, y - 24, 5, 24)
  d(ink, x - 38, y - 30, 77, 9)
  d(rose, x - 36, y - 29, 73, 6)
  d(peach, x - 36, y - 29, 73)
  for (const side of [-1, 1]) {
    for (let i = 0; i < 16; i++) d('#f2b97e', x + side * i, y - 35 - i * 0.23, 1, 5 + i * 0.23)
    line(cream, x, y - 35, x + side * 16, y - 39, 2)
  }
  d('#41727c', x + 21, y - 39, 8, 9)
  line(cream, x + 25, y - 38, x + 32, y - 51, 2)
}
function mural({ d, line }, x, y) {
  d(ink, x - 51, y - 27, 103, 55)
  d('#ae6656', x - 49, y - 25, 99, 51)
  d('#293052', x - 47, y - 23, 95, 47)
  const points = [
    [-36, 10],
    [-18, -9],
    [0, 7],
    [13, -13],
    [36, 0],
  ]
  for (let i = 1; i < points.length; i++) {
    const [u, v] = points[i - 1],
      [a, b] = points[i]
    line('#897b91', x + u, y + v, x + a, y + b)
  }
  for (const [u, v] of points) star({ d }, x + u, y + v, 2)
}
function timber(b, floor, roof = false) {
  const { left, right, y } = floor
  const { d, line, rnd } = b
  const x = left - 18,
    w = right - left + 36
  d('#281e36', x, y - (roof ? 110 : 141), w, roof ? 110 : 141)
  for (let j = 0; j < (roof ? 11 : 13); j++) {
    const a = y - j * 10 - 10
    d(j % 3 ? '#49283c' : '#43263b', x, a, w, 9)
    d('#5b3041', x, a, w)
    for (let i = 0; i < 18; i++) d('#372238', x + rnd() * (w - 20), a + 2 + rnd() * 5, 2 + rnd() * 16)
  }
  for (let i = x + 12; i < x + w - 18; i += 89) {
    const height = roof ? 108 : 135
    d('#2a1e34', i, y - height, 13, height)
    d('#693547', i + 3, y - height, 6, height)
    d('#a4554b', i + 4, y - height, 1, height)
    for (const k of [-1, 1])
      if (i + 35 * k > x && i + 35 * k < x + w)
        line('#2a1e34', i + 4, y - 86, i + 5 + 35 * k, y - height, 5)
  }
  for (const a of [x, x + w - 9]) {
    d(ink, a - 2, y - (roof ? 114 : 144), 13, roof ? 114 : 144)
    d('#843f47', a, y - 112, 8, 112)
    d(rose, a, y - 112, 2, 112)
  }
  if (roof) {
    for (let i = -20; i < w + 20; i++) {
      const a = y - 172 + Math.abs(i - w / 2) * 0.32
      d('#371f37', x + i, a, 1, y - 100 - a)
      d(ink, x + i, a - 5, 1, 15)
      d(red, x + i, a, 1, 5)
      d(rose, x + i, a - 3, 1, 4)
      d(peach, x + i, a - 3)
    }
  }
  walkway(b, floor)
}
function fern({ line, d, disk }, x, y) {
  for (let i = -2; i <= 2; i++) {
    const a = x + i * 6,
      v = y - 32 + 3 * Math.abs(i)
    line('#518270', x, y - 10, a, v, 2)
    disk(i % 2 ? '#429381' : '#69ad7d', a, v, 4, 6)
    d('#bed886', a - 2, v - 4, 2, 4)
  }
  d(ink, x - 9, y - 14, 19, 14)
  d('#ae5347', x - 7, y - 12, 15, 11)
  d(rose, x - 10, y - 15, 21, 5)
  d(peach, x - 10, y - 15, 21, 1)
}
function hearth({ d }, x) {
  d(ink, x - 26, -126, 53, 126)
  for (let j = 0; j < 15; j++) {
    for (let i = 0; i < 3; i++) {
      d((j + i) % 2 ? '#784051' : '#603448', x - 24 + i * 16, -9 - j * 8, 15, 7)
      d('#90515a', x - 24 + i * 16, -9 - j * 8, 13)
    }
  }
  d(ink, x - 44, -59, 89, 59)
  d('#8e4850', x - 41, -56, 83, 56)
  d('#2c1e30', x - 31, -44, 63, 44)
  for (let i = 0; i < 7; i++) d('#633145', x - 36 + i * 11, -55, 10, 10)
  d(ink, x - 50, -65, 101, 9)
  d(rose, x - 48, -64, 97, 5)
  d(peach, x - 48, -64, 97)
  d('#d4815a', x - 34, -5, 69, 5)
  for (const a of [x - 36, x + 31]) {
    d(cream, a, -75, 4, 11)
    d('#ffb95d', a + 1, -81, 2, 5)
  }
  star({ d }, x, -95, 7)
}
export function buildings(b, place, night) {
  const { d, rock, hanging } = b
  const [base, upper, lower] = place.floors
  timber(b, base)
  timber(b, upper, true)
  d('#19172c', base.left - 18, 15, base.right - base.left + 36, 440)
  for (let j = 0; j < 14; j++) {
    for (let i = base.left - 16; i < base.right - 8; i += 25) {
      d((j + i) % 3 ? '#2b2339' : '#32283f', i, 17 + j * 13, 24, 12)
      d('#493146', i, 17 + j * 13, 22)
    }
  }
  if (place.id === 'cabin') {
    windowPane(b, 143, -30, night)
    windowPane(b, 451, -26, night)
    hearth(b, 300)
    fern(b, 451, 0)
    fern(b, 365, -144)
    desk(b, 143, 0)
    d('#b6444c', 247, -3, 114, 5)
    for (let i = 248; i < 360; i += 7) d(peach, i, -2, 3, 3)
    shelf(b, 135, -144)
    mural(b, 247, -226)
    desk(b, 247, -144)
    trunk(b, 320, -144)
    for (let x of [48, 166, 337]) hanging(x, 15, 30)
    for (let x of [146, 291, 340]) trunk(b, x, 144)
    mural(b, 223, 78)
    shelf(b, 222, 144, 2)
    for (let i = 0; i < 4; i++) {
      const a = 292 + i * 13
      d('#844151', a, 110, 10, 10)
      d('#86aeb0', a + 1, 107, 8, 5)
      d(peach, a, 106, 10, 2)
      d(cream, a + 1, 109, 2, 6)
    }
    for (let i = 0; i < 7; i++) rock(60 + i * 49, 160, 18, 10)
  } else {
    windowPane(b, 256, -184, night)
    trunk(b, 294, 0)
    trunk(b, 391, 0)
    trunk(b, 391, -24)
    d(ink, lower.left - 20, 15, lower.right - lower.left + 40, 144)
    for (let x = 50; x < 668; x += 69) {
      d('#51354a', x, 16, 8, 128)
      d(rose, x, 16, 2, 128)
      for (const dir of [-1, 1]) b.line('#714354', x, 52, x + dir * 29, 19, 5)
      hanging(x + 12, 17, 28 + (x % 17))
      rock(x + 23, 145, 14, 13)
    }
    for (let i = 0; i < 12; i++) d(plum, 45, 159 + i * 5, 620, 4)
    d(ink, 47, 216, 624, 250)
  }
  walkway(b, lower, true)
}
export function buildingLife(b, g, t) {
  const { d, line } = b
  if (g.room.place.id === 'cabin') {
    for (const [x, y] of [
      [56, -98],
      [367, -91],
      [186, -232],
      [362, -224],
      [130, 53],
      [300, 48],
    ])
      lamp(b, x, y, t)
    const shifted = g.discoveries.has('bookcase')
    shelf(b, shifted ? 34 : 86, 0, 4)
    if (!shifted) {
      d(cream, 82, -57, 4, 17)
      star(b, 84, -63, 2)
    }
    glow(b, 300, -23, 79 + 4 * S(t * 5))
    for (let i = -26; i <= 26; i++) {
      const h = (1 - Math.abs(i) / 29) * (28 + 7 * S(t * 7 + i * 0.3)) + 4 * S(i + t * 7) + 5
      d('#f46542', 300 + i, -5 - h, 1, h)
      d('#ffb144', 300 + i, -5 - h * 0.71, 1, h * 0.71)
      d(cream, 300 + i, -5 - h * 0.35, 1, h * 0.35)
    }
    for (let i = 0; i < 13; i++) {
      const p = (t * 0.63 + i * 0.46) % 1
      d(peach, 300 + 20 * S(i * 4 + t * 2), -6 - p * 38, 2, 2)
    }
  } else {
    const on = g.discoveries.has('millrace')
    for (let x of [172, 320, 485, 562]) lamp(b, x, 55, t, 38)
    lamp(b, 226, -95, t)
    lamp(b, 303, -239, t)
    for (let x of [179, 208]) line(rose, x, -211, x, -65, 3)
    gear(b, 194, -211, 34, t * 0.55)
    gear(b, 251, -194, 23, -t * 0.81, false)
    gear(b, 194, -68, 22, t * 0.81)
    gear(b, 254, -67, 36, -t * 0.5, false)
    lever(b, 135, -144, on)
    if (!on) trunk(b, 105, 0)
    for (let i = 0; i < 100; i++)
      d(
        i % 3 ? '#506585' : '#83aba9',
        64 + ((i * 131 + t * 49) % 562),
        164 + ((i * 17) % 48),
        4 + (i % 13),
      )
    gear(b, 392, 142, 37, on ? t * 0.7 : 0)
    if (on) for (let i = 0; i < 22; i++) d(cream, 383 + i * 2, 171 + 4 * S(t * 5 + i), 2, 2)
  }
}
export { timber, desk, windowPane, trunk, mural }
