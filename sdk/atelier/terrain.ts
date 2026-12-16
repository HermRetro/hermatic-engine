import type { Brush } from './grid.ts'
import type { ArtPiece } from './types.ts'

export function cliff({ grid: p, rnd }: Brush, piece: Extract<ArtPiece, { kind: 'cliff' }>) {
  const { x, y, width: w, height: h, snow = 0, moss = 0.5 } = piece
  const left = x - Math.floor(w / 2),
    top = y - h + 1
  p.dot('ink', left, top, w, h)
  // Broad, angular strata behind the fine cracks and isolated glints.
  for (let i = 0; i < w;) {
    const span = Math.round(3 + rnd() * 12)
    const cut = Math.floor(h * (0.25 + 0.54 * rnd()))
    const slope = rnd() - 0.5
    for (let j = 0; j < span && i + j < w; j++) {
      const depth = Math.min(h, Math.max(1, Math.round(cut + j * slope)))
      const bx = left + i + j
      p.dot('shade', bx, top, 1, depth)
      p.dot('slate', bx, top, 1, Math.round(depth * (j > span * 0.8 ? 0.35 : 0.18)))
      if (j === 0) p.dot('slate', bx, top, 1, depth)
      if (j === span - 1) p.dot('ink', bx, top + 2, 1, depth - 2)
      if (depth < h - 3 && rnd() < 0.3) p.dot('shade', bx, top + depth + 2, 1, 2)
    }
    i += span
  }
  for (let i = 0; i < w; i++) {
    const bx = left + i
    const overgrown = rnd() < moss
    const capped = rnd() < snow
    const lip = capped ? 'haze' : overgrown ? 'leaf' : 'stone'
    p.dot(lip, bx, top, 1, Math.min(h, Math.round(2 + rnd() * 3)))
    p.dot(capped ? 'snow' : overgrown ? 'moss' : 'trim', bx, top)
    if (overgrown && rnd() < 0.21) {
      const length = Math.min(h, Math.round(6 + rnd() * 18))
      for (let j = 2; j < length; j++) {
        const dx = Math.min(left + w - 1, bx + Math.round(0.5 + 0.5 * Math.sin(j * 0.5)))
        p.dot('pine', dx, top + j)
        if (j % 3 === 1) p.dot(j % 2 ? 'leaf' : 'moss', bx, top + j)
      }
    }
  }
}

export function block({ grid: p, rnd }: Brush, piece: Extract<ArtPiece, { kind: 'block' }>) {
  const { x, y, width: w, height: h, color, detail = 'shade', texture = 'flat' } = piece
  p.dot(color, x, y, w, h)
  if (texture === 'flat') return
  for (let j = 0; j < h; j++) {
    if (texture === 'dither') {
      for (let i = j % 2; i < w; i += 2) p.dot(detail, x + i, y + j)
    } else if (j % 5 === 4) p.dot(detail, x, y + j, w)
    else if (texture === 'brick') {
      for (let i = (Math.floor(j / 5) % 2) * 5; i < w; i += 10) p.dot(detail, x + i, y + j)
    } else if (j % 2 === 1) {
      for (let i = 0; i < w / 16; i++) {
        const dx = Math.floor(rnd() * w)
        p.dot(detail, x + dx, y + j, Math.min(w - dx, 1 + Math.floor(rnd() * 5)))
      }
    }
  }
}
