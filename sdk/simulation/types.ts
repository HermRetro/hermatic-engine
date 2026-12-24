import type { Movement } from '../../engine/physics/collision.js'
export type { Movement } from '../../engine/physics/collision.js'
import type { Bounds, Climbing, CompiledWorld, Link, PlacedEntity } from '../world/types.ts'
import type { Story, StoryCommand, StoryDefinition, StorySave } from '../story/types.ts'
import type {
  Disturbance,
  EcologyAction,
  EcologyFrame,
  EcologyOptions,
  EcologySave,
} from '../ecology/types.ts'
import type { ActorSave } from './actors.ts'

export const HZ = 120

export interface Input {
  left?: boolean
  right?: boolean
  jump?: boolean
  held?: boolean
  /** Climb from the foot of a flight, and on up it. Swims up in water. */
  up?: boolean
  /** Climb down from the head of a flight. Dive while swimming. */
  down?: boolean
  use?: boolean
  waitHours?: number
  /** Pick a reply in the open conversation by its choice ID. */
  choose?: string
  /** Close the open conversation. */
  leave?: boolean
}

export interface Player {
  region: string
  x: number
  y: number
  vx: number
  vy: number
  dir: 1 | -1
  /** The surface or solid volume underfoot. */
  ground: string | null
  /** The water volume the player is swimming in. */
  water: string | null
  /** The stairs, ladder or lift the player is on. There is no `ground` meanwhile. */
  climb: Climbing | null
  coyote: number
  buffer: number
  landing: number
  lastFloor: number
}

export interface Environment {
  day: number
  hour: number
  night: boolean
  /** How dark it is, 0 to 1, easing through dawn and dusk. A climate that holds `night` holds this too. */
  darkness: number
  weather: string
  rainIntensity: number
  tide: number
}

export interface Effect {
  label: string
  reason?: string
  grants?: string[]
  items?: string[]
  to?: string
  /** A story command that runs when the action succeeds. */
  story?: StoryStart
  /** Hours that pass when the action succeeds, up to 24. */
  rest?: number
}

/** A way up or down from where the player is. */
export interface Climb {
  /** The link. */
  id: string
  /** The entities it leads from and to. */
  from: string
  to: string
  via: Exclude<NonNullable<Link['via']>, 'door'>
  /** The input that climbs it, held until the player arrives. */
  input: 'up' | 'down'
  label: string
  locked: boolean
  reason?: string
}

export interface Action extends Effect {
  /** An entity, or the habitat, plant or animal of an ecology action. */
  id: string
  locked: boolean
  /** Set when the action tends the ecology. */
  ecology?: EcologyAction['kind']
}

/** A command an entity can start. Replies and leaving arrive as input. */
export type StoryStart = Extract<StoryCommand, { type: 'talk' | 'craft' | 'restore' | 'action' }>

/** Commands reach the story through actions and input, so a replay repeats them exactly. */
export type StoryView = Omit<Story, 'act' | 'load'>

export interface Context {
  entity: Readonly<PlacedEntity>
  player: Readonly<Player>
  flags: ReadonlySet<string>
  inventory: ReadonlySet<string>
  environment: Readonly<Environment>
  story?: StoryView
}

/** Return undefined for the built-in action or null to suppress interaction. */
export type Behavior = (context: Context) => Effect | null | undefined

export type Climate = Pick<Environment, 'night' | 'weather' | 'rainIntensity' | 'tide'>
export type SimulationEvent =
  | { type: 'jump' | 'land' | 'respawn' | 'splash'; tick: number }
  | { type: 'region'; tick: number; from: string; to: string }
  | { type: 'hour'; tick: number; hour: number }
  | { type: 'story'; tick: number; command: StoryCommand }
  | { type: 'ecology'; tick: number; kind: EcologyAction['kind']; id: string }

export interface SimulationOptions {
  climate?: (environment: Readonly<Environment>) => Partial<Climate>
  onEvent?: (event: SimulationEvent) => void
  migrateSave?: (data: unknown) => unknown
  /** Quests, conversations and counted items that the simulation runs and saves. */
  story?: StoryDefinition
  /** Seasons, habitats, plants and animals. Its climate drives the weather unless `climate` is given. */
  ecology?: EcologyOptions
  entityBehaviors?: Record<string, Behavior>
  hour?: number
  daySeconds?: number
  movement?: Partial<Movement>
  behaviors?: Record<string, Behavior>
}

export interface SimulationSave {
  version: 1
  terrain?: number
  tuning?: number
  world: string
  seed: number
  tick: number
  clock: number
  player: Player
  checkpoint: string
  flags: string[]
  inventory: string[]
  story?: StorySave
  ecology?: EcologySave
  /** Who has paused, who is speaking and who was kept from their plan. */
  actors?: ActorSave
}

/** Where one person of the story does one thing. What they need for it stays there between visits. */
export interface Station {
  /** The entity of the person. */
  id: string
  activity: string
  region: string
  surface: string
  x: number
  y: number
}

export interface Simulation {
  readonly map: CompiledWorld
  readonly player: Readonly<Player>
  readonly environment: Readonly<Environment>
  readonly tick: number
  /** The entity whose prompt opened the conversation that is open now. */
  readonly speaker: string | null
  readonly flags: ReadonlySet<string>
  readonly inventory: ReadonlySet<string>
  readonly story?: StoryView
  readonly ecology?: {
    /** The season, ground cover, plants, animals and tracks within world bounds. */
    sample(bounds: Bounds, region?: string): EcologyFrame
  }
  /**
   * Animals put to flight, footprints and rings on the water in the player's region, the oldest
   * first. It is small, fades on its own and is not part of a save.
   */
  readonly disturbances: readonly Disturbance[]
  actors(bounds: Bounds, region?: string): PlacedEntity[]
  /** Entities with a mount `depth` below 1 that a view with these sides shows in the distance. */
  scenery(bounds: Bounds, region?: string): PlacedEntity[]
  /** What one person in view is saying in passing, or null in a quiet moment or a conversation. */
  bark(bounds: Bounds, region?: string): { id: string; text: string } | null
  /** The places within bounds where a schedule has people at work, whether or not they are there now. */
  stations(bounds: Bounds, region?: string): Station[]
  action(): Action | null
  /** Where `up` and `down` lead from here, at most one way each. */
  climbs(): Climb[]
  /**
   * The input that climbs to an entity at the other end of a flight, for the next tick. Null once
   * the player stands there, or when no open flight leads there from here.
   */
  climbTo(id: string): Input | null
  step(input: Input): Action | null
  setHour(hour: number): void
  save(): SimulationSave
  load(data: unknown): void
}
