import type { CompiledWorld, PlacedEntity } from '../world/types.ts'
import { depthOf, holdersOf, indoors } from '../world/traits.ts'
import { eaves } from './buildings.ts'
import { landmark, variantOf } from './landmarks.ts'
import { hold, mountOf, Silhouette, type Holder } from './mounts.ts'
import type { Palette } from './palette.ts'
import type { Sprite } from './pixels.ts'
import { placeArt, type Placement } from './placement.ts'

/** The frames an entity draws with, undefined for built-in art or null when only its own artist knows. */
export type FramesOf = (entity: PlacedEntity) => readonly Sprite[] | null | undefined

interface Plan {
  holder?: PlacedEntity
  placement: Placement | null
}

// Room for the tallest art there is, a lighthouse with its pennant.
const headroom = 170

/** Part of a wall with something before it. */
export interface Front {
  left: number
  right: number
  top: number
  bottom: number
}

/** Where everything stands, worked out once for each look of an entity. */
export class Setting {
  private plans = new WeakMap<PlacedEntity, Plan>()
  private shapes = new WeakMap<PlacedEntity, Silhouette>()
  private busy = new Set<PlacedEntity>()
  private raised = new Map<string, number>()
  private map: CompiledWorld
  private palette: Palette
  private seed: number
  private framesOf: FramesOf
  constructor(map: CompiledWorld, palette: Palette, seed: number, framesOf: FramesOf) {
    this.map = map
    this.palette = palette
    this.seed = seed
    this.framesOf = framesOf
    for (const entity of map.entities.values())
      if (this.headroom(entity) > (this.raised.get(entity.region) ?? headroom))
        this.raised.set(entity.region, this.headroom(entity))
  }

  /** How far above its own anchor an entity's art can reach, on top of whatever holds it. */
  headroom(entity: PlacedEntity) {
    const mount = mountOf(entity)
    if (!mount) return headroom
    const chain = [entity, ...holdersOf(this.map.entities, entity)]
    return chain.reduce((sum, held) => sum + headroom + (mountOf(held)?.lift ?? 0), 0)
  }

  /** The most headroom anything in a region needs. */
  overscan(region: string) {
    return this.raised.get(region) ?? headroom
  }

  /** The columns of a room that doors, hearths and other tall things stand in front of. */
  fronted(region: string) {
    const fronts: Front[] = []
    for (const entity of this.map.entities.values()) {
      if (entity.region !== region || mountOf(entity) || depthOf(entity) < 1) continue
      const shape = this.shape(entity)
      const [left, right] = shape.span
      const [x, bottom] = [Math.round(entity.x), Math.round(entity.y)]
      if (right - left >= 16)
        fronts.push({ left: x + left, right: x + right, top: bottom - shape.height, bottom })
    }
    return fronts
  }

  private indoors(entity: PlacedEntity) {
    return indoors(this.map.regions.get(entity.region)!)
  }

  /** The look an entity takes where it stands, the same for its art, footing, eaves and light. */
  variant(entity: PlacedEntity) {
    const region = this.map.regions.get(entity.region)!
    return variantOf(entity, indoors(region), this.seed, region.theme)
  }

  /**
   * How an entity stands, or undefined when its own artist decides. `present`
   * finds the entity that holds it, as its state shows it now.
   */
  place(
    actor: PlacedEntity,
    present = (id: string) => this.map.entities.get(id),
  ): Placement | null | undefined {
    const frames = this.framesOf(actor)
    if (frames === null) return undefined
    const mount = depthOf(actor) < 1 ? undefined : mountOf(actor)
    const held = mount && (mount.as !== 'stand' || mount.lift > 0 || mount.on !== undefined)
    const holder = held && mount.on !== undefined ? present(mount.on) : undefined
    const known = this.plans.get(actor)
    if (known && known.holder === holder) return known.placement
    let placement: Placement | null = null
    if (held) {
      this.busy.add(actor)
      const by = holder && !this.busy.has(holder) ? this.holder(holder, present) : undefined
      placement = { ...hold(this.map, actor, mount, this.shape(actor), by), feet: [] }
      this.busy.delete(actor)
    } else if (actor.kind !== 'npc' && actor.kind !== 'wildlife')
      placement = placeArt(this.map, actor, frames, frames ? undefined : this.variant(actor))
    this.plans.set(actor, { holder, placement })
    return placement
  }

  private holder(entity: PlacedEntity, present: (id: string) => PlacedEntity | undefined): Holder {
    const built = this.framesOf(entity) === undefined && !this.indoors(entity)
    return {
      x: Math.round(entity.x),
      level: this.place(entity, present)?.level ?? Math.round(entity.y),
      shape: this.framesOf(entity) === null ? undefined : this.shape(entity),
      eave: built ? eaves[this.variant(entity) ?? entity.kind] : undefined,
    }
  }

  /** The painted outline of an entity above its own base. */
  shape(entity: PlacedEntity) {
    const known = this.shapes.get(entity)
    if (known) return known
    const { kind, dir } = entity
    const frames = this.framesOf(entity)
    const x = Math.round(entity.x)
    const y = Math.round(entity.y)
    const mount = mountOf(entity)
    const shape = new Silhouette(x, y, (p) => {
      if (frames)
        for (const rows of frames) {
          const colors = Object.fromEntries(
            [...rows.join('')].map((key) => [key, key === '.' ? '' : '#']),
          )
          p.sprite(rows, colors, x - Math.floor(rows[0].length / 2), y - rows.length, dir === -1)
        }
      else {
        // Afloat, a hull sits lower than on its chocks.
        const afloat = !mount && this.place(entity)?.afloat
        const plan: Placement = { level: y, feet: [], afloat }
        if (mount && kind !== 'bridge') plan.mount = { as: mount.as, chains: [], posts: [], beams: [] }
        landmark(
          p,
          this.palette,
          entity,
          0,
          this.indoors(entity),
          this.seed,
          undefined,
          plan,
          this.variant(entity),
        )
      }
    })
    this.shapes.set(entity, shape)
    return shape
  }
}
