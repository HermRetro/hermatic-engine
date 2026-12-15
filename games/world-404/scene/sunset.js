import { $, motion } from '../shared.js'
import { clamp } from '../../../engine/core/math.js'
import { canvas, pixels } from '../../../engine/core/pixels.js'
let phone, pad
let backdrop = [],
  lastScroll = -1
// Scenery is drawn in whole pixels, independently of the character's frame rate.
let horizon,
  skyFrame = -1
export function meteors(ctx, time, top, band, showerOnly = false) {
  if (motion.matches || band < 11) return
  const dot = pixels(ctx),
    span = phone ? 195 : 512
  function streak(age, seed) {
    if (age < 0 || age > 1.03) return
    const start = pad + span * (0.89 - ((seed * 7) % 11) * 0.038)
    const dx = span * (phone ? 0.31 : 0.235),
      dy = Math.min(band * 0.63, dx * 0.49)
    const y = top + band * (0.08 + (seed % 4) * 0.066)
    for (let i = 0; i < 26; i++) {
      const u = age * 1.27 - i / dx
      if (u < 0 || u > 1) continue
      ctx.globalAlpha = Math.min(1, u * 7, (1 - u) * 6) * (1 - i / 26) ** 1.6
      dot(i < 4 ? '#fffbd9' : '#ffbc89', start - dx * u, y + dy * u)
      if (!i) {
        dot('#fff6c5', start - dx * u - 1, y + dy * u, 3)
        dot('#fff6c5', start - dx * u, y + dy * u - 1, 1, 3)
      }
    }
    ctx.globalAlpha = 1
  }
  const cycle = Math.floor(time / 13.7)
  if (!showerOnly) streak((time % 13.7) - 0.42 - (cycle % 3) * 1.18, cycle)
  const shower = (time % 103) - 74
  if (shower >= 0 && shower < 5.6)
    for (let i = 0; i < 10; i++) streak(shower - i * 0.48 - 0.14 * Math.sin(i * 2), i + 2)
}
function flock(ctx, time, base, bats) {
  const dot = pixels(ctx),
    period = bats ? 26.3 : 31.7
  const age = (time + (bats ? 0 : 2.5)) % period
  const count = bats ? 2 : 4,
    wind = bats ? -1 : 1,
    speed = bats ? 39 : 16
  for (let j = 0; j < count; j++) {
    const travel = bats ? (age - 3.2) * speed : (age * speed + (phone ? 51 : 246)) % (period * speed)
    const x = pad + (bats ? (phone ? 195 : 512) + 18 : 0) + wind * (travel - j * 13)
    const fade = bats
      ? clamp((age - 2.8) * 2, 0, 1)
      : Math.min(1, travel / 46, (period * speed - travel) / 58)
    if (x < 0 || x >= ctx.canvas.width) continue
    const y = base + Math.sin(time * (bats ? 3 : 1.1) + j * 0.73) * (bats ? 3 : 2.3) + [0, -5, 5, -10][j]
    const wing = [-1, 0, 1, 0][Math.floor(time * (bats ? 11 : 6) + j * 1.6) % 4]
    ctx.globalAlpha = fade
    const color = bats ? '#080e22' : '#523957'
    dot(color, x - 1, y, 3, bats ? 2 : 1)
    for (const side of [-1, 1]) {
      dot(color, x + 2 * side, y + wing)
      dot(color, x + 3 * side, y + wing * 2)
      if (bats) {
        dot(color, x + side, y - 1)
        dot(color, x + side * 2, y + wing + 1)
        dot(color, x + 4 * side, y + wing * 2)
      }
    }
    ctx.globalAlpha = 1
  }
}
// Mirrored repeats keep both ridge profiles continuous in either direction.
function ridgeStrip(ctx, layer, offset) {
  const width = layer.width
  const index = Math.floor(offset / width)
  for (let i = index; i <= index + 1; i++) {
    ctx.save()
    ctx.translate(i * width - offset, 0)
    if (i % 2) {
      ctx.translate(width, 0)
      ctx.scale(-1, 1)
    }
    ctx.drawImage(layer, 0, 0)
    ctx.restore()
  }
}
export function shiftSky(y, tm, travel = 0, sky = null) {
  if (!backdrop.length || y >= horizon.H * (phone ? 2 : 2.5)) return
  const step = Math.round(y / (phone ? 2 : 2.5)),
    frame = motion.matches ? 0 : Math.floor(tm * 18)
  if (!horizon.openWater && step === lastScroll && skyFrame === frame) return
  const { W, H, sx, sy, sz, y0, gy, cliff } = horizon
  const ctx = $('#F canvas').getContext('2d'),
    dot = pixels(ctx),
    time = frame / 18
  const skyY = Math.round(step * 0.2)
  if (sky) sky.paint(ctx, horizon, time)
  else {
    ctx.drawImage(backdrop[0], 0, skyY)
    for (let i = 0; i < (phone ? 12 : 31); i++) {
      const x = pad + ((i * 139 + 41) % (phone ? 195 : 512)),
        y = skyY + 39 + ((i * 17) % Math.round(y0 * 0.55))
      const a = 0.48 + 0.46 * Math.sin(time * (1 + (i % 5) * 0.3) + i * 2.37)
      ctx.globalAlpha = a
      dot('#fff1c8', x, y)
      if (i % 4 === 0 && a > 0.77) {
        dot('#fff1c8', x - 1, y, 3)
        dot('#fff1c8', x, y - 2, 1, 5)
      }
    }
    ctx.globalAlpha = 1
    // Slender cloud banks move independently just above the ridgeline.
    for (let i = 0; i < Math.ceil(W / 68) + 1; i++) {
      const x = ((i * 107 + time * (0.81 + (i % 3) * 0.53) + 23) % (W + 86)) - 69
      const cy = skyY + y0 - 55 - ((i * 17) % 29)
      ctx.globalAlpha = 0.34
      dot('#925573', x, cy, 28 + (i % 4) * 6, 2)
      dot('#925573', x + 10, cy - 2, 13 + (i % 3) * 5, 2)
      dot('#fcaa85', x + 5, cy + 2, 27)
      dot('#ffc58e', x + 38, cy + 2, 7)
    }
    ctx.globalAlpha = 1
    meteors(ctx, time, skyY + (phone ? 34 : 28), phone ? clamp((H - 290) * 0.29, 13, 38) : 50)
    flock(ctx, time, sy + skyY - (phone ? 10 : 14), false)
  }
  if (horizon.openWater) {
    ridgeStrip(ctx, backdrop[1], Math.round(travel * 0.15))
    ridgeStrip(ctx, backdrop[2], Math.round(travel * 0.29))
  } else {
    ctx.drawImage(backdrop[1], 0, Math.round(step * 0.095))
    ctx.drawImage(backdrop[2], 0, Math.round(step * 0.048))
  }
  ctx.drawImage(sky ? horizon.water : backdrop[3], 0, 0)
  if (sky) sky.reflect(ctx, horizon, time)
  else if (!motion.matches) {
    const left = Math.max(4, sx - sz - 4),
      width = Math.min(W - left - 4, sz * 2 + 8)
    for (let i = y0 + 3; i < H; i += 2) {
      const drift = Math.round(2 * Math.sin(time * 1.95 + i * 0.43) + Math.sin(time * 0.86 - i * 0.89))
      ctx.drawImage(backdrop[3], left, i, width, 2, left + drift, i, width, 2)
    }
  }
  if (horizon.openWater) return
  ctx.drawImage(backdrop[4], 0, 0)
  // Move only the upper branches. The trunks stay planted on both banks.
  const breeze = Math.sin(time * 1.45) + 0.45 * Math.sin(time * 0.64)
  for (let bank = 0; bank < 2; bank++) {
    const x = bank ? cliff : 0,
      w = bank ? W - cliff : cliff,
      foot = bank ? H + 9 : gy
    for (let i = Math.max(0, foot - 148); i < H; i += 8) {
      const strength = clamp((foot - i - 22) / 90, 0, 1)
      const dx = Math.round(strength * (bank ? breeze : Math.sin(time * 1.23 + 0.7) + 0.55 * breeze))
      ctx.drawImage(backdrop[5], x, i, w, 8, x + dx, i, w, 8)
    }
  }
  lastScroll = step
  skyFrame = frame
}

export function sunset(layout, variant = 0) {
  const cv = $('#F canvas')
  phone = layout.phone
  pad = layout.pad
  const rise = layout.rise
  const stage = layout.stage
  let m = cv.closest('.phone'),
    W = (cv.width = stage?.width ?? (m ? 195 : 512) + 2 * pad),
    H = (cv.height = stage?.height ?? (m ? 370 + rise / 2 : 320)),
    y0 = stage ? Math.round(H * 0.7) : m ? H - 76 : 231,
    sx = stage ? Math.round(W / 2 + Math.min(W * (m ? 0.3 : 0.325), 146)) : (m ? 138 : 380) + pad,
    sy = stage ? Math.round(H * (m ? 0.535 : 0.492)) : m ? H - 137 : 139,
    sz = stage ? Math.round(H * (m ? 0.106 : 0.146)) : m ? 39 : 61,
    ct = cv.getContext('2d')
  backdrop = []
  lastScroll = -1
  function saveLayer() {
    let c = canvas(W, H)
    c.getContext('2d').drawImage(cv, 0, 0)
    backdrop.push(c)
    ct.clearRect(0, 0, W, H)
  }
  let sd = 482,
    R = () => (sd = (sd * 16807) % 2147483647) / 2147483647,
    I = (x) => Math.round(x),
    f = (c, x, y, w = 1, h = 1) => {
      ct.fillStyle = c
      ct.fillRect(I(x), I(y), I(w), I(h))
    }
  let pal = [
      ['#101939', '#1c244a', '#292d57', '#433a62', '#684768', '#9c5d72', '#da806d', '#ffae72'],
      ['#101936', '#16204c', '#222c66', '#303d79', '#445988', '#607d99', '#88abbd', '#aed4c4'],
      ['#291e4e', '#402663', '#673273', '#9b4679', '#ce567d', '#e27e88', '#f2a099', '#ffdaab'],
    ][variant],
    sun = variant === 1 ? '#fff9dc' : '#ffdb91',
    glow = variant === 1 ? '#b4cae2' : '#ffb678'
  for (let j = 0; j < 8; j++) {
    let y = I((y0 * j) / 8)
    f(pal[j], 0, y, W, Math.ceil(y0 / 8) + 1)
    if (j)
      for (let k = 0; k < 6; k++)
        for (let x = k % 2; x < W; x += 2) if (k < 3 || x % 4 < 2) f(pal[j - 1], x, y + k)
  }
  for (let j = 0; j < W * 0.43; j++) {
    let x = R() * W,
      y = R() * y0 * 0.78,
      a = R()
    if (y < 32 && (x < pad + 99 || x > W - pad - 143)) continue
    f(a > 0.67 ? '#ffe1b4' : '#837fa4', x, y)
    if (a > 0.951) {
      f('#f6e4d4', x - 1, y, 3)
      f('#fff7c6', x, y - 2, 1, 5)
    }
  }
  for (let j = -sz; j <= sz; j++) {
    let w = I(Math.sqrt(sz * sz - j * j))
    f(j > sz * 0.52 ? glow : sun, sx - w, sy + j, w * 2 + 1)
  }
  for (let j = 0; j < 13; j++) {
    let y = sy + sz * 0.05 + sz * 0.08 * j
    let w = I(sz * (1.15 + R() * 0.6))
    let x = sx + Math.cos(j * 2) * sz * 0.39
    f(pal[5], x - w / 2, y, w, j % 3 === 0 ? 2 : 1)
  }
  for (let j = 0; j < 38; j++) {
    let x = R() * W,
      y = y0 - 87 * R() - 12,
      w = R() * 32
    f(pal[y < y0 - 70 ? 4 : 5], x, y, w, 1)
    if (j % 4 === 0) f(pal[4], x + 8, y - 3, w * 0.64)
  }
  function ridge(y, amp, step, c, light, phase) {
    let points = [],
      n = Math.ceil(W / step) + 2
    for (let j = 0; j < n; j++) points.push(y - (0.2 + R() * 0.8) * amp)
    let noise = 0
    for (let x = 0; x < W; x++) {
      let t = x / step,
        i = Math.floor(t),
        s = t - i
      noise = noise * 0.93 + (R() - 0.5) * 1.85
      let Y = points[i] * (1 - s) + points[i + 1] * s + noise + phase * Math.sin(x * 0.048)
      f(c, x, Y, 1, y0 - Y + 1)
      if (light && points[i] > points[i + 1] && R() > 0.15) f(light, x, Y, 1, I((1 - s) * 6 + R() * 4))
    }
  }
  saveLayer()
  ridge(y0, 41, 38, variant === 1 ? '#485079' : '#785471', variant === 1 ? '#8490a6' : '#e49379', 3)
  saveLayer()
  ridge(y0 + 7, 38, 48, '#41406a', '#79617e', 5)
  ridge(y0 + 6, 30, 53, '#2a3154', '#43476a', 4)
  function pine(x, y, h, col) {
    let w = h * 0.145
    f(col, x, y - h, 1, h)
    for (let j = 0; j < 5; j++) {
      let a = h * (0.03 + j * 0.155)
      for (let k = 0; k < h * 0.245; k++) {
        let b = I((k / h) * w * (2.4 + j * 0.66) + R())
        f(col, x - b, y - h + a + k, 2 * b + 1)
      }
    }
  }
  for (let j = 0; j < W; j += 2 + R() * 5) {
    let h = (0.5 + Math.sin(j * 0.037) * 0.3 + R() * 0.4) * 12
    pine(j, y0, h, '#222946')
  }
  saveLayer()
  f('#202841', 0, y0, W, H - y0)
  f('#726486', 0, y0, W, 2)
  for (let j = 0; j < W * 1.8; j++) {
    let x = R() * W,
      y = y0 + R() * (H - y0)
    f(j % 3 ? '#313955' : '#535173', x, y, 1 + R() * 11)
  }
  const water = stage ? canvas(W, H) : null
  if (water) water.getContext('2d').drawImage(cv, 0, 0)
  for (let j = 0; j < 165; j++) {
    let k = R(),
      w = 4 + R() * sz * 0.35,
      x = sx + (R() - 0.5) * (sz * 1.46 - k * 18)
    f([glow, sun, pal[5], '#ae7780'][j % 4], x - w / 2, y0 + 3 + k * 90, w, 1 + R())
  }
  saveLayer()
  let cliff = stage ? Math.round(0.22 * W) : (m ? 80 : 259) + pad,
    gy = stage ? H + 10 : H - (m ? 31 : 39)
  for (let x = 0; x < cliff; x++) {
    let u = Math.sin(x * 0.052) * 1.3 + Math.sin(x * 0.21) * 0.9
    if (x > cliff - 68) u = 0
    f('#131a35', x, gy + u, 1, 56)
    f('#656088', x, gy + u, 1, 5 + R() * 3)
    f('#ffba82', x, gy + u, 1, 1 + R())
    if (R() > 0.73) f('#ed9781', x, gy + u - R() * 4, 1, 3)
  }
  for (let j = 0; j < 7; j++) f('#131a35', cliff - 13 - j * 5, gy + 8 + j * 5, 15, 6)
  saveLayer()
  for (let j = 0; j < 32 + pad / 6; j++) {
    let x = R() * (cliff - 48)
    pine(x, gy + 1, Math.min(113, ((cliff - 40 - x) / (m ? 86 : 259)) * (R() * 67 + 45)) + 6, '#111831')
  }
  for (let j = 0; j < 13 + pad / 4; j++) {
    const span = pad + (m ? 20 : 65),
      offset = R() * span
    pine(W - offset, H + 9, 27 + R() * (m ? 43 : 78) + Math.min(span - offset, 85) * 0.36, '#11172e')
  }
  saveLayer()
  horizon = { water, W, H, sx, sy, sz, y0, gy, cliff, openWater: !!stage }
  skyFrame = -1
  return backdrop
}
