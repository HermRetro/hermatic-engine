import { pixels } from '../../engine/core/pixels.js'
export const ink = '#11172f',
  plum = '#3a3656',
  violet = '#555073',
  rose = '#bf7161',
  red = '#a45658',
  peach = '#ffcc87',
  cream = '#fff3bb'
const R = Math.round,
  S = Math.sin,
  abs = Math.abs
export function brush(ctx, seed = 12354) {
  const d = pixels(ctx)
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const between = (a, b) => a + rnd() * (b - a)
  function line(c, x, y, X, Y, w = 1) {
    let l = Math.max(abs(x - X), abs(y - Y), 1)
    for (let i = 0; i <= l; i++) d(c, x + ((X - x) * i) / l, y + ((Y - y) * i) / l, w, w)
  }
  function disk(c, x, y, r, h = r) {
    for (let i = -R(h); i <= R(h); i++) {
      let w = R(r * Math.sqrt(Math.max(0, 1 - (i * i) / (h * h))))
      d(c, x - w, y + i, w * 2 + 1)
    }
  }
  function pine(x, y, h, c, high = null) {
    let w = h * 0.145
    d(c, x - 1, y - h, Math.max(1, h / 39), h)
    for (let j = 0; j < 5; j++) {
      let a = h * (0.03 + j * 0.155)
      for (let k = 0; k < h * 0.245; k++) {
        let b = R((k / h) * w * (2.4 + j * 0.66) + rnd())
        d(c, x - b, y - h + a + k, 2 * b + 1)
        if (high && k > 3 && rnd() > 0.32) d(high, x + b - R(rnd() * 3), y - h + a + k, 1 + R(rnd() * 2))
      }
    }
  }
  function rock(x, y, w, h, p = [ink, '#242644', plum, violet]) {
    for (let j = 0; j <= h; j++) {
      let a = R((0.65 + (0.35 * j) / h) * w) - R(Math.max(0, 4 - j) * 0.9)
      d(p[0], x - a, y - h + j, 2 * a + 1)
      if (j < h * 0.8) d(p[1], x - a + 1, y - h + j, 1.6 * a)
      if (j < h * 0.28) d(p[2], x - a + 1, y - h + j, 1.8 * a)
      if (j <= 1) d(p[3], x - a + 1, y - h + j, 1.6 * a)
    }
  }
  function tuft(x, y, n = 7) {
    for (let j = 0; j < n; j++) {
      let a = R(x + between(-5, 5)),
        h = R(between(1, 5))
      d(red, a, y - h, 1, h)
      d(peach, a, y - h)
      if (h > 2) d(peach, a + 1, y - h - 1)
    }
  }
  function hanging(x, y, n) {
    for (let j = 0; j < n; j++) {
      let a = x + R(S(j * 0.37) * 1.2)
      d('#372946', a - 1, y + j, 2, 2)
      d(red, a, y + j)
      if (j % 4 === 1) {
        let b = j % 8 === 1 ? -3 : 1
        d('#29233e', a + b, y + j, 3, 3)
        d('#ed965b', a + (b < 0 ? -2 : 1), y + j, 2, 2)
      }
    }
  }
  function post(x, y, n) {
    d(ink, x - 2, y - n, 6, n + 3)
    d('#694459', x - 1, y - n, 3, n)
    d(rose, x - 1, y - n, 1, n)
    d(peach, x - 2, y - n, 5)
    d('#251d35', x - 2, y - n + 3, 6, 2)
    d('#ee9b68', x - 2, y - n + 5, 6)
  }
  return { ctx, d, rnd, between, line, disk, pine, rock, tuft, hanging, post }
}
