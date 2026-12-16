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

export interface PlacedEntity extends Entity {
  dir?: 1 | -1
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
