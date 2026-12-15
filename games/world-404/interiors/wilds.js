import { ink, plum, violet, cream } from '../brush.js'
import { lamp, glow, tent, walkway, star } from './details.js'
import { timber, desk, trunk, windowPane } from './buildings.js'

const S = Math.sin
export function hollow(b, x, y, height) {
  const { d, disk, line, hanging, rnd } = b
  for (let i = 0; i < height; i++) {
    const w = 32 + Math.max(0, 20 - i * 0.45) + S(i * 0.063) * 3
    d(ink, x - w, y - i, 2 * w + 1)
    for (let j = -3; j <= 3; j++) {
      const a = x + j * w * 0.26 + S(i * 0.06 + j) * 2
      d(j % 2 ? '#402d41' : '#593044', a - 4, y - i, 7)
      if (rnd() > 0.3) d('#874755', a - 4, y - i, 2)
    }
  }
  for (const side of [-1, 1]) {
    line(ink, x, y - 80, x + side * 63, y - 125, 12)
    line('#593044', x + 3, y - 81, x + side * 63, y - 123, 6)
    for (let i = 0; i < 8; i++) {
      const a = x + side * (15 + rnd() * 53),
        v = y - height + 4 + rnd() * 18
      disk('#142838', a, v, 35, 23)
      disk('#264149', a, v - 8, 31, 18)
      disk('#37605a', a, v - 15, 29, 12)
      disk('#6a906d', a, v - 22, 20, 6)
    }
    hanging(x + side * 54, y - height + 18, 36)
  }
  for (let i = 0; i < 64; i++) {
    const w = Math.sqrt(1 - (i * i) / 4096) * 24
    d('#94505a', x - w - 3, y - i, 2 * w + 7)
    d(ink, x - w, y - i, 2 * w + 1)
    d('#304556', x - w + 3, y - i, 2, 1)
  }
  for (let i = 0; i < 8; i++) b.tuft(x + (i % 2 ? 1 : -1) * (25 + rnd() * 20), y)
}

export function forest(b, place, night) {
  const { d, pine, tuft, line, rock } = b
  const [base, upper] = place.floors
  for (let i = -90; i < 780; i += 33) pine(i, 4, 80 + Math.abs(150 * S(i)), '#192739', '#39605c')
  for (let x of [60, 598]) hollow(b, x, 0, 161)
  for (let x of [297, 463]) {
    d(ink, x - 8, -145, 17, 147)
    d('#7c4350', x - 6, -145, 6, 145)
    line('#572e42', x, -88, x + 43, -144, 7)
  }
  timber(b, upper, true)
  windowPane(b, 327, -177, night)
  desk(b, 327, -144)
  trunk(b, 441, -144)
  tent(b, 174, 0)
  tent(b, 456, 0, '#638975')
  for (let i = 0; i < 10; i++) {
    const u = 250 + Math.cos(i * 0.63) * 21
    rock(u, -4 + S(i * 0.63) * 4, 6, 7)
  }
  for (let i = 0; i < 4; i++) line('#734357', 243 + i * 3, -4, 262 - i * 6, -18, 3)
  d(ink, -50, 0, 752, 410)
  for (let i = -50; i < 700; i++) {
    d(plum, i, 0, 1, 15 + 4 * S(i * 0.04))
    d('#377065', i, 0, 1, 6 + b.rnd() * 6)
    d('#9ac785', i, 0, 1, 2 + b.rnd() * 3)
    if (b.rnd() < 0.08) tuft(i, -1, 4)
  }
}
export function fireflies(b, x, y, t, count = 8, width = 48) {
  for (let i = 0; i < count; i++) {
    const u = x + S(i * 4 + t * 0.43) * width,
      v = y + S(i * 7 + t * 0.8) * 22
    b.disk('#e5ff8825', u, v, 4)
    b.d(S(i + t * 3) > 0.3 ? cream : '#b5d978', u, v, 2, 2)
  }
}
export function forestLife(b, g, t) {
  const on = g.discoveries.has('beacon')
  fireflies(b, 302, -52, t, 22, 292)
  if (on) {
    lamp(b, 504, -203, t, 66)
    glow(b, 504, -202, 54)
    fireflies(b, 490, -192, t, 18, 65)
    for (let i = 0; i < 9; i++) lamp(b, 160 + i * 40, -91 + S(i * 0.83) * 11, t, 9)
  } else {
    b.d(ink, 503, -264, 2, 61)
    b.d(ink, 498, -205, 13, 16)
    b.d(violet, 500, -203, 9, 12)
    star(b, 504, -198, 2)
  }
  for (let i = 0; i < 3; i++) {
    const p = (t * 0.16 + i / 3) % 1
    b.disk('#dfcab22b', 250 + S(t + p * 6) * 7, -15 - p * 36, 1 + 4 * p, 3 + 2 * p)
  }
}

export function shard(b, x, y, h, lit, lean = 0) {
  const { d } = b
  for (let i = 0; i < h; i++) {
    const w = Math.min(i * 0.49, h * 0.16, (h - i) * 0.7)
    const a = x + lean * (1 - i / h),
      v = y - h + i
    d(ink, a - w - 1, v, w * 2 + 3)
    d(lit ? '#1e9baa' : '#42497e', a - w, v, w * 2 + 1)
    d(lit ? '#64eee3' : '#6278ab', a - w, v, w * 1.16 + 1)
    d(lit ? '#cffff4' : '#90acc4', a - w, v, 1)
    if (i < h * 0.33) d(lit ? '#abfff7' : '#7fa5bf', a - w, v, w * 0.76 + 1)
  }
  if (lit) {
    glow(b, x, y - h * 0.6, h * 0.65, true)
    star(b, x + lean, y - h, 2)
  }
}
function ceiling(x) {
  return 135 + 25 * S(x * 0.02) + 10 * S(x * 0.06)
}
export function caverns(b, place) {
  const { d, rock, rnd } = b
  d('#101734', -730, -450, 2110, 995)
  for (let x = -180; x < 805; x++) {
    const h = ceiling(x)
    d('#1e2950', x, -h, 1, h + 170)
    d('#23405e', x, -h * 0.7, 1, h * 0.7 + 167)
    d('#1b324f', x, -h * 0.5, 1, h * 0.5 + 155)
    if (x % 13 === 0) {
      const len = 16 + rnd() * 48
      for (let j = 0; j < len; j++) {
        const w = 11 * (1 - j / len)
        d('#121c39', x - w, -h + j, 2 * w + 1)
        d('#374271', x - w, -h + j, w * 0.6)
      }
    }
  }
  for (const y of [0, 144]) {
    if (y === 144) {
      for (let i = -130; i < 805; i += 17) {
        const height = 28 + 22 * S(i * 0.02) + rnd() * 18
        for (let j = 0; j < height; j++) {
          const w = 12 * (1 - j / height)
          d('#153354', i - w, y - j, 2 * w + 1)
          d('#205373', i - w, y - j, w * 0.58 + 1)
        }
      }
    }
    for (let x = -52; x < 731; x += 34) rock(x, y, 29, 14 + rnd() * 27)
    for (let x = -9; x < 680; x += 117) {
      d(ink, x, y, 12, 82)
      d('#446078', x + 1, y, 3, 82)
    }
  }
  for (let floor of place.floors) walkway(b, floor, true)
}
export function lakeLife(b, g, t) {
  const { d, disk } = b
  for (const y of [0, 144]) {
    d('#17264a', -160, y + 21, 1000, 70)
    for (let j = 0; j < 150; j++) {
      d(
        j % 4 ? '#255274' : '#47818e',
        -140 + ((j * 37) % 970) + S(j + t) * 6,
        y + 21 + ((j * 47) % 69),
        4 + S(j + t) * 3,
      )
    }
    for (const a of y ? [183, 307] : [350]) {
      for (let i = 0; i < 19; i++) {
        const v = a + i,
          h = y ? y - 22 : ceiling(v)
        d(['#264867', '#296079', '#3b7992'][i % 3], v, y - h, 1, h)
        const p = (t * (0.69 + 0.13 * S(i)) + i * 0.618) % 1
        d('#78c6ce', v, y - h + p * h, 1, 3 + 6 * S(p * 3))
        d('#a2e0d7', v, y - 4 * S(p * 3), 2, 3)
      }
    }
    for (const x of y ? [110, 246, 395, 540] : [155, 268, 428, 587]) {
      const near = Math.hypot(g.hero.x - x, g.hero.y - y) < 83
      for (let j = -1; j <= 1; j++) {
        const h = 45 + (j === 0 ? 38 : 0) + 13 * S(x + j)
        shard(b, x + j * 16, y, h, near, j * 16)
      }
      for (let i = 0; i < 18; i++) {
        const a = x + S(t * 2 + i * 2.2) * 13
        d(
          near ? (i % 2 ? '#53d9db' : '#c4fff4') : '#506897',
          a - 9,
          y + 23 + i * 3,
          10 + S(i + t) * 9,
          2,
        )
      }
      if (near)
        for (let j = 0; j < 10; j++) {
          const p = (t * 0.45 + j * 0.31) % 1
          disk('#a3fff3', x + S(j * 13 + t) * 32, y - p * 91, 1)
        }
    }
    for (let x of [191, 346, 557]) {
      const p = (t * 0.74 + x * 0.095) % 1
      if (p < 0.8) d('#9ad3e2', x, y - 112 + 133 * p * p, 1, 4)
      else {
        const r = (p - 0.8) * 95
        d('#71d3dc', x - r, y + 25, r * 2)
      }
    }
  }
}
