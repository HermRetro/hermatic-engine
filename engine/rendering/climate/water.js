import { clamp } from '../../core/math.js'

// Browser self-draws can snapshot the entire canvas for every strip. Reuse
// the storage, but refresh the pixels above each pool, including transparency.
const bands = new WeakMap()

function snapshot(source, level, height) {
  const width = source.width
  let band = bands.get(source)
  if (!band || band.canvas.width !== width || band.canvas.height < height) {
    band = new OffscreenCanvas(width, height).getContext('2d')
    if (!band) return null
    band.globalCompositeOperation = 'copy'
    bands.set(source, band)
  }
  band.drawImage(source, 0, level - height, width, height, 0, 0, width, height)
  return band.canvas
}

// Keep waves moving across the interior. At either edge, use the unshifted
// columns that would otherwise be left uncovered by the shifted strip.
function strip(ctx, source, y, wave, a, b, row, rows) {
  const start = clamp(-wave, a, b)
  const end = clamp(source.width - wave, a, b)
  if (start > a) ctx.drawImage(source, a, y, start - a, 1, a, row, start - a, rows)
  if (end > start) ctx.drawImage(source, start + wave, y, end - start, 1, start, row, end - start, rows)
  if (end < b) ctx.drawImage(source, end, y, b - end, 1, end, row, b - end, rows)
}

// A ring is three horizontal strokes. Requests share the exact same visible
// spans as the reflection so a ripple never crosses a post or a bank.
function ripple(ctx, x, y, age, radius, left, right, row, color) {
  const d = Math.abs(row - y)
  if (age < 0 || age >= 1 || d > 1) return
  const r = Math.round(age * radius)
  const extent = d ? Math.floor(r * 0.6) : r
  const a = Math.max(left, x - extent)
  const b = Math.min(right, x + extent + 1)
  if (a >= b) return
  ctx.fillStyle = color
  ctx.globalAlpha = (1 - age) * (d ? 0.3 : 0.7)
  if (d) ctx.fillRect(a, row, b - a, 1)
  else {
    if (a === x - extent) ctx.fillRect(a, row, 1, 1)
    if (extent && b === x + extent + 1) ctx.fillRect(b - 1, row, 1, 1)
  }
}

function rings(ctx, view, pool, left, right, row, level, depth) {
  const color = pool.glintColor ?? '#b9eaff'
  if (pool.ripples) {
    for (const drop of pool.ripples) {
      const age = (view.time - drop.start) / (drop.duration ?? 0.9)
      ripple(
        ctx,
        Math.round(drop.x) - view.x,
        Math.round(drop.y) - view.y,
        age,
        drop.radius ?? 12,
        left,
        right,
        row,
        color,
      )
    }
  }
  if (view.rain && !view.low) {
    // One moving glint per wet 55-pixel section, anchored in world space.
    for (let i = Math.floor((left + view.x - 8) / 55); i <= Math.floor((right + view.x + 8) / 55); i++) {
      const phase = view.time * 1.6 + i * 0.618
      const hash = Math.imul(Math.floor(phase) + i * 27 + view.seed, 0x9e3779b1) >>> 0
      if (hash / 4294967296 >= view.rain) continue
      const x = i * 55 + (hash % 55) - view.x
      const y = level + ((hash >>> 16) % depth)
      ripple(ctx, x, y, phase - Math.floor(phase), 7, left, right, row, color)
    }
  }
}

export function reflect(ctx, view, pool) {
  const left = Math.max(0, Math.round(pool.left) - view.x)
  const right = Math.min(view.width, Math.round(pool.right) - view.x)
  const level = Math.round(pool.y) - view.y
  const depth = Math.round(pool.depth)
  const end = Math.min(view.height, level + depth)
  if (!(left < right && level < end && end > 0)) return
  let source = pool.source ?? ctx.canvas
  const frozen = pool.frozen ?? view.ice >= 0.65
  const opacity = clamp(pool.opacity ?? 0.54, 0, 1)
  const scale = clamp(pool.scale ?? 0.65, 0.05, 4)
  const amplitude = frozen || view.still ? 0 : (pool.amplitude ?? 2 + Math.abs(view.wind))
  const active = !frozen && !view.still && (pool.ripples?.length || (view.rain && !view.low))
  const step = pool.mask || active ? 1 : view.low ? 4 : 2
  const full = [pool.left, pool.right]
  let sourceLevel = level
  // The native pixel canvas already snapshots only the sampled rectangle.
  if (
    source === ctx.canvas &&
    opacity &&
    level > 0 &&
    typeof OffscreenCanvasRenderingContext2D !== 'undefined'
  ) {
    const height = Math.min(level, 1 + Math.floor((end - level - 1) / scale))
    const band = snapshot(source, level, height)
    if (band) {
      source = band
      sourceLevel = height
    }
  }
  for (let top = level > 0 ? level : level % step; top < end; top += step) {
    const row = Math.max(0, top)
    const spans = pool.mask ? pool.mask(row + view.y) : full
    if (!spans) continue
    const distance = top - level
    const y = sourceLevel - 1 - Math.floor(distance / scale)
    const phase = view.time * 2.5 + distance * 0.65
    const wave = Math.round(amplitude * Math.sin(phase))
    const rows = Math.min(top + step, end) - row
    for (let i = 0; i + 1 < spans.length; i += 2) {
      const a = Math.max(left, Math.round(spans[i]) - view.x)
      const b = Math.min(right, Math.round(spans[i + 1]) - view.x)
      if (!(a < b)) continue
      if (y >= 0 && y < source.height && opacity && a < source.width) {
        ctx.globalAlpha = opacity * (1 - distance / depth)
        strip(ctx, source, y, wave, a, Math.min(b, source.width), row, rows)
      }
      if (frozen || pool.tint) {
        ctx.fillStyle = frozen ? (pool.iceColor ?? '#98d7f5') : pool.tint
        ctx.globalAlpha = frozen ? 0.57 : clamp(pool.tintOpacity ?? 0.28, 0, 1)
        ctx.fillRect(a, row, b - a, rows)
      }
      if (active) rings(ctx, view, pool, a, b, row, level, depth)
    }
  }
}
