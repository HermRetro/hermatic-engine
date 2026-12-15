import { ease } from '../../math.js'
import { floorAt } from '../atlas.js'

// A door relates two coordinate systems. Preserve its screen position as
// camera ownership changes, including when leaving through a different exit.
export function doorway() {
  let previous = null,
    edge = null,
    openness = 0
  return (g, view, baseline, dt, reduce, event) => {
    const entering = !!g.room
    if (reduce || view.warp === -1) {
      edge = null
      openness = entering ? 1 : 0
    } else if (entering !== !!previous) {
      const room = g.room ?? previous
      const outside = entering ? room.outside : g.hero.x
      const gate = room.place.doors.find((p) => p.outside === outside)
      if (gate && (entering || event === 'leave')) {
        const dx = outside - gate.x,
          dy = (gate.altitude ?? floorAt(outside)) - gate.floor.y
        const dir = entering ? -1 : 1
        view.x += dir * dx
        view.y += dir * (dy + baseline)
        view.warp = g.warp
        edge = { gate, room, dx, dy }
      } else edge = null
    }
    previous = g.room
    if (!edge) return null
    openness = entering ? Math.min(1, openness + dt * 3.8) : Math.max(0, openness - dt * 3.8)
    if (entering ? openness === 1 : openness === 0) {
      edge = null
      return null
    }
    return { ...edge, amount: ease(openness) }
  }
}

export function cutaway(ctx, layout, edge, local) {
  const { gate, amount } = edge
  const x = Math.round(gate.x - local.x),
    y = Math.round(gate.floor.y - local.y)
  const half = 20 + Math.round(amount * Math.max(x, layout.W - x))
  const up = 55 + Math.round(amount * Math.max(0, y - 55))
  const down = Math.round(amount * (layout.H - y))
  ctx.save()
  ctx.beginPath()
  ctx.rect(x - half, y - up, half * 2, up + down)
  ctx.clip()
  ctx.clearRect(0, 0, layout.W, layout.H)
  return { x: x - half, y: y - up, w: half * 2, h: up + down }
}
