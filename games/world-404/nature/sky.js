import { canvas, pixels } from '../../../engine/core/pixels.js'
import { clamp, lerp } from '../../../engine/core/math.js'
import { noise } from '../lighting/air.js'

const palettes = [
  [0, '070d25 0c1430 111b3d 18264c 233760 304772 415987 52718e'],
  [5, '151937 212048 342858 503665 714b74 955b79 b87473 d59782'],
  [6.5, '343660 45477a 66578a 93668c c78191 e79a81 f8bd8f ffe29b'],
  [9, '233565 334f86 446d99 5989aa 79a4ba 99bec7 bad4cc e8e7c6'],
  [13, '244276 315987 397099 538eaf 71a9ba 8bc1c7 b6d3ca e2e5bf'],
  [16, '27305a 384273 534f7d 796186 a17285 c68784 efa579 ffd18d'],
  [17.5, '101939 1c244a 292d57 433a62 684768 9c5d72 da806d ffae72'],
  [18.6, '101533 1d2046 302857 523469 774269 a8506a d86e68 f69164'],
  [20, '101936 16204c 222c66 303d79 445988 607d99 88abbd aed4c4'],
  [24, '070d25 0c1430 111b3d 18264c 233760 304772 415987 52718e'],
].map(([hour, s]) => ({
  hour: Number(hour),
  colors: String(s)
    .split(' ')
    .map((hex) => parseInt(hex, 16)),
}))
const S = Math.sin,
  R = Math.round
let sky, key
function bands(ctx, c, W, y0) {
  const next = palettes.findIndex(({ hour: h }) => h > c.hour)
  const { hour: start, colors: a } = palettes[next - 1],
    { hour: end, colors: b } = palettes[next]
  const u = (c.hour - start) / (end - start)
  const colors = a.map((rgb, i) => {
    const channel = (shift) => R(lerp((rgb >> shift) & 255, (b[i] >> shift) & 255, u))
    return 'rgb(' + [channel(16), channel(8), channel(0)] + ')'
  })
  const id = W + ' ' + y0 + ' ' + colors.join()
  if (key !== id) {
    key = id
    if (!sky || sky.width !== W || sky.height !== y0) sky = canvas(W, y0)
    const dot = pixels(sky.getContext('2d'))
    for (let i = 0; i < 8; i++) {
      const y = R((y0 * i) / 8)
      dot(colors[i], 0, y, W, Math.ceil(y0 / 8) + 1)
      if (i)
        for (let j = 0; j < 6; j++)
          for (let x = j % 2; x < W; x += 2) if (j < 3 || x % 4 < 2) dot(colors[i - 1], x, y + j)
    }
  }
  ctx.drawImage(sky, 0, 0)
  return colors
}
function phenomena(ctx, c, t, W, y0, reduced) {
  const { event, power } = c
  const d = pixels(ctx)
  ctx.save()
  if (event === 'rainbow') {
    const colors = ['#f48a75', '#ffbe70', '#fff294', '#85e09d', '#72ceee', '#b198ff']
    ctx.globalAlpha = power * 0.44
    for (let i = 0; i < 6; i++)
      for (let j = 0; j < 450; j++) {
        const r = y0 * 0.67 - i * 3
        d(colors[i], W * 0.6 + Math.cos(j / 143) * r, y0 - 24 - S(j / 143) * r, 3, 3)
      }
  }
  if (event === 'aurora') {
    ctx.globalAlpha = power * 0.32
    for (let x = 0; x < W; x += 2) {
      const y = 56 + 18 * S(x * 0.028 + t * 0.21) + 8 * S(x * 0.069 - t * 0.5)
      const h = 32 + 23 * S(x * 0.018 + t * 0.42)
      d('#5bdcba', x, y, 2, h)
      d('#86ffe2', x, y + h, 2, 3)
      d('#ae91eb', x, y + h + 3, 2, 8)
    }
  }
  if (event === 'meteors' && !reduced)
    for (let j = 0; j < 12; j++) {
      const p = (noise(j * 9) + t * 0.67) % 1
      const x = noise(35 + j) * W - p * 94,
        y = 12 + noise(j + 20) * 53 + p * 72
      for (let k = 0; k < 23; k++) {
        ctx.globalAlpha = power * (1 - k / 23) * S(Math.PI * p)
        d(k ? '#b8badd' : '#fff8d7', x + k, y - k * 0.74, 2, 1)
      }
    }
  if (event === 'migration')
    for (let i = -10; i <= 10; i++) {
      const x = ((t * 21 + W * 0.64) % (W + 220)) - Math.abs(i) * 9
      const y = y0 * 0.4 + i * 4 + 3 * S(t + i)
      ctx.globalAlpha = power
      for (let j = -3; j <= 3; j++) d('#263051', x + j, y + S(t * 6 + i) * Math.abs(j) * 0.65)
    }
  if (c.flash > 0 && !reduced) {
    ctx.globalAlpha = c.flash * 0.58
    let x = W * (0.3 + 0.43 * noise(Math.floor(t / 17)))
    for (let i = 0; i < y0 - 20; i += 2) {
      x += R(6 * noise(i) - 3)
      d('#ffeada', x, i, 4, 2)
      if (i > 60 && i < 110) d('#b9b7fa', x + (i - 60) * 0.55, i, 3, 2)
    }
  }
  ctx.restore()
}

export function skyFor(c, reduced) {
  let body
  return {
    paint(ctx, { W, H, y0, sz }, t) {
      const pal = bands(ctx, c, W, y0),
        d = pixels(ctx)
      const moon = c.hour >= 18.9 || c.hour < 5.15
      const p = moon ? ((c.hour + 5.1) % 24) / 10.25 : (c.hour - 5.15) / 13.75
      const x = R(W / 2 + (p - 0.5) * Math.min(W * 0.8, 366))
      const altitude = Math.max(0, S(p * Math.PI))
      const y = R(y0 + sz + 5 - (y0 + sz - 92) * altitude ** 0.41)
      const r = moon ? R(sz * 0.72) : sz
      const color = moon ? (c.event === 'lunar-eclipse' ? '#ff9a76' : '#fff8da') : '#ffdb91'
      body = { x, y, r, color, moon }
      const stars = Math.max(c.darkness, clamp((c.hour - 15.7) / 1.8, 0, 1))
      ctx.save()
      for (let i = 0; i < W * 0.41; i++) {
        const a = noise(i * 47 + 1) * W,
          b = noise(i + 37) * y0 * 0.78
        if (b < 31) continue
        ctx.globalAlpha = stars * (0.38 + 0.6 * noise(i + 3)) * (0.88 + 0.12 * S(i + t * 2))
        d('#fff1ca', a, b)
        if (i % 16 === 1) {
          d('#ffeec0', a - 1, b, 3)
          d('#fff7dc', a, b - 2, 1, 5)
        }
      }
      ctx.globalAlpha = 1
      for (let i = -r; i <= r; i++) {
        const w = R(Math.sqrt(r * r - i * i))
        d(!moon && i > r * 0.52 ? '#ffb678' : color, x - w, y + i, 2 * w + 1)
      }
      if (c.event.endsWith('eclipse'))
        for (let i = 2 - r; i < r - 1; i++) {
          const w = R(Math.sqrt((r - 1) ** 2 - i * i))
          const dx = R((1 - c.power) * r * 2)
          const a = Math.max(x - r, x + dx - w),
            b = Math.min(x + r, x + dx + w)
          if (a < b) d('#171837', a, y + i, b - a)
        }
      for (let j = 0; j < 13; j++) {
        const w = r * (1.13 + noise(j + 3) * 0.55)
        d(pal[5], x + Math.cos(j * 2) * r * 0.39 - w / 2, y + r * (0.05 + 0.08 * j), w, j % 3 ? 1 : 2)
      }
      ctx.globalAlpha = 0.46
      for (let j = 0; j < W / 12; j++) {
        const u = ((noise(j + 10) * (W + 90) + t * (0.7 + (j % 3))) % (W + 90)) - 45
        const v = y0 - 18 - noise(j + 4) * 75
        d(pal[4], u, v, 14 + noise(j) * 35)
        if (j % 3 === 0) d(pal[6], u + 9, v + 2, 22)
      }
      ctx.restore()
      phenomena(ctx, c, t, W, y0, reduced)
    },
    reflect(ctx, { y0, H }, t) {
      const { x, r, color, moon, y } = body,
        d = pixels(ctx)
      ctx.save()
      ctx.globalAlpha = clamp((y0 + r - y) / r, 0, 1)
      for (let i = 0; i < 166; i++) {
        const p = noise(i + 13),
          a = (noise(i + 57) - 0.5) * (r * 1.53 - p * 18)
        const y = y0 + 3 + p * (H - y0)
        d(
          [color, moon ? '#8ab1cf' : '#ffb981', '#95748a', '#998bb2'][i % 4],
          x + a + 3 * S(y * 0.43 + t * 2),
          y,
          4 + noise(i + 50) * r * 0.35,
          1 + noise(i),
        )
      }
      ctx.restore()
    },
  }
}
