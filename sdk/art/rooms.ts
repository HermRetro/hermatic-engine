import type { Environment } from '../simulation/types.ts'
import { mix as scramble } from '../simulation/environment.ts'
import { indoors } from '../world/traits.ts'
import type { CompiledWorld, Region } from '../world/types.ts'
import { strut } from './buildings.ts'
import { type ArtCache, type Canvas, TILE } from './cache.ts'
import { crystal, lamplight, type Light } from './light.ts'
import { paletteFor, type Palette } from './palette.ts'
import { noise, Pixels } from './pixels.ts'
import {
  conifers,
  dunes,
  islands,
  mountains,
  waters,
  type Backdrop,
  type Horizon,
  type Layer,
  type Shade,
} from './scenery.ts'
import type { Front } from './setting.ts'
import { airOf, type Heavens, hex, hourPalette, mix, pane, rgb } from './sky.ts'

export type Interior = 'cabin' | 'cave'
export const interiors = ['cabin', 'cave'] as const satisfies readonly Interior[]

/** The height of a cave's ground in one column, if there is any. */
type Bed = (x: number) => number | undefined

/** What the windows of a room look out on. */
interface Outlook {
  backdrop: Backdrop
  palette: Palette
}

interface Glazing {
  p: Pixels
  cache: ArtCache
  heavens: Heavens
  horizon: Horizon
  environment: Environment
  storm: number
}

type Furnishing = 'window' | 'shelves' | 'dresser' | 'chart' | 'pegs' | 'bare'
const furniture: readonly Furnishing[] = ['shelves', 'dresser', 'shelves', 'chart', 'pegs']

const bayWidth = 120
// Pillars stand about every 230 pixels, most of them with a crystal seam nearby.
const pillarWidth = 230

// The nearest place outdoors by way of doors and stairs.
function outside(map: CompiledWorld, from: Region) {
  const queue = [from.id]
  for (const id of queue) {
    const region = map.regions.get(id)!
    if (region.kind === 'outdoor') return region
    for (const link of map.world.links) {
      const ends = [link.from, link.to].map((end) => map.entities.get(end)!.region)
      if (ends.includes(id)) queue.push(...ends.filter((end) => !queue.includes(end)))
    }
  }
}

/** The back wall of an interior: what stands along it, what lights it and what shows through its windows. */
export class Room {
  readonly floor: number
  private kind: Interior
  private seed: number
  private fronts: Front[]
  private outlook: Outlook
  private chosen: Partial<Palette>

  /** `fronts` are the things that stand before the wall, which it leaves room for. */
  constructor(
    map: CompiledWorld,
    region: Region,
    seed: number,
    fronts: Front[],
    chosen: Partial<Palette>,
  ) {
    this.floor = Math.round(region.bounds.bottom - 70)
    this.kind = indoors(region) || 'cabin'
    // Every room is furnished in its own way.
    this.seed = [...region.id].reduce((n, letter) => scramble(n, letter.codePointAt(0)!), seed)
    this.fronts = fronts
    this.chosen = chosen
    const land = outside(map, region)
    this.outlook = {
      backdrop: (land?.backdrop ?? 'lake') as Backdrop,
      palette: { ...paletteFor(land?.theme), ...chosen },
    }
  }

  // Whether something at least this tall stands before some columns of the wall.
  private hidden(left: number, right: number, tall: number) {
    const { floor } = this
    return this.fronts.some(
      (front) =>
        front.right >= left &&
        front.left <= right &&
        front.bottom > floor - 60 &&
        front.top <= floor - tall,
    )
  }

  private post(i: number) {
    return !this.hidden(i * bayWidth - 8, i * bayWidth + 8, 30)
  }

  private bay(i: number): Furnishing {
    const x = i * bayWidth
    if (this.hidden(x + 38, x + 82, 44)) return 'bare'
    const pick = noise(i, this.seed + 21)
    // Windows and furniture take turns, with a change here and there.
    if (i % 2 === 0) return pick < 0.85 ? 'window' : 'chart'
    return furniture[Math.floor(pick * furniture.length)]
  }

  private pillar(i: number) {
    const x = i * pillarWidth + Math.floor(noise(i, this.seed + 2) * 60)
    return this.hidden(x - 26, x + 26, 24) ? undefined : x
  }

  private seam(i: number) {
    const x = i * pillarWidth + Math.floor(noise(i, this.seed + 2) * 60) + 78
    return noise(i, this.seed + 11) < 0.25 || this.hidden(x - 28, x + 28, 12) ? undefined : x
  }

  /** Paint the wall in world-anchored tiles. */
  paint(p: Pixels, strips: ArtCache, c: Palette, x: number, y: number, bed: Bed) {
    const { floor } = this
    for (let top = Math.floor(y / TILE) * TILE; top < y + p.ctx.canvas.height; top += TILE)
      strips.paint(p, 'room' + top, x, top - y, TILE, (b, left, right) =>
        this.kind === 'cave'
          ? this.rock(b, c, left, right, floor - top, (x) => (bed(x) ?? Infinity) - top)
          : this.wall(b, left, right, floor - top),
      )
  }

  /** The lamps on the posts, or the glowing seams of a cave, in world pixels. */
  lamps(left: number, right: number, bed: Bed) {
    const lights: Light[] = []
    if (this.kind === 'cave') {
      for (
        let i = Math.floor((left - 200) / pillarWidth);
        i <= Math.ceil((right + 80) / pillarWidth);
        i++
      ) {
        const x = this.seam(i)
        const foot = x === undefined ? undefined : bed(x)
        if (foot !== undefined)
          lights.push({ x: x!, y: foot - 20, radius: 64, color: crystal, power: 0.8, flicker: 0.5 })
      }
      return lights
    }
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

  /** Glaze the windows with the hour and the land outside. Panes change every frame and stay out of the wall tiles. */
  windows({ p, cache, heavens, horizon, environment, storm }: Glazing, left: number, right: number) {
    if (this.kind === 'cave') return
    const { seed, chosen } = this
    const { backdrop, palette } = this.outlook
    const air = airOf(palette, environment, storm, chosen)
    const tint = hourPalette(palette, air)
    const shades = horizon.shades(palette, air.night)
    const y = this.floor - 112
    for (let i = Math.ceil((left - 88) / bayWidth); i * bayWidth + 32 < right; i++) {
      if (this.bay(i) !== 'window') continue
      const x = i * bayWidth + 32
      pane({ p, heavens, air, seed }, x, y, 56, 42)
      p.rect(tint.haze, x, y + 42, 56, 26)
      if (waters[backdrop] === 'open') {
        p.rect(tint.sea, x, y + 48, 56, 20)
        p.rect(tint.foam, x, y + 48, 56)
        for (let k = 0; k < 4; k++)
          p.rect(
            tint.foam + '70',
            x + 3 + noise(k, seed + i) * 38,
            y + 51 + k * 4,
            5 + noise(k, seed) * 9,
          )
      }
      const id = ['view', i, ...Object.values(shades).map(({ tone }) => tone)].join('/')
      const land = cache.tile(p, id, 56, 40, (tile: Canvas) =>
        countryside(new Pixels(tile.getContext('2d') as Pixels['ctx'], x, 0), backdrop, shades, x, seed),
      )
      if (land) p.ctx.drawImage(land, x - p.originX, y + 28 - p.originY)
      for (const dx of [17, 37]) p.rect('#543548', x + dx, y, 3, 68)
      p.rect('#543548', x, y + 32, 56, 3)
    }
  }

  private wall(p: Pixels, left: number, right: number, floor: number) {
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
    if (noise(0, this.seed) < 0.5) this.panelling(p, left, right, floor)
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
      p.rect('#29233e', x - 6, floor - 99, 14, 21)
      p.rect('#e57939', x - 5, floor - 97, 12, 17)
      p.rect('#ffdf7e', x - 3, floor - 95, 8, 13)
      p.rect('#fff5ce', x - 1, floor - 92, 4, 7)
    }
    p.rect('#452639', left, floor - 152, right - left, 16)
    p.rect('#5c3445', left, floor - 150, right - left, 9)
    p.rect('#9d5f4a', left, floor - 152, right - left, 2)
    p.rect('#7d4a47', left, floor - 139, right - left, 3)
  }

  // Upright boards under a rail.
  private panelling(p: Pixels, left: number, right: number, floor: number) {
    p.rect('#4a2f42', left, floor - 34, right - left, 34)
    for (let x = Math.floor(left / 10) * 10; x < right; x += 10) {
      p.rect('#74474c', x + 1, floor - 30, 9, 30)
      p.rect('#8b5652', x + 1, floor - 30, 1, 30)
    }
    p.rect('#a4684f', left, floor - 34, right - left, 1)
    p.rect('#7d4a47', left, floor - 33, right - left, 3)
  }

  // A cavern that opens into depth: masses of rock from the roof and the floor, each paler than the one before it.
  private rock(
    p: Pixels,
    c: Palette,
    left: number,
    right: number,
    floor: number,
    under: (x: number) => number,
  ) {
    const { seed } = this
    const { height } = p.ctx.canvas
    const ceiling = floor - 150
    const tone = (t: number) => hex(mix(rgb(c.deep), rgb(c.ridge), t))
    p.rect(c.deep, left, 0, right - left, height)
    p.rect(tone(0.62), left, ceiling, right - left, 150)
    const swell = (x: number, k: number, length: number) =>
      Math.sin((x + (seed % 997) + k * 171) / length) +
      0.5 * Math.sin((x + k * 59) / (length * 0.37)) +
      0.7 * noise(Math.floor(x / 6), seed + k)
    for (let x = Math.floor(left / 2) * 2; x < right; x += 2) {
      for (const [k, [t, hang, rise]] of [
        [0.47, 62, 46],
        [0.33, 42, 30],
        [0.2, 23, 16],
      ].entries()) {
        const roof = Math.round(hang + 13 * swell(x, k, 47 + k * 14))
        const hill = Math.round(rise + 9 * swell(x, k + 5, 39 + k * 11))
        p.rect(tone(t), x, ceiling, 2, roof)
        p.rect(tone(t), x, floor - hill, 2, hill)
        if (k) p.rect(tone(t + 0.1), x, floor - hill, 2, 1)
      }
    }
    for (let i = Math.floor(left / 17) - 2; i <= Math.ceil(right / 17) + 2; i++) {
      this.dripstone(p, c, i, ceiling, tone)
      this.spire(p, i, under, tone)
    }
    for (let i = Math.floor(left / pillarWidth) - 1; i <= Math.ceil(right / pillarWidth); i++) {
      const x = this.pillar(i)
      if (x !== undefined) this.column(p, c, x, ceiling, Math.min(height, under(x) + 6), under(x))
    }
    for (let i = Math.floor(left / 23) - 1; i <= Math.ceil(right / 23) + 1; i++) {
      const grain = noise(i, seed + 5)
      const x = i * 23 + Math.floor(grain * 14)
      const foot = under(x)
      if (grain < 0.3 || foot > height + 20) continue
      const size = Math.floor(4 + grain * 11)
      p.oval(c.deep, x + 1, foot - size * 0.4, size + 1, size * 0.62)
      p.oval(c.soil, x, foot - size * 0.4, size, size * 0.6)
      p.rect(c.stone, x - size * 0.6, foot - size * 0.95, size * 0.8, 2)
    }
    for (let i = Math.floor(left / pillarWidth) - 1; i <= Math.ceil(right / pillarWidth); i++) {
      const seam = this.seam(i)
      if (seam === undefined || under(seam) > height + 60) continue
      for (const [k, [dx, tall, half, lean]] of [
        [-15, 22, 4, -9],
        [16, 28, 5, 9],
        [1, 50, 9, 2],
        [-24, 11, 3, -5],
        [25, 14, 3, 5],
      ].entries())
        shard(p, c, seam + dx, under(seam + dx) + 1, tall + noise(i * 7 + k, seed + 3) * 9, half, lean)
    }
    // Solid rock over the vault.
    p.rect('#0b0a1c', left, 0, right - left, Math.max(0, ceiling))
    for (let x = Math.floor(left / 5) * 5; x < right; x += 5)
      p.rect('#0b0a1c', x, ceiling, 5, 2 + noise(Math.floor(x / 5), seed + 4) * 9)
  }

  // Long tapered stones, in clusters, lit along one side.
  private dripstone(p: Pixels, c: Palette, i: number, ceiling: number, tone: (t: number) => string) {
    const grain = noise(i, this.seed + 6)
    if (noise(Math.floor(i / 4), this.seed + 7) < 0.3 && grain < 0.7) return
    const x = i * 17 + Math.floor(grain * 11)
    const near = grain > 0.45
    const tall = Math.floor(near ? 16 + grain * 42 : 10 + grain * 40)
    const half = Math.floor(3 + tall / 8)
    for (let y = 0; y < tall; y++) {
      const w = Math.round(half * (1 - y / tall) ** 0.8)
      const at = x + Math.round((y / tall) * 2)
      p.rect(near ? c.soil : tone(0.22), at - w, ceiling + y, 2 * w + 1)
      p.rect(near ? c.stone : tone(0.32), at - w, ceiling + y, Math.ceil(w / 2))
      if (near) p.rect(c.deep, at + w, ceiling + y)
    }
  }

  // Stones that grow from the floor of the cavern behind the path.
  private spire(p: Pixels, i: number, under: (x: number) => number, tone: (t: number) => string) {
    const grain = noise(i, this.seed + 12)
    if (grain < 0.55) return
    const x = i * 17 + Math.floor(grain * 13)
    const tall = Math.floor(14 + (grain - 0.55) * 70)
    for (let y = 0; y < tall; y++) {
      const w = Math.round((tall / 7) * (1 - y / tall) ** 0.8)
      p.rect(tone(0.12), x - w, under(x) - y, 2 * w + 1)
      p.rect(tone(0.3), x - w, under(x) - y, Math.ceil(w / 2))
    }
  }

  // It flares where it meets the floor and the roof. Over a pit it runs down out of sight.
  private column(p: Pixels, c: Palette, x: number, ceiling: number, bottom: number, foot: number) {
    const grain = (y: number, k: number) => noise(Math.floor((y - ceiling) / 7) * 3 + k, this.seed + x)
    for (let y = Math.max(0, ceiling); y < bottom; y++) {
      const flare = 22 * Math.exp((ceiling - y) / 13) + 18 * Math.exp((y - foot) / 9)
      const sway = Math.round(3 * Math.sin((y - ceiling) / 21 + x))
      const west = Math.round(9 + flare + grain(y, 0) * 3) - sway
      const east = Math.round(9 + flare + grain(y, 1) * 3) + sway
      p.rect(c.deep, x - west - 1, y, west + east + 3)
      p.rect(c.soil, x - west, y, west + east + 1)
      p.rect(c.stone, x - west, y, (west + east) * 0.32)
      // Short ledges catch the light, each over a crack.
      const step = (y - ceiling) % 7
      const at = x - west + Math.round(grain(y, 2) * (west + east) * 0.6)
      if (step === 0 && grain(y, 2) < 0.75) p.rect(c.deep, at, y, 5 + grain(y, 1) * 12)
      if (step === 1 && grain(y, 2) < 0.3) p.rect('#ba886e', at, y, 3 + grain(y, 1) * 6)
    }
  }
}

// Three faces from a lit edge to the shade, cut to a point.
function shard(
  p: Pixels,
  c: Palette,
  x: number,
  foot: number,
  tall: number,
  half: number,
  lean: number,
) {
  tall = Math.round(tall)
  const [sea, foam, deep] = [c.sea, c.foam, c.deep].map(rgb)
  const [bright, face, shade] = [mix(sea, foam, 0.5), mix(sea, foam, 0.15), mix(sea, deep, 0.4)].map(hex)
  // The body widens a little up to where the point begins.
  const crown = tall * 0.3
  for (let y = 0; y < tall; y++) {
    const left = tall - y
    const w =
      left < crown ? Math.round((half * left) / crown) : Math.round(half * (0.7 + (0.3 * y) / tall))
    const at = x + Math.round((lean * y) / tall)
    const edge = at - w + Math.round(w * 0.7)
    p.rect(c.deep, at - w - 1, foot - y - 1, 2 * w + 3)
    p.rect(shade, at - w, foot - y - 1, 2 * w + 1)
    p.rect(face, at - w, foot - y - 1, Math.round(w * 1.35))
    p.rect(bright, at - w, foot - y - 1, edge - (at - w))
    p.rect(c.foam, edge, foot - y - 1)
  }
}

// Herbs and onions drying on a string under the beam.
function garland(p: Pixels, x: number, y: number, i: number, seed: number) {
  const sag = (dx: number) => Math.round(9 * Math.sin((Math.PI * dx) / 76))
  for (let dx = 0; dx <= 76; dx++) p.rect('#a4684f', x + dx, y + sag(dx))
  for (const [k, dx] of [13, 29, 46, 62].entries()) {
    const top = y + sag(dx) + 1
    if (noise(i * 5 + k, seed + 9) < 0.25) {
      p.oval('#29233e', x + dx, top + 6, 4, 5)
      p.oval('#dd8b50', x + dx, top + 6, 3, 4)
      p.rect('#ffcc87', x + dx - 1, top + 4, 2, 2)
      continue
    }
    p.rect('#a4684f', x + dx - 1, top, 3, 3)
    for (let j = -4; j <= 4; j++) {
      const tall = 9 + Math.round(noise(j + k * 9, seed + 10) * 5) - Math.abs(j)
      p.rect(j % 2 ? '#3f8462' : '#2c6352', x + dx + j, top + 3 + Math.abs(j) / 2, 1, tall)
      if (j % 3 === 0) p.rect('#92bd53', x + dx + j, top + 4 + tall / 2, 1, 2)
    }
  }
}

function cabinet(p: Pixels, x: number, floor: number) {
  p.rect('#35283c', x + 28, floor - 116, 64, 78)
  p.rect('#7d4a47', x + 28, floor - 116, 64, 2)
  for (const dx of [28, 89]) p.rect('#7d4a47', x + dx, floor - 116, 3, 78)
  p.rect('#452639', x + 28, floor - 38, 64, 4)
  p.rect('#b77351', x + 24, floor - 41, 72, 4)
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
    cabinet(p, x, floor)
    for (let j = 0; j < 3; j++) {
      const y = floor - 93 + j * 23
      p.rect('#9e5f50', x + 30, y, 60, 4)
      for (let k = 0; k < 8; k++) {
        const h = Math.floor(9 + noise(j * 10 + k, i + seed) * 10)
        const at = x + 33 + k * 7
        // A gap here and there, with a book leaning into it.
        if (noise(j * 10 + k, i + seed + 1) < 0.12) {
          p.line('#4c7685', at + 5, y - 11, at + 1, y - 1)
          p.line('#4c7685', at + 6, y - 11, at + 2, y - 1)
          continue
        }
        const book = ['#804359', '#4c7685', '#b36c43', '#dd9458'][
          Math.floor(noise(j * 10 + k, i + seed + 2) * 4)
        ]
        p.rect(book, at, y - h, 6, h)
        p.rect('#efb970', at, y + 3 - h, 6)
      }
    }
  },
  dresser(p, x, floor, i, seed) {
    cabinet(p, x, floor)
    for (let j = 0; j < 3; j++) {
      const y = floor - 93 + j * 23
      p.rect('#9e5f50', x + 30, y, 60, 4)
      for (let k = 0; k < 4; k++) {
        const at = x + 39 + k * 14
        if (noise(j * 4 + k, i + seed + 4) < 0.5) {
          // A plate on its edge.
          p.oval('#7b5a66', at, y - 7, 6)
          p.oval('#d9cdb4', at, y - 7, 5)
          p.oval(k % 2 ? '#4c7685' : '#b36c43', at, y - 7, 3)
          p.oval('#efe3c4', at, y - 7, 2)
        } else {
          const jar = ['#4c7685', '#b36c43', '#3f8462'][Math.floor(noise(j * 4 + k, i + seed + 5) * 3)]
          p.rect('#29233e', at - 4, y - 13, 9, 13)
          p.rect(jar, at - 3, y - 11, 7, 11)
          p.rect('#efb970', at - 3, y - 11, 1, 9)
          p.rect('#d9cdb4', at - 3, y - 13, 7, 2)
        }
      }
    }
  },
  // A sea chart in a frame.
  chart(p, x, floor, i, seed) {
    const [left, top] = [x + 32, floor - 108]
    p.rect('#29233e', left - 2, top - 2, 60, 46)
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
      p.rect('#29233e', x + 39 - half - 1, y + 7 + j, 2 * half + 3)
      p.rect('#3f5a78', x + 39 - half, y + 7 + j, 2 * half + 1)
      p.rect('#58799a', x + 39 - half, y + 7 + j, half * 0.7)
      if (j > 4) p.rect('#29233e', x + 39, y + 7 + j)
    }
    p.oval('#c9895d', x + 61, y + 17, 9, 10)
    p.oval('#7b5a66', x + 61, y + 17, 7, 8)
    p.oval('#ead4a0', x + 61, y + 17, 6, 7)
    p.oval('#694049', x + 61, y + 18, 4, 5)
    p.rect('#29233e', x + 80, y + 6, 2, 13)
    p.oval('#29233e', x + 81, y + 24, 8)
    p.oval('#8b5652', x + 81, y + 24, 6)
    p.oval('#dd8b50', x + 80, y + 23, 4)
  },
}

/** The land seen through a window, 40 rows down to its sill. Sky and water behind it show through. */
function countryside(
  p: Pixels,
  backdrop: Backdrop,
  { far, near, shore }: Record<Layer, Shade>,
  left: number,
  seed: number,
) {
  const right = left + 56
  switch (backdrop) {
    case 'lake': {
      const hills = { span: 58, height: [7, 9] as [number, number], snowline: 0.9 }
      mountains(p, far.c, left, right, seed, 21, true, hills)
      return conifers(p, left, right, seed + 31, {
        color: shore.c.shore,
        spacing: 12,
        tall: 13,
        floor: 38,
      })
    }
    case 'ocean':
      return islands(p, far.c, left, right, seed, 21)
    case 'woods':
      conifers(p, left, right, seed, { color: far.c.far, spacing: 8, tall: 17, floor: 17 })
      conifers(p, left, right, seed + 15, {
        color: near.c.shadow,
        spacing: 13,
        tall: 27,
        floor: 27,
        rim: near.c.ridge,
      })
      return conifers(p, left, right, seed + 31, {
        color: shore.c.shore,
        spacing: 19,
        tall: 30,
        floor: 38,
      })
    case 'peaks':
      mountains(p, far.c, left, right, seed, 28, true, { span: 62, height: [15, 11], snowline: 0.55 })
      p.rect(far.c.far, left, 27, 56, 13)
      return conifers(p, left, right, seed + 31, {
        color: shore.c.shore,
        spacing: 11,
        tall: 16,
        floor: 33,
      })
    case 'dunes':
      dunes(p, near.c, left, right, seed + 15, 20, false)
      return dunes(p, shore.c, left, right, seed + 31, 33, true)
  }
}
