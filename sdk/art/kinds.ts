import { compileKinds, pictureOf } from '../authoring/kinds.ts'
import type { HeroArt, PixelSprite } from '../authoring/build.ts'
import { authored } from '../world/traits.ts'
import type { PlacedEntity, World } from '../world/types.ts'
import type { ArtCache } from './cache.ts'
import type { Palette } from './palette.ts'
import { frameAt, type Pixels } from './pixels.ts'
import { drawBase, type Placement } from './placement.ts'

/** The palette names an authored sprite uses, as colors. */
export function inksOf({ colors }: PixelSprite, palette: Palette) {
  const inks: Record<string, string> = Object.create(null)
  for (const [key, color] of Object.entries(colors))
    inks[key] = color.startsWith('#') ? color : palette[color as keyof Palette]
  return inks
}

// Rows left empty under every frame would hold the art off the ground.
function grounded(sprite: PixelSprite): PixelSprite {
  const blank = (rows: string[], i: number) => /^\.*$/.test(rows[i])
  let height = sprite.frames[0].length
  while (height > 1 && sprite.frames.every((rows) => blank(rows, height - 1))) height--
  return { ...sprite, frames: sprite.frames.map((rows) => rows.slice(0, height)) }
}

/** The hero drawn in world data on the spawn entity, or undefined for the engine's own. */
export function heroOf(world: World): HeroArt | undefined {
  const spawn = world.entities.find(({ id }) => id === world.spawn)
  const hero = authored(spawn)?.hero
  if (!hero) return
  const sprites = Object.entries(hero.sprites).map(([pose, sprite]) => [pose, grounded(sprite)])
  return { ...hero, sprites: Object.fromEntries(sprites) }
}

/** The art a world gives its kinds. Recipes compile once and each frame is painted once. */
export class Gallery {
  private kinds: ReturnType<typeof compileKinds>
  private sprites = new Map<PixelSprite, { id: number; art: PixelSprite }>()

  constructor(world: World) {
    this.kinds = compileKinds(world.art)
  }

  private look({ kind, state }: PlacedEntity) {
    const art = this.kinds.get(kind)
    if (!art) return
    const sprite = pictureOf(art, state)
    if (!this.sprites.has(sprite))
      this.sprites.set(sprite, { id: this.sprites.size, art: grounded(sprite) })
    return this.sprites.get(sprite)
  }

  /** The picture for an entity's kind and state, trimmed to the pixels it stands on. */
  picture(entity: PlacedEntity) {
    return this.look(entity)?.art
  }

  /** How high people sit, lie or serve on this kind, when the world says so. */
  rest({ kind }: PlacedEntity) {
    return this.kinds.get(kind)?.rest
  }

  draw(
    p: Pixels,
    cache: ArtCache,
    palette: Palette,
    entity: PlacedEntity,
    tick: number,
    plan?: Placement | null,
  ) {
    const { id, art } = this.look(entity)!
    const { frames, ticks = 12 } = art
    const index = frames.indexOf(frameAt(frames, tick, ticks))
    const rows = frames[index]
    const width = rows[0].length
    const flip = entity.dir === -1
    if (plan) drawBase(p, palette, plan)
    cache.stamp(
      p,
      'kind/' + id + '/' + index + (flip ? '/flip' : ''),
      Math.round(entity.x) - Math.floor(width / 2),
      (plan?.level ?? Math.round(entity.y)) - rows.length,
      width,
      rows.length,
      (b) => b.sprite(rows, inksOf(art, palette), 0, 0, flip),
    )
  }
}
