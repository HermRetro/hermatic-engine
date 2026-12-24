import { landmarkKinds, landmarkVariants } from '../art/landmarks.ts'
import { flattenArt, paintArt } from '../atelier/compile.ts'
import type { EntityState, KindArt, LitPicture, Picture, World } from '../world/types.ts'
import type { HeroArt, HeroPose, PixelSprite } from './build.ts'

interface Look {
  base: PixelSprite
  lit?: PixelSprite
}

export interface CompiledKind extends Look {
  rest?: number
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
        ...(entry.rest !== undefined && { rest: entry.rest }),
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

/** The variants of a kind, or undefined for one that only a game's own artist knows. */
export function variantsOf({ art = {} }: World, kind: string): readonly string[] | undefined {
  if (Object.hasOwn(art, kind)) return Object.keys(art[kind].variants ?? {})
  if (landmarkKinds.some((known) => known === kind)) return landmarkVariants[kind] ?? []
}

export function heroSprite({ sprites }: HeroArt, pose: HeroPose): PixelSprite {
  return sprites[pose] ?? sprites.idle
}
