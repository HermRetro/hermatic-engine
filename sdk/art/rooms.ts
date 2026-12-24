import { seedOf } from '../simulation/environment.ts'
import { indoors } from '../world/traits.ts'
import type { Region } from '../world/types.ts'
import { ink, strut, trim } from './buildings.ts'
import { type ArtCache, TILE } from './cache.ts'
import { Cavern, type Bed } from './caverns.ts'
import { books, bundle, jar, plate } from './furniture.ts'
import { cord } from './joinery.ts'
import { lamplight, type Light } from './light.ts'
import type { Glazing, Outlook } from './outlook.ts'
import type { Palette } from './palette.ts'
import { noise, type Pixels } from './pixels.ts'
import { hides, type Front } from './setting.ts'
import { wainscot } from './walls.ts'

export type Interior = 'cabin' | 'cave'
export const interiors = ['cabin', 'cave'] as const satisfies readonly Interior[]

type Furnishing = 'window' | 'shelves' | 'dresser' | 'chart' | 'pegs' | 'bare'
const furniture: readonly Furnishing[] = ['shelves', 'dresser', 'shelves', 'chart', 'pegs']

const bayWidth = 120

/** The back wall of an interior: what stands along it, what lights it and what shows through its windows. */
export class Room {
  readonly floor: number
  private cavern?: Cavern
  private seed: number
  private fronts: Front[]
  private outlook: Outlook

  /** `fronts` are the things that stand before the wall, which it leaves room for. */
  constructor(region: Region, seed: number, fronts: Front[], outlook: Outlook) {
    this.floor = Math.round(region.bounds.bottom - 70)
    this.seed = seedOf(seed, region.id)
    this.fronts = fronts
    this.outlook = outlook
    if (indoors(region) === 'cave') this.cavern = new Cavern(this.floor, this.seed, fronts)
  }

  private post(i: number) {
    return !hides(this.fronts, this.floor, i * bayWidth - 8, i * bayWidth + 8, 30)
  }

  private bay(i: number): Furnishing {
    const x = i * bayWidth
    if (hides(this.fronts, this.floor, x + 38, x + 82, 44)) return 'bare'
    const pick = noise(i, this.seed + 21)
    // Windows and furniture take turns, with a change here and there.
    if (i % 2 === 0) return pick < 0.85 ? 'window' : 'chart'
    return furniture[Math.floor(pick * furniture.length)]
  }

  /** Paint the wall in world-anchored tiles. */
  paint(p: Pixels, strips: ArtCache, c: Palette, x: number, y: number, bed: Bed, lit = true) {
    const { floor } = this
    for (let top = Math.floor(y / TILE) * TILE; top < y + p.ctx.canvas.height; top += TILE)
      strips.paint(p, 'room' + (lit ? '' : '/dark') + top, x, top - y, TILE, (b, left, right) =>
        this.cavern
          ? this.cavern.paint(b, c, left, right, floor - top, (x) => {
              const foot = bed(x)
              return foot === undefined ? undefined : foot - top
            })
          : this.wall(b, left, right, floor - top, lit),
      )
  }

  /** The lamps on the posts, or the glowing seams of a cave, in world pixels. */
  lamps(left: number, right: number, bed: Bed) {
    if (this.cavern) return this.cavern.lights(left, right, bed)
    const lights: Light[] = []
    for (let i = Math.floor((left - 60) / bayWidth); i <= Math.ceil((right + 60) / bayWidth); i++)
      if (this.post(i))
        lights.push({
          x: i * bayWidth + 1,
          y: this.floor - 89,
          radius: 52,
          color: lamplight,
          power: 0.9,
        })
    return lights
  }

  /** The panes or cracks that daylight comes in by, from the middle of the sill. */
  panes(left: number, right: number) {
    if (this.cavern) return this.cavern.shafts(left, right)
    const found: { x: number; y: number; half: number; floor: number }[] = []
    for (let i = Math.ceil((left - 88) / bayWidth); i * bayWidth + 32 < right; i++)
      if (this.bay(i) === 'window')
        found.push({ x: i * bayWidth + 60, y: this.floor - 60, half: 24, floor: this.floor })
    return found
  }

  /** Glaze the windows with the hour and the land outside. Panes change every frame and stay out of the wall tiles. */
  windows(view: Glazing, left: number, right: number) {
    if (this.cavern) return
    const { p } = view
    const y = this.floor - 112
    for (let i = Math.ceil((left - 88) / bayWidth); i * bayWidth + 32 < right; i++) {
      if (this.bay(i) !== 'window') continue
      const x = i * bayWidth + 32
      this.outlook.paint(view, x, y, this.seed + i)
      for (const dx of [17, 37]) p.rect('#543548', x + dx, y, 3, 68)
      p.rect('#543548', x, y + 32, 56, 3)
    }
  }

  /** Whatever moves along the wall. */
  stir(p: Pixels, c: Palette, left: number, right: number, bed: Bed, time: number) {
    this.cavern?.pour(p, c, left, right, bed, time)
  }

  private wall(p: Pixels, left: number, right: number, floor: number, lit: boolean) {
    p.rect('#3a273d', left, 0, right - left, p.ctx.canvas.height)
    // Start at the last visible plank even in a room millions of pixels tall.
    const first = floor - 12 - Math.max(0, Math.ceil((floor - 12 - TILE) / 11)) * 11
    for (let y = first; y >= -10; y -= 11) {
      p.rect('#694049', left, y, right - left, 10)
      p.rect('#865455', left, y, right - left, 1)
      // Knots and the ends of boards break up the courses.
      const row = Math.round((floor - 12 - y) / 11)
      for (let k = Math.floor(left / 47); k * 47 < right; k++) {
        const x = k * 47 + Math.floor(noise(k * 31 + row, this.seed) * 40)
        p.rect('#4a2f42', x, y, 1, 10)
        if (noise(k + row * 17, this.seed + 3) < 0.4) p.rect('#573646', x - 14, y + 5, 7)
      }
    }
    if (floor <= 0) return
    if (noise(0, this.seed) < 0.5) {
      // Boards line up across tiles.
      const from = Math.floor(left / 9) * 9
      wainscot({ p, view: { left, right }, left: from, right, bottom: floor }, 34)
    }
    for (let i = Math.floor(left / bayWidth) - 1; i <= Math.ceil(right / bayWidth); i++) {
      const x = i * bayWidth
      if (this.post(i)) {
        p.rect('#362139', x - 8, 0, 15, floor)
        p.rect('#69404b', x - 7, 0, 12, floor)
        p.rect('#956150', x - 7, 0, 3, floor)
        p.rect('#4b2d41', x + 3, 0, 2, floor)
        for (const side of [-1, 1]) strut(p, x + side * 7, floor - 122, side, 15)
        p.rect('#362139', x - 10, floor - 7, 19, 7)
        p.rect('#956150', x - 9, floor - 6, 17, 2)
        p.rect('#382635', x, floor - 104, 2, 7)
      }
      if (floor - 120 > TILE) continue
      furnish[this.bay(i)](p, x, floor, i, this.seed)
      if (noise(i, this.seed + 8) < 0.4) garland(p, x + 22, floor - 135, i, this.seed)
      if (!this.post(i)) continue
      p.rect(ink, x - 6, floor - 99, 14, 21)
      const [frame, pane, flame] = lit
        ? ['#e57939', '#ffdf7e', '#fff5ce']
        : ['#7d4a47', '#45405c', '#5d5a78']
      p.rect(frame, x - 5, floor - 97, 12, 17)
      p.rect(pane, x - 3, floor - 95, 8, 13)
      p.rect(flame, x - 1, floor - 92, 4, 7)
    }
    p.rect('#452639', left, floor - 152, right - left, 16)
    p.rect('#5c3445', left, floor - 150, right - left, 9)
    p.rect('#9d5f4a', left, floor - 152, right - left, 2)
    p.rect('#7d4a47', left, floor - 139, right - left, 3)
  }
}

// Herbs and onions drying on a string under the beam.
function garland(p: Pixels, x: number, y: number, i: number, seed: number) {
  const at = cord(p, x, y, x + 76, 9)
  for (const [k, dx] of [13, 29, 46, 62].entries()) {
    const top = at(x + dx) + 1
    if (noise(i * 5 + k, seed + 9) < 0.25) {
      p.oval(ink, x + dx, top + 6, 4, 5)
      p.oval(trim, x + dx, top + 6, 3, 4)
      p.rect('#ffcc87', x + dx - 1, top + 4, 2, 2)
    } else bundle(p, x + dx, top, 9 + noise(k, seed + 10) * 5, k)
  }
}

// Three boards in a case, each stocked from its foot at y.
function cabinet(p: Pixels, x: number, floor: number, stock: (y: number, j: number) => void) {
  p.rect('#35283c', x + 28, floor - 116, 64, 78)
  p.rect('#7d4a47', x + 28, floor - 116, 64, 2)
  for (const dx of [28, 89]) p.rect('#7d4a47', x + dx, floor - 116, 3, 78)
  p.rect('#452639', x + 28, floor - 38, 64, 4)
  p.rect('#b77351', x + 24, floor - 41, 72, 4)
  for (let j = 0; j < 3; j++) {
    const y = floor - 93 + j * 23
    p.rect('#9e5f50', x + 30, y, 60, 4)
    stock(y, j)
  }
}

/** Paint one bay of a cabin wall, between the posts at x and the next one. */
const furnish: Record<
  Furnishing,
  (p: Pixels, x: number, floor: number, i: number, seed: number) => void
> = {
  bare() {},
  window(p, x, floor) {
    p.rect('#35283c', x + 28, floor - 116, 64, 78)
    p.rect('#7d4a47', x + 26, floor - 118, 68, 3)
    p.rect('#a4684f', x + 26, floor - 118, 68)
    for (const dx of [26, 91]) p.rect('#7d4a47', x + dx, floor - 117, 3, 76)
    p.rect('#b77351', x + 24, floor - 41, 72, 4)
    p.rect('#452639', x + 26, floor - 37, 68, 2)
  },
  shelves(p, x, floor, i, seed) {
    cabinet(p, x, floor, (y, j) => books(p, x + 33, y, 55, 17, seed + i * 7 + j))
  },
  dresser(p, x, floor, i, seed) {
    cabinet(p, x, floor, (y, j) => {
      for (let k = 0; k < 4; k++) {
        const at = x + 39 + k * 14
        if (noise(j * 4 + k, i + seed + 4) < 0.5) plate(p, at, y, k)
        else jar(p, at - 3, y, Math.floor(noise(j * 4 + k, i + seed + 5) * 5))
      }
    })
  },
  // A sea chart in a frame.
  chart(p, x, floor, i, seed) {
    const [left, top] = [x + 32, floor - 108]
    p.rect(ink, left - 2, top - 2, 60, 46)
    p.rect('#a4684f', left, top, 56, 42)
    p.rect('#d8bd8a', left + 3, top + 3, 50, 36)
    p.rect('#efdcae', left + 3, top + 3, 50, 2)
    for (let dx = 0; dx < 46; dx++) {
      const shore = Math.round(
        13 + 5 * Math.sin((dx + (seed % 50)) / 6) + 3 * noise(dx >> 2, seed + i + 6),
      )
      p.rect('#7ba694', left + 5 + dx, top + 5, 1, shore)
      p.rect('#4c7685', left + 5 + dx, top + 5 + shore)
    }
    for (let k = 0; k < 8; k++) p.rect('#bc303e', left + 9 + k * 5, top + 36 - k * 2, 3)
    p.rect('#bc303e', left + 46, top + 19, 5)
    p.rect('#bc303e', left + 48, top + 17, 1, 5)
  },
  // A rail with a coat, a coil of rope and pans.
  pegs(p, x, floor) {
    const y = floor - 104
    p.rect('#452639', x + 26, y, 68, 6)
    p.rect('#a4684f', x + 27, y + 1, 66, 2)
    for (const dx of [38, 60, 80]) p.rect('#ffcc87', x + dx, y + 3, 2, 4)
    for (let j = 0; j < 34; j++) {
      const half = 4 + Math.min(4, j) + Math.floor(j / 9)
      p.rect(ink, x + 39 - half - 1, y + 7 + j, 2 * half + 3)
      p.rect('#3f5a78', x + 39 - half, y + 7 + j, 2 * half + 1)
      p.rect('#58799a', x + 39 - half, y + 7 + j, half * 0.7)
      if (j > 4) p.rect(ink, x + 39, y + 7 + j)
    }
    p.oval('#c9895d', x + 61, y + 17, 9, 10)
    p.oval('#7b5a66', x + 61, y + 17, 7, 8)
    p.oval('#ead4a0', x + 61, y + 17, 6, 7)
    p.oval('#694049', x + 61, y + 18, 4, 5)
    p.rect(ink, x + 80, y + 6, 2, 13)
    p.oval(ink, x + 81, y + 24, 8)
    p.oval('#8b5652', x + 81, y + 24, 6)
    p.oval(trim, x + 80, y + 23, 4)
  },
}
