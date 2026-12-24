import { PixelCanvas } from '../../tools/native/canvas.mjs'

// A reference for the six host calls behind the native canvas. Pixels are kept
// premultiplied as in the Rust raster, so the art is drawn exactly as the native
// player draws it: rectangles and images only.
export function host(t) {
  const surfaces = new Map()
  const put = ({ width, pixels }, x, y, color, mode) => {
    const i = 4 * (y * width + x)
    const sa = color[3]
    const da = pixels[i + 3]
    for (let n = 0; n < 4; n++) {
      const s = color[n]
      const d = pixels[i + n]
      pixels[i + n] =
        mode === 1
          ? s
          : mode === 2
            ? Math.min(1, s + d)
            : mode === 3
              ? s * da + d * (1 - sa)
              : mode === 4
                ? d * (1 - sa)
                : mode === 5
                  ? s * da
                  : mode === 6 && n < 3
                    ? s * d + s * (1 - da) + d * (1 - sa)
                    : s + d * (1 - sa)
    }
  }
  const premultiplied = (r, g, b, a) => [r * a, g * a, b * a, a]
  globalThis.__resize = (id, width, height) =>
    surfaces.set(id, { width, height, pixels: new Float64Array(width * height * 4) })
  globalThis.__remove = (id) => surfaces.delete(id)
  globalThis.__fill = (id, x, y, w, h, rgba, mode) => {
    const surface = surfaces.get(id)
    const channel = (shift) => ((rgba >>> shift) & 255) / 255
    const color = premultiplied(channel(24), channel(16), channel(8), channel(0))
    for (let v = Math.max(0, y); v < Math.min(surface.height, y + h); v++)
      for (let u = Math.max(0, x); u < Math.min(surface.width, x + w); u++)
        put(surface, u, v, color, mode)
  }
  globalThis.__blit = (dst, src, sx, sy, sw, sh, dx, dy, dw, dh, alpha, mode, cx, cy, cw, ch) => {
    const target = surfaces.get(dst)
    const source = surfaces.get(src)
    const [left, right] = [Math.min(dx, dx + dw), Math.max(dx, dx + dw)]
    const [top, bottom] = [Math.min(dy, dy + dh), Math.max(dy, dy + dh)]
    for (let v = Math.max(top, cy, 0); v < Math.min(bottom, cy + ch, target.height); v++)
      for (let u = Math.max(left, cx, 0); u < Math.min(right, cx + cw, target.width); u++) {
        const a = sx + Math.floor(((u + 0.5 - dx) / dw) * sw)
        const b = sy + Math.floor(((v + 0.5 - dy) / dh) * sh)
        if (a < 0 || b < 0 || a >= source.width || b >= source.height) continue
        const i = 4 * (b * source.width + a)
        if (!source.pixels[i + 3] && mode !== 1 && mode !== 5) continue
        const color = [0, 1, 2, 3].map((n) => (source.pixels[i + n] * alpha) / 255)
        put(target, u, v, color, mode)
      }
  }
  globalThis.__read = (id, x, y, w, h) => {
    const { width, pixels } = surfaces.get(id)
    const bytes = new Uint8Array(w * h * 4)
    for (let v = 0; v < h; v++)
      for (let u = 0; u < w; u++) {
        const i = 4 * ((y + v) * width + x + u)
        const a = pixels[i + 3]
        for (let n = 0; n < 3; n++)
          bytes[4 * (v * w + u) + n] = Math.round(a ? (pixels[i + n] / a) * 255 : 0)
        bytes[4 * (v * w + u) + 3] = Math.round(a * 255)
      }
    return bytes
  }
  globalThis.__write = (id, x, y, w, h, bytes) => {
    const surface = surfaces.get(id)
    for (let v = 0; v < h; v++)
      for (let u = 0; u < w; u++) {
        const i = 4 * (v * w + u)
        const color = premultiplied(...[...bytes.subarray(i, i + 4)].map((c) => c / 255))
        if (x + u < surface.width && y + v < surface.height) put(surface, x + u, y + v, color, 1)
      }
  }
  const canvases = []
  globalThis.document = {
    createElement() {
      canvases.push(new PixelCanvas())
      return canvases.at(-1)
    },
  }
  t.after(() => {
    for (const node of canvases) node.dispose()
    for (const name of ['resize', 'remove', 'fill', 'blit', 'read', 'write'])
      delete globalThis['__' + name]
    delete globalThis.document
  })
}
