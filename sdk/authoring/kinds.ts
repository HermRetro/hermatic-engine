import { flattenArt, paintArt } from '../atelier/compile.ts'
import type { EntityState, KindArt, LitPicture, Picture, World } from '../world/types.ts'
import type { HeroArt, HeroPose, PixelSprite } from './build.ts'

interface Look {
  base: PixelSprite
  lit?: PixelSprite
}

export interface CompiledKind extends Look {
  variants: Map<string, Look>
}

function compile({ recipe, sprite }: Picture) {
  return recipe ? flattenArt(paintArt(recipe)) : sprite
}

function look(art: LitPicture): Look {
  return { base: compile(art), ...(art.lit && { lit: compile(art.lit) }) }
}

/** Turn the world's kind art into sprites once per world. Call after validateAuthored. */
export function compileKinds(art: World['art'] = {}) {
  return new Map<string, CompiledKind>(
    Object.entries(art).map(([kind, entry]: [string, KindArt]) => [
      kind,
      {
        ...look(entry),
        variants: new Map(Object.entries(entry.variants ?? {}).map(([name, art]) => [name, look(art)])),
      },
    ]),
  )
}

/** The sprite an entity's state asks for. An unknown variant shows the kind's own picture. */
export function pictureOf(kind: CompiledKind, state?: EntityState): PixelSprite {
  const { base, lit } = kind.variants.get(state?.variant ?? '') ?? kind
  return (state?.lit && lit) || base
}

export function heroSprite({ sprites }: HeroArt, pose: HeroPose): PixelSprite {
  return sprites[pose] ?? sprites.idle
}
