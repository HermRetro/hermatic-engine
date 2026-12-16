// Colors cross the host boundary as straight, unsigned RRGGBBAA.
const names = new Map([
  ['transparent', 0],
  ['black', 0x000000ff],
  ['white', 0xffffffff],
  ['red', 0xff0000ff],
  ['green', 0x008000ff],
  ['blue', 0x0000ffff],
])
const colors = new Map()

function byte(n) {
  return Math.round(Math.max(0, Math.min(n, 255)))
}

function parse(style) {
  const text = style.trim().toLowerCase()
  if (text.startsWith('#')) {
    let hex = text.slice(1)
    if (hex.length === 3 || hex.length === 4) hex = hex.replace(/./g, '$&$&')
    if (hex.length === 6) hex += 'ff'
    if (/^[0-9a-f]{8}$/.test(hex)) return parseInt(hex, 16)
    return
  }
  const match = /^rgba?\(([^)]+)\)$/.exec(text)
  if (!match) return names.get(text)
  const parts = match[1].split(',')
  if (parts.length < 3 || parts.length > 4 || parts.some((s) => !s.trim() || !Number.isFinite(+s)))
    return
  const [r, g, b, a = 1] = parts
  return ((byte(r) << 24) | (byte(g) << 16) | (byte(b) << 8) | byte(a * 255)) >>> 0
}

export function color(style) {
  if (typeof style !== 'string') return
  let value = colors.get(style)
  if (value === undefined) {
    value = parse(style)
    if (value === undefined) return
    // Animated rgba() values must not grow the palette indefinitely.
    if (colors.size >= 4096) colors.clear()
    colors.set(style, value)
  }
  return value
}

export function opacity(rgba, alpha) {
  return alpha === 1 ? rgba : ((rgba & 0xffffff00) | Math.round((rgba & 255) * alpha)) >>> 0
}

function mix(a, b, t) {
  let rgba = 0
  for (let shift = 24; shift >= 0; shift -= 8) {
    const from = (a >>> shift) & 255
    const to = (b >>> shift) & 255
    rgba = (rgba << 8) | Math.round(from + (to - from) * t)
  }
  return rgba >>> 0
}

export class Gradient {
  stops = []

  constructor(position, vertical = false) {
    this.position = position
    this.vertical = vertical
  }

  addColorStop(offset, style) {
    if (!(offset >= 0 && offset <= 1)) throw new RangeError('Invalid gradient offset')
    const rgba = color(style)
    if (rgba === undefined) throw new TypeError('Invalid gradient color')
    this.stops.push({ offset, rgba })
    this.stops.sort((a, b) => a.offset - b.offset)
  }

  sample(t) {
    const stops = this.stops
    if (!stops.length) return 0
    let prev = stops[0]
    if (t < prev.offset) return prev.rgba
    for (let i = 1; i < stops.length; i++) {
      const next = stops[i]
      if (t < next.offset)
        return mix(prev.rgba, next.rgba, (t - prev.offset) / (next.offset - prev.offset))
      prev = next
    }
    return prev.rgba
  }

  // Sample pixel centers in user space. Sky, water and night overlays need
  // only one native call per row. Small, cached light stamps vary on both axes.
  fill(id, state, left, top, right, bottom) {
    const { a, d, e, f, alpha, mode } = state
    const step = this.vertical ? right - left : 1
    for (let y = top; y < bottom; y++) {
      const v = (y + 0.5 - f) / d
      for (let x = left; x < right; x += step) {
        const t = this.position((x + 0.5 - e) / a, v)
        const rgba = opacity(this.sample(t), alpha)
        if (rgba & 255 || mode === 1 || mode === 5) __fill(id, x, y, step, 1, rgba, mode)
      }
    }
  }
}
