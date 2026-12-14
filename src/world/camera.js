import { clamp, lerp } from '../math.js'
import { left, right } from './atlas.js'

// The first view frames the landmark. After leaving it, keep open space
// ahead of the character and follow the last foothold rather than each hop.
export function follow(view, g, dt, width, reduce) {
  const h = g.hero
  const snap = view.warp !== g.warp || reduce
  const blend = (rate) => (snap ? 1 : 1 - Math.exp(-rate * dt))
  const lead = reduce ? 0 : h.vx * 0.36
  const target = clamp(h.x + lead, left + width / 2 - 22, right - width / 2 + 22)
  if (!view.moved && h.x === 78 && g.warp === 0) {
    view.x = 220
    view.y = 238
    view.warp = g.warp
    return
  }
  // Run into the opening composition before tracking right.
  if (!view.moved && h.x >= 78 && target <= 220 && g.warp === 0) return
  view.moved = true
  view.warp = g.warp
  view.x = lerp(view.x, target, blend(5))
  const edge = width / 2 - 24
  view.x = clamp(view.x, h.x - edge, h.x + edge)
  const floor = h.lastFloor
  const descent = clamp(h.y - floor, 0, 105)
  view.y = lerp(view.y, floor + descent, blend(h.climbing ? 12 : 8))
  view.y = Math.max(view.y, h.y - 44)
}
