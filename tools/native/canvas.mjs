import { eachSpan, intersect } from './canvas/clip.mjs'
import { color, Gradient, opacity } from './canvas/paint.mjs'
import { drawText, textWidth } from './canvas/text.mjs'

let nextId = 1
const surfaces = new FinalizationRegistry((id) => __remove(id))
const modes = [
  'source-over',
  'copy',
  'lighter',
  'source-atop',
  'destination-out',
  'source-in',
  'multiply',
]

function dimension(value) {
  const size = Math.trunc(value)
  if (!(size >= 0 && size <= 0xffffffff)) throw new RangeError('Invalid canvas size')
  return size
}

export class PixelCanvas {
  #width = 0
  #height = 0
  #context
  // QuickJS retains unregister tokens strongly. Using the canvas itself
  // would keep every evicted sprite and terrain tile alive.
  #token = {}
  #id = nextId++
  style = {}
  dataset = {}
  hidden = false
  ownerDocument = globalThis.document

  constructor(width = 0, height = 0) {
    if (width || height) this.#resize(dimension(width), dimension(height))
    surfaces.register(this, this.id, this.#token)
  }

  get id() {
    return this.#id
  }
  get width() {
    return this.#width
  }
  set width(value) {
    this.#resize(dimension(value), this.#height)
  }
  get height() {
    return this.#height
  }
  set height(value) {
    this.#resize(this.#width, dimension(value))
  }

  #resize(width, height) {
    if (!this.#token) throw new Error('Canvas has been disposed')
    // The host can reject an allocation. Keep both the old size and state on failure.
    __resize(this.id, width, height)
    this.#width = width
    this.#height = height
    this.#context?.resetState()
  }

  getContext(type) {
    if (type !== '2d' || !this.#token) return null
    return (this.#context ??= new PixelContext(this))
  }

  dispose() {
    if (!this.#token) return
    surfaces.unregister(this.#token)
    __remove(this.id)
    this.#token = null
    this.#width = this.#height = 0
    this.#context?.resetState()
  }
}

// The pixel renderer uses axis-aligned transforms only. Keep translation and
// scale as scalars, and snap the two edges independently to avoid seams.
class PixelContext {
  constructor(canvas) {
    this.canvas = canvas
    this.resetState()
  }

  resetState() {
    this.stack = []
    this.path = []
    this.state = {
      a: 1,
      d: 1,
      e: 0,
      f: 0,
      clip: { left: 0, top: 0, right: this.canvas.width, bottom: this.canvas.height },
      style: '#000000',
      rgba: 0x000000ff,
      alpha: 1,
      mode: 0,
    }
    this.font = '10px sans-serif'
    this.textAlign = 'start'
    this.textBaseline = 'alphabetic'
    this.imageSmoothingEnabled = false
  }

  save() {
    const { state, font, textAlign, textBaseline, imageSmoothingEnabled } = this
    this.stack.push({ state: { ...state }, font, textAlign, textBaseline, imageSmoothingEnabled })
  }
  restore() {
    if (this.stack.length) Object.assign(this, this.stack.pop())
  }

  get globalAlpha() {
    return this.state.alpha
  }
  set globalAlpha(value) {
    if (value >= 0 && value <= 1) this.state.alpha = +value
  }
  get globalCompositeOperation() {
    return modes[this.state.mode]
  }
  set globalCompositeOperation(value) {
    const mode = modes.indexOf(value)
    if (mode >= 0) this.state.mode = mode
  }
  get fillStyle() {
    return this.state.style
  }
  set fillStyle(style) {
    const s = this.state
    if (style === s.style) return
    const rgba = style instanceof Gradient ? style : color(style)
    if (rgba === undefined) return
    s.style = style
    s.rgba = rgba
  }

  getTransform() {
    const { a, d, e, f } = this.state
    return { a, b: 0, c: 0, d, e, f }
  }
  setTransform(a, b, c, d, e, f) {
    if (b || c) throw new RangeError('Native canvas requires axis-aligned transforms')
    Object.assign(this.state, { a, d, e, f })
  }
  resetTransform() {
    this.setTransform(1, 0, 0, 1, 0, 0)
  }
  translate(x, y) {
    const s = this.state
    s.e += x * s.a
    s.f += y * s.d
  }
  scale(x, y) {
    this.state.a *= x
    this.state.d *= y
  }

  beginPath() {
    this.path = []
  }
  rect(x, y, w, h) {
    const { a, d, e, f } = this.state
    const x0 = Math.round(x * a + e)
    const y0 = Math.round(y * d + f)
    const x1 = Math.round((x + w) * a + e)
    const y1 = Math.round((y + h) * d + f)
    this.path.push({
      left: Math.min(x0, x1),
      top: Math.min(y0, y1),
      right: Math.max(x0, x1),
      bottom: Math.max(y0, y1),
    })
  }
  clip() {
    this.state.clip = intersect(this.state.clip, this.path)
  }

  fillRect(x, y, w, h) {
    const s = this.state
    const clip = s.clip
    // The sprite and terrain painters submit whole-pixel runs by the
    // thousands. Skip edge rounding and intersection for runs fully inside.
    if (s.a === 1 && s.d === 1 && w > 0 && h > 0) {
      const left = x + s.e
      const top = y + s.f
      const right = left + w
      const bottom = top + h
      // A tile of a building is painted from the whole of it, so most runs miss the tile.
      if (left >= clip.right || top >= clip.bottom || right <= clip.left || bottom <= clip.top) return
      const aligned =
        (left | 0) === left && (top | 0) === top && (right | 0) === right && (bottom | 0) === bottom
      if (
        aligned &&
        !clip.rows &&
        typeof s.rgba === 'number' &&
        left >= clip.left &&
        top >= clip.top &&
        right <= clip.right &&
        bottom <= clip.bottom
      ) {
        const rgba = opacity(s.rgba, s.alpha)
        if (rgba & 255 || s.mode === 1 || s.mode === 5)
          __fill(this.canvas.id, left, top, w, h, rgba, s.mode)
        return
      }
    }
    this.#paint(x, y, w, h, s.rgba, s.mode)
  }
  clearRect(x, y, w, h) {
    this.#paint(x, y, w, h, 0, 1)
  }

  #paint(x, y, w, h, paint, mode) {
    const s = this.state
    const clip = s.clip
    const x0 = Math.round(x * s.a + s.e)
    const y0 = Math.round(y * s.d + s.f)
    const x1 = Math.round((x + w) * s.a + s.e)
    const y1 = Math.round((y + h) * s.d + s.f)
    const left = Math.max(clip.left, Math.min(x0, x1))
    const top = Math.max(clip.top, Math.min(y0, y1))
    const right = Math.min(clip.right, Math.max(x0, x1))
    const bottom = Math.min(clip.bottom, Math.max(y0, y1))
    if (!(left < right && top < bottom)) return

    const id = this.canvas.id
    if (typeof paint === 'number') {
      const rgba = opacity(paint, s.alpha)
      if (!(rgba & 255) && mode !== 1 && mode !== 5) return
      if (!clip.rows) return __fill(id, left, top, right - left, bottom - top, rgba, mode)
      eachSpan(clip.rows, left, top, right, bottom, (l, t, r, b) =>
        __fill(id, l, t, r - l, b - t, rgba, mode),
      )
    } else if (clip.rows) {
      eachSpan(clip.rows, left, top, right, bottom, (l, t, r, b) => paint.fill(id, s, l, t, r, b))
    } else paint.fill(id, s, left, top, right, bottom)
  }

  drawImage(image, sx, sy, sw, sh, dx, dy, dw, dh) {
    if (arguments.length === 3 || arguments.length === 5) {
      dx = sx
      dy = sy
      dw = sw ?? image.width
      dh = sh ?? image.height
      sx = sy = 0
      sw = image.width
      sh = image.height
    } else if (arguments.length !== 9) throw new TypeError('Invalid drawImage arguments')

    // Negative sizes in the Canvas API extend left/up. Only a negative
    // transform flips the pixels, encoded as signed lengths for the host.
    if (dw < 0) {
      dx += dw
      dw = -dw
    }
    if (dh < 0) {
      dy += dh
      dh = -dh
    }
    const { a, d, e, f, alpha, mode, clip } = this.state
    const x = Math.round(dx * a + e)
    const y = Math.round(dy * d + f)
    const w = Math.round((dx + dw) * a + e) - x
    const h = Math.round((dy + dh) * d + f) - y
    if (!w || !h || !sw || !sh || !image.width || !image.height) return
    const { left, top, right, bottom, rows } = clip
    if (!(left < right && top < bottom)) return
    const blit = (l, t, r, b) =>
      __blit(
        this.canvas.id,
        image.id,
        Math.round(sx),
        Math.round(sy),
        Math.round(sw),
        Math.round(sh),
        x,
        y,
        w,
        h,
        Math.round(alpha * 255),
        mode,
        l,
        t,
        r - l,
        b - t,
      )
    if (rows) eachSpan(rows, left, top, right, bottom, blit)
    else blit(left, top, right, bottom)
  }

  createImageData(width, height) {
    width = dimension(width)
    height = dimension(height)
    return { width, height, data: new Uint8ClampedArray(width * height * 4) }
  }
  getImageData(x, y, width, height) {
    width = dimension(width)
    height = dimension(height)
    const bytes = __read(this.canvas.id, Math.trunc(x), Math.trunc(y), width, height)
    if (bytes.length !== width * height * 4) throw new RangeError('Image data exceeds the surface limit')
    return {
      width,
      height,
      data: new Uint8ClampedArray(bytes.buffer, bytes.byteOffset, bytes.byteLength),
    }
  }
  putImageData({ width, height, data }, x, y) {
    const bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
    __write(this.canvas.id, Math.trunc(x), Math.trunc(y), width, height, bytes)
  }

  createLinearGradient(x0, y0, x1, y1) {
    const dx = x1 - x0
    const dy = y1 - y0
    const length2 = dx * dx + dy * dy
    return new Gradient((x, y) => ((x - x0) * dx + (y - y0) * dy) / length2, dx === 0)
  }
  createRadialGradient(x0, y0, r0, x1, y1, r1) {
    if (x0 !== x1 || y0 !== y1 || r0 < 0 || r1 < 0)
      throw new RangeError('Native canvas requires concentric circles with nonnegative radii')
    return new Gradient((x, y) => (Math.hypot(x - x0, y - y0) - r0) / (r1 - r0))
  }
  measureText(text) {
    return { width: textWidth(text, this.font) }
  }
  fillText(text, x, y, maxWidth) {
    drawText(this, text, x, y, maxWidth)
  }
}
