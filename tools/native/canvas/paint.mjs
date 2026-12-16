// Colors cross the host boundary as straight, unsigned RRGGBBAA.
// The CSS named colors, as name and RRGGBB pairs.
const table =
  'aliceblue f0f8ff antiquewhite faebd7 aqua 00ffff aquamarine 7fffd4 azure f0ffff beige f5f5dc ' +
  'bisque ffe4c4 black 000000 blanchedalmond ffebcd blue 0000ff blueviolet 8a2be2 brown a52a2a ' +
  'burlywood deb887 cadetblue 5f9ea0 chartreuse 7fff00 chocolate d2691e coral ff7f50 cornflowerblue ' +
  '6495ed cornsilk fff8dc crimson dc143c cyan 00ffff darkblue 00008b darkcyan 008b8b darkgoldenrod ' +
  'b8860b darkgray a9a9a9 darkgreen 006400 darkgrey a9a9a9 darkkhaki bdb76b darkmagenta 8b008b ' +
  'darkolivegreen 556b2f darkorange ff8c00 darkorchid 9932cc darkred 8b0000 darksalmon e9967a ' +
  'darkseagreen 8fbc8f darkslateblue 483d8b darkslategray 2f4f4f darkslategrey 2f4f4f darkturquoise ' +
  '00ced1 darkviolet 9400d3 deeppink ff1493 deepskyblue 00bfff dimgray 696969 dimgrey 696969 ' +
  'dodgerblue 1e90ff firebrick b22222 floralwhite fffaf0 forestgreen 228b22 fuchsia ff00ff ' +
  'gainsboro dcdcdc ghostwhite f8f8ff gold ffd700 goldenrod daa520 gray 808080 green 008000 ' +
  'greenyellow adff2f grey 808080 honeydew f0fff0 hotpink ff69b4 indianred cd5c5c indigo 4b0082 ' +
  'ivory fffff0 khaki f0e68c lavender e6e6fa lavenderblush fff0f5 lawngreen 7cfc00 lemonchiffon ' +
  'fffacd lightblue add8e6 lightcoral f08080 lightcyan e0ffff lightgoldenrodyellow fafad2 lightgray ' +
  'd3d3d3 lightgreen 90ee90 lightgrey d3d3d3 lightpink ffb6c1 lightsalmon ffa07a lightseagreen ' +
  '20b2aa lightskyblue 87cefa lightslategray 778899 lightslategrey 778899 lightsteelblue b0c4de ' +
  'lightyellow ffffe0 lime 00ff00 limegreen 32cd32 linen faf0e6 magenta ff00ff maroon 800000 ' +
  'mediumaquamarine 66cdaa mediumblue 0000cd mediumorchid ba55d3 mediumpurple 9370db mediumseagreen ' +
  '3cb371 mediumslateblue 7b68ee mediumspringgreen 00fa9a mediumturquoise 48d1cc mediumvioletred ' +
  'c71585 midnightblue 191970 mintcream f5fffa mistyrose ffe4e1 moccasin ffe4b5 navajowhite ffdead ' +
  'navy 000080 oldlace fdf5e6 olive 808000 olivedrab 6b8e23 orange ffa500 orangered ff4500 orchid ' +
  'da70d6 palegoldenrod eee8aa palegreen 98fb98 paleturquoise afeeee palevioletred db7093 ' +
  'papayawhip ffefd5 peachpuff ffdab9 peru cd853f pink ffc0cb plum dda0dd powderblue b0e0e6 purple ' +
  '800080 rebeccapurple 663399 red ff0000 rosybrown bc8f8f royalblue 4169e1 saddlebrown 8b4513 ' +
  'salmon fa8072 sandybrown f4a460 seagreen 2e8b57 seashell fff5ee sienna a0522d silver c0c0c0 ' +
  'skyblue 87ceeb slateblue 6a5acd slategray 708090 slategrey 708090 snow fffafa springgreen 00ff7f ' +
  'steelblue 4682b4 tan d2b48c teal 008080 thistle d8bfd8 tomato ff6347 turquoise 40e0d0 violet ' +
  'ee82ee wheat f5deb3 white ffffff whitesmoke f5f5f5 yellow ffff00 yellowgreen 9acd32'
export const names = new Map([['transparent', 0]])
for (const [, name, hex] of table.matchAll(/(\w+) (\w+)/g)) names.set(name, parseInt(hex + 'ff', 16))
const colors = new Map()

function byte(n) {
  return Math.round(Math.max(0, Math.min(n, 255)))
}

// A plain number, or a percentage of the given full value.
function amount(text, full) {
  const match = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)(%?)$/.exec(text)
  if (!match) return NaN
  return match[2] ? (match[1] / 100) * full : +match[1]
}

function hue(text) {
  return amount(text.replace(/deg$/, ''), 360)
}

function channel(h, s, l, n) {
  const k = (n + h / 30) % 12
  return (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1))) * 255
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
  const match = /^(rgb|hsl)a?\(([^)]+)\)$/.exec(text)
  if (!match) return names.get(text)
  // Accept both `r, g, b, a` and `r g b / a`.
  const parts = match[2].trim().split(/\s*[,/]\s*|\s+/)
  if (parts.length < 3 || parts.length > 4) return
  const a = parts[3] === undefined ? 1 : amount(parts[3], 1)
  let rgb
  if (match[1] === 'rgb') rgb = parts.slice(0, 3).map((part) => amount(part, 255))
  else {
    const h = ((hue(parts[0]) % 360) + 360) % 360
    const s = Math.max(0, Math.min(amount(parts[1], 100) / 100, 1))
    const l = Math.max(0, Math.min(amount(parts[2], 100) / 100, 1))
    rgb = [0, 8, 4].map((n) => channel(h, s, l, n))
  }
  if (![...rgb, a].every(Number.isFinite)) return
  const [r, g, b] = rgb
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
