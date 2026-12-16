import type { Action } from '../simulation/index.ts'
import type { Canvas } from './cache.ts'
import { buffer } from './cache.ts'
import type { Pixels } from './pixels.ts'

export type TransitionStyle = 'door' | 'cave' | 'waterfall' | 'mist'
export interface Transition {
  style: TransitionStyle
  /** Total duration in simulation ticks, including both sides. */
  ticks?: number
  color?: string
}
export interface TransitionFrame {
  action: Readonly<Action>
  progress: number
  /** Strength of the occlusion. Both scenes meet under full cover. */
  cover: number
  departing: boolean
  pixels: Pixels
  x: number
  y: number
}

export type Passage = Transition & {
  paint?: (frame: TransitionFrame) => void
}

function veil(style: TransitionStyle, color: string, f: TransitionFrame) {
  const { pixels: p, x, y, cover } = f
  const { width, height } = p.ctx.canvas
  if (style === 'mist') {
    p.ctx.globalAlpha = cover
    p.rect(color, 0, 0, width, height)
  } else if (style === 'waterfall') {
    const distance = (height + 20) * cover
    for (let u = 0; u < width; u += 6) {
      const h = Math.max(0, distance - ((u * 7) % 19))
      p.rect(color, u, f.departing ? 0 : height - h, 6, h)
    }
  } else {
    const rx = Math.max(x, width - x) * (1 - cover)
    const ry = Math.max(y, height - y) * (1 - cover)
    if (style === 'door') {
      p.rect(color, 0, 0, x - rx, height)
      p.rect(color, x + rx, 0, width, height)
      return
    }
    for (let v = 0; v < height; v += 4) {
      const r = Math.max(0, rx - Math.abs(v - y) * cover * 0.7)
      if (!r || Math.abs(v - y) >= ry) p.rect(color, 0, v, width, 4)
      else {
        p.rect(color, 0, v, x - r, 4)
        p.rect(color, x + r, v, width, 4)
      }
    }
  }
}

/** Capture only when a link fires. Scene simulation, saves and input never depend on frame rate. */
export function passageLayer(canvas: Canvas) {
  let snapshot: ReturnType<typeof buffer> = null
  let active: {
    start: number
    arrivalTick?: number
    duration: number
    action: Action
    effect: Passage
    x: number
    y: number
  } | null = null
  function clear() {
    active = null
    snapshot = null
  }
  function start(action: Action, effect: Passage, tick: number, x: number, y: number) {
    clear()
    if (!action.to || action.locked || !canvas.width || !canvas.height) return
    const duration = effect.ticks ?? 60
    if (!Number.isSafeInteger(duration) || duration < 2) return
    snapshot = buffer(canvas, canvas.width, canvas.height)
    if (!snapshot) return
    snapshot.drawImage(canvas, 0, 0)
    active = { start: tick, duration, action: { ...action }, effect, x, y }
  }
  function draw(pixels: Pixels, tick: number, x: number, y: number) {
    if (!active || !snapshot) return
    const old = snapshot.canvas
    const progress = (tick - active.start) / active.duration
    if (progress < 0 || progress >= 1 || old.width !== canvas.width || old.height !== canvas.height)
      return clear()
    const { effect, action } = active
    const departing = progress < 0.5
    if (departing) {
      pixels.ctx.drawImage(old, 0, 0)
      x = active.x
      y = active.y
    }
    // Odd durations and slow frames can step over the midpoint. The first
    // visible arrival tick still has full cover, including repeated paints.
    if (!departing) active.arrivalTick ??= tick
    const u = active.arrivalTick === tick ? 1 : Math.min(1, (departing ? progress : 1 - progress) / 0.45)
    const cover = u * u * (3 - 2 * u)
    const frame = { action, progress, cover, departing, pixels, x, y }
    if (effect.paint) effect.paint(frame)
    else
      veil(effect.style, effect.color ?? (effect.style === 'waterfall' ? '#315873' : '#131327'), frame)
  }
  function departing(tick: number) {
    return (
      active &&
      snapshot &&
      snapshot.canvas.width === canvas.width &&
      snapshot.canvas.height === canvas.height &&
      tick >= active.start &&
      tick < active.start + active.duration / 2
    )
  }
  return { start, draw, clear, departing }
}
