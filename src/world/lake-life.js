import { clamp } from '../math.js'
import { ramp, lakeFloor as ground, lakeOrigin, cabinCoin, poolCoin, bridgeCoin } from './atlas.js'
import { brush, ink, plum, violet, rose, red, peach, cream } from './brush.js'
const R = Math.round,
  S = Math.sin,
  C = Math.cos,
  abs = Math.abs
export function lakeLife(lanterns, grass, flowers) {
  return (ctx, g, t, x, W) => {
    const { d, line, disk } = brush(ctx)
    const player = g.hero.x - lakeOrigin,
      dir = g.hero.dir,
      rest = g.quiet,
      interior = g.cabin
    function sails(t) {
      let x = 2150,
        y = ground(x) - 88
      for (let j = 0; j < 4; j++) {
        let a = t * 0.42 + j * Math.PI * 0.5,
          dx = C(a),
          dy = S(a)
        for (let k = 0; k <= 73; k++) {
          let u = x + dx * k,
            v = y + dy * k
          if (k >= 19) {
            let w = (k - 17) * 0.18 + 5
            line(k % 9 ? '#ffcc8d' : '#c27664', u, v, u + dy * w, v - dx * w, 2)
            d('#a65658', u + dy * w, v - dx * w, 2, 2)
          }
          d(ink, u - 1, v - 1, 4, 4)
          d(rose, u, v, 2, 2)
        }
      }
      disk(ink, x, y, 7)
      disk(rose, x, y, 5)
      disk(peach, x, y, 3)
    }
    function fox(x, y, t) {
      const pal = { o: '#e68256', r: '#b24b48', w: '#ffedbb', k: '#11152b', b: '#76374c' }
      const near = abs(player - x) < 84
      const rows = [
        '...o.....o.............',
        '...oo...oo.............',
        '...okoooko.............',
        '...ooooooo.............',
        '..rooooooor............',
        '..rokwoowko............',
        '.wwoooooooww...........',
        '..wwwwkwwwwoooo........',
        '....wwwwwooooooor......',
        '.....wwwoooooooor......',
        '.....wwwooooooor.......',
        '.....rowoorrroor.......',
        '.....b.oo....b.o.......',
        '.....k.kk....k.k.......',
      ]
      const nod = near ? 0 : R(1.5 + S(t * 1.6) * 1.5)
      for (let j = 0; j < rows.length; j++)
        for (let i = 0; i < rows[j].length; i++) {
          let c = pal[rows[j][i]]
          if (c) d(c, x + i, y + j - 14 + (j < 8 ? nod : 0))
        }
      for (let i = 0; i < 12; i++) {
        let v = y - 6 - R(i * 0.49 + S(t * 3) * i * 0.24),
          w = i < 7 ? R(3 + i * 0.45) : 12 - i
        d(i > 8 ? cream : '#db694b', x + 16 + i, v - w, 1, w)
      }
    }
    function flag(t) {
      const c = [cabinCoin, poolCoin, bridgeCoin[25]].every((p) => g.coins.has(p.id))
        ? '#ffcd61'
        : '#d95f63'
      const a = 2440,
        b = ground(a) - 96
      for (let i = 0; i < 33; i++) {
        let v = b + R(2 * S(t * 4 + i * 0.29))
        let cut = Math.max(0, i - 23)
        for (let j = 0; j < 19; j++) {
          if (abs(j - 9) < cut) continue
          d(
            abs(i - 13) + abs(j - 9) < 6 ? cream : j < 2 ? '#ffa481' : j >= 17 ? red : c,
            a - i - 2,
            v + j,
          )
        }
      }
    }
    function butterflies(t) {
      for (let p of [254, 605, 692, 806, 929, 1953, 2061, 2250, 2485]) {
        let a = p + S(t * 1.1 + p) * 12 + 5 * C(t * 2.5),
          b = ground(p) - 23 + S(t * 1.49 + p) * 7 + 4 * C(t * 2)
        let h = 1 + R(1.8 * abs(C(t * 9 + p)))
        d(ink, a, b, 1, 2)
        for (let k of [-1, 1]) {
          d('#ff9972', a + 2 * k - 1, b - h, 2, h)
          d('#ffe09a', a + 2 * k, b - h)
        }
      }
    }

    function light(x, y, n, t) {
      let k = 1 + S(t * 3.8 + x) * 0.08 + S(t * 7.33 + x) * 0.04
      disk('#ff9b4e12', x, y, n * k)
      disk('#ff995224', x, y, n * 0.6 * k)
      disk('#ffc36326', x, y, n * 0.34 * k)
    }
    function lantern(x, y, t) {
      light(x, y, 15, t)
      d(ink, x - 4, y - 5, 9, 12)
      d('#fc9652', x - 3, y - 3, 7, 8)
      d('#ffe19b', x - 2, y - 3, 5, 7)
      d(cream, x - 1, y - 2, 2, 5)
      d(rose, x - 3, y - 5, 7)
    }
    function room(t) {
      d(ink, 63, 180, 119, 59)
      d('#42273e', 67, 183, 111, 55)
      for (let j = 0; j < 7; j++) d('#281e37', 67, 186 + 8 * j, 111)
      for (let i = 0; i < 3; i++) {
        d(red, 73, 197 + i * 14, 24, 2)
        for (let j = 0; j < 5; j++) {
          let h = ((i + j * 13) % 6) + 5
          d([plum, '#c46c5a', '#ffbc76'][j % 3], 74 + j * 4, 197 + i * 14 - h, 3, h)
        }
      }
      d(ink, 143, 205, 30, 34)
      d(violet, 146, 187, 22, 23)
      d('#89526a', 140, 202, 35, 4)
      d(peach, 140, 202, 35)
      light(157, 229, 30, t)
      for (let j = 0; j < 16; j++) {
        let h = 10 + 5 * S(t * 6 + j * 0.47) + 2 * S(t * 12 + j)
        d('#f67350', 150 + j, 236 - h, 1, h)
        d('#ffd066', 150 + j, 236 - h * 0.52, 1, h * 0.52)
      }
      d(rose, 145, 236, 26, 3)
    }
    function water(t) {
      for (let j = 0; j < 92; j++) {
        let x = 1211 + ((j * 73) % 411)
        d(j % 4 ? '#41406a' : '#75769a', x + S(j + t) * 5, 310 + ((j * 13) % 38), 4 + S(t * 2 + j) * 3)
      }
      for (let [x, w, start] of [
        [1356, 24, 154],
        [1391, 8, 157],
        [1488, 12, 178],
      ]) {
        for (let i = 0; i < w; i++) {
          d(['#485783', '#6785ad', '#82a7c0', '#649abd'][(i * 7) % 4], x + i, start, 1, 308 - start)
          for (let j = 0; j < 3; j++) {
            let p = (t * (0.65 + 0.07 * S(i)) + j / 3 + i * 3.61) % 1
            d(j % 2 ? '#c4e4d6' : '#92c9d3', x + i, start + p * p * (304 - start), 1, 1 + 7 * p)
          }
        }
        for (let j = 0; j < 48; j++) {
          let p = (j * 2.87 + t * 1.31) % 1
          let a = x + w / 2 + S(j * 47) * (w * 0.65 + p * 12)
          d(j % 2 ? '#94cbcf' : '#e2f1cf', a, 308 - 26 * p * (1 - p), 2, 2)
        }
        for (let j = 0; j < 7; j++)
          d('#799aba', x - 8 + 4 * S(t * 2 + j), 309 + j * 4, w + 13 + S(t + j) * 9)
      }
      for (let i = 0; i < 10; i++) {
        let x = 1220 + i * 39,
          u = (i * 4.122 + t * 0.53) % 1
        if (u < 0.83) d('#abcadd', x, 176 + 132 * (u / 0.83) ** 2, 1, 3)
        else d('#849fbc', x - 50 * (u - 0.83), 308, 100 * (u - 0.83))
      }
      for (let j = 0; j < 18; j++) {
        let x = 1306 + j * 10,
          y = ground(x) - 4,
          h = curveRest(j)
        disk('rgba(94,222,212,' + h * 0.18 + ')', x, y - 6, 9)
        d('#587797', x, y - 5 - h * 6, 1, 8 + 6 * h)
        disk(h > 0.5 ? '#7af0d2' : '#83afbe', x, y - 6 - h * 6, 2 + 2 * h, 1 + h)
        d('#fffdd8', x - 1, y - 7 - 7 * h, 3)
        if (h > 0.9) {
          let a = (t * 0.43 + j * 0.68) % 1
          d('#a9f8db', x + 4 * S(t + j), y - 14 - a * 35, 2, 2)
        }
      }
    }
    function curveRest(j) {
      return ramp(rest, 0.15 + j * 0.055, 1.1 + j * 0.055)
    }
    if (x < 220 && x + W > 50) {
      for (let i = 0; i < 15; i++) {
        let a = (t * 0.19 + i * 0.06667) % 1
        disk(
          'rgba(251,214,188,' + 0.31 * (1 - a) + ')',
          157 + 22 * a + S(13 * a + t) * 4,
          132 - 63 * a,
          2 + 5 * a,
          2 + 3 * a,
        )
      }
      if (interior) room(t)
    }
    if (x + W > 2060) sails(t)
    if (x + W > 2300) flag(t)
    fox(2260, ground(2260), t)
    butterflies(t)
    if (x < 1750 && x + W > 1100) water(t)
    for (const [a, y] of lanterns) if (a > x - 18 && a < x + W + 18) lantern(a, y, t)
    for (const [a, y, h] of grass) {
      if (a < x - 10 || a > x + W + 10) continue
      let u = S(t * 2 + a * 0.07) * 1.5 + dir * clamp(1 - abs(a - player) / 19, 0, 1) * 4
      line('#b26259', a, y, a + u, y - h)
      d(peach, a + u, y - h, 2)
    }
    for (const [a, y, h] of flowers) {
      if (a < x - 10 || a > x + W + 10) continue
      let u = 1.3 * S(t * 1.7 + a * 0.092) + S(t * 3 + a)
      line('#81566b', a, y, a + u, y - h)
      d('#f78678', a + u - 1, y - h - 1, 3, 3)
      d('#ffeea5', a + u, y - h - 1)
    }
    for (let j = 0; j < 40; j++) {
      let a = 592 + j * 12 + S(t * 0.7 + j * 7) * 29,
        b = ((t * 17 + j * 71) % 267) - 28
      if (b > ground(a)) continue
      d(j % 2 ? '#e18b66' : '#ad6670', a, b, 2 + S(t * 3 + j), 1)
      d('#ffce84', a + 1, b + 1)
    }
    for (let j = 0; j < 110; j++) {
      let a = 24 * j + 8 * S(t * 0.85 + j),
        b = ground(a) - 32 - 22 * S(j * 7 + t * 0.5) + 6 * S(t + j)
      let k = S(t * 2 + j * 4)
      if (k < 0.05 || a < x - 5 || a > x + W + 5) continue
      d('#ffbf5933', a - 1, b - 1, 3, 3)
      d(k > 0.78 ? '#fff3a5' : '#f7af61', a, b)
    }
  }
}
