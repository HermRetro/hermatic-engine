import { canvas } from '../../../engine/core/pixels.js'
import { brush, ink, violet, rose, peach, cream } from '../brush.js'
import { desk, mural, windowPane } from './buildings.js'
import { gear, glow, lamp, lever, shelf, star, walkway } from './details.js'
import { glyph } from './ruins.js'
import { combination } from './places.js'
import { spacing, sights } from './visit.js'
import { shard } from './wilds.js'

const S = Math.sin,
  C = Math.cos,
  R = Math.round
export function observatory(b, place, night) {
  const { d, disk, rnd, line } = b
  const [base, upper] = place.floors
  d(ink, 1, -150, 482, 520)
  for (let x = 8; x < 476; x += 23) {
    d('#313152', x, -129, 22, 129)
    d('#51517a', x, -129, 3, 129)
    d('#845669', x + 3, -129, 1, 129)
  }
  for (let x of [61, 317, 442]) windowPane(b, x, -25, night)
  mural(b, 226, -80)
  desk(b, 226, 0)
  shelf(b, 317, 0, 2)
  for (let i = 0; i < 170; i++) {
    const w = 212 * Math.sqrt(1 - (i * i) / (170 * 170)),
      y = -144 - i
    d(ink, 243 - w - 5, y, 2 * w + 11)
    d('#344061', 243 - w, y, 2 * w)
    d('#161f41', 243 - w + 7, y, Math.max(1, 2 * w - 14))
    for (let n of [-1, -0.65, 0.65, 1]) {
      d('#79749a', 243 + n * w - 2, y, 5)
      d(peach, 243 + n * w - 2, y, 1)
    }
  }
  for (let i = 0; i < 134; i++) {
    const a = rnd() * 6.28,
      r = Math.sqrt(rnd())
    d(i % 4 ? '#888bb2' : cream, 243 + 193 * r * C(a), -148 - 152 * r * Math.abs(S(a)))
  }
  for (let x = 40; x < 456; x += 14) d(violet, x, -164, 3, 20)
  d(rose, 35, -165, 416, 3)
  d(peach, 35, -165, 416)
  for (let side of [-1, 1]) {
    line(ink, 235, -200, 235 + side * 33, -147, 6)
    line(rose, 236, -200, 236 + side * 33, -147, 3)
    line(peach, 236, -200, 236 + side * 33, -147)
  }
  for (let i = 0; i <= 108; i++) {
    const h = i > 92 ? 36 : i > 71 ? 25 : i > 26 ? 19 : 12
    const x = 177 + i,
      y = -173 - i * 0.55 - h / 2
    d(ink, x, y - 3, 2, h + 6)
    d(i % 26 < 3 ? peach : '#af6054', x, y, 1, h)
    d(i % 26 < 3 ? cream : '#fdad62', x, y + 2, 1, h * 0.3)
    d('#673d55', x, y + h - 4, 1, 4)
  }
  disk(ink, 287, -234, 8, 19)
  disk('#5a93ab', 288, -234, 5, 15)
  disk('#bbf1eb', 287, -239, 3, 7)
  for (let floor of place.floors) walkway(b, floor, true)
}
export function observatoryLife(b, g, t) {
  const { d, disk, line } = b
  for (let x of [97, 286, 422]) lamp(b, x, -98, t)
  gear(b, 237, -197, 14, t * 0.09)
  glow(b, 291, -234, 23, true)
  star(b, 289, -239, 3)
  for (let i = 0; i < 5; i++) {
    const a = t * 0.24 + i * 1.256
    const x = 103 + 42 * C(a),
      y = -217 + 20 * S(a)
    line('#6a627f', 103, -217, x, y)
    disk(i % 2 ? rose : peach, x, y, 4 + (i % 3))
  }
  disk(cream, 103, -217, 10)
  glow(b, 103, -217, 20)
  for (let i = 0; i < 11; i++) d(cream, 131 + i * 21, -167 - 23 * Math.abs(S(t * 0.27 + i * 8)), 1)
}

// Five adjacent fields of view. Each shows an object as it appears on its trail.
function sight(b, i, x, y, t, g) {
  const { d, line, pine } = b
  if (i === 0) {
    for (const a of [-45, 35, 53]) pine(x + a, y, 82, ink, '#56947e')
    d('#603748', x - 26, y - 62, 53, 36)
    d(peach, x - 29, y - 26, 59, 2)
    for (let j = 0; j < 22; j++) d(rose, x - j * 1.5, y - 84 + j, 3 * j + 1)
    for (let j = 0; j < 6; j++) d(peach, x - 8, y - 24 + j * 5, 17, 2)
    for (let dir of [-1, 1]) line(rose, x + dir * 8, y - 26, x + dir * 8, y, 2)
    lamp(b, x + 11, y - 49, t, 12)
  } else if (i === 1) {
    shelf(b, x, y, 4)
    d(cream, x - 4, y - 57, 4, 17)
    star(b, x - 2, y - 63, 3)
  } else if (i === 2) {
    gear(b, x + 17, y - 47, 23, t * 0.55)
    gear(b, x - 23, y - 62, 16, -t * 0.8, false)
    lever(b, x - 16, y, g.discoveries.has('millrace'))
  } else if (i === 3) {
    for (let j = 0; j < 3; j++) {
      b.disk('#27223d', x - 32 + j * 32, y - 42, 14)
      glyph(b, x - 32 + j * 32, y - 42, combination[j])
    }
  } else {
    for (let j = -1; j <= 1; j++) shard(b, x + j * 19, y, 80 - Math.abs(j) * 31, true, 13 * j)
  }
  d(peach, x - 46, y, 93, 2)
}

let eyepiece
const radius = 88
function field(b, g, t) {
  const { d } = b
  const pan = g.room.scope.x
  for (let j = 0; j < 7; j++) {
    d(
      ['#151f43', '#27345a', '#49456e', '#875673', '#c67771', '#544263', '#24203d'][j],
      -88,
      -88 + j * 26,
      177,
      26,
    )
  }
  for (let j = 0; j < 175; j++) {
    const u = ((j * 37 - pan * 0.31 + 460) % 226) - 113,
      v = ((j * 71) % 197) - 98
    d(j % 4 ? '#8b8db2' : cream, u, v)
  }
  for (let i = 0; i < sights.length; i++) {
    const x = R(i * spacing - pan)
    if (Math.abs(x) < 155) sight(b, i, x, 41, t, g)
  }
  for (let j = -4; j <= 4; j++) d(peach, j * 12, 59, 1, j % 2 ? 3 : 6)
  for (let side of [-1, 1]) d(cream, side * 65 - 8, 0, 17, 1)
}

export function lens(ctx, b, layout, g, t) {
  const { W, H } = layout,
    { d, disk } = b
  const x = R(W / 2),
    y = R(H * 0.52),
    r = Math.floor(Math.min((W - 40) / 2, H * 0.27))
  d('#0c1026', 0, 0, W, H)
  disk('#704154', x, y, r + 9)
  disk(peach, x, y, r + 7)
  disk('#3a2944', x, y, r + 5)
  disk(ink, x, y, r + 3)
  if (!eyepiece) {
    eyepiece = canvas(177, 177)
    const glass = eyepiece.getContext('2d')
    glass.translate(radius, radius)
    for (let j = -radius; j <= radius; j++) {
      const w = Math.floor(Math.sqrt(radius * radius - j * j))
      glass.rect(-w, j, 2 * w + 1, 1)
    }
    glass.clip()
  }
  field(brush(eyepiece.getContext('2d')), g, t)
  ctx.drawImage(eyepiece, x - r, y - r, r * 2 + 1, r * 2 + 1)
  const index = R(g.room.scope.x / spacing)
  for (let side of [-1, 1]) {
    if (!sights[index + side]) continue
    for (let j = 0; j <= 5; j++) d(peach, x + side * (r + 12 + j), y - 5 + j, 2, 11 - 2 * j)
  }
  for (let j = 0; j < sights.length; j++)
    disk(j === index ? cream : violet, x + (j - 2) * 12, y + r + 18, 2)
}
