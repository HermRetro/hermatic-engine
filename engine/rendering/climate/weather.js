import { clamp } from '../../core/math.js'

function sample(index, seed) {
  let n = Math.imul(index, 0x9e3779b1) ^ seed
  n = Math.imul(n ^ (n >>> 16), 0x7feb352d)
  return ((n ^ (n >>> 15)) >>> 0) / 4294967296
}

function wrap(n, width) {
  return n - Math.floor(n / width) * width
}

function sheltered(shelters, x, y, width, height) {
  if (!shelters) return false
  for (const roof of shelters)
    if (roof.left < x + width && x < roof.right && roof.top < y + height && y < roof.bottom) return true
  return false
}

// Compute each particle directly from time. Bending its path by the current
// wind over the height of the frame avoids a time * wind jump on gusts.
function shower(ctx, v, style, snow) {
  const strength = snow ? v.flakes : v.rain
  if (!strength) return
  const density = clamp(style.density ?? 1, 0, 4)
  const budget = v.low ? 56 : 248
  const area = v.width * v.height * density
  const count = Math.round(Math.min(budget, area / (v.low ? 3000 : 1050)) * strength)
  const seed = v.seed ^ (snow ? 381 : 891)
  const lean = v.wind * (snow ? 0.61 : 0.3)
  const span = v.height + 12
  ctx.fillStyle = snow ? (style.flakeColor ?? '#e4f1ff') : (style.rainColor ?? '#a7c8f1')
  for (let i = 0; i < count; i++) {
    const distance = sample(i, seed + 7)
    const speed = (0.75 + distance * 0.5) * (snow ? 33 : 222)
    const y = Math.floor(wrap(sample(i, seed) * span + v.time * speed - v.y, span)) - 10
    const sway = snow ? 7 * Math.sin(v.time * 1.9 + i * 2) : 0
    const shift = (y - v.height / 2) * lean + sway
    const x = Math.floor(wrap(sample(i, seed + 89) * v.width + shift - v.x, v.width))
    ctx.globalAlpha = (snow ? 0.4 : 0.19) + distance * 0.42
    if (snow) {
      const size = distance > 0.78 && !v.low ? 2 : 1
      if (sheltered(style.shelters, x + v.x, y + v.y, size, size)) continue
      ctx.fillRect(x, y, size, size)
    } else {
      const length = distance > 0.65 ? 4 : 3
      const tilt = v.low ? 0 : Math.round(length * lean)
      if (
        sheltered(
          style.shelters,
          x + v.x + Math.min(tilt, 0),
          y + v.y,
          1 + Math.abs(tilt),
          v.low ? length : 2 * length,
        )
      )
        continue
      ctx.fillRect(x, y, 1, length)
      if (!v.low) ctx.fillRect(x + tilt, y + length, 1, length)
    }
  }
}

export function weather(ctx, view, style) {
  shower(ctx, view, style, false)
  shower(ctx, view, style, true)
}

// Coalesce adjacent columns on flat ledges. Evaluate height callbacks only
// inside the camera, so even an entire region can share a terrain function.
export function deposit(ctx, view, edge) {
  const left = Math.max(0, Math.round(edge.left) - view.x)
  const right = Math.min(view.width, Math.round(edge.right) - view.x)
  if (!(right > left)) return
  const depth = clamp(edge.maxDepth ?? 5, 0, 32)
  const contour = typeof edge.y === 'function'
  const snow = view.cover * depth
  const wet = view.wet * (1 - view.cover)
  const seed = view.seed ^ (edge.seed ?? 0)
  const step = view.low ? 8 : 4
  let x = left
  let nextY = Math.round(contour ? edge.y(x + view.x) : edge.y) - view.y
  while (x < right) {
    const world = x + view.x
    const y = nextY
    const cell = Math.floor(world / step)
    const end = Math.min(right, (cell + 1) * step - view.x)
    let next = end
    if (contour) {
      // Carry the first sample of the next run across height and cell boundaries.
      for (next = x + 1; next < right; next++) {
        nextY = Math.round(edge.y(next + view.x)) - view.y
        if (next === end || nextY !== y) break
      }
    }
    if (y >= 0 && y < view.height + depth) {
      const n = sample(cell, seed)
      const height = Math.round(snow * (0.57 + n * 0.43))
      if (height) {
        ctx.fillStyle = edge.snowColor ?? '#d8edfa'
        ctx.globalAlpha = 0.91
        ctx.fillRect(x, y - height, next - x, height)
        if (height > 1 && !view.low) {
          ctx.fillStyle = edge.shadowColor ?? '#7098ca'
          ctx.globalAlpha = 0.55
          ctx.fillRect(x, y - 1, next - x, 1)
        }
      } else if (wet > 0) {
        ctx.fillStyle = n < 0.25 ? (edge.glintColor ?? '#95d4ed') : (edge.wetColor ?? '#162344')
        ctx.globalAlpha = wet * (0.25 + n * 0.35)
        ctx.fillRect(x, y, next - x, 1)
      }
    }
    x = next
  }
}
