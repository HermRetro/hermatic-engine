import { clamp } from '../core/math.js'
import { beam } from './climate/light.js'
import { reflect } from './climate/water.js'
import { deposit, weather } from './climate/weather.js'

const unit = (n) => clamp(Number(n) || 0, 0, 1)

// SDK seasonal forecasts distinguish falling snow from accumulated snow.
// Older local forecasts use snow for falling flakes and cover for the ground.
function forecast(c) {
  return {
    night: unit(c.darkness ?? c.night),
    wind: clamp(Number(c.wind) || 0, -1, 1),
    rain: unit(c.rainIntensity ?? c.rain),
    flakes: unit(c.snowIntensity ?? (c.cover != null ? c.snow : 0)),
    cover: unit(c.cover ?? c.snow),
    wet: unit(c.wetness ?? c.wet),
    ice: unit(c.ice),
  }
}

/**
 * Paint only the requested climate layers. Geometry is in world pixels,
 * time in seconds. The context is in canvas coordinates. No simulation
 * state, timers, caches or random streams are advanced by rendering.
 */
export function paintClimate(ctx, frame, layers) {
  const { width, height } = ctx.canvas
  if (!width || !height) return
  const view = {
    width,
    height,
    x: Math.round(frame.camera?.x ?? 0),
    y: Math.round(frame.camera?.y ?? 0),
    time: frame.reducedMotion ? 0 : (frame.time ?? 0),
    seed: frame.seed ?? 0,
    low: frame.quality === 'low',
    still: !!frame.reducedMotion,
    ...forecast(frame.climate ?? {}),
  }
  if (!(Math.abs(view.x) <= 2e9 && Math.abs(view.y) <= 2e9 && Number.isFinite(view.time)))
    throw new RangeError('Climate needs a finite time and camera within two billion pixels')
  const { shade, rays, lamps, blockers, pools, ledges } = layers
  ctx.save()
  try {
    ctx.imageSmoothingEnabled = false
    ctx.globalCompositeOperation = 'source-over'
    if (shade && view.night) {
      ctx.fillStyle = shade.color ?? '#101935'
      ctx.globalAlpha = unit(shade.opacity ?? 0.42) * view.night
      ctx.fillRect(0, 0, width, height)
    }
    if (rays) for (const ray of rays) beam(ctx, view, ray, blockers, false)
    if (lamps) for (const lamp of lamps) beam(ctx, view, lamp, blockers, true)
    if (pools) for (const pool of pools) reflect(ctx, view, pool)
    if (ledges && (view.cover || view.wet)) for (const edge of ledges) deposit(ctx, view, edge)
    if (layers.weather) weather(ctx, view, layers.weather)
  } finally {
    ctx.restore()
  }
}
