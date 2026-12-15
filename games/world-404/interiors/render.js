import { sanctuary, sanctuaryLife, hiddenDoors } from '../nature/sanctuary-art.js'
import { clamp, lerp } from '../../../engine/core/math.js'
import { canvas } from '../../../engine/core/pixels.js'
import { brush, ink, violet, peach, cream } from '../brush.js'
import { floorAt } from '../atlas.js'
import { entrance, entrances, fixture, fixtures, open } from './places.js'
import { arch, glow, lamp, staircase, star, tent } from './details.js'
import { buildings, buildingLife } from './buildings.js'
import { forest, forestLife, hollow, fireflies, caverns, lakeLife, shard } from './wilds.js'
import { ruins, ruinsLife } from './ruins.js'
import { observatory, observatoryLife, lens } from './observatory.js'

const touch = matchMedia('(any-pointer: coarse)')
const R = Math.round,
  S = Math.sin
const bonus = [sanctuary, sanctuaryLife]
const artists = {
  cabin: [buildings, buildingLife],
  mill: [buildings, buildingLife],
  pines: [forest, forestLife],
  ruins: [ruins, ruinsLife],
  caverns: [caverns, lakeLife],
  observatory: [observatory, observatoryLife],
}

export function marker(b, x, y, t, active) {
  const { d } = b
  y += R(1.5 * S(t * 3))
  if (!active || touch.matches) {
    for (let i = 0; i < 5; i++) d(ink, x - 6 + i, y + i - 2, 13 - i * 2, 5)
    for (let i = 0; i < 5; i++) d(active ? cream : peach, x - 4 + i, y + i, 9 - i * 2)
    return
  }
  d(ink, x - 9, y - 10, 19, 21)
  d(peach, x - 8, y - 9, 17, 18)
  d(ink, x - 7, y - 8, 15, 16)
  d(cream, x - 4, y - 5, 2, 11)
  for (const j of [-5, 0, 4]) d(cream, x - 3, y + j, 7, 2)
}

export function trailDoors(ctx, g, t, ox, oy, W) {
  hiddenDoors(ctx, g, t, ox, oy, W, marker)
  const nearby = entrance(g)
  for (const gate of entrances) {
    const x = gate.outside - ox
    if (x < -130 || x > W + 130 || !open(g, gate)) continue
    const y = floorAt(gate.outside) - oy
    const b = brush(ctx, gate.outside + 5000)
    const { d, rock, hanging, line } = b
    switch (gate.place.id) {
      case 'pines':
        for (let j = -44; j <= 44; j++) {
          const depth = floorAt(gate.outside + j) - oy - y
          if (depth > 0) d(ink, x + j, y, 1, depth)
        }
        hollow(b, x, y, 149)
        fireflies(b, x, y - 34, t)
        if (g.discoveries.has('beacon')) lamp(b, x + 36, y - 69, t)
        if (gate.outside === -1100) tent(b, x - 98, floorAt(gate.outside - 98) - oy)
        break
      case 'mill':
        if (gate.needs) {
          for (let i = -2; i <= 2; i++) rock(x + i * 14, y + 2, 21, 70 - i * i * 9)
          arch(b, x, y, true)
        } else {
          d(ink, x - 42, y - 47, 14, 47)
          d('#864551', x - 41, y - 44, 10, 44)
          d(ink, x - 35, y - 65, 69, 65)
          d('#824353', x - 32, y - 61, 62, 61)
          for (let i = 0; i < 6; i++) d('#603546', x - 32, y - 60 + i * 10, 62, 2)
          for (let i = 0; i < 11; i++)
            d(i % 3 === 0 ? '#ad5960' : '#592e45', x - 34 - i, y - 76 + i, 60 + i * 2)
          line(peach, x - 44, y - 66, x + 35, y - 66, 2)
          arch(b, x, y)
        }
        break
      case 'ruins':
        for (const dir of [-1, 1]) {
          const a = x + dir * 32
          for (let j = 0; j < 7; j++) rock(a, y - j * 11, 11, 14)
          hanging(a, y - 86, 35)
        }
        arch(b, x, y, true)
        star(b, x, y - 50, 4)
        break
      case 'caverns':
        for (let i = -2; i <= 2; i++) rock(x + i * 15, y, 22, 83 - i * i * 9)
        b.disk(ink, x, y - 34, 23, 32)
        d(ink, x - 22, y - 34, 45, 34)
        for (let j of [-1, 1]) shard(b, x + j * 29, y, 40, Math.abs(g.hero.x - gate.outside) < 67, j * 9)
        glow(b, x, y - 23, 23, true)
        break
      case 'observatory':
        d(ink, x - 33, y - 69, 68, 69)
        d(violet, x - 31, y - 67, 63, 67)
        for (let j of [-67, -61, -8]) d(peach, x - 33, y + j, 67, 2)
        arch(b, x, y, true)
        break
    }
    if (!g.trail && !g.hero.climbing) marker(b, x, y - 76, t, nearby === gate)
  }
}

// Keep only the current cutaway. Furniture and masonry never need repainting per frame.
let interior
function build(place, night) {
  const layer = canvas(1040, 850),
    ctx = layer.getContext('2d')
  ctx.translate(180, 400)
  const b = brush(ctx)
  const artist = place.kind ? bonus : artists[place.id]
  artist[0](b, place, night)
  for (const gate of place.doors) {
    if (place.id !== 'pines') arch(b, gate.x, gate.floor.y, place.id !== 'cabin' && place.id !== 'mill')
  }
  return { layer, place, night, artist }
}
export function followRoom(view, g, dt, layout, reduce) {
  const { W, H } = layout,
    h = g.hero
  const snap = view.warp !== g.warp || reduce
  const blend = snap ? 1 : 1 - Math.exp(-dt * 12)
  const decks = g.room.place.floors
  const left = Math.min(...decks.map((f) => f.left)) - 38
  const right = Math.max(...decks.map((f) => f.right)) + 38
  const target =
    W > right - left
      ? (left + right - W) / 2
      : clamp(h.x - W / 2 + (reduce ? 0 : h.vx * 0.1), left, right - W)
  view.x = clamp(lerp(view.x, target, blend), h.x - W + 28, h.x - 28)
  view.y = lerp(view.y, h.lastFloor - H * 0.69, blend)
  view.warp = g.warp
}
export function paintInterior(ctx, view, g, layout, t) {
  const { W, H, night } = layout
  const { place, scope } = g.room
  const b = brush(ctx)
  if (scope !== null) {
    lens(ctx, b, layout, g, t)
    if (!touch.matches) marker(b, R(W / 2) + 59, R(H * 0.79) + 17, 0, true)
    return
  }
  const ox = R(view.x),
    oy = R(view.y)
  if (interior?.place !== place || interior.night !== night) interior = build(place, night)
  const { d } = b
  if (place.kind || place.id === 'caverns' || place.id === 'ruins') d(ink, 0, 0, W, H)
  else {
    d(night ? '#10173565' : '#1711304a', 0, 0, W, H)
    for (let i = 0; i < 90; i++) {
      const a = (i * 47 - ox * 0.34 + W * 4) % W
      d(S(t + i) > 0.6 ? cream : '#baa5a9', a, (i * 79) % H, 1)
    }
  }
  ctx.save()
  ctx.translate(-ox, -oy)
  if (place.id !== 'caverns') d(ink, ox, 0, W, 600)
  ctx.drawImage(interior.layer, -180, -400)
  interior.artist[1](b, g, t)
  for (const gate of place.doors) glow(b, gate.x, gate.floor.y - 34, 31)
  for (const link of place.links) {
    if (open(g, link)) staircase(b, link)
    else {
      const y = link.top.y + 16
      d(ink, ox, y, W, 450)
      // A dark foundation hides unexplored rooms behind the wall.
      for (let i = 0; i < 6; i++)
        for (let j = -1; j < W / 24; j++) {
          const x = ox - (ox % 24) + j * 24 + (i % 2) * 12
          d(i < 2 ? '#24213b' : i < 4 ? '#1c1c36' : '#151931', x, y + i * 11, 23, 10)
        }
      for (let i = 0; i < 16; i++) b.hanging(24 + i * 36, y, 5 + ((i * 13) % 24))
    }
  }
  for (let i = 0; i < 34; i++) {
    const x = 32 + ((i * 71) % 540) + S(t + i) * 6,
      y = ((i * 31 - t * 5) % 420) - 190
    d('#ffe4ad75', x, y)
  }
  const target = fixture(g)
  if (!g.hero.climbing) {
    for (const p of fixtures(g)) {
      const active = target?.x === p.x
      const y = g.room.floor.y - (active ? 69 : p.label === 'Down' ? 24 : p.label === 'Pull' ? 91 : 80)
      marker(b, p.x, y, t, active)
    }
  }
  ctx.restore()
  return { x: R(g.hero.x) - ox, y: R(g.hero.y) - oy }
}
