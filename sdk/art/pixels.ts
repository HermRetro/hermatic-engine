/** A number brought back into 0 up to a size, from either side. */
export const wrap = (n: number, size: number) => ((n % size) + size) % size

/** Integer-coordinate noise. Samples do not depend on camera or traversal order. */
export function noise(x: number, seed: number) {
  let n = Math.imul(x, 0x1f1f1f1f) ^ seed
  n = Math.imul(n ^ (n >>> 16), 0x7feb352d)
  n = Math.imul(n ^ (n >>> 15), 0x846ca68b)
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296
}

/** Rows of color keys. Missing keys are transparent. */
export type Sprite = readonly string[]

/** Select a frame without an independent animation clock. */
export function frameAt<T>(frames: readonly T[], tick: number, ticksPerFrame: number, loop = true): T {
  if (!frames.length || !Number.isFinite(ticksPerFrame) || ticksPerFrame <= 0)
    throw new RangeError('Provide frames and a positive frame duration')
  const frame = Math.max(0, Math.floor(tick / ticksPerFrame))
  return frames[loop ? frame % frames.length : Math.min(frames.length - 1, frame)]
}

export class Pixels {
  readonly ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D
  readonly originX: number
  readonly originY: number
  constructor(
    ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
    originX = 0,
    originY = 0,
  ) {
    this.ctx = ctx
    this.originX = originX
    this.originY = originY
  }
  rect(color: string, x: number, y: number, width = 1, height = 1) {
    this.ctx.fillStyle = color
    // Canvas implementations can narrow coordinates to float32 before applying transforms.
    this.ctx.fillRect(
      Math.round(x - this.originX),
      Math.round(y - this.originY),
      Math.round(width),
      Math.round(height),
    )
  }
  line(color: string, x: number, y: number, endX: number, endY: number) {
    const dx = endX - x
    const dy = endY - y
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy))))
    for (let i = 0; i <= steps; i++) this.rect(color, x + (dx * i) / steps, y + (dy * i) / steps)
  }
  oval(color: string, x: number, y: number, rx: number, ry = rx) {
    const h = Math.max(1, Math.round(ry))
    for (let i = -h; i <= h; i++) {
      const half = Math.round(rx * Math.sqrt(1 - (i / (h + 0.5)) ** 2))
      this.rect(color, x - half, y + i, half * 2 + 1)
    }
  }
  sprite(rows: Sprite, colors: Record<string, string>, x: number, y: number, flip = false) {
    for (let j = 0; j < rows.length; j++) {
      const row = rows[j]
      for (let i = 0; i < row.length;) {
        const start = i
        const color = colors[row[i++]]
        while (i < row.length && row[i] === row[start]) i++
        if (color) this.rect(color, x + (flip ? row.length - i : start), y + j, i - start)
      }
    }
  }
}

/** Paints the other way round, about the column x. */
export class Mirrored extends Pixels {
  private axis: number

  constructor(p: Pixels, x: number) {
    super(p.ctx, p.originX, p.originY)
    this.axis = Math.round(x)
  }

  override rect(color: string, x: number, y: number, width = 1, height = 1) {
    width = Math.round(width)
    super.rect(color, 2 * this.axis - Math.round(x) - width + 1, y, width, height)
  }
}
