import type { ArtRecipe } from '../atelier/types.ts'
import type { PixelSprite } from '../authoring/build.ts'

export interface World {
  $schema?: string
  version: 1
  id: string
  seed: number
  spawn: string
  regions: Region[]
  surfaces: Surface[]
  entities: Entity[]
  links: Link[]
  volumes?: Volume[]
  /** Art for kinds the engine does not draw, or in place of its own. An entity's sprite still wins. */
  art?: Record<string, KindArt>
}

/** Pixels up to 96 by 96, from an atelier recipe or written out. */
export type Picture =
  { recipe: ArtRecipe; sprite?: undefined } | { sprite: PixelSprite; recipe?: undefined }

/** `lit` replaces the picture while a state sets `lit`. */
export type LitPicture = Picture & { lit?: Picture }

/** A state picks one of the `variants` by name. */
export type KindArt = LitPicture & {
  variants?: Record<string, LitPicture>
  /** Height in pixels of the seat, mattress or counter top. Without it, people use the top of the picture. */
  rest?: number
}

export interface Bounds {
  left: number
  top: number
  right: number
  bottom: number
}

export interface Region {
  id: string
  name: string
  kind: 'outdoor' | 'interior'
  bounds: Bounds
  theme?: string
  /** Scenery behind the terrain. An outdoor region defaults to `lake`, an interior to `cabin`. */
  backdrop?: 'lake' | 'ocean' | 'woods' | 'peaks' | 'dunes' | 'cabin' | 'cave'
}

export interface Surface {
  id: string
  region: string
  points: [number, number][]
  style?: 'ground' | 'deck' | 'stone'
}

/** A solid blocks the body from every side. Water lets it swim. */
export interface Volume {
  id: string
  region: string
  kind: 'solid' | 'water'
  bounds: Bounds
}

export interface Entity {
  id: string
  surface: string
  x: number
  kind: string
  label?: string
  radius?: number
  requires?: string[]
  grants?: string[]
  when?: 'day' | 'night' | 'rain' | 'low-tide'
  data?: Record<string, unknown>
}

export interface Link {
  id: string
  from: string
  to: string
  bidirectional?: boolean
}

/** What a state changes. The entity stays where it is and the ground under it never moves. */
export interface EntityState {
  /** Not drawn, lit or offered as an action. */
  hidden?: boolean
  /** Whether its lamps, windows or fire burn. */
  lit?: boolean
  /** A named look of its kind. */
  variant?: string
  /** Replaces the entity's label. */
  label?: string
}

export interface PlacedEntity extends Entity {
  /** The authored state that holds now. */
  state?: EntityState
  dir?: 1 | -1
  /** What a person bound to a story is doing. While walking, what they are on the way to do. */
  activity?: string
  /** On the way from one place to the next. */
  walking?: boolean
  /** Stopped on the way at a piece of work, such as a lamp to light. */
  working?: boolean
  /** Has turned to the player nearby. */
  greeting?: boolean
  region: string
  y: number
}

export interface Diagnostic {
  severity: 'error' | 'warning'
  code: string
  path: string
  message: string
}

export interface CompiledWorld {
  world: World
  regions: Map<string, Region>
  surfaces: Map<string, Surface>
  entities: Map<string, PlacedEntity>
  volumes: Map<string, Volume>
  query(
    region: string,
    bounds: Bounds,
  ): { surfaces: Surface[]; entities: PlacedEntity[]; volumes: Volume[] }
  surfacesIn(region: string, bounds: Bounds): Surface[]
  entitiesIn(region: string, bounds: Bounds): PlacedEntity[]
  volumesIn(region: string, bounds: Bounds): Volume[]
  connections(id: string): readonly string[]
}
