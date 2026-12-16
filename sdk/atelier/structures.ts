import type { Brush, Grid } from './grid.ts'
import type { ArtPiece } from './types.ts'

type Cottage = Extract<ArtPiece, { kind: 'cabin' }>

function windowPane(p: Grid, cx: number, base: number, span: number, h: number, lit: boolean) {
  const half = Math.floor(span / 2)
  const x = Math.round(cx) - half
  const y = base - h
  p.dot('ink', x - 2, y - 2, half * 2 + 5, h + 4)
  p.dot('wood', x - 1, y - 1, half * 2 + 3, h + 2)
  p.dot(lit ? 'flame' : 'slate', x, y, half * 2 + 1, h)
  p.dot(lit ? 'light' : 'stone', x, y, half * 2 + 1, Math.floor(h * 0.42))
  p.dot(lit ? 'trim' : 'shade', x, base - 2, half * 2 + 1, 2)
  p.dot('bark', cx, y, 1, h)
  p.dot('bark', x, y + Math.floor(h * 0.42), half * 2 + 1, 1)
  p.dot('ink', x - 3, base + 1, half * 2 + 7, 2)
  p.dot('trim', x - 3, base + 1, half * 2 + 7)
}

function door(p: Grid, x: number, ground: number, half: number, h: number) {
  const y = ground - h
  p.dot('ink', x - half - 2, y - 3, 2 * half + 5, h + 3)
  p.dot('wood', x - half, y - 1, 2 * half + 1, h + 1)
  for (let dx = -half; dx < half; dx += 3) p.dot('bark', x + dx, y, 1, h)
  p.dot('trim', x - half - 3, y - 4, half * 2 + 7)
  p.dot('tile', x - half, y - 1, half * 2 + 1)
  p.dot('bark', x - half, y + Math.floor(h * 0.64), half * 2 + 1, 2)
  p.dot('flame', x + half - 1, y + Math.floor(h * 0.56))
  p.dot('stone', x - half - 2, ground - 1, half * 2 + 5)
  p.dot('slate', x - half - 3, ground, half * 2 + 7)
}

function chimney({ grid: p, phase }: Brush, piece: Cottage) {
  const { x, y, width: w, height: h, lit = true } = piece
  const cx = x - Math.round(w * 0.29)
  const top = y - h
  p.dot('ink', cx - 4, top, 9, h * 0.6)
  p.dot('wood', cx - 3, top + 1, 7, h * 0.55)
  for (let j = 3; j < h * 0.5; j += 3) {
    p.dot('bark', cx - 3, top + j, 7)
    p.dot('tile', cx + 1 - (j % 2) * 3, top + j - 2, 3, 2)
  }
  p.dot('ink', cx - 5, top - 2, 11, 3)
  p.dot('stone', cx - 4, top - 2, 9)
  if (!lit) return
  for (let j = 0; j < 5; j++) {
    const drift = (phase / (Math.PI * 2) + j / 5) % 1
    const px = cx + drift * 9 + Math.sin(drift * 8) * 2
    const py = top - 5 - drift * 18
    if (drift < 0.8) p.oval(drift < 0.45 ? 'haze' : 'stone', px, py, 2 + drift * 2, 1 + drift)
    else p.dot('stone', px, py, 2)
  }
}

function roof({ grid: p, rnd }: Brush, piece: Cottage, edge: number) {
  const { x, width: w, roof = 'gable', height: h, y, snow = 0 } = piece
  const left = x - Math.floor(w / 2)
  const rise = edge - y + h
  // Staggered joints give the lower shingle rows their own rhythm.
  for (let j = 0; j < w; j++) {
    const u = j / (w - 1)
    const a = Math.abs(2 * u - 1)
    const elevation =
      roof === 'shed'
        ? u
        : roof === 'gambrel'
          ? 1 - (a < 0.62 ? a * 0.55 : 0.34 + (a - 0.62) * 1.74)
          : 1 - a
    const bx = left + j
    const top = edge - Math.round((rise - 3) * elevation) - 2
    const depth = edge - top + 1
    p.dot('ink', bx, top - 1, 1, depth + 2)
    const cap = roof === 'shed' ? depth - 1 : Math.min(depth - 1, Math.max(4, Math.round(rise / 4)))
    if (j > 0 && j < w - 1) {
      p.dot('bark', bx, top + 1, 1, depth - 1)
      for (let k = 2; k < depth; k += 4) p.dot('wood', bx, edge - k)
      p.dot('tile', bx, top, 1, cap)
      for (let k = 1; k < cap; k++)
        if ((edge - top - k) % 5 === 0 || (j + Math.floor((edge - top - k) / 5) * 4) % 8 === 0)
          p.dot('wood', bx, top + k)
      p.dot('trim', bx, top)
      if (rnd() < snow) p.dot('snow', bx, top - 1, 1, 1 + Math.round(snow * 2))
    }
  }
  if (roof !== 'shed' && rise >= 20 && w >= 64) windowPane(p, x, edge - 3, 7, 6, piece.lit ?? true)
  p.dot('ink', left, edge + 1, w, 2)
  p.dot('trim', left, edge, w, 1)
}

export function cabin(brush: Brush, piece: Cottage) {
  const { grid: p, rnd } = brush
  const { x, y, width: w, height: h, floors = 1, lit = true } = piece
  const left = x - Math.floor(w / 2) + 5
  const wall = w - 10
  const roofHeight = Math.min(h - 22 * floors, Math.round(h * 0.4), Math.round(w * 0.45))
  const edge = y - h + roofHeight
  const pitch = (y - edge) / floors
  if (piece.chimney !== false) chimney(brush, piece)
  p.dot('ink', left - 1, edge, wall + 2, y - edge + 1)
  for (let j = 0; j < y - edge - 2; j += 5) {
    p.dot('bark', left, edge + j, wall, 4)
    p.dot('wood', left, edge + j + 1, wall, 1)
    for (let i = 0; i < w / 24; i++) {
      const dx = Math.floor(rnd() * (wall - 5))
      p.dot('wood', left + dx, edge + j + 2 + rnd(), 1 + rnd() * 4)
    }
  }
  p.dot('slate', left, y - 2, wall, 2)
  for (let i = 0; i < wall - 4; i += 6) p.dot('stone', left + i, y - 2, 5, 1)
  for (const bx of [left, left + wall - 4]) {
    p.dot('ink', bx, edge, 4, y - edge)
    p.dot('wood', bx + 1, edge, 2, y - edge - 2)
    p.dot('tile', bx + 2, edge, 1, y - edge - 2)
  }
  const doorHalf = Math.min(9, Math.max(3, Math.floor(w / 14)))
  door(p, x, y, doorHalf, Math.min(34, Math.round(pitch * 0.68)))
  const wing = Math.floor((wall - 2 * doorHalf - 16) / 2)
  const windows = Math.max(1, Math.floor(wing / 24))
  const span = Math.floor(wing / windows)
  for (let j = 0; j < floors; j++) {
    const base = y - Math.round(j * pitch)
    if (j > 0) {
      p.dot('ink', left - 2, base, wall + 4, 3)
      p.dot('tile', left - 2, base, wall + 4)
      windowPane(
        p,
        x,
        base - 6,
        Math.min(doorHalf * 2 - 1, 13),
        Math.min(16, Math.floor(pitch * 0.44)),
        lit,
      )
    }
    if (span < 10) continue
    for (const sign of [-1, 1]) {
      for (let k = 0; k < windows; k++) {
        const cx = x + sign * (doorHalf + 4 + Math.round(span * (k + 0.5)))
        const h = Math.min(22, Math.floor(pitch * 0.46))
        windowPane(p, cx, base - Math.round(pitch * 0.23), Math.min(15, span - 5), h, lit)
      }
    }
  }
  roof(brush, piece, edge)
}

export function lantern({ grid: p, phase }: Brush, piece: Extract<ArtPiece, { kind: 'lantern' }>) {
  const { x, y, height: h, radius = 9, lit = true } = piece
  const cy = y - h + 5
  if (lit) {
    const spread = radius + Math.round(Math.sin(phase) * radius * 0.09)
    for (let j = -spread; j <= spread; j++) {
      for (let i = -spread; i <= spread; i++) {
        const d = i * i + j * j
        if (d >= spread * spread) continue
        if (d < spread * spread * 0.26) {
          if ((i + j) % 2 === 0) p.dot('trim', x + i, cy + j)
        } else if (i % 2 === 0 && j % 2 === 0 && (i + j) % 4 === 0) p.dot('tile', x + i, cy + j)
      }
    }
  }
  p.dot('ink', x - 2, cy + 4, 5, h - 8)
  p.dot('wood', x - 1, cy + 4, 2, h - 9)
  p.dot('trim', x + 1, cy + 5, 1, h - 10)
  p.dot('ink', x - 4, cy - 4, 9, 9)
  p.dot('wood', x - 3, cy - 3, 7, 7)
  p.dot(lit ? 'flame' : 'slate', x - 2, cy - 3, 5, 6)
  p.dot(lit ? 'light' : 'stone', x - 1, cy - 2, 3, lit && phase > 0 && phase <= Math.PI ? 4 : 3)
  p.dot('ink', x - 5, cy - 5, 11, 2)
  p.dot('trim', x - 4, cy - 5, 9)
  p.dot('wood', x - 4, cy + 4, 9)
}
