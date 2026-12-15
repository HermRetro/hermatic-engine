import { brush, ink, plum, violet, rose, peach, cream } from '../brush.js'
import { glow, star, lamp, gear } from '../interiors/details.js'
import { marker } from '../interiors/render.js'
import { connection, mechanism } from './play.js'
import {
  vines,
  lift,
  gate,
  crates,
  boards,
  plate,
  basin,
  pool,
  lamp as beacon,
  relic,
  hollow,
} from '../regions/lantern-hollow.js'
import { stone, roof } from './stone.js'

const S = Math.sin,
  R = Math.round
function crate(b, actor, state) {
  const { d, line } = b
  const x = state.x - actor.half,
    y = state.y - actor.height,
    w = actor.half * 2
  d(ink, x, y, w, w)
  d('#6d3746', x + 2, y + 2, w - 4, w - 4)
  for (let i = 3; i < w - 3; i += 6) d('#975049', x + i, y + 2, 5, w - 4)
  for (const side of [2, w - 5]) {
    d(rose, x + side, y + 2, 3, w - 4)
    d(peach, x + 1, y + side, w - 2, 2)
    d(ink, x + 3, y + side, 2, 2)
    d(ink, x + w - 5, y + side, 2, 2)
  }
  line('#462943', x + 4, y + 5, x + w - 7, y + w - 6, 3)
  line(peach, x + 4, y + 4, x + w - 6, y + w - 6, 2)
  line(rose, x + 4, y + w - 6, x + w - 6, y + 4, 2)
}
function works(b, g, t) {
  const { d, line, disk } = b
  const on = g.discoveries.has(beacon.id)
  const open = g.discoveries.has(plate.id)
  const state = g.machines[lift.id]
  for (const x of [lift.left + 9, lift.right - 9]) {
    line(ink, x, 362, x, state.y - 16, 3)
    for (let j = 0; j < state.y - 365; j += 6) d(rose, x, state.y - 18 - j, 2, 4)
    gear(b, x, 365, 17, state.y * 0.055)
  }
  d(ink, lift.left, state.y, 72, 10)
  d(rose, lift.left, state.y, 72, 5)
  d(peach, lift.left, state.y, 72, 2)
  for (let j = 0; j < 5; j++) d(ink, lift.left + j * 15 + 4, state.y + 3, 3, 3)
  for (const y of [468, 697]) {
    for (const x of [lift.left - 15, lift.right + 15]) {
      b.post(x, y, 25)
      disk(ink, x, y - 29, 6)
      disk(state.y === y ? '#84fdda' : peach, x, y - 29, 4)
    }
  }
  for (let i = 0; i < 3; i++) {
    const x = gate.left + 3 + i * 7
    d(ink, x - 1, gate.top, 6, open ? 14 : 108)
    d(rose, x, gate.top, 3, open ? 12 : 105)
    d(peach, x, gate.top, 1, open ? 11 : 105)
  }
  gear(b, -564, 361, 14, open ? 0.45 : 0)
  d(ink, plate.left, 463, 34, 6)
  d(open ? '#8affe2' : peach, plate.left + 1, open ? 466 : 464, 32, 3)
  d(ink, -646, 440, 37, 28)
  d(violet, -644, 443, 33, 9)
  disk('#342c4c', -627, 420, 22)
  disk(on ? '#ffc161' : '#387181', -627, 420, 16)
  star(b, -627, 420, 9)
  if (on) glow(b, -627, 420, 54)
  for (let i = 0; i < 5; i++) {
    const x = -610 + i * 45
    gear(b, x, 615 + (i % 2) * 30, i % 2 ? 20 : 32, on ? t * (i % 2 ? -1.6 : 1) : 0, i % 2 === 0)
  }
  for (let x = -616; x < -372; x += 13) d(on ? peach : violet, x, 577, 11, 3)
  for (let x of [-643, -379]) lamp(b, x, 596, t, 44)
}
function vinesAndFalls(b, g, t, left, right, top, bottom) {
  const { d, line, disk } = b
  const target = connection(g)
  for (const v of vines) {
    const { x, top: a, bottom: z } = v
    if (x < left - 42 || x > right + 42 || a.y > bottom + 42 || z.y < top) continue
    if (v.id === 'hollow:falls') {
      for (let i = -14; i < 15; i++) {
        const h = z.y - a.y
        d(i % 4 ? '#365675' : '#508299', x + i, a.y, 1, h)
        const u = (t * 0.91 + (i + 17) * 0.16) % 1
        d('#95c7cc', x + i, a.y + h * u * u, 1, 1 + 7 * u)
        disk('#89d7dd', x + i, z.y - 3 - 3 * S(t * 5 + i), 2)
      }
    }
    d(ink, x - 12, a.y, 25, 9)
    for (const k of [-7, 7]) {
      line('#162739', x + k - 2, a.y - 4, x + k - 2, z.y - 2, 5)
      line('#589480', x + k, a.y - 4, x + k, z.y - 2, 2)
      for (let j = a.y + 3; j < z.y - 6; j += 9) {
        d('#86cd9b', x - 7, j, 15, 2)
        if (j % 4 < 2) {
          const tug =
            g.hero.climbing && Math.abs(x - g.hero.x) < 10
              ? 5 * Math.max(0, 1 - Math.abs(j - g.hero.y) / 90)
              : 0
          const u =
            x + k * 1.8 + S(t * 2 + j) * (1 + tug) + S(t * 2 + j * 0.03) * g.world.zones[1].wind * 2
          disk('#316465', u, j + 1, 5, 3)
          d('#9edb92', u - 3, j - 1, 4)
        }
      }
    }
    for (const point of [a, z]) {
      if (g.trail !== point.trail || g.hero.climbing) continue
      const near = target?.id === v.id
      if (g.started || near) marker(b, x, point.y - (near ? 62 : 22), t, near)
    }
  }
}
function cistern(b, g, t) {
  const { d, disk, line } = b
  const { top } = pool
  for (let x = pool.left; x <= pool.right; x++) {
    const depth = Math.max(0, basin.surface(x) - top)
    d('#1872a76b', x, top, 1, depth)
    d('#78d6ce', x, top + S(t * 2 + x * 0.1), 1, 2)
  }
  for (let i = 0; i < 83; i++) {
    const x = -155 + ((i * 61) % 294)
    const y = top + 4 + ((i * 17) % 85)
    if (y >= basin.surface(x) - 5) continue
    d(i % 5 ? '#356c8a' : '#5e9caf', x + S(t + i) * 5, y, 3 + S(t * 1.5 + i) * 3)
  }
  for (let i = 0; i < 7; i++) {
    const x = 64 * S(t * 0.43 + i) + i * 9 - 27,
      y = 747 + S(t + i * 7) * 11
    const dir = Math.cos(t * 0.43 + i) > 0 ? 1 : -1
    disk('#81cfbb', x, y, 5, 2)
    line('#5cd6dc', x - 4 * dir, y, x - 7 * dir, y - 3)
    line('#5cd6dc', x - 4 * dir, y, x - 7 * dir, y + 3)
    d(ink, x + 2 * dir, y)
  }
  const taken = g.discoveries.has(relic.id)
  const pearlX = (relic.left + relic.right) / 2
  for (let i = -3; i <= 3; i++) line('#b8769d', pearlX, 803, pearlX + i * 5, 800 - Math.abs(i) * 2, 3)
  if (!taken) {
    glow(b, pearlX, 782, 33, true)
    disk('#50c6da', pearlX, 782, 9)
    disk('#b2fbea', pearlX, 781, 7)
    star(b, pearlX - 2, 779, 3)
  }
  if (g.hero.swimming)
    for (let i = 0; i < 8; i++) {
      const u = (t * 0.93 + i / 8) % 1,
        y = g.hero.y - 15 - 52 * u
      if (y > top) disk('#a3ffef', g.hero.x + S(t * 2 + i) * 8, y, 1 + (i % 2))
    }
}
function barrier(b) {
  const { d, line } = b
  for (let x of [boards.left, boards.right - 7]) {
    d(ink, x - 2, 388, 11, 87)
    d('#bd6952', x, 390, 6, 85)
    d(peach, x, 390, 1, 85)
  }
  for (let i = 0; i < 3; i++) {
    const y = 403 + i * 24
    line(ink, boards.left - 12, y, boards.right + 6, y - 8, 9)
    line(rose, boards.left - 11, y + 1, boards.right + 6, y - 7, 6)
    line(peach, boards.left - 11, y + 1, boards.right + 10, y - 7)
    d(ink, boards.left, y + 1, 2, 2)
  }
}
export function underLake() {
  const drawStone = stone()
  return (ctx, g, t, x, y, W, H) => {
    ctx.save()
    ctx.translate(-x, -y)
    drawStone(ctx, x, y, W, H)
    const b = brush(ctx)
    const visible = (a, z, w, h) => a + w >= x && a <= x + W && z + h >= y && z <= y + H
    const on = g.discoveries.has(beacon.id)
    if (visible(-680, 330, 454, 390)) works(b, g, t)
    if (visible(-230, 652, 458, 158)) cistern(b, g, t)
    for (const a of crates) {
      const state = g.machines[a.id]
      if (visible(state.x - 18, state.y - 36, 36, 36)) crate(b, a, state)
    }
    if (visible(boards.left - 16, 382, 48, 111) && !g.discoveries.has(boards.id)) barrier(b)
    for (let u = -480; u < 1200; u += 126) {
      const v = roof(u) + 36
      if (!visible(u - 42, v - 42, 84, 90)) continue
      if (on || u > 200) lamp(b, u, v, t, 37)
      else b.d(violet, u - 4, v, 9, 11)
      if (on) glow(b, u, v + 6, 42)
    }
    for (let i = 0; i < 94; i++) {
      const u = -649 + ((i * 119) % 1830) + 5 * S(i + t)
      const v = 412 + 37 * S(i * 17 + t * 0.83)
      if (!visible(u, v, 4, 4) || v < roof(u) + 8) continue
      b.d(S(i + t * 2) > 0.25 ? cream : '#7bc8c7', u, v, 2)
    }
    const season = g.world.zones[1]
    if (season.event === 'bloom')
      for (let u = -640; u < 1200; u += 21) {
        if (u < x - 28 || u > x + W + 28) continue
        const v = roof(u) + 10 + S(t + u) * 3
        b.line('#436179', u, roof(u), u, v)
        b.disk('#88ffdc', u, v, 4, 3)
        if (u % 2 === 0) glow(b, u, v, 18, true)
      }
    vinesAndFalls(b, g, t, x, x + W, y, y + H)
    if (g.discoveries.has(relic.id)) {
      for (let x of [-627, -303, ...vines.map((v) => v.x)]) {
        const y = roof(x) + 22
        if (!visible(x - 32, y - 32, 64, 64)) continue
        glow(b, x, y, 26, true)
        b.disk('#65dccf', x, y, 6)
        star(b, x, y, 3)
      }
    }
    if (g.trail === hollow) {
      const p = mechanism(g)
      if (p) marker(b, g.hero.x, g.hero.y - 60, t, true)
      if (!g.discoveries.has(beacon.id) && p?.id !== beacon.id) marker(b, -627, 387, t, false)
      if (!g.discoveries.has(boards.id) && p?.id !== boards.id)
        marker(b, (boards.left + boards.right) / 2, 378, t, false)
    }
    ctx.restore()
  }
}
