import { brush, ink, peach, violet } from './brush.js'
import { lamp } from './interiors/details.js'
import { design } from './design.js'
import { floorAt, paths } from './atlas.js'
import { floors } from './regions/lantern-hollow.js'
import { indexBySpan } from '../../engine/core/stream.js'

export function drawProp(b, kind, x, y, size, t) {
  const { d, disk, line } = b
  if (kind === 'pine') b.pine(x, y, size, '#26484d', '#75bb97')
  if (kind === 'boulder') b.rock(x, y, size * 0.7, size)
  if (kind === 'flowers') {
    for (let i = -2; i <= 2; i++) {
      const dx = x + i * 5,
        top = y - size * (0.8 + 0.2 * Math.cos(i * 4))
      line('#45897e', dx, y, dx, top)
      d('#76c796', dx - 2, top + 6, 3, 2)
      disk(i % 2 ? '#ff8b7e' : peach, dx, top, 2)
      d('#ffedab', dx, top)
    }
  }
  if (kind === 'crystal')
    for (let i = -1; i <= 1; i++) {
      const h = i ? size * 0.63 : size,
        u = x + i * h * 0.34
      for (let j = 0; j < h; j++) {
        const w = Math.min(j * 0.54, h * 0.17, (h - j) * 0.84)
        d('#315977', u - w, y - h + j, 2 * w + 1)
        d('#49b7c8', u - w * 0.7, y - h + j, w)
        d('#97f5e7', u - w * 0.7, y - h + j)
      }
    }
  if (kind === 'lantern') {
    d(ink, x - 2, y - size, 5, size)
    d(violet, x - 1, y - size, 2, size)
    d(peach, x - 3, y - size, 17, 2)
    lamp(b, x + 9, y - size + 9, t, 9)
  }
  if (kind === 'mushroom') {
    d('#c18a94', x - 2, y - size, 5, size)
    disk('#6d3c63', x, y - size, size * 0.7, size * 0.4)
    disk('#e97172', x, y - size - 2, size * 0.68, size * 0.34)
    d('#ffdb9e', x - 4, y - size - 4, 3, 2)
    d('#ffdb9e', x + 2, y - size - 2, 2, 2)
  }
}

const routes = new Map([...paths].map(([name, route]) => [route[0].key.split(':')[0], name]))
const surfaces = floors.filter((f) => 'surface' in f)
const nearby = indexBySpan(
  design.props.filter((p) => p.kind !== 'stag' && p.kind !== 'bird'),
  (p) => [p.x - 100, p.x + 100],
)
export function decorations(ctx, x, y, W, H, t) {
  const b = brush(ctx)
  for (const p of nearby(x, x + W)) {
    const ground = routes.has(p.path)
      ? floorAt(p.x, routes.get(p.path))
      : surfaces.find((f) => f.id === p.path)?.surface(p.x)
    if (ground == null || ground < y - 30 || ground > y + H + p.size + 30) continue
    drawProp(b, p.kind, p.x - x, Math.round(ground) - y, p.size, t)
  }
}
