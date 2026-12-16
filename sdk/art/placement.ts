import type { CompiledWorld, PlacedEntity } from '../world/types.ts'
import type { Pixels, Sprite } from './pixels.ts'
import type { Palette } from './palette.ts'
import { footprint, groundFor, spriteBearings } from './support.ts'
import { foundation, sampleFooting, type Footing } from './footing.ts'

const rooted = new Set(['rock', 'tree', 'flower', 'cactus', 'mushroom'])

export interface Placement {
  level: number
  feet: Footing[]
  rooted?: boolean
  deck?: Footing
}

/** The actor stays on its collision surface. Only the art sits on the sill. */
export function placeArt(
  map: CompiledWorld,
  actor: PlacedEntity,
  frames?: readonly Sprite[],
): Placement | null {
  const interior = map.regions.get(actor.region)!.kind === 'interior'
  const base = footprint(actor.kind, interior)
  const ranges = frames ? spriteBearings(actor, frames) : base ? [base] : []
  if (!ranges.length) return null
  const x = Math.round(actor.x)
  const y = Math.round(actor.y)
  const ground = groundFor(map, actor)
  if (actor.kind === 'bridge' && !frames) {
    // Clip at true path ends. Extending the deck into a void would suggest a walkable path.
    return { level: y, feet: [], deck: sampleFooting(x - 42, x + 43, ground) }
  }
  const feet = ranges.map(([a, b]) => sampleFooting(x + a, x + b, ground))
  // Soil and roots follow the hillside instead of leveling a terrace.
  if (rooted.has(actor.kind)) return { level: y, feet, rooted: true }
  const top = feet.reduce((level, foot) => Math.min(level, foot.top), y)
  // Do not move a prompt halfway up a cliff. Steeper placements get a design warning.
  return { level: Math.max(y - 16, top), feet }
}

export function drawBase(p: Pixels, c: Palette, plan: Placement) {
  for (const foot of plan.feet) {
    if (!plan.rooted) foundation(p, foot, plan.level, c)
    else
      for (const { x, y, width } of foot.runs)
        if (y > plan.level) p.rect(c.soil, x, plan.level, width, y - plan.level)
  }
}
