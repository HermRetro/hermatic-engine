import { drawBase, placeArt } from '../art/placement.ts'
import type { Palette } from '../art/palette.ts'
import { frameAt } from '../art/pixels.ts'
import type { RendererOptions } from '../art/index.ts'
import type { Behavior, Effect, SimulationOptions, StoryStart } from '../simulation/types.ts'
import { createStory } from '../story/index.ts'
import type { StoryBlock, StoryDefinition } from '../story/types.ts'
import type { EcologyOptions } from '../ecology/types.ts'
import type { World } from '../world/types.ts'

export interface PixelSprite {
  colors: Record<string, string>
  frames: string[][]
  ticks?: number
}

export interface Glow {
  color: string
  radius: number
  height?: number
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

export interface AuthoredData {
  palette?: Partial<Palette>
  sprite?: PixelSprite
  light?: Glow
  dialogue?: DialogueLine[]
  /** Story commands this entity offers. The first one the story allows becomes the prompt. */
  story?: StoryStart[]
}

type Artist = NonNullable<RendererOptions['artists']>[string]

function sprite({ colors, frames, ticks = 12 }: PixelSprite): Artist {
  const keys = Object.entries(colors)
  const ink: Record<string, string> = Object.create(null)
  let last: Palette | undefined
  const paint: Artist = (
    { pixels, sim, palette, time },
    entity,
    plan = placeArt(sim.map, entity, frames),
  ) => {
    const { x, y, dir } = entity
    if (last !== palette) {
      for (const [key, color] of keys)
        ink[key] = color.startsWith('#') ? color : palette[color as keyof Palette]
      last = palette
    }
    const rows = frameAt(frames, time === 0 ? 0 : sim.tick, ticks)
    if (plan) drawBase(pixels, palette, plan)
    const base = plan?.level ?? y
    pixels.sprite(rows, ink, x - Math.floor(rows[0].length / 2), base - rows.length, dir === -1)
  }
  paint.footingFrames = frames
  return paint
}

function glow({ color, radius, height = 0 }: Glow): Artist {
  return ({ pixels: { ctx }, camera, quality }, entity, plan) => {
    const x = Math.round(entity.x - camera.x)
    const y = Math.round((plan?.level ?? entity.y) - camera.y - height)
    if (quality === 'low') {
      ctx.fillStyle = color + '80'
      ctx.fillRect(x - 2, y - 2, 5, 5)
      return
    }
    const light = ctx.createRadialGradient(x, y, 0, x, y, radius)
    light.addColorStop(0, color + 'cc')
    light.addColorStop(1, color + '00')
    ctx.fillStyle = light
    ctx.fillRect(x - radius, y - radius, 2 * radius, 2 * radius)
  }
}

function dialogue(lines: Map<string, DialogueLine[]>): Behavior {
  return ({ entity, environment: { hour }, flags, inventory }) => {
    const choices = lines.get(entity.id)
    if (!choices) return undefined
    for (const line of choices) {
      if (line.hours) {
        const [start, end] = line.hours
        const open = start < end ? hour >= start && hour < end : hour >= start || hour < end
        if (!open) continue
      }
      if (line.flags?.some((key) => !flags.has(key)) || line.items?.some((key) => !inventory.has(key)))
        continue
      return { label: line.label, reason: line.reason, grants: line.grants, items: line.gives }
    }
    return null
  }
}

// A missing supply or a closed hour is worth telling the player. Progress they have not made is not.
function explain(block: StoryBlock) {
  if (block.code === 'item') return 'Requires ' + block.required + ' ' + block.id
  if (block.code === 'relationship') return 'Requires more trust'
  if (block.code === 'hours') return 'Come back at another time'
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
  for (const { id, data } of world.entities) {
    const entry = data?.hermatic as AuthoredData | undefined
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
    for (const { id, data } of world.entities)
      for (const command of (data?.hermatic as AuthoredData | undefined)?.story ?? [])
        if (story.label(command) === null)
          throw Error(id + ' offers the unknown story ' + command.type + ' ' + command.id)
    simulation.story = project.story
  }
  if (project.ecology) simulation.ecology = project.ecology
  if (!project.art && !project.simulation) return { art, simulation }
  return {
    art: {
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
