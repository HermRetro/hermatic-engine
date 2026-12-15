import type { Palette } from './palette.ts'
import { noise, Pixels } from './pixels.ts'

import { type ArtCache, TILE } from './cache.ts'

function clouds(p: Pixels, left: number, right: number, seed: number, height: number) {
  for (let i = Math.floor(left / 155) - 1; i <= Math.ceil(right / 155); i++) {
    const x = i * 155 + Math.floor(noise(i, seed) * 60)
    const y = Math.floor(height * (0.09 + 0.19 * noise(i, seed + 1)))
    const color = '#fff1ce'
    for (let j = 0; j < 8; j++) {
      const h = 3 + Math.floor(noise(i * 19 + j, seed + 2) * 10)
      p.oval(color, x + j * 9, y - h / 2, h + 7, h)
    }
    p.rect(color, x - 25, y - 2, 130, 3)
    p.rect('#fcdcb7', x + 4, y + 1, 75, 3)
    p.rect('#fcdcb7', x + 15, y + 3, 46, 4)
    p.rect(color, x + 63, y + 9, 34, 2)
    p.rect(color, x + 113, y - 2, 17, 2)
  }
}

function mountains(
  p: Pixels,
  c: Palette,
  left: number,
  right: number,
  seed: number,
  h: number,
  far: boolean,
) {
  const span = far ? 115 : 172
  const base = h - 1
  for (let i = Math.floor(left / span) - 1; i <= Math.ceil(right / span) + 1; i++) {
    const peak = i * span + Math.floor((noise(i, seed) * span) / 2)
    const half = Math.floor(span * (0.7 + noise(i, seed + 3) * 0.3))
    const height = Math.floor((far ? 51 : 32) + noise(i, seed + 4) * (far ? 46 : 35))
    for (let x = Math.max(peak - half, left); x < Math.min(peak + half, right); x++) {
      const dx = x - peak
      const roughness = noise(Math.floor(x / 5), seed) * 4 + noise(x, seed + 6) * 2
      const rise = Math.round(height * (1 - Math.abs(dx) / half) + roughness + 3 * Math.sin(dx / 6))
      if (rise <= 0) continue
      const y = base - rise
      p.rect(far ? c.far : c.shadow, x, y, 1, rise + 1)
      if (dx < 0) {
        const face = Math.round(-dx * 2 + Math.sin(x * 0.4) * 6)
        if (face > 0) p.rect(far ? '#fff2ce51' : c.ridge, x, y, 1, Math.min(rise, face))
      }
      const cap = Math.round(rise - height * 0.81 + 6 * Math.sin(dx / 5))
      if (cap > 0 && far) p.rect(c.haze, x, y, 1, dx < 0 ? cap : Math.ceil(cap / 3))
    }
  }
}

function headlands(
  p: Pixels,
  c: Palette,
  left: number,
  right: number,
  seed: number,
  h: number,
  forest: boolean,
) {
  for (let x = left - 8; x < right + 8; x++) {
    const rise = Math.round(
      16 + Math.sin((x + (seed % 200)) / 54) * 18 + Math.sin(x / 23) * 7 + noise(x, seed) * 2,
    )
    if (rise <= 0 && !forest) continue
    const y = h - rise - (forest ? 26 : 0)
    p.rect(c.shore, x, y, 1, h - y)
    if (x % 5 === 0) {
      const tree = Math.floor(noise(x, seed + 3) * (forest ? 53 : 21))
      for (let j = 0; j < tree; j += 2) {
        const w = Math.floor((j + 2) / 8)
        p.rect(c.shore, x - w, y - tree + j, 2 * w + 1, 3)
      }
    }
  }
}

export function vista(
  p: Pixels,
  strips: ArtCache,
  c: Palette,
  seed: number,
  cx: number,
  horizon: number,
  time: number,
  hour: number,
  high: boolean,
  forest: boolean,
  night: number,
) {
  const { width, height } = p.ctx.canvas
  const sky = p.ctx.createLinearGradient(0, 0, 0, Math.max(1, horizon))
  sky.addColorStop(0, c.sky)
  sky.addColorStop(1, c.haze)
  p.ctx.fillStyle = sky
  p.ctx.fillRect(0, 0, width, height)
  if (night > 0) {
    p.ctx.globalAlpha = night * 0.87
    p.rect('#111945', 0, 0, width, height)
    p.ctx.globalAlpha = 1
  }
  const phase = ((hour + 6) % 12) / 12
  const sun = Math.round(width * (0.15 + phase * 0.7))
  const top = Math.round(horizon * (0.67 - 0.47 * Math.sin(phase * Math.PI)))
  p.oval('#fff4bf32', sun, top, 34)
  p.oval('#fff4bf50', sun, top, 22)
  p.oval(night >= 0.5 ? '#c9ecff' : '#fff9cf', sun, top, 15)
  if (night > 0) {
    p.ctx.globalAlpha = night
    for (let i = 0; i < 63; i++) p.rect('#fffdfb', noise(i, seed) * width, noise(i, seed + 1) * horizon)
    p.ctx.globalAlpha = 1
  }
  if (high) {
    p.ctx.globalAlpha = 0.72 - 0.61 * night
    strips.paint(p, 'cloud', Math.round(cx * 0.08 + time * 3), 0, height, (b, l, r) =>
      clouds(b, l, r, seed, height),
    )
    p.ctx.globalAlpha = 1
  }
  const h = 145
  strips.paint(p, 'far', Math.round(cx * 0.14), horizon - h, h, (b, l, r) =>
    mountains(b, c, l, r, seed, h, true),
  )
  strips.paint(p, 'near', Math.round(cx * 0.28), horizon - h, h, (b, l, r) =>
    mountains(b, c, l, r, seed + 15, h, false),
  )

  const water = p.ctx.createLinearGradient(0, horizon, 0, height)
  water.addColorStop(0, c.sea)
  water.addColorStop(1, c.leaf)
  p.ctx.fillStyle = water
  p.ctx.fillRect(0, horizon, width, height - horizon)
  p.rect(c.foam, 0, horizon, width, 2)
  for (let i = 0; i < (high ? 92 : 28); i++) {
    const y = noise(i, seed + 12) * 60
    const x = i % 3 ? noise(i, seed + 18) * width : sun + (noise(i, seed) - 0.5) * (y + 38)
    p.rect(
      i % 3 ? '#b0ffdd70' : '#fff3b6',
      x + Math.sin(time * 2 + i) * 4,
      horizon + y,
      2 + noise(i, seed) * 15,
    )
  }
  strips.paint(p, 'shore', Math.round(cx * 0.46), horizon - h + 14, h, (b, l, r) =>
    headlands(b, c, l, r, seed, h, forest),
  )
  if (high && night === 0) {
    for (let i = 0; i < 5; i++) {
      const x =
        ((((time * 12 + i * 13 + seed * 7 - cx * 0.17) % (width + 25)) + width + 25) % (width + 25)) - 10
      const y = 23 + Math.sin(i * 4) * 7 + Math.sin(time + i) * 2
      const wing = Math.round(Math.sin(time * 4 + i) * 2)
      p.line(c.shore, x - 3, y - wing, x, y)
      p.line(c.shore, x, y, x + 3, y - wing)
    }
  }
}

/** Close silhouettes move faster than the walkable layer. */
export function undergrowth(p: Pixels, c: Palette, left: number, right: number, seed: number) {
  const shade = '#14162f'
  for (let i = Math.floor(left / 45) - 1; i <= Math.ceil(right / 45); i++) {
    const x = i * 45
    const y = Math.floor(43 - noise(i, seed) * 17)
    p.oval(shade, x, y, 32, 13)
    if (y > 34) continue
    for (let j = -3; j <= 3; j++) {
      const dx = j * 6
      const dy = Math.round(Math.abs(j) * 4 - 23 + noise(i + j, seed) * 6)
      p.line(shade, x - 1, y, x + dx, y + dy)
      p.line(shade, x + 1, y, x + dx, y + dy)
      for (let k = 1; k < 4; k++) {
        const sx = x + (dx * k) / 4
        const sy = y + (dy * k) / 4
        p.rect(shade, sx - 3, sy - 2, 7, 3)
        p.rect(c.deep, sx - 2, sy - 3, 3)
      }
    }
  }
}

// Recessed timber walls, mullioned windows and hanging lamps.
export function cabin(p: Pixels, strips: ArtCache, c: Palette, x: number, y: number, floor: number) {
  for (let top = Math.floor(y / TILE) * TILE; top < y + p.ctx.canvas.height; top += TILE) {
    strips.paint(p, 'room' + top, x, top - y, TILE, (b, left, right) =>
      wall(b, c, left, right, floor - top),
    )
  }
}

function wall(p: Pixels, c: Palette, left: number, right: number, floor: number) {
  p.rect('#3a273d', left, 0, right - left, p.ctx.canvas.height)
  // Start at the last visible plank even in a room millions of pixels tall.
  const first = floor - 12 - Math.max(0, Math.ceil((floor - 12 - TILE) / 11)) * 11
  for (let y = first; y >= -10; y -= 11) {
    p.rect('#694049', left, y, right - left, 10)
    p.rect('#865455', left, y, right - left, 1)
  }
  if (floor <= 0) return
  for (let i = Math.floor(left / 120) - 1; i <= Math.ceil(right / 120); i++) {
    const x = i * 120
    p.rect('#362139', x - 8, 0, 15, floor)
    p.rect('#956150', x - 7, 0, 3, floor)
    const y = floor - 112
    if (y + 15 > 0) p.rect('#382635', x, 0, 2, y + 15)
    if (y - 8 > TILE) continue
    p.rect('#35283c', x + 28, y - 4, 64, 78)
    if (i % 2) {
      for (let j = 0; j < 3; j++) {
        p.rect('#9e5f50', x + 30, y + 19 + j * 23, 60, 4)
        for (let k = 0; k < 8; k++) {
          const h = Math.floor(9 + noise(j * 10 + k, i) * 10)
          const book = ['#804359', '#4c7685', '#b36c43', '#dd9458'][(j + k) % 4]
          p.rect(book, x + 33 + k * 7, y + 19 + j * 23 - h, 6, h)
          p.rect('#efb970', x + 33 + k * 7, y + 22 + j * 23 - h, 6)
        }
      }
    } else {
      p.rect(c.sky, x + 32, y, 56, 68)
      p.rect(c.haze, x + 32, y + 42, 56, 6)
      p.rect(c.sea, x + 32, y + 48, 56, 20)
      for (const dx of [49, 69]) p.rect('#543548', x + dx, y, 3, 68)
      p.rect('#543548', x + 32, y + 32, 56, 3)
    }
    p.rect('#b77351', x + 24, y + 71, 72, 4)
    p.rect('#e57939', x - 5, y + 15, 12, 17)
    p.rect('#ffdf7e', x - 3, y + 17, 8, 13)
    p.oval('#ffac452a', x, y + 23, 31)
  }
  p.rect('#452639', left, floor - 152, right - left, 16)
  p.rect('#9d5f4a', left, floor - 139, right - left, 3)
}
