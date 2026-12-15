import { emit } from './lighting/lights.js'
import { cool } from './lighting/batch.js'
import { brush, ink, cream, peach } from './brush.js'
import { floorAt, regions, nearbyBranches, nearbyShafts, lakeStart, lakeEnd } from './atlas.js'
import { clamp } from '../math.js'
const R = Math.round,
  S = Math.sin,
  C = Math.cos,
  abs = Math.abs
const stags = regions.flatMap((region) => region.stags)
const kingfishers = regions.flatMap((region) => region.kingfishers)
// World coordinates also drive the phases so revisiting a clearing never restarts it.
export function stag({ line, disk, d }, x, y, time, visitor) {
  const coat = '#c37859',
    shade = '#8e4d50'
  const bend = clamp((abs(visitor - x) - 54) / 55, 0, 1) * (0.5 + 0.5 * S(time * 0.89))
  for (let j = 0; j < 4; j++) {
    const a = x + 4 + (j % 2) * 17 + Math.floor(j / 2) * 4
    line(j < 2 ? shade : coat, a, y - 19, a + (j < 2 ? -3 : 2), y - 3, 2)
    d(ink, a + (j < 2 ? -3 : 2), y - 1, 3)
  }
  disk(shade, x + 15, y - 20, 15, 7)
  disk(coat, x + 15, y - 22, 15, 5)
  for (let i = 0; i < 6; i++) d(peach, x + 5 + i * 3, y - 24 + (i % 2) * 2, 2)
  line(cream, x + 27, y - 21, x + 31, y - 25, 2)
  const u = x - 5 - 9 * bend,
    v = y - 36 + 30 * bend
  line(shade, x + 1, y - 21, u - 1, v, 5)
  line(coat, x + 2, y - 22, u, v, 4)
  disk(coat, u, v, 6, 4)
  disk(peach, u - 5, v + 2, 3, 2)
  d(ink, u - 7, v + 1, 2, 2)
  d(ink, u - 2, v - 1, 2, 2)
  line(coat, u + 2, v - 3, u + 7, v - 8 + S(time * 3), 2)
  for (const side of [-1, 1]) {
    line('#edb282', u + side, v - 3, u + side * 5, v - 13)
    line('#edb282', u + side * 4, v - 9, u + side * 9, v - 12)
  }
}
export function kingfisher({ d }, x, y, t, h) {
  const alarm = clamp((72 - abs(h.x - x)) / 55, 0, 1)
  const wing = Math.round(S(t * 24) * 5)
  const a = x - alarm * 39,
    b = y - alarm * (44 + S(t * 5) * 8)
  d('#142044', a - 5, b - 9, 10, 8)
  d('#53bdc7', a - 5, b - 11, 8, 4)
  d('#fff1bf', a - 4, b - 10, 2, 2)
  d(ink, a - 11, b - 8, 8, 2)
  d('#ffa85b', a - 4, b - 6, 5, 5)
  d('#2d83a7', a + 1, b - 6, 6, 3)
  d('#244568', a + 5, b - 4, 5, 2)
  if (alarm) for (let j = 0; j < 8; j++) d('#63dceb', a + j, b - 7 + (j * wing) / 6, 2, 3)
}
export function wildlife(ctx, g, t, x, y, W, H) {
  const art = brush(ctx),
    { d, line, disk } = art
  const visible = (a) => a > x - 65 && a < x + W + 65
  const hero = g.hero
  for (const a of stags) if (visible(a)) stag(art, a, floorAt(a + 12), t + a, hero.x)
  for (const a of kingfishers) {
    if (visible(a)) kingfisher(art, a, floorAt(a) - (a < 400 ? 44 : 0), t, hero)
  }
  if (visible(260)) {
    const u = t % 7.3
    if (u < 0.84) {
      const a = 286 - u * 46,
        b = 288 - 21 * S((u * Math.PI) / 0.84)
      disk('#c86d5d', a, b, 5, 2)
      d(peach, a - 3, b - 1, 6)
      d(ink, a - 3, b)
      d('#e19369', a + 4, b - 2, 2, 5)
    } else if (u < 2.2) {
      const w = (u - 0.84) * 15
      d('#e7ad91', 247 - w, 288 + w * 0.23, w * 2)
      d('#a48494', 247 - w * 0.64, 290 + w * 0.27, w * 1.28)
    }
  }
  for (const s of nearbyShafts(x - 65, x + W + 65)) {
    if (!visible(s.x)) continue
    const n = s.bottom.y - s.top.y
    d('#101630', s.x - 11, s.top.y + 1, 22, n - 2)
    for (let j = 10; j < n; j += 58) {
      d('#d59367', s.x - 15, s.top.y + j, 3, 4)
      disk('#ffb55926', s.x - 14, s.top.y + j, 6)
    }
  }
  for (const { name, route } of nearbyBranches(x, x + W)) {
    const style = route[0].style
    if (route[0].x > x + W || route.at(-1).x < x) continue
    for (let a = route[0].x + 12; a < route.at(-1).x; a += 17) {
      if (!visible(a)) continue
      const b = floorAt(a, name)
      if (b < y - 30 || b > y + H + 160) continue
      if (style === 'sunken-wharf') {
        const phase = S(t * 0.75 + a)
        d('#6179a2', a + 3 * phase, b + 22 + S(a) * 6, 6 + 3 * phase)
        if (a % 3 === 0) {
          line(ink, a, b - 132, a, b - 88)
          emit(ctx, a, b - 85, 53)
          disk('#ffb35621', a, b - 85, 12)
          d('#f19257', a - 3, b - 89, 7, 8)
          d(cream, a - 2, b - 88, 5, 5)
        }
      }
      if (style === 'star-rail') {
        const pulse = S(a * 0.027 - t * 3)
        d(pulse > 0.6 ? cream : '#a0748d', a, b + 6, 9, 2)
      } else if (style === 'mirror-grotto' || style === 'sunken-wharf') {
        d('#6db6be', a + 4 * S(t + a), b - 18 + S(a) * 4, 6 + 5 * S(t * 2 + a))
      } else {
        const u = a + S(t + a) * 6,
          v = b - 55 + 21 * S(a + t * 0.74)
        if (S(t * 2 + a) > 0.15) {
          disk('#fff59720', u, v, 3)
          d(style === 'crystal-deep' ? '#89fff2' : peach, u, v, 2, 2)
        }
      }
    }
  }
  for (let a = Math.floor(x / 20) * 20; a < x + W + 15; a += 20) {
    if (a > 7160 && a < 9400) {
      for (let j = 0; j < 20; j++) {
        const u = a + j,
          light = S(u * 0.008 + t * 0.41)
        const b = R(
          floorAt(u) - 156 + 18 * light + 12 * S(u * 0.013 + t * 0.3) + S(u * 0.028 + t * 0.3) * 5,
        )
        const size = R(12 + 9 * S(u * 0.042 + t * 0.23))
        d('#8ceade1a', u, b, 1, size)
        d('#948df727', u, b + size, 1, 9)
        d('#a0fff52b', u, b, 1, 2)
      }
    }
    if (a >= lakeStart && a < lakeEnd) continue
    const b = floorAt(a),
      reach = clamp(1 - abs(hero.x - a) / 35, 0, 1)
    if (a > 3920 && a < 6150) {
      const k = 1 + S(t * 2.1 + a)
      if (a % 60 === 0) emit(ctx, a, b - 8, 48, cool, 0.38 + k * 0.21)
      disk('rgba(77,209,222,' + 0.07 * k + ')', a, b - 9, 9)
      d('#86d4dc', a, b - 8, 2, 8)
      d('#a7fff4', a - 2, b - 10, 6, 3)
      const p = (((t * 0.48 + a * 0.77) % 1) + 1) % 1
      d('#84cde1', a, b - 154 + 145 * p * p, 1, 4)
    } else if (a > 6240) {
      for (let j = 0; j < 3; j++) {
        const p = (((a * 0.67 + t * (0.07 + j * 0.02) + j * 0.3) % 1) + 1) % 1
        d('#d6edff', a + 7 * S(t + j + a), b - 269 + p * 263, 2, 1)
      }
      if (g.restored && a > 8240)
        for (let j = 0; j < 4; j++) {
          const u = a + 11 * S(t + j + a),
            v = b - 153 + 22 * S(a * 0.02 + t + j)
          d(j % 2 ? '#f7cd94' : '#a8f4e7', u, v, 2, 2)
        }
    } else {
      const wind = S(t * 1.8 + a * 0.04) * 2 + reach * hero.dir * 4
      for (let j = 0; j < 3; j++) {
        const v = b - 6 - 5 * S(j + a)
        line('#a36361', a + j * 3, b, a + j * 3 + wind, v)
        d(j % 2 ? peach : '#f98c79', a + j * 3 + wind - 1, v - 1, 3, 2)
      }
      const leaf = b - 210 + ((((t * 22 + a * 31) % 207) + 207) % 207)
      d('#da8569', a + 9 * S(t + a), leaf, 3, 1)
    }
  }
}
