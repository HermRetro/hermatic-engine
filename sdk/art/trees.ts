import { chimney, entry, ink, porthole, wood } from './buildings.ts'
import type { Foliage } from './palette.ts'
import { noise, type Pixels } from './pixels.ts'

type Tree = (p: Pixels, c: Foliage, x: number, y: number, seed: number) => void

function roots(p: Pixels, x: number, y: number) {
  p.line(ink, x - 10, y, x - 5, y - 8)
  p.line(ink, x + 9, y, x + 4, y - 8)
}

// A slim trunk that spreads to the footing of the others where it enters the ground.
function stem(p: Pixels, x: number, y: number, height: number) {
  for (let i = 0; i < height; i++) {
    const half = Math.max(4, 6 - Math.floor(i / 2))
    p.rect(ink, x - half, y - i - 1, 2 * half)
    p.rect(wood, x - half + 1, y - i - 1, half - 1)
  }
  p.line(ink, x - 8, y, x - 4, y - 5)
  p.line(ink, x + 7, y, x + 3, y - 5)
}

/**
 * Overlapping tufts of leaves in an oval, each dark below and broken by light along its top, the
 * brightest to the west. In winter twigs show where most of them have come down.
 */
function clump(p: Pixels, c: Foliage, x: number, y: number, rx: number, ry: number, seed: number) {
  const rows = Math.round(ry / 3)
  if (!c.bare) p.oval(c.leaf, x, y + 1, rx * 0.85, ry * 0.8)
  for (let j = 0; j <= rows; j++) {
    const v = (2 * j) / rows - 1
    if (c.bare && v > 0.5) break
    const reach = (rx - 4) * Math.sqrt(1 - (v * 0.92) ** 2)
    const count = Math.max(1, Math.round(reach / 3))
    for (let i = 0; i <= count; i++) {
      const own = seed + j * 31
      const thin = c.bare && j > 0 && (v > 0 || i % count > 0)
      const u = (2 * i) / count - 1
      const dx = Math.round(u * reach + (noise(i, own) - 0.5) * 3)
      const dy = Math.round(v * (ry - 3) + (noise(i, own + 1) - 0.5) * 2)
      const r = (3 + noise(i, own + 2) * 2.4) * (thin ? 0.75 : 1)
      if (c.bare) {
        p.line(ink, x, y + ry * 0.7, x + dx, y + dy)
        // The last leaves hold on, and snow lies, along the top.
        if (thin && noise(i, own + 3) < 0.85) continue
      }
      p.oval(c.leaf, x + dx, y + dy + 1, r, r * 0.8)
      p.oval(c.moss, x + dx - 1, y + dy - 1, r * 0.8, r * 0.45)
      const lit = 0.75 - 0.4 * v - 0.35 * u
      for (let k = 0; k < 4; k++)
        if (noise(i * 4 + k, own + 4) < lit)
          p.rect(
            noise(i * 4 + k, own + 5) < lit - 0.75 ? c.sunlit : c.grass,
            x + dx - r + k * r * 0.5,
            y + dy - r * (k % 2 ? 0.8 : 0.4),
            2,
          )
    }
  }
}

const oak: Tree = (p, c, x, y, seed) => {
  const h = 56 + Math.round(noise(0, seed) * 22)
  p.rect(ink, x - 6, y - h, 12, h)
  p.rect(wood, x - 5, y - h, 4, h)
  roots(p, x, y)
  for (let j = 0; j < 8; j++) {
    const bx = x + Math.round(Math.sin(j * 4) * (33 - j * 3))
    const by = y - h + 16 - j * 5
    for (let k = -2; k <= 2; k++) p.line(ink, x + k, y - h + 31, bx + k, by)
    clump(p, c, bx, by, 19, 15, seed + j * 12)
  }
}

// A leaning trunk forks low and carries a wide, flat crown with fruit under it.
const orchard: Tree = (p, c, x, y, seed) => {
  const side = noise(1, seed) < 0.5 ? -1 : 1
  const fork = 26 + Math.round(noise(2, seed) * 10)
  roots(p, x, y)
  for (let i = 0; i < fork + 6; i++) {
    const lean = side * Math.round((i / fork) ** 2 * 7)
    const half = Math.max(3, 6 - Math.floor(i / 9))
    p.rect(ink, x + lean - half, y - i - 1, 2 * half)
    p.rect(wood, x + lean - half + 1, y - i - 1, half - 1)
  }
  const limbs = [
    [-34, 13, 15],
    [32, 17, 16],
    [-19, 27, 18],
    [16, 30, 19],
    [-2, 38, 17],
  ]
  const from = x + side * 7
  for (const [dx, up] of limbs)
    for (let k = -1; k <= 1; k++) p.line(ink, from + k, y - fork, x + dx + k, y - fork - up + 4)
  for (const [j, [dx, up, rx]] of limbs.entries()) {
    const cy = y - fork - up
    clump(p, c, x + dx, cy, rx, 9, seed + j * 12)
    for (let k = 0; k < 3 && !c.bare; k++) {
      const fx = x + dx + Math.round((noise(k, seed + j + 40) - 0.5) * rx * 1.4)
      p.rect(ink, fx - 1, cy + 4 + (k % 2) * 3, 4, 4)
      p.rect('#ffa94f', fx, cy + 4 + (k % 2) * 3, 2, 3)
      p.rect('#ffdc76', fx, cy + 4 + (k % 2) * 3)
    }
  }
}

// Ragged tiers, each lit along its west side and dark underneath.
const pine: Tree = (p, c, x, y, seed) => {
  c = { ...c, ...c.needles }
  const h = 88 + Math.round(noise(3, seed) * 26)
  stem(p, x, y, 18)
  const skirt = y - 11
  for (let j = 0; j < h - 11; j++) {
    const row = skirt - (h - 11) + j
    const tier = j % 13
    const half = 1 + j * 0.15 + tier * (0.35 + j / 260)
    const west = Math.round(half + noise(j, seed) * 2)
    const east = Math.round(half + noise(j, seed + 1) * 2)
    p.rect(tier > 10 ? c.deep : c.leaf, x - west, row, west + east + 1)
    if (tier > 10) continue
    p.rect(c.moss, x - west, row, west * (0.5 + noise(j, seed + 2) * 0.5))
    // Needles catch the light at the tips of each bough.
    if (tier > 4 && noise(j, seed + 4) < 0.6) p.rect(c.grass, x - west, row, 2 + tier / 4)
    if (tier === 9) p.rect(c.sunlit, x - west + 1, row - 1, 2)
    if (noise(j, seed + 5) < 0.4) p.rect(c.moss, x + east - 4, row, 3)
    if (c.snowed && tier > 3 && tier < 9) {
      p.rect(c.sunlit, x - west, row, 1 + west * (0.25 + noise(j, seed + 6) * 0.35))
      p.rect(c.grass, x + east * 0.65, row, 1 + east * 0.35)
    }
  }
}

// A slim flame of leaves, tuft over tuft up a straight stem.
const poplar: Tree = (p, c, x, y, seed) => {
  const h = 78 + Math.round(noise(4, seed) * 26)
  stem(p, x, y, 16)
  p.rect(ink, x - 2, y - h + 12, 4, h - 24)
  for (let up = 18, j = 0; up < h - 4; up += 8, j++) {
    const rx = 6 + 9 * Math.sin(Math.PI * Math.min(1, up / h) ** 0.8)
    clump(p, c, x + Math.round((noise(j, seed + 6) - 0.5) * 3), y - up, rx, 8, seed + j * 12)
  }
}

// Bark in wavering strands, from the roots up into the leaves.
function bark(p: Pixels, x: number, y: number, height: number, halfAt: (up: number) => number) {
  for (let up = 0; up < height; up++) {
    const half = Math.round(halfAt(up))
    p.rect(ink, x - half - 1, y - up - 1, 2 * half + 3)
    p.rect('#5a3344', x - half, y - up - 1, 2 * half + 1)
    for (let k = -4; k <= 4; k++) {
      const at = (k / 4.6) * half + 1.6 * Math.sin(up / 8 + k * 2)
      p.rect(k % 3 ? '#7a4549' : '#96584f', x + at, y - up - 1, 2)
    }
    p.rect('#c17a63', x - half, y - up - 1)
  }
}

/** An old tree with a room in its trunk: a door between the roots, windows and a stovepipe. */
export function hollow(p: Pixels, c: Foliage, x: number, y: number, seed: number, lit: boolean) {
  bark(p, x, y, 78, (up) => 25 + 12 * Math.exp(-up / 7) + Math.max(0, up - 58) * 0.4)
  for (const [dx, up] of [
    [-18, 45],
    [11, 59],
  ])
    porthole(p, x + dx, y - up, lit)
  entry(p, x, y)
  // A shelf of fungus keeps the rain off the door.
  p.rect(ink, x - 14, y - 41, 29, 6)
  p.rect('#e0a06a', x - 13, y - 40, 27, 3)
  p.rect('#ffe0a0', x - 13, y - 40, 27)
  chimney(p, x + 24, y - 100, 34)
  for (const [j, [dx, up, rx, ry]] of [
    [-34, 82, 25, 14],
    [36, 84, 24, 14],
    [0, 88, 30, 15],
    [-24, 101, 26, 15],
    [22, 103, 26, 14],
    [-3, 115, 25, 13],
  ].entries())
    clump(p, c, x + dx, y - up, rx, ry, seed + j * 12)
}

/** A dead trunk that broke off in a storm, with stubs of limbs and a level place on top. */
export function snag(p: Pixels, x: number, y: number, seed: number) {
  const h = 58 + Math.round(noise(6, seed) * 16)
  const side = noise(7, seed) < 0.5 ? -1 : 1
  roots(p, x, y)
  // Each limb leaves the trunk level, turns up and ends in a break.
  for (const [way, up, long] of [
    [side, h - 24, 19],
    [-side, h - 13, 12],
    [-side, 27, 8],
  ])
    for (let i = 0; i < long + 4; i++) {
      const rise = up + Math.round((i / long) ** 2 * long * 0.6)
      const thick = Math.max(2, 5 - Math.floor(i / 5))
      p.rect(ink, x + way * (i + 3), y - rise - 1, 1, thick + 2)
      p.rect('#96584f', x + way * (i + 3), y - rise)
      p.rect('#5a3344', x + way * (i + 3), y - rise + 1, 1, thick - 1)
    }
  bark(p, x, y, h, (up) => 5 + 4 * Math.exp(-up / 6))
  // One splinter stands where the rest tore away.
  for (let i = 0; i < 9; i++) p.rect(ink, x + side * 6 - 1, y - h - i, i < 5 ? 3 : 2)
  p.rect('#96584f', x + side * 6, y - h - 6, 1, 7)
  p.rect('#e0a06a', x - 4, y - h, 9)
  p.oval(ink, x - side, y - h * 0.55, 2, 3)
}

/** Trees of one footing and about one height, so any of them can hold a lantern where another did. */
export const trees: Record<string, Tree> = { oak, orchard, pine, poplar }
export const treeShapes = Object.keys(trees)
