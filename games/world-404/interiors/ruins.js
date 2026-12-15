import { ink, plum, violet, rose, peach, cream } from '../brush.js'
import { gear, glow, lamp, lever, star, walkway } from './details.js'
import { combination } from './places.js'

const S = Math.sin
export function glyph(b, x, y, v, c = cream) {
  const { disk, d } = b
  if (v === 0) star(b, x, y, 5, c)
  if (v === 1) {
    disk(c, x, y, 6)
    disk('#27223d', x + 3, y - 2, 5)
  }
  if (v === 2) {
    disk(c, x, y, 4)
    for (let i = 0; i < 8; i++)
      d(c, x + 7 * S((i * Math.PI) / 4), y + 7 * Math.cos((i * Math.PI) / 4), 2, 2)
  }
}
export function ruins(b, place) {
  const { d, rnd, disk, hanging, rock } = b
  d(ink, -88, -149, 724, 640)
  for (const floor of place.floors) {
    const { y, left, right } = floor
    for (let j = 0; j < 10; j++) {
      for (let i = left - 20; i < right + 9; i += 26) {
        const x = i + (j % 2) * 13
        d(rnd() > 0.6 ? '#382a42' : '#30283f', x, y - 13 * j - 13, 25, 12)
        d('#49304a', x + 1, y - 13 * j - 13, 23)
        d('#241f37', x + 3, y - 13 * j - 7, 3, 2)
      }
    }
    for (let x = left + 8; x < right; x += 87) {
      disk('#191930', x, y - 68, 27)
      d('#191930', x - 27, y - 68, 55, 68)
      for (let j = 0; j < 9; j++) {
        const u = x + 34,
          v = y - j * 13
        d(ink, u - 1, v - 13, 18, 14)
        d(plum, u, v - 12, 16, 12)
        d(violet, u, v - 12, 5, 10)
        d('#af6870', u, v - 12, 11)
      }
      hanging(x - 19, y - 124, rnd() * 31 + 12)
      rock(x + 22, y, 15, 9)
    }
    walkway(b, floor, true)
  }
}
// The carvings above the wheels remain visible from the same spot on a small screen.
export function ruinsLife(b, g, t) {
  const { d, line, disk } = b
  const solved = g.discoveries.has('dials'),
    raised = g.discoveries.has('weight')
  lamp(b, 137, -92, t)
  lamp(b, 414, -92, t)
  for (const device of g.room.place.devices) {
    const { dial, x } = device
    if (dial === undefined) continue
    const correct = g.dials[dial] === combination[dial]
    gear(b, x, -49, 29, solved ? t * 0.24 : g.dials[dial] * 0.3, correct)
    disk('#27223d', x, -49, 15)
    glyph(b, x, -49, g.dials[dial], correct ? '#8fffdc' : peach)
    disk('#975d58', x, -101, 14)
    disk('#27223d', x, -101, 12)
    glyph(b, x, -101, combination[dial])
    if (correct) glow(b, x, -49, 32, true)
  }
  for (let x of [105, 460]) {
    const on = x === 105 ? raised : solved,
      y = x === 105 ? 144 : 0
    if (!on) {
      d(ink, x - 24, y - 31, 49, 31)
      d(violet, x - 21, y - 28, 43, 26)
      d(rose, x - 22, y - 29, 45, 5)
      d(peach, x - 22, y - 29, 45)
      glyph(b, x, y - 14, 0)
    }
  }
  lever(b, 254, 144, raised)
  for (const side of [-1, 1]) {
    const x = 254 + side * 73,
      height = raised ? 52 : 52 + side * 29
    gear(b, x, 44, 17, raised ? 0 : side * S(t) * 0.2)
    line(rose, x, 44, x, 44 + height, 2)
    d(ink, x - 15, 36 + height, 31, 20)
    d('#90606b', x - 13, 38 + height, 27, 16)
    d(peach, x - 13, 38 + height, 27, 2)
    glyph(b, x, 46 + height, side + 1)
  }
  line(peach, 181, 27, 327, 27)
  for (let i = 0; i < 7; i++) {
    const a = t * 0.34 + (i * 2 * Math.PI) / 7
    star(b, 300 + S(a) * 50, 222 + Math.cos(a) * 41, 2)
  }
  glow(b, 300, 222, 61)
  disk('#bb524b', 300, 222, 31)
  disk('#ffb653', 300, 220, 28)
  disk('#ffe093', 300, 217, 24)
  for (let i = 0; i < 5; i++) d('#bb524b', 263 + 7 * S(i + t), 225 + 4 * i, 69, 2)
  lamp(b, 142, 199, t, 36)
  lamp(b, 396, 199, t, 36)
}
