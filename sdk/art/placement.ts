import type { CompiledWorld, PlacedEntity } from '../world/types.ts'
import { indoors, poolsIn } from '../world/traits.ts'
import type { Pixels, Sprite } from './pixels.ts'
import type { Palette } from './palette.ts'
import { drawFixing, type Fixing } from './mounts.ts'
import { overhead } from './pillars.ts'
import { footprint, groundFor, spriteBearings } from './support.ts'
import { foundation, sampleFooting, type Footing } from './footing.ts'

const rooted = new Set(['rock', 'tree', 'flower', 'cactus', 'mushroom', 'pickup', 'crystal', 'entrance'])

export interface Placement {
  level: number
  feet: Footing[]
  rooted?: boolean
  deck?: Footing
  /** Half the width of a bank of earth, which slopes away to lower ground on either side. */
  bank?: { x: number; half: number }
  /** Riding on the water above its bed. */
  afloat?: boolean
  /** How far over its foot the ceiling is, for a pipe that goes up through it. */
  headroom?: number
  /** The wall, chain or stand that holds the art above its surface. */
  mount?: Fixing
}

/** The actor stays on its collision surface. Only the art sits on the sill. */
export function placeArt(
  map: CompiledWorld,
  actor: PlacedEntity,
  frames?: readonly Sprite[],
  variant?: string,
): Placement | null {
  const interior = indoors(map.regions.get(actor.region)!)
  const base = footprint(actor.kind, interior, variant)
  const ranges = frames ? spriteBearings(actor, frames) : base ? [base] : []
  if (!ranges.length) return null
  const x = Math.round(actor.x)
  const y = Math.round(actor.y)
  const ground = groundFor(map, actor)
  if (actor.kind === 'bridge' && !frames) {
    // Clip at true path ends. Extending the deck into a void would suggest a walkable path.
    return { level: y, feet: [], deck: sampleFooting(x - 42, x + 43, ground) }
  }
  if (actor.kind === 'boat' && !frames) {
    const [pool] = poolsIn(map, actor.region, {
      left: x,
      right: x,
      top: y - 1000,
      bottom: y - 8,
    })
    if (pool) return { level: Math.round(pool.bounds.top) + 5, feet: [], afloat: true }
  }
  if (variant === 'coin') return null
  if (variant === 'hillside') {
    const half = base![1]
    const feet = [sampleFooting(x - half - 24, x + half + 24, ground)]
    return { level: y, feet, rooted: true, bank: { x, half } }
  }
  const feet = ranges.map(([a, b]) => sampleFooting(x + a, x + b, ground))
  // Soil and roots follow the hillside instead of leveling a terrace.
  if (rooted.has(actor.kind)) return { level: y, feet, rooted: true }
  const top = feet.reduce((level, foot) => Math.min(level, foot.top), y)
  const roof =
    actor.kind === 'stove' ? overhead(map, map.regions.get(actor.region)!, x + 11, y - 40) : undefined
  // Do not move a prompt halfway up a cliff. Steeper placements get a design warning.
  const level = Math.max(y - 16, top)
  return { level, feet, ...(roof !== undefined && { headroom: level - roof }) }
}

export function drawBase(p: Pixels, c: Palette, plan: Placement) {
  const { bank } = plan
  if (plan.mount) drawFixing(p, plan.mount)
  for (const foot of plan.feet) {
    if (bank)
      for (const { x, y, width } of foot.runs)
        for (let i = x; i < x + width; i++) {
          const out = Math.abs(i - bank.x) - bank.half
          const top = plan.level + (out > 0 ? Math.ceil(out * 1.4) : 0)
          if (y <= top) continue
          p.rect(c.soil, i, top, 1, y - top)
          if (out > -2) p.rect(c.moss, i, top - 1, 1, Math.min(4, y - top + 1))
          if (out > -2) p.rect(c.grass, i, top - 1 - (i % 3 ? 0 : 2), 1, i % 3 ? 2 : 4)
        }
    else if (!plan.rooted) foundation(p, foot, plan.level, c)
    else
      for (const { x, y, width } of foot.runs)
        if (y > plan.level) p.rect(c.soil, x, plan.level, width, y - plan.level)
  }
}
