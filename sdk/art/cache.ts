import { Pixels } from './pixels.ts'

export const TILE = 192
export type Canvas = HTMLCanvasElement | OffscreenCanvas
type PaintStrip = (p: Pixels, left: number, right: number) => void

export function buffer(canvas: Canvas, width: number, height: number) {
  if ('ownerDocument' in canvas && canvas.ownerDocument) {
    const image = canvas.ownerDocument.createElement('canvas')
    image.width = width
    image.height = height
    return image.getContext('2d')
  }
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(width, height).getContext('2d')
  return null
}

/** LRU for moving scenery, plus a separate fixed vocabulary of landmark and light sprites. */
export class ArtCache {
  private strips = new Map<string, Canvas>()
  private sprites = new Map<string, Canvas>()
  private hits = 0
  private misses = 0
  private direction = 0
  private capacity = 0
  private columns = 0

  begin(width: number, height: number, high: boolean, interior: boolean, dx: number) {
    this.columns = Math.ceil(width / TILE) + 1
    const terrainRows = Math.ceil(height / TILE) + 1
    const layers = interior ? terrainRows : high ? 5 : 3
    this.capacity = this.columns * (layers + terrainRows)
    while (this.strips.size > this.capacity) this.strips.delete(this.strips.keys().next().value!)
    this.direction = Math.abs(dx) <= 8 ? Math.sign(dx) : 0
  }

  stats() {
    let bytes = 0
    for (const cache of [this.strips, this.sprites])
      for (const { width, height } of cache.values()) bytes += width * height * 4
    return {
      count: this.strips.size,
      sprites: this.sprites.size,
      bytes,
      hits: this.hits,
      misses: this.misses,
    }
  }

  clearEffects() {
    for (const key of this.strips.keys())
      if (key.startsWith('land') || key.startsWith('cloud/') || key.startsWith('plants/'))
        this.strips.delete(key)
  }

  clear() {
    this.strips.clear()
    this.sprites.clear()
  }

  /** Internal keys come from a finite set of variants, never individual entity IDs. */
  stamp(
    p: Pixels,
    id: string,
    x: number,
    y: number,
    width: number,
    height: number,
    paint: (p: Pixels) => void,
  ) {
    let image = this.sprites.get(id)
    const left = Math.round(x - p.originX)
    const top = Math.round(y - p.originY)
    if (!image) {
      const ctx = buffer(p.ctx.canvas, width, height)
      if (!ctx) {
        paint(new Pixels(p.ctx, -left, -top))
        return
      }
      paint(new Pixels(ctx))
      image = ctx.canvas
      this.sprites.set(id, image)
      this.misses++
    } else this.hits++
    p.ctx.drawImage(image, left, top)
  }

  private raster(p: Pixels, key: string, left: number, height: number, paint: PaintStrip) {
    const ctx = buffer(p.ctx.canvas, TILE, height)
    if (!ctx) return
    paint(new Pixels(ctx, left), left, left + TILE)
    if (this.strips.size >= this.capacity) this.strips.delete(this.strips.keys().next().value!)
    this.strips.set(key, ctx.canvas)
    this.misses++
    return ctx.canvas
  }

  paint(p: Pixels, id: string, x: number, y: number, height: number, paint: PaintStrip) {
    const right = x + p.ctx.canvas.width
    const first = Math.floor(x / TILE) * TILE
    let left = first
    for (; left < right; left += TILE) {
      const key = id + '/' + left
      let strip = this.strips.get(key)
      if (strip) {
        this.hits++
        this.strips.delete(key)
        this.strips.set(key, strip)
      } else {
        strip = this.raster(p, key, left, height, paint)
        if (!strip) {
          paint(new Pixels(p.ctx, x, -y), x, right)
          return
        }
      }
      p.ctx.drawImage(strip, left - x, y)
    }

    // Share one spare column across frames as a seam approaches. Never prewarm on a teleport.
    if (!this.direction || left - first >= this.columns * TILE) return
    const gap = this.direction > 0 ? left - right : x - first
    if (gap > 32) return
    const next = this.direction > 0 ? left : first - TILE
    const key = id + '/' + next
    if (this.strips.has(key)) return
    this.raster(p, key, next, height, paint)
    this.direction = 0
  }
}
