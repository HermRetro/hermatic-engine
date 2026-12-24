import type { Body, Bounds } from '../world/types.ts'
import type { Simulation } from '../simulation/types.ts'
import type { Moment } from './startle.ts'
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
  /** Awake from 18:00 to 06:00, or not then, whatever the hours of the species. */
  nocturnal?: boolean
  /** World entities a flying animal lands on, instead of whatever stands near its habitat. */
  perches?: readonly string[]
  /** A world entity on the habitat's surface where it sleeps, shelters and hides out of sight. */
  burrow?: string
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
  body: Body
  habitat: string
  away: boolean
  friendly: boolean
  dir: -1 | 1
  /**
   * `rest` lies down, `perch` stands on something, `sit` sits up, `fly` is in the air, `flee` runs,
   * `swim` floats and `approach` comes to look at the player.
   */
  activity:
    | 'rest'
    | 'idle'
    | 'walk'
    | 'forage'
    | 'drink'
    | 'alert'
    | 'greet'
    | 'perch'
    | 'sit'
    | 'fly'
    | 'flee'
    | 'swim'
    | 'approach'
  /** The entity that holds it up, such as a bed, a windowsill or a roof. `y` is the top of it there. */
  on?: string
  /** On the way up onto something or down from it. */
  leap?: boolean
  /** How far along its flight a bird in the air is, from 0 to 1. */
  flown?: number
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
  /** Let the animals near the player notice them for one tick. Without it they keep to their plans. */
  step(moment: Moment): void
  /** Forget everyone who left their plan. */
  calm(): void
  save(): EcologySave
  /** Return IDs from removed habitats, plants or animals that could not be restored. */
  load(data: unknown): { dropped: string[] }
}

/** Something that has just happened to the scene. It fades on its own and is never saved. */
export interface Disturbance {
  /** An animal took off, a foot sank in or the water was broken. */
  kind: 'flush' | 'print' | 'ripple'
  /** The animal, for a flush. */
  id?: string
  x: number
  y: number
  /** When it happened, in ticks of the simulation. */
  tick: number
  /** The way it left, for a flush, or the way the foot pointed. */
  dir?: -1 | 1
}
