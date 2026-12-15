import { canvas } from '../../../engine/core/pixels.js'
import { clamp } from '../../../engine/core/math.js'
import { warm, cool, moon } from '../../../engine/rendering/batch.js'

const collectors = new WeakMap()
// Collect at the original draw sites, after camera translation. Cached art,
// editor thumbnails and hidden rooms do not register permanent light sources.
export function beginLights(ctx, lights) {
  lights.length = 0
  collectors.set(ctx, lights)
}
export function emit(ctx, x, y, radius, color = warm, power = 1) {
  const lights = collectors.get(ctx)
  if (!lights) return
  const { e, f } = ctx.getTransform()
  x = Math.round(x + e)
  y = Math.round(y + f)
  if (
    x + radius < 0 ||
    x - radius > ctx.canvas.width ||
    y + radius < 0 ||
    y - radius > ctx.canvas.height
  )
    return
  lights.push({ x, y, radius, color, power })
}

export function illuminate(batch, lights, scene) {
  const { t, night, hero } = scene
  let key,
    peak = 0
  for (const lamp of lights) {
    const { x, y, radius, color, power } = lamp
    const phase = lamp.x + scene.ox
    const pulse =
      1 + (color === warm ? 0.06 : 0.035) * Math.sin(t * 4 + phase) + 0.025 * Math.sin(t * 8 + phase)
    const amount = power * pulse * (night ? 1.18 : 1)
    const r = radius * pulse
    batch.glow(x, y, r, r, color, 0.24 * amount)
    batch.glow(x, y, r * 0.44, r * 0.44, color, 0.14 * amount)
    if (!hero) continue
    const dx = hero.x - x,
      dy = hero.y - 19 - y
    const energy = (1 - Math.hypot(dx, dy) / (radius * 1.75)) * amount
    if (energy > peak) {
      key = lamp
      peak = energy
    }
  }
  if (hero && scene.underground) {
    batch.glow(hero.x, hero.y - 19, 48, 44, night ? moon : cool, 0.075)
  }
  return { key, peak }
}

export function shadows() {
  const mask = canvas(104, 104),
    ink = mask.getContext('2d')
  let last
  return (ctx, scene, avatar, image, key, peak) => {
    const { hero, night, g } = scene
    const h = g.hero
    if (!hero || h.climbing || h.swimming) return
    const height = h.ground ? 0 : h.lastFloor - h.y
    if (height < 0 || height > 64) return
    const { x, y } = hero
    const w = clamp(10 - height * 0.12, 3, 10)
    ctx.save()
    ctx.fillStyle = '#090e24'
    ctx.globalAlpha = 0.6 - height * 0.006
    ctx.fillRect(x - Math.round(w), y + Math.round(height), 2 * Math.round(w), 2)
    if (image && h.ground) {
      if (last !== image) {
        ink.clearRect(0, 0, 104, 104)
        ink.drawImage(avatar, 0, 0)
        ink.globalCompositeOperation = 'source-in'
        ink.fillStyle = '#090d21'
        ink.fillRect(0, 0, 104, 104)
        ink.globalCompositeOperation = 'source-over'
        last = image
      }
      // Project the actual animation frame away from the strongest nearby
      // source. Each row is snapped independently to avoid a filtered shear.
      const sun = scene.room ? -0.43 : g.world.zones[g.region].shadow
      const slope = key ? sun + (clamp((x - key.x) / 42, -1, 1) - sun) * Math.min(peak * 1.6, 1) : sun
      ctx.imageSmoothingEnabled = false
      ctx.globalAlpha = 0.22 + Math.min(0.2, peak * 0.22)
      ctx.translate(x, y + 1)
      ctx.scale(-h.dir, 1)
      for (let row = 0; row < 8; row++) {
        const shift = Math.round(-h.dir * slope * row * 3)
        ctx.drawImage(mask, 0, 83 - row * 10, 104, 10, shift - 15, row, 30, 1)
      }
    }
    ctx.restore()
  }
}
