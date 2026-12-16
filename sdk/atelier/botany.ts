import type { Brush } from './grid.ts'
import type { ArtPiece } from './types.ts'

type TreePiece = Extract<ArtPiece, { kind: 'tree' }>

// Sweep each branch outwards and downwards. Shadows overlap the bough below it.
function conifer({ grid: p, rnd, phase }: Brush, t: TreePiece) {
  const { x, y, height: h, lean = 0, density = 0.85, snow = 0, wind = 0 } = t
  const crown = h * 0.92
  const levels = Math.round(3 + h / 26 + density * 2)
  for (let band = levels - 1; band >= 0; band--) {
    const start = band / levels
    const drop = (crown / levels) * (1.2 + density * 0.8)
    const base = y - h + crown * start
    const spread = h * (0.065 + start * 0.16) * (0.65 + density * 0.4)
    for (const side of [-1, 1]) {
      const length = Math.max(2, Math.round(spread * (0.76 + rnd() * 0.42)))
      const drift = wind * (1 - start) * Math.sin(phase + start * 3)
      const center = x + (y - base) * lean + drift
      for (let i = 0; i <= length; i++) {
        const u = i / length
        const edge = Math.round(drop * (0.1 + u * 0.68 + 0.12 * rnd()))
        const depth = Math.round(drop * (0.42 + 0.23 * density - 0.55 * u + 0.17 * rnd()))
        const bx = center + side * i - edge * lean
        const by = base + edge
        p.dot('pine', bx, by, 1, depth + 1)
        if (side > 0 || rnd() > 0.48)
          p.dot('leaf', bx, by, 1, Math.max(1, Math.round(depth * (side > 0 ? 0.55 : 0.23))))
        if (rnd() > 0.45 && side > 0) p.dot('moss', bx, by)
        if (rnd() < snow) p.dot('snow', bx, by - 1, 1, 1 + Math.round((snow * h) / 80))
        if (i > length * 0.54 && rnd() < density * 0.24) p.dot('pine', bx, by + depth + 2)
      }
    }
  }
}

function canopy({ grid: p, rnd, phase }: Brush, t: TreePiece) {
  const { x, y, height: h, density = 0.85, wind = 0, lean = 0, snow = 0 } = t
  const birch = t.species === 'birch'
  const radius = h * (birch ? 0.1 : 0.16)
  const spread = h * (birch ? 0.15 : 0.29)
  const levels = Math.round(4 + density * 7)
  for (let i = 0; i < levels; i++) {
    const side = i % 2 === 0 ? 1 : -1
    const u = i / levels
    const cx = x + side * spread * (1 - u) * (0.64 + rnd() * 0.55) + lean * h * (0.57 + 0.3 * u)
    const cy = y - h * (0.55 + u * 0.32 + rnd() * 0.08)
    const start = 0.32 + 0.42 * u
    const sway = wind * Math.sin(phase + u * 1.8) * u
    const w = radius * (0.82 + 0.45 * rnd()) * (0.57 + density * 0.48)
    const deep = w * (birch ? 1.48 : 0.72)
    p.line(
      'bark',
      x + h * start * lean,
      y - h * start,
      cx + sway,
      cy,
      Math.max(1, Math.round((h * (1 - u * 0.65)) / 32)),
    )
    p.line(birch ? 'haze' : 'wood', x + h * start * lean + 1, y - h * start, cx + sway, cy)
    for (let cluster = 0; cluster < 5; cluster++) {
      const leafX = cx + sway + w * ((cluster % 3) - 1) * 0.64
      const leafY = cy + deep * (0.28 - Math.floor(cluster / 3) * 0.68 + 0.2 * rnd())
      const r = w * (0.46 + rnd() * 0.34)
      p.oval('pine', leafX, leafY, r, deep * 0.66)
      p.oval('leaf', leafX + 1, leafY - deep * 0.16, r * 0.87, deep * 0.53)
      p.oval('moss', leafX + r * 0.22, leafY - deep * 0.45, r * 0.72, deep * 0.24)
      if (rnd() < snow)
        p.oval('snow', leafX + r * 0.18, leafY - deep * 0.62, r * 0.66, Math.max(1, deep * 0.14))
      for (let k = 0; k < r; k++) {
        const bx = leafX + r * (rnd() * 2 - 1),
          by = leafY + deep * (rnd() * 1.22 - 0.65)
        p.dot(rnd() < 0.68 ? 'pine' : 'moss', bx, by, 1 + rnd() * 1.6, 1)
      }
    }
    if (birch)
      for (let j = 0; j < 4; j++) {
        const bx = cx + sway + side * (w + j)
        for (let k = 0; k < deep * (0.68 + rnd()); k += 2) p.dot(j % 2 ? 'leaf' : 'moss', bx, cy + k)
      }
  }
}

export function tree(brush: Brush, t: TreePiece) {
  const { grid: p, rnd } = brush
  const { x, y, height: h, lean = 0, species = 'pine' } = t
  const birch = species === 'birch'
  const w = Math.max(1, h / (species === 'oak' ? 12 : 23))
  for (let j = 0; j < h * 0.92; j++) {
    const base = x + j * lean
    const radius = Math.max(1, w * (1 - j / h + Math.max(0, 0.12 - j / h) * 5))
    p.dot('ink', base - radius, y - j, radius * 2 + 1)
    p.dot(birch ? 'haze' : 'bark', base - radius + 1, y - j, radius * 2 - 1)
    p.dot(birch ? 'snow' : 'wood', base + radius * 0.26, y - j, Math.max(1, radius * 0.55))
    if (rnd() < 0.16)
      p.dot(birch ? 'slate' : 'ink', base - radius * rnd(), y - j, 1 + radius * 0.6 * rnd())
  }
  if (species === 'pine') conifer(brush, t)
  else canopy(brush, t)
}

export function meadow({ grid: p, rnd, phase }: Brush, piece: Extract<ArtPiece, { kind: 'meadow' }>) {
  const { x, y, width: w, height: h, wind = 0, density = 0.85, flower = 'bloom' } = piece
  for (let i = 0; i < w; i++) {
    if (rnd() > density) continue
    const bx = x + i - Math.floor(w / 2)
    const by = y - Math.round(rnd() * 2)
    const top = by - Math.round(h * (0.3 + rnd() * 0.7))
    const tip = bx + Math.round(0.25 * h * (rnd() - 0.5) + wind * Math.sin(phase + i / 12))
    p.line('pine', bx, by, tip, top)
    p.line('leaf', bx, by - 1, tip, top)
    p.dot('moss', tip, top, 1, 2)
    if (rnd() < 0.13) {
      p.dot(flower, tip - 1, top - 1, 3)
      p.dot(flower, tip, top - 2, 1, 3)
      p.dot('light', tip, top - 1)
    }
  }
}
