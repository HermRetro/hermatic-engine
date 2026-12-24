import type { Environment } from '../simulation/types.ts'
import type { CompiledWorld, Region } from '../world/types.ts'
import type { ArtCache, Canvas } from './cache.ts'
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
import { airOf, type Heavens, hourPalette, pane, type Air } from './sky.ts'

export interface Glazing {
  p: Pixels
  cache: ArtCache
  heavens: Heavens
  horizon: Horizon
  environment: Environment
  storm: number
}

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

/** Width and height of the view that a window takes its picture from. */
export const viewSize = { width: 56, height: 68 }

/** What the windows of a room look out on. */
export class Outlook {
  readonly backdrop: Backdrop
  readonly palette: Palette
  readonly land?: Region
  private seed: number
  private chosen: Partial<Palette>

  constructor(map: CompiledWorld, region: Region, seed: number, chosen: Partial<Palette>) {
    this.land = outside(map, region)
    this.backdrop = (this.land?.backdrop ?? 'lake') as Backdrop
    this.palette = { ...paletteFor(this.land?.theme), ...chosen }
    this.seed = seed
    this.chosen = chosen
  }

  /** The air outside at this hour. */
  air({ environment, storm }: Pick<Glazing, 'environment' | 'storm'>): Air {
    return airOf(this.palette, environment, storm, this.chosen)
  }

  /** Paint the hour and the land outside behind the glass at (x, y). */
  paint(view: Glazing, x: number, y: number, seed: number) {
    const { p, cache, heavens, horizon } = view
    const { backdrop, palette } = this
    const air = this.air(view)
    const tint = hourPalette(palette, air)
    const shades = horizon.shades(palette, air.night)
    pane({ p, heavens, air, seed: this.seed }, x, y, 56, 42)
    p.rect(tint.haze, x, y + 42, 56, 26)
    if (waters[backdrop] === 'open') {
      p.rect(tint.sea, x, y + 48, 56, 20)
      p.rect(tint.foam, x, y + 48, 56)
      for (let k = 0; k < 4; k++)
        p.rect(
          tint.foam + '70',
          x + 3 + noise(k, seed) * 38,
          y + 51 + k * 4,
          5 + noise(k, this.seed) * 9,
        )
    }
    const id = ['view', x, ...Object.values(shades).map(({ tone }) => tone)].join('/')
    const land = cache.tile(p, id, 56, 40, (tile: Canvas) =>
      countryside(
        new Pixels(tile.getContext('2d') as Pixels['ctx'], x, 0),
        backdrop,
        shades,
        x,
        this.seed,
      ),
    )
    if (land) p.ctx.drawImage(land, x - p.originX, y + 28 - p.originY)
  }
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
