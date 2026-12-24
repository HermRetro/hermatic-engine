import { inksOf } from '../art/kinds.ts'
import { drawBase, placeArt } from '../art/placement.ts'
import type { Palette } from '../art/palette.ts'
import { frameAt } from '../art/pixels.ts'
import type { RendererOptions } from '../art/index.ts'
import type { TransitionStyle } from '../art/transition.ts'
import type { LookChoice } from '../art/looks.ts'
import { meets, type Condition } from '../simulation/conditions.ts'
import type { Behavior, Effect, SimulationOptions, StoryStart } from '../simulation/types.ts'
import { createStory } from '../story/index.ts'
import type { StoryBlock, StoryDefinition } from '../story/types.ts'
import type { EcologyOptions } from '../ecology/types.ts'
import { authored } from '../world/traits.ts'
import type { EntityState, World } from '../world/types.ts'

export interface PixelSprite {
  colors: Record<string, string>
  frames: string[][]
  ticks?: number
}

export interface Glow {
  color: string
  radius: number
  height?: number
  /** How strongly the light breathes. 0 holds it steady, 1 is a lamp (default) and 3 a roaring fire. */
  flicker?: number
  /** Sparks rising from the light, up to 16. */
  embers?: number
}

export interface DialogueLine {
  label: string
  flags?: string[]
  items?: string[]
  hours?: [number, number]
  grants?: string[]
  gives?: string[]
  reason?: string
}

export interface StateEntry {
  when: Condition
  set: EntityState
}

/** How the art is held. The entity's prompt and collision stay on its surface. */
export interface Mount {
  /** Fixed to a wall, hung from something above or resting on something below. */
  as: 'wall' | 'hang' | 'stand'
  /** Pixels between the surface and the foot of the art, 0–160. */
  lift: number
  /** Below 1 the entity is scenery at that parallax and offers no action. */
  depth?: number
  /** The entity that holds it. */
  on?: string
}

/** How long the player rests here: some hours, or until an hour of the day. */
export type Rest = { hours: number } | { until: number }

export type HeroPose = 'idle' | 'run' | 'jump' | 'fall' | 'land' | 'reach' | 'swim' | 'climb'

export interface HeroArt {
  /** A missing pose shows `idle`. */
  sprites: { idle: PixelSprite } & Partial<Record<HeroPose, PixelSprite>>
  /** The color of the one pixel outline, or false for none. */
  outline?: string | false
}

export interface AuthoredData {
  palette?: Partial<Palette>
  sprite?: PixelSprite
  light?: Glow
  dialogue?: DialogueLine[]
  /** Story commands this entity offers. The first one the story allows becomes the prompt. */
  story?: StoryStart[]
  /** What the entity looks like and says. The first one that holds wins. */
  states?: StateEntry[]
  mount?: Mount
  /** Offers the player a rest, which passes the time. */
  rest?: Rest
  /** How a person is built and dressed. */
  look?: LookChoice
  /** The player's art, on the spawn entity. */
  hero?: HeroArt
}

type Artist = NonNullable<RendererOptions['artists']>[string]

function sprite(art: PixelSprite): Artist {
  const { frames, ticks = 12 } = art
  let inks: Record<string, string>
  let last: Palette | undefined
  const paint: Artist = (
    { pixels, sim, palette, time },
    entity,
    plan = placeArt(sim.map, entity, frames),
  ) => {
    const { x, y, dir } = entity
    if (last !== palette) {
      inks = inksOf(art, palette)
      last = palette
    }
    const rows = frameAt(frames, time === 0 ? 0 : sim.tick, ticks)
    if (plan) drawBase(pixels, palette, plan)
    const base = plan?.level ?? y
    pixels.sprite(rows, inks, x - Math.floor(rows[0].length / 2), base - rows.length, dir === -1)
  }
  paint.footingFrames = frames
  return paint
}

function glow({ color, radius, height = 0, flicker, embers }: Glow): Artist {
  return (frame, entity, plan) => {
    if (entity.state?.lit === false) return
    frame.light({ x: entity.x, y: (plan?.level ?? entity.y) - height, radius, color, flicker, embers })
  }
}

function dialogue(lines: Map<string, DialogueLine[]>): Behavior {
  return ({ entity, environment: { hour }, flags, inventory }) => {
    const choices = lines.get(entity.id)
    if (!choices) return undefined
    const line = choices.find((line) => meets(line, { flags, items: inventory, hour }))
    if (!line) return null
    return { label: line.label, reason: line.reason, grants: line.grants, items: line.gives }
  }
}

// A missing supply or a closed hour is worth telling the player. Progress they have not made is not.
function explain(block: StoryBlock) {
  if (block.code === 'item') return 'Requires ' + block.required + ' ' + block.id
  if (block.code === 'relationship') return 'Requires more trust'
  if (block.code === 'hours' || block.code === 'night') return 'Come back at another time'
  if (block.code === 'weather') return 'Wait for the weather to change'
}

function storied(offers: Map<string, StoryStart[]>): Behavior {
  return ({ entity, environment, story }) => {
    const commands = offers.get(entity.id)
    if (!commands || !story) return undefined
    let locked: Effect | null = null
    for (const command of commands) {
      const result = story.check(command, environment)
      if (result.ok) return { label: story.label(command)!, story: command }
      if (locked) continue
      const reason = explain(result.reason)
      if (reason) locked = { label: story.label(command)!, reason }
    }
    return locked
  }
}

/** Only for worlds already checked with validateWorld and validateAuthored. */
export function buildAuthoredOptions(world: World) {
  const art: RendererOptions = {}
  const simulation: SimulationOptions = {}
  const lines = new Map<string, DialogueLine[]>()
  const talk = dialogue(lines)
  const offers = new Map<string, StoryStart[]>()
  const tell = storied(offers)
  for (const entity of world.entities) {
    const { id } = entity
    const entry = authored(entity)
    if (!entry) continue
    if (entry.palette) art.palette = entry.palette
    if (entry.sprite) (art.entityArtists ??= Object.create(null))[id] = sprite(entry.sprite)
    if (entry.light) (art.entityLights ??= Object.create(null))[id] = glow(entry.light)
    if (entry.dialogue) {
      lines.set(id, entry.dialogue)
      ;(simulation.entityBehaviors ??= Object.create(null))[id] = talk
    }
    if (entry.story) {
      offers.set(id, entry.story)
      ;(simulation.entityBehaviors ??= Object.create(null))[id] = tell
    }
  }
  return { art, simulation }
}

const passages: Partial<Record<string, TransitionStyle>> = {
  entrance: 'cave',
  falls: 'waterfall',
  waterfall: 'waterfall',
}

/** The way through to another region looks like whatever stands at either end of it. */
const passage: RendererOptions['passage'] = ({ id, to }, { map }) => {
  const [from, into] = [id, to!].map((end) => map.entities.get(end)!)
  if (from.region === into.region) return
  return { style: passages[from.kind] ?? passages[into.kind] ?? 'door' }
}

/** Combine authored data with trusted game hooks. Explicit project hooks win on conflicts. */
export function projectOptions(
  world: World,
  project: {
    art?: RendererOptions
    simulation?: SimulationOptions
    story?: StoryDefinition
    ecology?: EcologyOptions
  } = {},
) {
  const { art, simulation } = buildAuthoredOptions(world)
  if (project.story) {
    const story = createStory(project.story)
    for (const entity of world.entities)
      for (const command of authored(entity)?.story ?? [])
        if (story.label(command) === null)
          throw Error(entity.id + ' offers the unknown story ' + command.type + ' ' + command.id)
    simulation.story = project.story
  }
  if (project.ecology) simulation.ecology = project.ecology
  return {
    art: {
      passage,
      ...art,
      ...project.art,
      palette: { ...art.palette, ...project.art?.palette },
      entityArtists: { ...art.entityArtists, ...project.art?.entityArtists },
      entityLights: { ...art.entityLights, ...project.art?.entityLights },
    },
    simulation: {
      ...simulation,
      ...project.simulation,
      entityBehaviors: { ...simulation.entityBehaviors, ...project.simulation?.entityBehaviors },
    },
  }
}
