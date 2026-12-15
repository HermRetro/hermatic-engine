// Every primitive uses integer game pixels. Keep one interleaved instance buffer
// for lights, reflected scanlines and particles, regardless of the display DPI.
export const stride = 12
export const capacity = 12288
export const warm = 0xff9a51,
  gold = 0xffd986,
  cool = 0x57e6ea,
  moon = 0x93beff
export class Batch {
  data = new Float32Array(capacity * stride)
  count = 0
  mirrored = false
  reset(width, height) {
    this.count = 0
    this.width = width
    this.height = height
    this.mirrored = false
  }
  rect(x, y, w, h, color, opacity = 1, type = 0, u = 0, v = 0) {
    if (
      opacity <= 0 ||
      this.count >= capacity ||
      x + w <= 0 ||
      y + h <= 0 ||
      x >= this.width ||
      y >= this.height
    )
      return
    const a = this.data
    let i = this.count++ * stride
    a[i++] = Math.round(x)
    a[i++] = Math.round(y)
    a[i++] = Math.max(1, Math.round(w))
    a[i++] = Math.max(1, Math.round(h))
    a[i++] = (color >> 16) & 255
    a[i++] = (color >> 8) & 255
    a[i++] = color & 255
    a[i++] = Math.min(opacity, 1)
    a[i++] = type
    a[i++] = u
    a[i++] = v
    a[i] = 0
  }
  glow(x, y, rx, ry, color, opacity) {
    rx = Math.round(rx)
    ry = Math.round(ry)
    this.rect(x - rx, y - ry, rx * 2, ry * 2, color, opacity, 1)
  }
  reflection(x, y, width, height, u, v, opacity) {
    this.mirrored = true
    this.rect(x, y, width, height, 0xffffff, opacity, 2, u, v)
  }
}
