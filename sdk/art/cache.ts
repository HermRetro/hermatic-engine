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

/** One transparent buffer the size of the canvas, emptied on each use. */
export class Overlay {
  private layer: OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D | null = null

  begin(canvas: Canvas) {
    const { width, height } = canvas
    if (this.layer?.canvas.width !== width || this.layer.canvas.height !== height)
      this.layer = buffer(canvas, width, height)
    else this.layer.clearRect(0, 0, width, height)
    return this.layer
  }

  clear() {
    this.layer = null
  }
}

/** Bytes of light and distance tiles kept. A game can ask for any number of them, so old ones make room. */
const tileBytes = 12 * 1024 * 1024
const bytesOf = ({ width, height }: Canvas) => width * height * 4

/** LRU for moving scenery and for light and distance tiles, plus a separate fixed vocabulary of landmark sprites. */
export class ArtCache {
  private strips = new Map<string, Canvas>()
  private sprites = new Map<string, Canvas>()
  private tiles = new Map<string, Canvas>()
  private tiled = 0
  private hits = 0
  private misses = 0
  private direction = 0
  private capacity = 0
  private columns = 0

  /** `rooms` counts the sets of wall tiles in a frame, and `open` says whether it shows any distance. */
  begin(width: number, height: number, high: boolean, rooms: number, open: boolean, dx: number) {
    this.columns = Math.ceil(width / TILE) + 1
    const terrainRows = Math.ceil(height / TILE) + 1
    const layers = rooms * terrainRows + (open ? (high ? 4 : 3) : 0)
    this.capacity = this.columns * (layers + terrainRows)
    while (this.strips.size > this.capacity) this.strips.delete(this.strips.keys().next().value!)
    this.direction = Math.abs(dx) <= 8 ? Math.sign(dx) : 0
  }

  stats() {
    let bytes = this.tiled
    for (const cache of [this.strips, this.sprites])
      for (const image of cache.values()) bytes += bytesOf(image)
    return {
      count: this.strips.size,
      sprites: this.sprites.size + this.tiles.size,
      bytes,
      hits: this.hits,
      misses: this.misses,
    }
  }

  clearEffects() {
    for (const key of this.strips.keys())
      if (key.startsWith('land') || key.startsWith('plants/')) this.strips.delete(key)
  }

  clear() {
    this.strips.clear()
    this.sprites.clear()
    this.tiles.clear()
    this.tiled = 0
  }

  /** A fixed image painted on first use. Internal keys come from a finite set of variants, never individual entity IDs. */
  sprite(p: Pixels, id: string, width: number, height: number, paint: (p: Pixels) => void) {
    const known = this.sprites.get(id)
    if (known) {
      this.hits++
      return known
    }
    const ctx = buffer(p.ctx.canvas, width, height)
    if (!ctx) return null
    paint(new Pixels(ctx))
    this.sprites.set(id, ctx.canvas)
    this.misses++
    return ctx.canvas
  }

  /** A tile painted on first use and dropped once newer tiles need its room. */
  tile(p: Pixels, id: string, width: number, height: number, paint: (tile: Canvas) => void) {
    const known = this.tiles.get(id)
    if (known) {
      this.hits++
      this.tiles.delete(id)
      this.tiles.set(id, known)
      return known
    }
    const tile = buffer(p.ctx.canvas, width, height)?.canvas
    if (!tile) return null
    paint(tile)
    this.misses++
    this.tiles.set(id, tile)
    this.tiled += bytesOf(tile)
    for (const [oldest, image] of this.tiles) {
      if (this.tiled <= tileBytes || image === tile) break
      this.tiles.delete(oldest)
      this.tiled -= bytesOf(image)
    }
    return tile
  }

  stamp(
    p: Pixels,
    id: string,
    x: number,
    y: number,
    width: number,
    height: number,
    paint: (p: Pixels) => void,
  ) {
    const left = Math.round(x - p.originX)
    const top = Math.round(y - p.originY)
    const image = this.sprite(p, id, width, height, paint)
    if (image) p.ctx.drawImage(image, left, top)
    else paint(new Pixels(p.ctx, -left, -top))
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

  /** Draw a row of tiles. `id` names what is on them, or gives each tile a name by its left edge. */
  paint(
    p: Pixels,
    id: string | ((left: number) => string),
    x: number,
    y: number,
    height: number,
    paint: PaintStrip,
  ) {
    const keyOf = (left: number) => (typeof id === 'string' ? id : id(left)) + '/' + left
    const right = x + p.ctx.canvas.width
    const first = Math.floor(x / TILE) * TILE
    let left = first
    for (; left < right; left += TILE) {
      const key = keyOf(left)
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
    const key = keyOf(next)
    if (this.strips.has(key)) return
    this.raster(p, key, next, height, paint)
    this.direction = 0
  }
}
