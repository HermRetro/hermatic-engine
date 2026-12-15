import { clamp, lerp } from '../../engine/core/math.js'
import { left, right, spawnX } from './atlas.js'
export function opening(width) {
  return spawnX - Math.round(Math.min(460, width) * 0.183) - Math.max(0, (width - 460) / 2)
}
export function follow(view, g, dt, width, reduce) {
  const h = g.hero
  const lead = reduce ? 0 : h.vx * 0.15
  const leftView = g.trail || h.climbing ? left : opening(width) + Math.min(0, h.x - spawnX) * 1.45
  const target = clamp(Math.max(leftView, h.x - width / 2 + lead), left, right - width)
  const snap = view.warp !== g.warp || reduce
  const blend = (rate) => (snap ? 1 : 1 - Math.exp(-dt * rate))
  view.x = clamp(lerp(view.x, target, blend(10)), h.x - width + 26, h.x - 26)
  view.y = lerp(view.y, h.lastFloor, blend(h.climbing ? 16 : 11))
  // Keep the landing visible when dropping through a long shaft.
  view.y = Math.max(h.y - 19, view.y)
  view.warp = g.warp
}
