import { forecastAt } from './simulation.js'
import { cream, peach, rose, violet, brush } from '../brush.js'
import { walkway, star, arch } from '../interiors/details.js'
import { shard, fireflies } from '../interiors/wilds.js'
import { emit } from '../lighting/lights.js'
import { thresholds, revealed, nearbySecret } from './secrets.js'
import { floorAt } from '../atlas.js'

const S = Math.sin,
  C = Math.cos
export function hiddenDoors(ctx, g, t, ox, oy, W, marker) {
  const b = brush(ctx),
    { d, disk, line } = b
  const near = nearbySecret(g)
  for (const gate of thresholds) {
    const { place, outside, altitude } = gate
    const { kind, color } = place
    const x = outside - ox,
      y = altitude - oy
    if (x < -130 || x > W + 130 || y < 0 || y > ctx.canvas.height + 114) continue
    const active = revealed(g, place)
    if (kind === 'tide') {
      if (!active) continue
      for (let i = -3; i <= 3; i++) {
        const u = x + i * 18,
          v = 273 - oy + S(i + t) * 2
        disk('#46557e', u, v, 8, 3)
        d(color, u - 6, v - 2, 12, 1)
      }
      for (let j = 0; j < 31; j++) {
        const a = (Math.PI * j) / 30
        d(color, x + 23 * C(a), y - 7 - 47 * S(a), 2, 2)
      }
    } else if (kind === 'spring') {
      for (let i = -2; i <= 2; i++) {
        const u = x + i * 10
        d('#1d3650', u, y - 32, 10, 32)
        const h = forecastAt(g.world, outside).wet * 28
        if (h) d('#398798', u, y - h, 10, h)
        d('#6296a0', u, y - 33, 9, 3)
      }
    } else if (kind === 'glade') {
      if (active) for (let j = -2; j <= 2; j++) fireflies(b, x + j * 44, y - 21 + 7 * S(j), t + j, 9, 27)
    } else if (kind === 'den') {
      if (active)
        for (let j = -7; j <= 7; j++) {
          const v = floorAt(outside + j * 13) - oy
          d('#76809f', x + j * 13, v - 2, 5, 2)
          d('#b4cfeb', x + j * 13 + 4, v - 4, 2, 2)
        }
    } else if (kind === 'prism') {
      for (const i of [-1, 1]) shard(b, x + i * 22, y, 38, active, i * 8)
    } else if (kind === 'dial') {
      line(violet, x - 26, y, x - 26, y - 74, 7)
      disk(rose, x - 23, y - 77, 9)
      if (active) line(cream, x - 22, y - 78, x + 12, y - 12, 2)
    } else {
      for (let i = 0; i < 9; i++)
        star(b, x + 29 * C(i * 0.7), y - 39 + 25 * S(i * 0.7), 1, active ? color : violet)
    }
    if (!active) continue
    if (kind !== 'tide') {
      if (!place.trail)
        for (let i = -24; i <= 24; i++) {
          const drop = floorAt(outside + i) - altitude
          if (drop > 0) d('#43334e', x + i, y, 1, drop)
        }
      arch(b, x, y, true)
    }
    const lit = g.discoveries.has(place.id + ':lit')
    star(b, x, y - 28, lit ? 6 : 3, lit ? cream : color)
    emit(ctx, x, y - 27, 57, parseInt(color.slice(1), 16), lit ? 1.4 : 0.85)
    if (g.trail === place.trail && !g.hero.climbing) marker(b, x, y - 73, t, gate === near)
  }
}

const schemes = {
  tide: ['#10182e', '#223663', '#416892'],
  glade: ['#101e32', '#1d3c47', '#315853'],
  spring: ['#0f1a31', '#143653', '#216577'],
  dial: ['#261932', '#562b49', '#a25254'],
  prism: ['#151330', '#302451', '#4e4181'],
  den: ['#14213a', '#2c4264', '#6487ac'],
  orbit: ['#0c1029', '#201944', '#493168'],
}
export function sanctuary(b, place) {
  const { d, disk, line, rock, rnd, pine, hanging } = b
  const { kind, color, floors } = place
  const [dark, mid, light] = schemes[kind]
  d(dark, -180, -400, 1040, 850)
  for (let i = 0; i < 370; i++) d(i % 8 ? mid : light, rnd() * 950 - 140, -rnd() * 350, 2, 1)
  // Carve two continuous ridges behind the walkways. Keep the pools open
  // to the sky and the forest rooted all the way down to the lower bank.
  for (let j = 0; j < 2; j++) {
    let v = 0
    for (let x = -180; x < 860; x++) {
      v = 0.9 * v + (rnd() - 0.5) * 4
      const h = 85 + 29 * S(x * 0.021 + j) + 17 * S(x * 0.042) + v + 57 * (1 - j)
      d(j ? mid : light, x, -h, 1, h + 10)
      if (rnd() > 0.67) d(j ? light : color, x, -h, 1, 2)
      if ((kind === 'den' || kind === 'glade') && x % 19 === 0)
        pine(x, 12, h + 85 * rnd(), j ? mid : light)
    }
  }
  if (kind === 'glade')
    for (const x of [-55, 39, 158, 302, 487, 633]) {
      const lean = rnd() * 47 - 24
      const h = 241 + 56 * rnd()
      for (let j = 0; j < h; j++) {
        const w = 7 + (1 - j / h) * 7 + 13 * Math.max(0, 1 - j / 23)
        const u = x + (lean * j) / h + 4 * S(j * 0.026)
        d('#1d1c33', u - w, -j, w * 2)
        d('#523346', u + w * 0.26, -j, w * 0.66)
        if (j % 19 < 13) d('#975753', u + w * 0.62, -j, 2)
      }
      for (const side of [-1, 1])
        for (let k = 0; k < 3; k++) {
          const y = -91 - k * 67 - rnd() * 32,
            u = x - (lean * y) / h + side * (43 + rnd() * 35)
          line('#291c32', x - (lean * y) / h, y, u, y - 29, 6)
          line('#734452', x - (lean * y) / h, y, u, y - 29, 2)
          for (let i = 0; i < 9; i++) {
            const a = u + rnd() * 65 - 33,
              v = y - 28 - rnd() * 22,
              r = 10 + rnd() * 18
            disk(mid, a, v, r, 15)
            disk(light, a, v - 6, r - 3, 11)
            d('#608970', a - 7, v - 16, 11, 2)
          }
          for (let j = 0; j < 4; j++) hanging(u - 14 + j * 10, y - 19, 12 + rnd() * 42)
        }
    }
  for (const floor of floors) {
    const y = floor.y
    if (kind === 'dial' || kind === 'spring') {
      for (let x = floor.left + 18; x <= floor.right; x += 88) {
        d(dark, x - 11, y - 113, 22, 114)
        d(light, x - 10, y - 112, 6, 112)
        for (let i = 0; i < 6; i++) d(mid, x - 10, y - 18 * i, 21, 2)
        d(light, x - 16, y - 120, 32, 9)
        d(rose, x - 16, y - 115, 32, 2)
      }
    }
    if (kind === 'prism')
      for (let x = floor.left; x < floor.right; x += 45)
        shard(b, x, y, 28 + rnd() * 61, false, rnd() * 32 - 16)
    if (kind === 'den' || kind === 'tide' || kind === 'spring')
      for (let x = floor.left; x < floor.right; x += 29) {
        const h = 10 + rnd() * 26
        rock(x, y, 21, h, [dark, mid, light, kind === 'den' ? cream : light])
        if (kind === 'den') disk('#c4e1ef', x, y - h, 14, 4)
      }
    if (kind === 'orbit')
      for (let i = 0; i < 26; i++) {
        const x = rnd() * 560
        star(b, x, y - 32 - rnd() * 80, 1 + (i % 3), i % 2 ? color : light)
      }
    if (kind === 'tide' && y === 0) {
      for (let x = -2; x < floor.right + 20; x += 31) {
        const h = 10 + rnd() * 19
        disk(dark, x + 14, y + 7, 17, h)
        d(mid, x + 1, y, 27, h)
        d(light, x, y, 30, 7)
        d(color, x + 1, y, 28, 2)
        d(cream, x + 5, y, 7)
      }
    } else if (kind === 'glade' || kind === 'den') {
      for (let x = floor.left - 18; x <= floor.right + 16; x++) {
        d(dark, x, y, 1, 14 + rnd() * 9)
        d(kind === 'den' ? light : '#4e4951', x, y, 1, 7 + rnd() * 6)
        d(kind === 'den' ? cream : '#6c9c69', x, y, 1, 2 + rnd() * 3)
        if (rnd() > 0.78) {
          const h = rnd() * 9 + 2
          d(kind === 'den' ? color : '#568976', x, y - h, 1, h)
          if (rnd() > 0.6) d(kind === 'den' ? cream : '#ffb871', x - 1, y - h - 1, 3, 2)
        }
      }
    } else walkway(b, floor, true)
    for (let x = floor.left; x < floor.right; x += 48) hanging(x, y + 16, rnd() * 23)
  }
  d(dark, -180, 23, 1040, 388)
  if (kind === 'glade' || kind === 'den') {
    for (let x = -120; x < 780; x += 9) {
      const h = 18 + rnd() * 19
      d('#12172c', x, 0, 9, h)
      d(mid, x, 1, 8, h * 0.44)
      d(kind === 'den' ? cream : '#7eae76', x, 0, 9, 3)
      if (rnd() > 0.58) hanging(x, 8, h)
    }
    for (let x = -121; x < 820; x += 24) rock(x, 126, 23, 26 + 40 * rnd(), [dark, mid, light, mid])
  }
  const { x } = place.devices[0]
  d(dark, x - 16, -168, 32, 24)
  d(light, x - 13, -167, 26, 22)
  d(color, x - 17, -170, 34, 4)
  d(dark, x - 4, -163, 8, 13)
}
export function sanctuaryLife(b, g, t) {
  const { d, disk, line, ctx } = b
  const { kind, color, devices } = g.room.place
  const { x, unlock } = devices[0],
    lit = g.discoveries.has(unlock)
  const rgb = parseInt(color.slice(1), 16)
  if (kind === 'tide' || kind === 'spring') {
    for (let j = 0; j < 156; j++) {
      const u = ((j * 43) % 740) - 76,
        v = 23 + ((j * 17) % 93)
      d(j % 3 ? '#254265' : '#416497', u + 4 * S(t * 1.5 + j), v, 12 + S(j + t) * 9)
    }
    if (kind === 'tide') {
      for (let j = 0; j < 49; j++) {
        const a = 321 + S(j * 29) * 38 + S(t * 1.6 + j) * 3
        d(j % 2 ? '#789cbc' : '#c8ebdf', a, 23 + j * 1.6, 6 + S(t + j) * 4)
      }
      disk('#8ca6d2', 321, -205, 45)
      disk('#10182e', 337, -221, 43)
    } else
      for (const a of [169, 345, 523])
        for (let j = 0; j < 18; j++) {
          d('#277589', a + j, -246, 1, 245)
          d(color, a + j, -244 + ((t * 134 + j * 73) % 229), 1, 12)
        }
  } else if (kind === 'orbit' || kind === 'dial') {
    for (let j = 0; j < 3; j++) {
      const r = 29 + j * 17
      for (let i = 0; i < 180; i++)
        d(j === 0 ? peach : '#a77886', 317 + C(i * 0.035) * r, -69 + S(i * 0.035) * r)
      const a = t * (j % 2 ? -0.45 : 0.34) + j
      disk(color, 317 + C(a) * r, -69 + S(a) * r, 4 + j)
    }
    star(b, 317, -69, 8)
    emit(ctx, 317, -69, 98, rgb)
  } else if (kind === 'glade') {
    fireflies(b, 310, -64, t, 45, 226)
    fireflies(b, 343, -207, t, 37, 192)
  } else if (kind === 'prism') {
    for (let j = 0; j < 7; j++)
      shard(b, 125 + 40 * j, 0, 33 + 21 * S(j + 2), lit || Math.abs(g.hero.x - 125 - j * 40) < 40, j * 4)
  } else
    for (let i = 0; i < 132; i++)
      d(cream, ((i * 97) % 840) - 127 + S(t + i) * 6, ((t * 22 + i * 13) % 320) - 320)
  const y = -197 + S(t * 2) * 3
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3 + t * 0.57
    disk(color, x + C(a) * 17, y + S(a) * 17, 2)
  }
  star(b, x, y, lit ? 9 : 4, lit ? cream : color)
  emit(ctx, x, y, lit ? 124 : 58, rgb, lit ? 1.9 : 0.8)
  if (lit)
    for (let i = 0; i < 10; i++) {
      const u = 94 + i * 40,
        v = -89 - 14 * S(i * 0.97 + t)
      star(b, u, v, 2, color)
      emit(ctx, u, v, 30, rgb, 0.69)
    }
}
