import { floorAt, regionAt, regions } from '../atlas.js'
import { roof } from '../hollow/stone.js'
import { cool, gold, moon, warm } from '../../../engine/rendering/batch.js'

const S = Math.sin
// Seed by world cell, so a reversal or a resize never reshuffles the air.
export function noise(seed) {
  let n = Math.imul(seed ^ (seed >>> 16), 0x45d9f3b)
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b)
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296
}

function beam(batch, x, y, h, w, color, t, alpha) {
  const drift = 4 * S(t * 0.51 + w * 0.17)
  for (let j = 0; j < h; j += 3) {
    const u = j / h
    const left = x - u * (38 + drift)
    const size = w * (0.5 + u)
    const strength = (alpha * Math.round(6 * Math.sin(Math.PI * u))) / 6
    batch.rect(left, y + j, size, 3, color, strength)
    batch.rect(left + size + 4, y + j, 3 + u * 5, 3, color, strength * 0.76)
    if (j % 9 === 0) batch.rect(left - 4, y + j, 3, 2, color, strength * 0.6)
  }
}

function mist(batch, x, y, t, seed, color, opacity) {
  for (let j = 0; j < 3; j++) {
    const a = seed * 41 + j * 13
    const u = x + 44 * j + S(a + t * (0.21 + j * 0.065)) * 19
    const v = y + S(a + t * 0.37) * 5 - j * 4
    batch.glow(u, v, 86 + j * 14, 8 + 3 * j, color, opacity)
  }
}

export function atmosphere(batch, scene) {
  const { t, night, ox, oy, W, H, room } = scene
  const light = night ? moon : gold
  if (!room && ox < 1320 && ox + W > 1070 && oy < 322 && oy + H > 276) {
    for (const u of [1146, 1173, 1272]) {
      const x = u - ox,
        y = 308 - oy
      batch.glow(x, y - 4, 44, 14, 0xbef3ef, 0.23)
      for (let i = 0; i < 22; i++) {
        const age = (noise(i + u) + t * 0.8) % 1
        const dx = (noise(i * 3 + u) - 0.5) * (21 + age * 44)
        batch.rect(
          x + dx,
          y - 4 - age * (8 + noise(i) * 21),
          i % 5 === 1 ? 2 : 1,
          1,
          0xc3f4ed,
          (1 - age) * 0.69,
        )
      }
    }
  }
  if (room) {
    if (room === 'caverns' || room === 'ruins') {
      mist(batch, 120 - ox, 12 - oy, t, 4, moon, 0.11)
      if (scene.bottom > 147) mist(batch, 360 - ox, 147 - oy, t, 2, cool, 0.12)
    }
    if (room === 'pines')
      for (const x of [118, 317, 560]) beam(batch, x - ox, -214 - oy, 217, 26, light, t, 0.085)
    if (room === 'cabin') beam(batch, 157 - ox, -94 - oy, 94, 17, light, t, 0.065)
    return
  }
  for (let i = Math.floor((ox - 236) / 146); i * 146 < ox + W + 176; i++) {
    const u = i * 146 + Math.round(38 * noise(i)),
      x = u - ox
    const y = floorAt(u) - oy
    const biome = regions[regionAt(u)].terrain
    if (y > -30 && y < H + 250) {
      if (biome === 'forest' || (biome === 'snow' && u < 8500)) {
        const gap = 18 + noise(i + 82) * 24
        if (i % 3 !== 0) beam(batch, x + 28, y - 196, 201, gap, light, t, night ? 0.08 : 0.092)
        mist(batch, x, y - 42, t, i, night ? moon : 0xe1add4, 0.075)
        mist(batch, x - 21, y - 9, t, i + 1, moon, 0.09)
      } else if (biome === 'cave') {
        mist(batch, x, y - 17, t, i, cool, 0.109)
        if (i % 3 === 0) beam(batch, x + 42, y - 200, 195, 31, cool, t, 0.062)
      } else if (u >= 965 && u <= 1460) mist(batch, x, 306 - oy, t, i, moon, 0.15)
      else if (biome === 'ruins' && i % 2 === 0) mist(batch, x, y - 20, t, i, gold, 0.065)
    }
    if (u >= -665 && u < 1190 && oy + H > 332 && oy < 525) {
      mist(batch, x, 454 - oy + 14 * S(i), t, i, u < 0 ? 0xbd86bc : cool, 0.078)
    }
  }
  if (oy + H > 310 && oy < 530)
    for (const u of [238, 416, 918]) {
      const top = roof(u) + 3
      beam(batch, u - ox, top - oy, 460 - top, 22, cool, t, 0.087)
    }
  if (oy + H > 644 && oy < 732) mist(batch, -111 - ox, 681 - oy, t, 7, cool, 0.13)
}

export function motes(batch, scene, lights) {
  const { t, ox, oy, W, H, reduced, room, night } = scene
  if (reduced) return
  if (!room) {
    for (let i = Math.floor((ox - 48) / 96); i * 96 < ox + W + 48; i++) {
      const u = i * 96 + 48,
        ground = floorAt(u),
        type = regions[regionAt(u)].terrain
      const wood = type === 'forest',
        snow = type === 'snow'
      for (let j = 0; j < (wood ? 16 : 9); j++) {
        const seed = i * 41 + j
        const x = i * 96 + 96 * noise(seed) + 10 * S(j + t * 0.78) - ox
        const phase = (noise(seed + 97) + t * (0.036 + 0.04 * noise(seed + 85))) % 1
        const y = ground - (wood || snow ? 1 - phase : phase) * 183 - oy
        if (y < 0 || y > H) continue
        const a = Math.min(1, phase * 7, (1 - phase) * 10)
        if (wood && j % 4 === 0) {
          batch.rect(x, y, 2 + S(t * 3 + j), 1, 0xf8af6a, a)
          batch.rect(x + S(j + t * 2), y + 1, 2, 1, 0xb46054, a)
        } else {
          const bright = (1 + S(t * 2.1 + seed)) * 0.5
          const c = snow ? 0xf5faff : type === 'cave' ? cool : night ? 0xbbffad : gold
          if (bright > 0.68 && wood) batch.glow(x, y, 5, 5, c, 0.28 * a)
          batch.rect(x, y, 1, 1, c, a * (0.25 + 0.7 * bright))
        }
      }
    }
  }
  for (const l of lights) {
    if (l.radius < 48) continue
    const fire = l.color === warm && l.radius >= 70
    const id = l.x + ox
    for (let i = 0; i < (fire ? 12 : 5); i++) {
      const seed = id * 7 + i
      const p = (noise(seed) + t * (fire ? 0.53 : 0.19)) % 1
      const u = l.x + (noise(seed + 11) - 0.5) * (fire ? 16 : 44) + S(seed + t * 2 + p * 4) * p * 8
      const v = l.y - p * (fire ? 49 : 30)
      batch.rect(u, v, 1, fire && p < 0.36 ? 2 : 1, fire ? gold : l.color, Math.sin(p * Math.PI) * 0.8)
    }
  }
}
