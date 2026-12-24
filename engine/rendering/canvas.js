import { canvas } from '../core/pixels.js'
import { stride } from './batch.js'

// Seven hard stops, sampled with nearest neighbours like the fragment shader.
// Pass a square tile to paint at its own size, so it can be drawn unscaled.
export function bands(color, tile = canvas(128, 128)) {
  const size = tile.width
  const middle = size / 2 - 0.5
  const ctx = tile.getContext('2d')
  const pixels = ctx.createImageData(size, size)
  const { data } = pixels
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = Math.floor((Math.hypot(x - middle, y - middle) * 14) / size)
      if (i >= 7) continue
      const offset = 4 * (y * size + x)
      data[offset] = color >> 16
      data[offset + 1] = (color >> 8) & 255
      data[offset + 2] = color & 255
      data[offset + 3] = 255 * ((7 - i) / 7) ** 2
    }
  }
  ctx.putImageData(pixels, 0, 0)
  return tile
}
export function software(target) {
  const ctx = target.getContext('2d')
  const lights = new Map()
  const colors = new Map()
  return (batch, source, clip) => {
    const a = batch.data
    ctx.save()
    ctx.imageSmoothingEnabled = false
    if (clip) {
      ctx.beginPath()
      ctx.rect(clip.x, clip.y, clip.w, clip.h)
      ctx.clip()
    }
    ctx.clearRect(0, 0, batch.width, batch.height)
    let previous = -1
    for (let i = 0; i < batch.count * stride; i += stride) {
      const x = a[i],
        y = a[i + 1],
        w = a[i + 2],
        h = a[i + 3]
      ctx.globalAlpha = a[i + 7]
      if (a[i + 8] === 2) {
        ctx.drawImage(source, a[i + 9], a[i + 10], w, h, x, y, w, h)
        continue
      }
      const rgb = (a[i + 4] << 16) | (a[i + 5] << 8) | a[i + 6]
      if (!colors.has(rgb)) colors.set(rgb, '#' + rgb.toString(16).padStart(6, '0'))
      if (a[i + 8] === 1) {
        if (!lights.has(rgb)) lights.set(rgb, bands(rgb))
        ctx.drawImage(lights.get(rgb), x, y, w, h)
      } else {
        if (rgb !== previous) ctx.fillStyle = colors.get(rgb)
        previous = rgb
        ctx.fillRect(x, y, w, h)
      }
    }
    ctx.restore()
  }
}
