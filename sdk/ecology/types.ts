import type { Bounds } from '../world/types.ts'
import type { Simulation } from '../simulation/types.ts'
import type { ClimateOptions, SeasonalClimate, Season, createClimate } from './climate.ts'

export interface Flora {
  id: string
  species: string
  /** Absolute surface coordinate. Defaults to the habitat anchor. */
  x?: number
  fruit?: Season
  regrowDays?: number
}

export interface Habitat {
  /** ID of a world entity. Its radius and supporting surface bound the habitat. */
  id: string
  degraded?: boolean
  water?: { y: number; tide?: number; runoff?: number }
  flora?: readonly Flora[]
}

export interface Fauna {
  id: string
  species: string
  home: string
  migration?: Partial<Record<Season, string>>
  nocturnal?: boolean
}

export interface EcologyOptions extends ClimateOptions {
  habitats?: readonly Habitat[]
  fauna?: readonly Fauna[]
}

interface Location {
  id: string
  surface: string
  x: number
  y: number
}

export interface HabitatState extends Location {
  left: number
  right: number
  degraded: boolean
  water: { y: number; frozen: boolean } | null
}

export interface Plant extends Location {
  habitat: string
  species: string
  stage: 'dormant' | 'bloom' | 'leaf' | 'fruit' | 'picked' | 'wilted'
}

export interface Animal extends Location {
  species: string
  habitat: string
  away: boolean
  friendly: boolean
  dir: -1 | 1
  activity: 'rest' | 'idle' | 'walk' | 'forage' | 'drink' | 'alert' | 'greet'
}

export interface Track extends Location {
  dir: -1 | 1
  material: 'snow' | 'mud'
  freshness: number
}

export interface EcologyFrame {
  climate: SeasonalClimate
  habitats: HabitatState[]
  flora: Plant[]
  fauna: Animal[]
  tracks: Track[]
}

export interface EcologyAction {
  id: string
  kind: 'restore' | 'harvest' | 'feed'
}

export interface EcologySave {
  version: 1
  world: string
  seed: number
  changes: [id: string, day: number][]
}

export interface Ecology {
  climate: ReturnType<typeof createClimate>
  sample(sim: Simulation, bounds: Bounds, region?: string): EcologyFrame
  action(sim: Simulation, id?: string): EcologyAction | null
  interact(sim: Simulation, id?: string): EcologyAction | null
  save(): EcologySave
  /** Return IDs from removed habitats, plants or animals that could not be restored. */
  load(data: unknown): { dropped: string[] }
}
