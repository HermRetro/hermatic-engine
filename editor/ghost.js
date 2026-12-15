import { critter } from '../games/world-404/nature/fauna.js'
import { habitatSizes } from '../games/world-404/nature/simulation.js'
import { brush } from '../games/world-404/brush.js'
import { drawProp } from '../games/world-404/scenery.js'
import { stag, kingfisher } from '../games/world-404/wildlife.js'
import { heightOn } from '../engine/core/geometry.js'
import { contour } from '../engine/physics/collision.js'
import { animals, closest, sizes } from './model.js'

// Show the same curve or sprite the player will see before committing a drag.
export function ghost(ctx, state, view) {
  const { map, drag, tool, pointer } = state
  if (!pointer) return
  const n = drag?.node,
    dest = drag?.dest
  ctx.save()
  ctx.scale(view.sx, view.sy)
  ctx.translate(-view.x, -view.y)
  if (dest && (n.type === 'point' || n.type === 'bank')) {
    let floor, left, right
    if (n.type === 'point') {
      const route = map.paths.get(n.p.trail)
      const i = route.indexOf(n.p)
      const sample = route.slice(Math.max(0, i - 1), i + 2).map((p) => (p === n.p ? dest : p))
      left = sample[0].x
      right = sample.at(-1).x
      floor = (x) => heightOn(sample, x)
    } else {
      const i = map.bank.findIndex(([x]) => x === n.x)
      const slope = contour([map.bank[i - 1], [n.x, dest.y], map.bank[i + 1]])
      ;({ surface: floor, left, right } = slope)
    }
    ctx.lineWidth = 2 / view.zoom
    ctx.strokeStyle = '#fff7ad'
    ctx.beginPath()
    for (let x = left; x <= right; x += 2) ctx.lineTo(x, floor(x))
    ctx.stroke()
  }
  const kind = n?.type === 'prop' ? n.p.kind : tool
  if (Object.hasOwn(sizes, kind)) {
    const p = dest ?? closest(map, pointer.x, pointer.y, animals.includes(kind))
    if (p.distance <= 150) {
      ctx.globalAlpha = 0.8
      const b = brush(ctx)
      if (kind === 'stag') stag(b, p.x, p.y, 0, -20000)
      else if (kind === 'bird') kingfisher(b, p.x, p.y - (p.x < 400 ? 44 : 0), 0, { x: -20000 })
      else if (Object.hasOwn(habitatSizes, kind)) {
        ctx.translate(p.x, p.y)
        critter(b, kind, 0)
      } else drawProp(b, kind, p.x, p.y, n?.p?.size ?? sizes[kind], 0)
    }
  }
  ctx.restore()
}
