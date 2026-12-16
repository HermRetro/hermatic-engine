import { clamp } from '../../core/math.js'

// Each band spans part of the beam from -1 (left edge) to 1 (right edge).
// The separated shafts of daylight leave gaps for leaves or broken shutters.
const sunlight = [
  [-1, -0.48, 0.5],
  [-0.38, 0.18, 1],
  [0.23, 0.29, 0.54],
  [0.5, 1, 0.3],
]
const lamplight = [
  [-1, 1, 0.45],
  [-0.72, 0.72, 0.32],
  [-0.35, 0.35, 0.23],
]
const lowSunlight = [
  [-1, -0.48, 0.5],
  [-0.38, 0.18, 1],
]
const lowLamplight = [[-1, 1, 0.74]]

// Project a solid rectangle into the horizontal coordinates of the beam.
// Each ray travels in a straight line, so a box's outermost shadows occur
// at its top or bottom edge. Ignore the part of a box below the current row.
function shadows(out, blockers, y, beamX, beamY, radius, slope, flare) {
  out.length = 0
  for (const box of blockers) {
    const near = Math.max(box.top - beamY, 0)
    const far = Math.min(box.bottom - beamY, y + 1)
    if (near >= far || box.right <= box.left) continue
    const top = beamX + slope * near
    const bottom = beamX + slope * far
    const a = radius + near * flare
    const b = radius + far * flare
    const left = Math.min((box.left - top) / a, (box.left - bottom) / b)
    const right = Math.max((box.right - top) / a, (box.right - bottom) / b)
    if (left >= 1 || right <= -1) continue
    // Insertion sort a handful of shadow pairs in one scratch array.
    let i = out.length
    while (i && out[i - 2] > left) {
      out[i] = out[i - 2]
      out[i + 1] = out[i - 1]
      i -= 2
    }
    out[i] = left
    out[i + 1] = right
  }
}

function strip(ctx, width, x, radius, left, right, y, rows) {
  const from = Math.max(0, Math.round(x + left * radius))
  const to = Math.min(width, Math.round(x + right * radius))
  if (to > from) ctx.fillRect(from, y, to - from, rows)
}

export function beam(ctx, view, light, blockers, lamp) {
  const strength = light.always ? 1 : lamp ? view.night : 1 - view.night
  const power = clamp(light.opacity ?? (lamp ? 0.29 : 0.14), 0, 1) * strength
  const height = Math.round(light.height)
  const y = Math.round(light.y) - view.y
  if (!(power > 0 && height > 0 && y < view.height && y + height > 0)) return
  const x = Math.round(light.x) - view.x
  const radius = Math.max(0.5, (light.width ?? (lamp ? 4 : 34)) / 2)
  const spread = Math.max(0, light.spread ?? (lamp ? 32 : 12))
  const drift = (light.drift ?? 0) + (light.sway ?? 0) * Math.sin(view.time * 0.85)
  const left = Math.min(x, x + drift) - radius - spread
  const right = Math.max(x, x + drift) + radius + spread
  if (right <= 0 || left >= view.width) return
  const sun = view.low ? lowSunlight : sunlight
  const flame = view.low ? lowLamplight : lamplight
  const bands = light.bands ?? (lamp ? flame : sun)
  const shade = []
  // Off-camera blockers can still cast a visible shadow. Cull against
  // the beam's world bounds, never the viewport alone.
  const solid = (light.blockers ?? blockers)?.filter(
    (box) =>
      box.left < right + view.x &&
      box.right > left + view.x &&
      box.top < y + view.y + height &&
      box.bottom > y + view.y,
  )
  const step = solid?.length ? 1 : view.low ? 6 : 2
  const end = Math.min(y + height, view.height)
  ctx.fillStyle = light.color ?? (lamp ? '#ffbb70' : '#fff1b6')
  // Keep strip boundaries anchored to the light, including above the viewport.
  for (let top = y > 0 ? y : y % step; top < end; top += step) {
    const row = top - y
    const age = row / height
    const center = x + drift * age
    const size = radius + spread * age
    const startY = Math.max(0, top)
    const rows = Math.min(end, top + step) - startY
    if (solid?.length)
      shadows(shade, solid, row, x + view.x, y + view.y, radius, drift / height, spread / height)
    const opacity = power * (1 - age) ** 1.2
    for (const band of bands) {
      let start = band[0]
      const stop = band[1]
      ctx.globalAlpha = opacity * clamp(band[2] ?? 1, 0, 1)
      for (let i = 0; i < shade.length && shade[i] < stop; i += 2) {
        if (shade[i] > start) strip(ctx, view.width, center, size, start, shade[i], startY, rows)
        start = Math.max(start, shade[i + 1])
        if (start >= stop) break
      }
      if (start < stop) strip(ctx, view.width, center, size, start, stop, startY, rows)
    }
  }
}
