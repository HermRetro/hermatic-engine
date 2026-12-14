import { canvas, pixels } from '../pixels.js'
import { clamp, ease } from '../math.js'
import { sunset } from '../scene/sunset.js'

const r = Math.round,
  S = Math.sin
function pine(dot, x, y, h, color) {
  dot(color, x - 2, y - h, 4, h)
  for (let i = 0; i < 7; i++) {
    const height = h * (0.15 + i * 0.018)
    for (let j = 0; j < height; j++) {
      const half = r((j + 1) * 0.63 + S(j * 2 + i) * 1.6)
      dot(color, x - half, y - h + i * h * 0.102 + j, half * 2 + 1, 1)
    }
  }
}
function arch(dot, x, y, w, h, stone, shade) {
  for (let j = 0; j < h; j += 7) {
    const d = Math.max(0, w * 0.39 - j + 14)
    const pillar = j < 14 ? w / 2 : r(w * 0.075 + ((d * d) / w) * 1.9)
    for (const edge of [x, x + w - pillar]) {
      dot(shade, edge, y + j, pillar, 7)
      dot(stone, edge + 1, y + j + 1, pillar - 2, 5)
      dot('#b37c88', edge + 1, y + j + 1, pillar - 2)
    }
    dot('#33274c', x + 2, y + j, 3, 6)
  }
  dot('#ffbd83', x, y, w, 2)
  for (let j = 0; j < 42; j++) {
    dot('#343051', x + w / 2, y + 13 + j, 1)
    if (j < 24) dot('#be786c', x + 6 + S(j * 0.4) * 2, y + j, 2, 2)
  }
  dot('#3e294b', x + w / 2 - 6, y + 52, 13, 14)
  dot('#f49c64', x + w / 2 - 4, y + 51, 9, 12)
  dot('#ffdf92', x + w / 2 - 6, y + 61, 13, 2)
}
function pattern(h, kind) {
  const layer = canvas(540, h + 100)
  const dot = pixels(layer.getContext('2d'))
  for (let x = 0; x < 540; x++) {
    if (kind === 'cave') {
      const ridge = 65 + 26 * S(x * 0.054) + 13 * S(x * 0.112) + 8 * S(x * 0.445)
      dot('#0a1831', x, 0, 1, ridge + 50)
      dot('#143553', x, ridge + 48, 1, 12 + S(x * 0.3) * 8)
      dot('#102e4b', x, h + 10 + 22 * S(x * 0.052), 1, 130)
    }
    if (kind === 'cloud') {
      const y = h * 0.82 + 24 * S((x * Math.PI) / 54) + 10 * S((x * Math.PI) / 15) + S(x) * 1.3
      dot('#717da6', x, y, 1, 150)
      dot('#a2b3d1', x, y, 1, 4)
      dot('#464971', x, y + 35 + S(x * 0.19) * 4, 1, 140)
    }
  }
  if (kind === 'forest' || kind === 'trees') {
    const far = kind === 'forest'
    for (let i = 0; i < (far ? 21 : 7); i++) {
      const x = (i * 169 + 35) % 540
      const height = h * (far ? 0.48 + 0.17 * S(i * 45) : 0.78 + 0.24 * S(i * 47))
      for (const offset of [-540, 0, 540])
        pine(dot, x + offset, h + 65, height, far ? '#185161' : '#0a263e')
    }
  }
  if (kind === 'ruins') {
    for (let j = 0; j < 6; j++)
      arch(dot, j * 90, h * 0.6 - 36 * S(j * 1.5), 89, 220, '#765272', '#463359')
  }
  if (kind === 'cave') {
    for (let i = 0; i < 36; i++) {
      const x = (i * 83) % 540
      const len = 30 + 21 * S(i * 97)
      const tip = 90 + 26 * S(x * 0.054) + 13 * S(x * 0.112) + (i % 6) * 5
      for (let k = 0; k < len; k++) {
        const w = (len - k) * 0.23
        dot('#1c5365', x - w, tip + k, 2 * w + 1)
        dot('#237680', x, tip + k, w)
      }
    }
  }
  if (kind === 'roots') {
    for (let j = 0; j < 8; j++) {
      for (let i = 0; i < 230; i++) {
        const x = j * 76 + S(i * 0.041 + j) * 18
        dot('#301f39', x, i, 18 - i * 0.07, 3)
        dot('#754053', x + 2, i, 3, 3)
        if (i > 92) dot('#452837', x + (i - 92) * 0.38, i * 0.83, 6, 3)
      }
      dot('#66314a', j * 76 + 12, 218, 12, 17)
      dot('#e97067', j * 76 + 4, 216, 26, 6)
      dot('#ffcc85', j * 76 + 9, 212, 17, 5)
    }
  }
  if (kind === 'wharf') {
    for (let j = 0; j < 6; j++) {
      const x = j * 90,
        y = h * 0.62 + S(j * 61) * 25
      for (const i of [10, 21]) {
        dot('#152039', x + i, y - 38, 10, 260)
        dot('#39304b', x + i, y - 38, 3, 260)
        for (let k = 0; k < 6; k++) dot('#9b6557', x + i - 1, y - 27 + k * 2, 12, 1)
      }
      for (let i = 0; i < 13; i++) dot('#342942', x + i * 7, y + S(i * 0.49) * 6, 6, 8)
      dot('#26334a', x + 22, y - 54, 3, 18)
      dot('#26334a', x + 22, y - 54, 20, 3)
      dot('#090e27', x + 39, y - 54, 1, 20)
      dot('#755266', x + 35, y - 37, 9, 14)
      dot('#ffbe75', x + 36, y - 35, 7, 9)
      dot('#fff3bb', x + 38, y - 33, 3, 7)
    }
  }
  if (kind === 'summits') {
    for (let x = 0; x < 540; x++) {
      const slope = Math.abs(((x + 45) % 90) - 45)
      const y = h * 0.59 + slope * 1.18 + (Math.floor((x + 45) / 90) % 3) * 12 + S(x * 0.54) * 3
      dot('#323e73', x, y, 1, h)
      const snow = Math.max(0, 23 - slope * 0.72 + S(x * 0.51) * 4)
      dot('#969acb', x, y, 1, snow)
      if ((x + 45) % 90 < 45) dot('#e8def2', x, y, 1, snow * 0.64)
    }
  }
  if (kind === 'trees') dot('#0a263e', 0, h + 18, 540, 90)
  return layer
}

function wrap(ctx, layer, x, y = 0) {
  const w = layer.width
  const offset = ((r(x) % w) + w) % w
  for (let i = -offset; i < ctx.canvas.width; i += w) ctx.drawImage(layer, i, y)
}
export function landscape({ W, H, phone }, ctx) {
  const sets = [0, 2, 1].map((v) =>
    sunset({ phone, pad: 0, rise: 0, stage: { width: W, height: H } }, v),
  )
  const extras = new Map()
  const dot = pixels(ctx)
  function overlay(name, alpha, dx, dy) {
    if (alpha <= 0) return
    if (!extras.has(name)) extras.set(name, pattern(H, name))
    ctx.globalAlpha = alpha
    wrap(ctx, extras.get(name), dx, dy - 50)
    ctx.globalAlpha = 1
  }
  return (camera, t, theme, secret, restored) => {
    const { x, y } = camera
    const ramp = (v, a, b) => ease(clamp((v - a) / (b - a), 0, 1))
    const twilight = ramp(x, 1410, 2200),
      moon = ramp(x, 3750, 5250)
    const pineMix = 1 - ramp(x, -790, -195)
    const cave = Math.max(ramp(y, 285, 418), ramp(x, 3750, 4260) * (1 - ramp(x, 5470, 6180)))
    const high = ramp(x, 5800, 6500)
    const peak = ramp(x, 7620, 8400)
    const submerged = cave * ramp(x, -230, 120) * (1 - ramp(x, 2850, 3400))
    const ruins = twilight * (1 - ramp(x, 3310, 4100))
    const vertical = r(clamp((224 - y) * 0.065, -40, 40))
    const palette = theme === null ? [1, twilight, moon] : [Number(theme === 0), 0, Number(theme === 1)]
    for (const [i, layers] of sets.entries()) {
      if (!palette[i]) continue
      ctx.globalAlpha = palette[i]
      ctx.drawImage(layers[0], 0, 0)
      wrap(ctx, layers[1], x * 0.082)
      wrap(ctx, layers[2], x * 0.16)
      ctx.drawImage(layers[3], 0, 0)
      const l = r(W * 0.825 - H * 0.17)
      for (let j = r(H * 0.71); j < H; j += 3) {
        const drift = r(S(t * 2 + j * 0.41) * 2)
        ctx.drawImage(layers[3], l, j, H * 0.34, 3, l + drift, j, H * 0.34, 3)
      }
    }
    ctx.globalAlpha = 1
    for (let i = 0; i < 12; i++) {
      const at = ((((i * 193 + t * (2 + (i % 4)) - x * 0.11) % (W + 94)) + W + 94) % (W + 94)) - 80
      const y0 = H * 0.49 + S(i * 31) * 27
      ctx.globalAlpha = 0.28
      dot('#896988', at, y0, 60, 1)
      dot('#ffdda6', at + 12, y0 + 2, 25, 1)
    }
    ctx.globalAlpha = pineMix * 0.73
    dot('#0f4551', 0, 0, W, H)
    ctx.globalAlpha = 1
    overlay('forest', pineMix, x * 0.26, vertical * 0.5)
    overlay('trees', pineMix, x * 0.48, vertical)
    overlay('ruins', ruins * 0.76, x * 0.36, vertical)
    overlay('summits', peak, x * 0.24, vertical * 0.45)
    overlay('cloud', high, x * 0.33 + t * 3, vertical * 0.3)
    ctx.globalAlpha = cave
    dot('#0c2039', 0, 0, W, H)
    if (cave)
      for (let j = 0; j < 11; j++) {
        const w = W / 8
        const k = (((j * w - x * 0.12) % (W + w)) + W + w) % (W + w)
        for (let i = 0; i < H; i += 4) {
          const offset = S(i * 0.032 + j * 4) * 14 + S(i * 0.4) * 2
          dot('#16334e', k - w + offset, i, w * 0.43, 4)
          dot('#193d56', k - w + offset, i, w * 0.09, 4)
        }
      }
    ctx.globalAlpha = 1
    overlay('cave', cave, x * 0.44, vertical)
    overlay('roots', cave * pineMix, x * 0.31, vertical)
    overlay('wharf', submerged, x * 0.4, vertical)
    if (cave) {
      ctx.globalAlpha = 0.74 * cave
      for (let i = 0; i < 38; i++) {
        const dx = ((((i * 137 - x * 0.38) % W) + W) % W) + 3 * S(t + i)
        const dy = H - ((i * 19 + t * 14) % H)
        dot('#81dcdf', dx, dy, 2, 1)
        if (submerged > 0.4) {
          dot('#5fadce', dx - 1, dy + 1, 1, 2)
          dot('#5fadce', dx + 2, dy + 1, 1, 2)
          dot('#5fadce', dx, dy + 3, 2, 1)
        }
      }
      ctx.globalAlpha = 1
    }
    if (restored && high > 0) {
      for (let i = 0; i < W; i += 3) {
        const top = H * 0.24 + 22 * S(i * 0.021 + t * 0.6) + 10 * S(i * 0.052 + t)
        const length = 26 + 18 * S(i * 0.033 + t * 0.8)
        for (let j = 0; j < 5; j++) {
          ctx.globalAlpha = high * (5 - j) * 0.069
          dot(secret ? '#73ffd8' : '#b794ff', i, top - (length * j) / 5, 3, length / 5 + 1)
        }
      }
      ctx.globalAlpha = 1
    }
    if (high > 0 || secret) {
      ctx.globalAlpha = secret ? 1 : high
      for (let k = 0; k < (secret ? 6 : 2); k++) {
        let last
        for (let i = 0; i < 6; i++) {
          const ax = W * (0.12 + 0.51 * (k % 2)) + i * 15
          const ay = H * 0.17 + S(i * 4 + k * 3) * 13 + Math.floor(k / 2) * 34
          if (last) for (let j = 0; j < 15; j++) dot('#9195c9', ax - j, ay + ((last - ay) * j) / 15)
          dot('#fff6cc', ax - 1, ay, 3)
          dot('#fff6cc', ax, ay - 1, 1, 3)
          last = ay
        }
      }
      ctx.globalAlpha = 1
    }
    if (cave < 0.6 && high < 0.3 && pineMix < 0.5) {
      const cycle = t % 6
      const cx = W * 0.32 + cycle * 33
      const cy = H * 0.7 + 28 - 42 * S(cycle * Math.PI)
      if (cycle < 1) {
        dot('#ffa57e', cx, cy, 6, 3)
        dot('#fed69e', cx + 1, cy + 2, 4, 2)
        dot('#e78c79', cx - 2, cy + S(t * 20), 2, 3)
        dot('#141737', cx + 4, cy)
      }
    }
  }
}
