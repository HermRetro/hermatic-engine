import { floorAt, regions, regionAt } from '../atlas.js'
import { brush, ink } from '../brush.js'
import { noise } from './air.js'
import { east, west, basin, pool } from '../regions/lantern-hollow.js'

const S = Math.sin
function fern(b, x, y, size, t, blue, bend = 0) {
  for (let i = -3; i <= 3; i++) {
    const dx = i * size * 0.36 + S(t * 1.6 + size) * 1.4 + bend
    const h = size * (1 - Math.abs(i) * 0.16)
    b.line(ink, x, y, x + dx, y - h, 2)
    b.line(blue ? '#337286' : '#3a6262', x, y - 1, x + dx, y - h - 1)
    for (let j = 1; j <= 3; j++) {
      const a = x + (dx * j) / 4,
        v = y - (h * j) / 4
      b.d(blue ? '#30576c' : '#264657', a - 3, v, 7, 2)
      b.d(blue ? '#5fbab5' : '#6b9473', a - 3, v, 2)
    }
  }
}

function tree(b, x, y, h, t, snow, gust) {
  const { d } = b
  const wind = 2.5 * S(h + t * 0.87) + gust * 3
  d('#0d142b', x - 3, y - h, 7, h + 6)
  d('#292340', x + 1, y - h, 2, h + 4)
  for (const sign of [-1, 1]) {
    b.line('#10172d', x, y - 9, x + sign * 12, y - 2, 3)
    b.line('#292340', x, y - 8, x + sign * 11, y - 2)
  }
  for (let j = 0; j < 7; j++) {
    const width = 8 + 3 * j
    const top = y - h + (j * (h - 37)) / 7
    for (let k = 0; k < 24; k++) {
      const w = Math.round(width * (k / 24) ** 1.4 + noise(k + 17 * j) * 2)
      const u = x - w + wind * (1 - j * 0.13)
      d('#10172d', u, top + k, w * 2 + 1, 2)
      if (k % 4 === 0 && k > 3) d(snow ? '#7e99bf' : '#3f5067', u + w * 2 - 2, top + k, 3, 1)
      if (k > 16) d('#16213a', u + 3, top + k, w * 0.7, 1)
    }
  }
}

export function foreground(ctx, scene) {
  const { ox, oy, W, H, t, hero, room } = scene
  if (room) return
  const b = brush(ctx)
  for (let i = Math.floor((ox - 40) / 61); i * 61 < ox + W + 35; i++) {
    const u = i * 61 + Math.round(noise(i * 23) * 28),
      x = u - ox
    const y = floorAt(u) - oy
    const type = regions[regionAt(u)].terrain
    const c = scene.g.world.zones[regionAt(u)]
    let bend = c.wind * 2
    for (const a of scene.g.world.animals[regionAt(u)]) {
      if (a.mode !== 'sleep' && Math.abs(a.x - u) < 16 && Math.abs(a.y - oy - y) < 20) bend += a.dir * 3
    }
    const forest = type === 'forest',
      snow = type === 'snow' && u < 8450
    const near = hero && Math.abs(x - hero.x) < 32 && hero.y <= y + 34 && hero.y > y - 158
    if (y > 0 && y < H + 178) {
      if ((forest || snow) && i % 4 === 0) {
        const alpha = near ? Math.max(0.25, Math.abs(x - hero.x) / 32) : 1
        ctx.globalAlpha = alpha
        tree(b, x, y + 4, 105 + noise(i) * 52, t, snow, c.wind)
        ctx.globalAlpha = 1
      }
      if (forest || type === 'cave' || (u > 416 && u < 808)) {
        fern(
          b,
          x,
          y + 4,
          12 + Math.floor(noise(i + 9) * 12),
          t,
          type === 'cave',
          bend + (near ? (x - hero.x) * 0.25 : 0),
        )
      }
    }
    if (u < west.left || u > east.right) continue
    for (const floor of [east, west, basin]) {
      if (u < floor.left || u > floor.right || (floor === basin && u >= pool.left && u <= pool.right))
        continue
      const v = floor.surface(u) - oy
      if (v < 0 || v > H + 26) continue
      const h = 6 + Math.round(noise(i * 16) * 10)
      if (i % 3 === 0) fern(b, x, v + 4, h + 3, t, true)
      else {
        b.d('#3c6275', x - 1, v - h, 3, h + 5)
        b.disk('#1c4859', x, v - h, h / 2, 4)
        b.disk('#47999b', x, v - h - 1, h / 2, 2)
        b.d('#96efd7', x - 2, v - h - 3, 4)
      }
    }
  }
}
