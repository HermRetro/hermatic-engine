import { artKeys, type Role } from './profiles.ts'
import type { ArtPiece } from './types.ts'

const transparent = '.'.charCodeAt(0)
const code = { clear: transparent } as Record<Role | 'clear', number>
for (const role of Object.keys(artKeys) as Role[]) code[role] = artKeys[role].charCodeAt(0)

/** Each brush owns a random stream. Moving another piece cannot reroll this one. */
export function randomFor(seed: number, layer: string, piece: ArtPiece) {
  if (piece.seed !== undefined) seed = piece.seed
  else
    for (const ch of layer + '/' + piece.kind + '/' + piece.x + '/' + piece.y)
      seed = Math.imul(seed ^ ch.charCodeAt(0), 16777619)
  return () => {
    seed = (seed + 0x9e3779b9) | 0
    let x = Math.imul(seed ^ (seed >>> 16), 0x21f0aaad)
    x = Math.imul(x ^ (x >>> 15), 0x735a2d97)
    return ((x ^ (x >>> 15)) >>> 0) / 4294967296
  }
}

export class Grid {
  private width: number
  private height: number
  private cells: Uint8Array
  constructor(width: number, height: number) {
    this.width = width
    this.height = height
    this.cells = new Uint8Array(width * height).fill(transparent)
  }

  dot(role: Role | 'clear', x: number, y: number, w = 1, h = 1) {
    const left = Math.round(x),
      top = Math.round(y)
    const start = Math.max(0, left),
      end = Math.min(this.width, left + Math.round(w))
    if (start >= end) return
    const bottom = Math.min(this.height, top + Math.round(h))
    const ink = code[role]
    for (let j = Math.max(0, top); j < bottom; j++) {
      const offset = j * this.width
      this.cells.fill(ink, offset + start, offset + end)
    }
  }

  line(role: Role, x: number, y: number, ex: number, ey: number, w = 1) {
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(ex - x), Math.abs(ey - y))))
    for (let i = 0; i <= steps; i++)
      this.dot(role, x + ((ex - x) * i) / steps, y + ((ey - y) * i) / steps, w, w)
  }

  oval(role: Role, x: number, y: number, rx: number, ry: number) {
    const half = Math.max(1, Math.round(ry))
    for (let j = -half; j <= half; j++) {
      const span = Math.round(rx * Math.sqrt(1 - (j * j) / (half * half)))
      this.dot(role, x - span, y + j, span * 2 + 1)
    }
  }

  stamp(piece: Extract<ArtPiece, { kind: 'stamp' }>) {
    const { x, y, rows, flipX, flipY } = piece
    for (let j = 0; j < rows.length; j++) {
      const destY = y + (flipY ? rows.length - j - 1 : j)
      if (destY < 0 || destY >= this.height) continue
      const row = rows[j]
      for (let i = 0; i < row.length; i++) {
        const destX = x + (flipX ? row.length - i - 1 : i)
        if (destX >= 0 && destX < this.width && row[i] !== '.')
          this.cells[destY * this.width + destX] = row.charCodeAt(i)
      }
    }
  }

  rows() {
    const rows: string[] = []
    for (let i = 0; i < this.cells.length; i += this.width)
      rows.push(String.fromCharCode(...this.cells.subarray(i, i + this.width)))
    return rows
  }
}

export interface Brush {
  grid: Grid
  rnd: () => number
  phase: number
}
