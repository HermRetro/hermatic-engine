import { validateArt } from '../atelier/validate.ts'
import { bodies, hairs, hats, outfits, props } from '../art/looks.ts'
import { palettes } from '../art/palette.ts'
import { papered, wallpapers } from '../art/walls.ts'
import { seasons } from '../ecology/climate.ts'
import type { Condition } from '../simulation/conditions.ts'
import { report, truncated } from '../world/diagnostics.ts'
import { depthOf, holderOf } from '../world/traits.ts'
import type { Diagnostic, Entity, KindArt, World } from '../world/types.ts'
import { daylight, implies, impossible } from './conditions.ts'
import { buildAuthoredOptions, type PixelSprite } from './build.ts'
import { variantsOf } from './kinds.ts'
import { validateEcology, validateSpecies } from './species.ts'

export * from './build.ts'
export * from './kinds.ts'
export { validateRoutines } from './routines.ts'
export { validateEcology } from './species.ts'

function object(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function integer(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max
}

function hex(value: unknown) {
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)
}

function named(value: unknown) {
  return typeof value === 'string' && Object.hasOwn(palettes.coast, value)
}

function hourRange(value: unknown) {
  if (!Array.isArray(value) || value.length !== 2) return false
  const [start, end] = value
  return integer(start, 0, 23) && integer(end, 0, 24) && start !== end
}

const poses = ['idle', 'run', 'jump', 'fall', 'land', 'reach', 'swim', 'climb']

/** Validate the optional data.hermatic extension and the kind art of a structurally valid v1 world. */
export function validateAuthored(world: World): Diagnostic[] {
  const errors: Diagnostic[] = []
  let count = 0
  const drawn = { cells: 0 }
  const kinds = { cells: 0 }
  let lights = 0
  let characters = 0

  function fail(path: string, code: string, message: string) {
    report(errors, { path, code, message, severity: 'error' })
  }

  function warn(path: string, code: string, message: string) {
    report(errors, { path, code, message, severity: 'warning' })
  }

  function text(value: unknown, limit: number) {
    if (typeof value !== 'string' || value.length > limit || !value.trim()) return false
    characters += value.length
    return true
  }

  function fields(value: unknown, path: string, keys: string[]): value is Record<string, unknown> {
    if (!object(value)) {
      fail(path, 'authored-object', 'Provide an object.')
      return false
    }
    for (const key of Object.keys(value)) {
      if (!keys.includes(key)) {
        fail(path + '.' + key, 'authored-field', 'Use only ' + keys.join(', ') + '.')
        return false
      }
    }
    return true
  }

  function names(value: unknown): value is string[] {
    return (
      Array.isArray(value) &&
      integer(value.length, 1, 8) &&
      new Set(value).size === value.length &&
      value.every((id) => text(id, 64))
    )
  }

  function sprite(value: unknown, path: string, limit = 32, budget = drawn) {
    if (!fields(value, path, ['colors', 'frames', 'ticks'])) return
    const { colors, frames, ticks } = value
    if (ticks !== undefined && !integer(ticks, 1, 1200))
      fail(path + '.ticks', 'sprite-ticks', 'Use 1–1200 ticks per frame.')
    if (!object(colors) || !integer(Object.keys(colors).length, 1, 16))
      return fail(path + '.colors', 'sprite-colors', 'Map 1–16 letters or digits to colors.')
    for (const [key, color] of Object.entries(colors)) {
      if (!/^[a-z0-9]$/i.test(key) || !(hex(color) || named(color)))
        fail(
          path + '.colors.' + key,
          'sprite-color',
          'Map one letter or digit to #RRGGBB or a palette key.',
        )
    }
    if (!Array.isArray(frames) || !integer(frames.length, 1, 8))
      return fail(path + '.frames', 'sprite-frames', 'Provide 1–8 frames.')
    let width = 0
    let height = 0
    for (const [i, rows] of frames.entries()) {
      const frame = path + '.frames[' + i + ']'
      if (!Array.isArray(rows) || !integer(rows.length, 1, limit) || (height && height !== rows.length))
        return fail(frame, 'sprite-height', `Use the same 1–${limit} rows per frame.`)
      height = rows.length
      for (const [j, row] of rows.entries()) {
        const at = frame + '[' + j + ']'
        if (typeof row !== 'string' || !integer(row.length, 1, limit) || (width && width !== row.length))
          return fail(at, 'sprite-width', `Use the same 1–${limit} characters per row.`)
        width = row.length
        budget.cells += width
        for (const ch of row)
          if (ch !== '.' && !Object.hasOwn(colors, ch))
            return fail(at, 'sprite-pixel', 'Use a defined color key or . for transparency.')
      }
    }
  }

  function dialogue(value: unknown, path: string) {
    if (!Array.isArray(value) || !integer(value.length, 1, 16))
      return fail(path, 'dialogue-lines', 'Provide 1–16 dialogue lines.')
    for (const [i, line] of value.entries()) {
      const at = path + '[' + i + ']'
      if (!fields(line, at, ['label', 'reason', 'flags', 'items', 'hours', 'grants', 'gives'])) continue
      if (!text(line.label, 160)) fail(at + '.label', 'dialogue-label', 'Write 1–160 characters.')
      if (line.reason !== undefined && !text(line.reason, 160))
        fail(at + '.reason', 'dialogue-reason', 'Write 1–160 characters.')
      if (line.hours !== undefined && !hourRange(line.hours))
        fail(at + '.hours', 'dialogue-hours', 'Use distinct integer hours [start, end], e.g. [18, 6].')
      for (const key of ['flags', 'items', 'grants', 'gives']) {
        if (line[key] !== undefined && !names(line[key]))
          fail(at + '.' + key, 'dialogue-ids', 'Use 1–8 unique names of 1–64 characters each.')
      }
      if (i < value.length - 1 && !line.flags && !line.items && !line.hours)
        fail(at, 'dialogue-order', 'Move the unconditional line to the end.')
    }
  }

  function story(value: unknown, path: string) {
    if (!Array.isArray(value) || !integer(value.length, 1, 8))
      return fail(path, 'story-commands', 'Provide 1–8 story commands.')
    for (const [i, command] of value.entries()) {
      const at = path + '[' + i + ']'
      if (!fields(command, at, ['type', 'id'])) continue
      if (!['talk', 'action', 'craft', 'restore'].includes(command.type as string))
        fail(at + '.type', 'story-command', 'Use talk, action, craft or restore.')
      if (!text(command.id, 64)) fail(at + '.id', 'story-command', 'Name a story ID of 1–64 characters.')
    }
  }

  function condition(value: unknown, path: string): value is Condition {
    const lists = ['flags', 'without', 'items', 'restored', 'weather']
    if (!fields(value, path, [...lists, 'hours', 'night', 'season', 'snow'])) return false
    const found = errors.length
    for (const key of lists)
      if (value[key] !== undefined && !names(value[key]))
        fail(path + '.' + key, 'condition-names', 'Use 1–8 unique names of 1–64 characters each.')
    const { hours, season } = value
    if (hours !== undefined && !hourRange(hours))
      fail(path + '.hours', 'condition-hours', 'Use distinct integer hours [start, end], e.g. [18, 6].')
    if (season !== undefined && !(names(season) && season.every((s) => seasons.some((k) => k === s))))
      fail(path + '.season', 'condition-season', 'List one or more of ' + seasons.join(', ') + '.')
    for (const key of ['night', 'snow'])
      if (value[key] !== undefined && typeof value[key] !== 'boolean')
        fail(path + '.' + key, 'condition-switch', 'Use true or false.')
    return errors.length === found
  }

  function variant(entity: Entity, name: string, path: string) {
    if ((entity.data!.hermatic as Record<string, unknown>).sprite !== undefined)
      return warn(
        path,
        'state-variant',
        `"${entity.id}" draws its own sprite, which has no variants. Remove the variant or the sprite.`,
      )
    const known = variantsOf(world, entity.kind)
    if (!known || known.includes(name)) return
    warn(
      path,
      'state-variant',
      `The art for "${entity.kind}" has no variant "${name}". ` +
        (known.length
          ? 'Use ' + known.join(', ') + '.'
          : 'Add it under art.' + entity.kind + '.variants.'),
    )
  }

  function states(value: unknown, path: string, entity: Entity) {
    if (!Array.isArray(value) || !integer(value.length, 1, 8))
      return fail(path, 'state-list', 'Provide 1–8 states.')
    const earlier: { when: Condition; at: string }[] = []
    for (const [i, state] of value.entries()) {
      const at = path + '[' + i + ']'
      if (!fields(state, at, ['when', 'set'])) continue
      const { when, set } = state
      if (condition(when, at + '.when')) {
        const clash = impossible(when)
        const cover = earlier.find((other) => implies(when, other.when))
        if (clash) fail(at + '.when', 'state-never', clash)
        else if (cover)
          fail(
            at + '.when',
            'state-never',
            `This state can never hold, because ${cover.at} holds whenever it does. Put the narrower one first.`,
          )
        else if (!daylight(when))
          warn(
            at + '.when',
            'state-never',
            'These hours never fall in that part of the day, unless a custom climate holds the night or the day.',
          )
        earlier.push({ when, at: 'states[' + i + ']' })
      }
      if (!fields(set, at + '.set', ['hidden', 'lit', 'variant', 'label'])) continue
      for (const key of ['hidden', 'lit'])
        if (set[key] !== undefined && typeof set[key] !== 'boolean')
          fail(at + '.set.' + key, 'state-switch', 'Use true or false.')
      if (set.label !== undefined && !text(set.label, 160))
        fail(at + '.set.label', 'state-label', 'Write 1–160 characters.')
      if (set.variant === undefined) continue
      if (!text(set.variant, 64))
        fail(at + '.set.variant', 'state-variant-name', 'Name a variant in 1–64 characters.')
      else variant(entity, set.variant as string, at + '.set.variant')
    }
  }

  const entities = new Map(world.entities.map((e) => [e.id, e]))
  const roams = ({ kind, data }: Entity) =>
    (kind === 'npc' || kind === 'wildlife') && Number(data?.roam) > 0
  const regionOf = (e: Entity) => world.surfaces?.find((s) => s.id === e.surface)?.region
  const linked = new Set(world.links?.flatMap(({ from, to }) => [from, to]))

  function mount(value: unknown, path: string, entity: Entity) {
    if (!fields(value, path, ['as', 'lift', 'depth', 'on'])) return
    const { as, lift, depth, on } = value
    if (!['wall', 'hang', 'stand'].includes(as as string))
      fail(path + '.as', 'mount-as', 'Use wall, hang or stand.')
    if (!integer(lift, 0, 160))
      fail(path + '.lift', 'mount-lift', 'Use 0–160 whole pixels above the surface.')
    if (depth !== undefined && !(typeof depth === 'number' && depth >= 0.2 && depth <= 1))
      fail(path + '.depth', 'mount-depth', 'Use 0.2 for the far distance, up to 1 for the path itself.')
    else if (depthOf(entity) < 1) scenery(entity, path + '.depth')
    if (on === undefined) return
    const holder = entities.get(on as string)
    if (on === entity.id)
      return fail(path + '.on', 'mount-self', `"${entity.id}" cannot hold itself. Name another entity.`)
    if (!holder)
      return fail(path + '.on', 'mount-on', `Create or correct the entity "${on}" that holds this one.`)
    if (regionOf(holder) !== regionOf(entity))
      return fail(
        path + '.on',
        'mount-region',
        `"${on}" is in region "${regionOf(holder)}". Name an entity in "${regionOf(entity)}".`,
      )
    if (roams(holder))
      return fail(
        path + '.on',
        'mount-roams',
        `"${on}" walks about and would leave this behind. Name something that stands still, or remove its roam.`,
      )
    if (depthOf(holder) !== depthOf(entity))
      fail(path + '.depth', 'mount-parallax', `Use the depth of "${on}", or the two drift apart.`)
    const chain = new Set([entity])
    for (let next: Entity | undefined = holder; next; next = entities.get(holderOf(next) ?? '')) {
      if (next === entity)
        return fail(
          path + '.on',
          'mount-loop',
          `"${entity.id}" and "${on}" hold each other. Rest one of them on the ground, a wall or a beam.`,
        )
      if (chain.has(next)) return
      chain.add(next)
    }
  }

  // Nobody can walk to the distance, so a prompt there would never be offered.
  function scenery(entity: Entity, path: string) {
    const { dialogue, story, rest, states } = entity.data!.hermatic as Record<string, unknown>
    if (
      entity.label ||
      entity.grants ||
      entity.requires ||
      dialogue ||
      story ||
      rest ||
      linked.has(entity.id) ||
      ['spawn', 'checkpoint', 'pickup'].includes(entity.kind) ||
      (Array.isArray(states) && states.some((state) => state?.set?.label))
    )
      fail(
        path,
        'mount-scenery',
        `"${entity.id}" is in the distance, where nobody can use it. Remove its label, grants, requires, dialogue, story, rest and links, or set its depth to 1.`,
      )
  }

  function hero(value: unknown, path: string, entity: Entity) {
    if (world.spawn !== entity.id)
      return fail(path, 'hero-entity', 'Define the hero on the spawn entity.')
    if (!fields(value, path, ['sprites', 'outline'])) return
    const { sprites, outline } = value
    if (outline !== undefined && outline !== false && !hex(outline))
      fail(path + '.outline', 'hero-outline', 'Use #RRGGBB, or false for no outline.')
    if (!fields(sprites, path + '.sprites', poses)) return
    if (!sprites.idle)
      fail(path + '.sprites.idle', 'hero-idle', 'Draw idle. Every missing pose falls back to it.')
    for (const [pose, value] of Object.entries(sprites)) sprite(value, path + '.sprites.' + pose)
  }

  function rest(value: unknown, path: string, entity: Entity) {
    if (!fields(value, path, ['hours', 'until'])) return
    const { hours, until } = value
    if ((hours === undefined) === (until === undefined))
      return fail(path, 'rest-length', 'Give either hours, or the hour to rest until.')
    if (hours !== undefined && !(typeof hours === 'number' && hours > 0 && hours <= 24))
      fail(path + '.hours', 'rest-length', 'Rest for more than 0 and up to 24 hours.')
    if (until !== undefined && !(typeof until === 'number' && until >= 0 && until < 24))
      fail(path + '.until', 'rest-length', 'Use an hour of the day from 0 up to 24.')
    const { dialogue, story } = entity.data!.hermatic as Record<string, unknown>
    if (dialogue !== undefined || story !== undefined)
      fail(
        path,
        'rest-dialogue',
        `"${entity.id}" already has something to say. Put the rest on the bed or bench beside it.`,
      )
  }

  function look(value: unknown, path: string, entity: Entity) {
    if (entity.kind !== 'npc')
      warn(
        path,
        'look-kind',
        `"${entity.id}" is a ${entity.kind}, which has no look. Use the kind npc for a person.`,
      )
    else if ((entity.data!.hermatic as Record<string, unknown>).sprite !== undefined)
      warn(path, 'look-sprite', `"${entity.id}" draws its own sprite. Remove the look or the sprite.`)
    if (object(value) && 'seed' in value) {
      if (fields(value, path, ['seed']) && !integer(value.seed, 0, 0xffffffff))
        fail(path + '.seed', 'look-seed', 'Use a whole number from 0 to 4294967295.')
      return
    }
    const lists = { body: bodies, hair: hairs, outfit: outfits, hat: hats, prop: props }
    if (!fields(value, path, [...Object.keys(lists), 'palette'])) return
    for (const [key, names] of Object.entries(lists)) {
      const optional = key === 'hat' || key === 'prop'
      if (value[key] === undefined && optional) continue
      if (!names.some((name) => name === value[key]))
        fail(path + '.' + key, 'look-choice', 'Use one of ' + names.join(', ') + '.')
    }
    const { palette } = value
    if (palette === undefined) return
    if (!fields(palette, path + '.palette', ['skin', 'hair', 'top', 'bottom', 'accent'])) return
    for (const [key, color] of Object.entries(palette))
      if (!hex(color)) fail(path + '.palette.' + key, 'look-color', 'Use #RRGGBB.')
  }

  // Nothing at all to see is never what the author meant, and no other check would notice.
  const blank = (sprite: PixelSprite) =>
    sprite.frames.every((rows) => rows.every((row) => /^\.*$/.test(row)))

  function picture(value: Record<string, unknown>, path: string) {
    const { recipe } = value
    if ((recipe === undefined) === (value.sprite === undefined))
      return fail(path, 'kind-picture', 'Provide either a recipe or a sprite.')
    if (recipe === undefined) {
      const found = errors.length
      sprite(value.sprite, path + '.sprite', 96, kinds)
      if (errors.length === found && blank(value.sprite as PixelSprite))
        fail(
          path + '.sprite.frames',
          'kind-blank',
          'Paint at least one pixel. Every cell is transparent.',
        )
      return
    }
    const issues = validateArt(recipe)
    for (const issue of issues)
      report(errors, { ...issue, path: path + '.recipe' + issue.path.slice(1) })
    if (issues.length) return
    const { width, height, frames = 1 } = recipe as { width: number; height: number; frames?: number }
    if (width > 96 || height > 96)
      fail(path + '.recipe', 'kind-size', 'Use a recipe of at most 96 by 96 pixels.')
    kinds.cells += width * height * frames
  }

  function litPicture(value: unknown, path: string, keys: string[] = []) {
    if (!fields(value, path, ['recipe', 'sprite', 'lit', ...keys])) return
    picture(value, path)
    if (value.lit !== undefined && fields(value.lit, path + '.lit', ['recipe', 'sprite']))
      picture(value.lit, path + '.lit')
  }

  function kindArt(art: Record<string, KindArt>) {
    if (Object.keys(art).length > 64)
      return fail('$.art', 'kind-limit', 'Draw at most 64 kinds per world.')
    for (const [kind, value] of Object.entries(art)) {
      if (truncated(errors)) return
      const path = '$.art.' + kind
      if (!text(kind, 64)) fail(path, 'kind-name', 'Name a kind in 1–64 characters.')
      litPicture(value, path, ['variants', 'rest'])
      if (value?.rest !== undefined && !integer(value.rest, 1, 96))
        fail(path + '.rest', 'kind-rest', 'Give the height of the seat or counter as 1–96 whole pixels.')
      const variants: unknown = value?.variants
      if (variants === undefined) continue
      if (!object(variants) || !integer(Object.keys(variants).length, 1, 8))
        fail(path + '.variants', 'kind-variants', 'Provide 1–8 named variants.')
      else
        for (const [name, look] of Object.entries(variants)) {
          const at = path + '.variants.' + name
          if (!text(name, 64)) fail(at, 'kind-name', 'Name a variant in 1–64 characters.')
          litPicture(look, at)
        }
    }
    if (kinds.cells > 1048576)
      fail('$.art', 'kind-limit', 'Use up to 1048576 pixels across all kind art and its frames.')
  }

  if (world.art) kindArt(world.art)
  for (const issue of validateSpecies(world)) report(errors, issue)

  for (const [i, { room }] of (world.regions ?? []).entries()) {
    if (room?.wallpaper === undefined) continue
    const path = `$.regions[${i}].room.wallpaper`
    if (!wallpapers.includes(room.wallpaper))
      warn(
        path,
        'room-wallpaper',
        'There is no such wallpaper. Use one of ' + wallpapers.join(', ') + '.',
      )
    else if (!papered.includes(room.material))
      warn(
        path,
        'room-wallpaper',
        `Paper goes on ${papered.join(' or ')}, so walls of ${room.material} stay bare. Remove wallpaper, or change the material.`,
      )
  }

  for (const [i, entity] of world.entities.entries()) {
    if (truncated(errors)) break
    const entry = entity.data?.hermatic
    if (entry === undefined) continue
    const path = '$.entities[' + i + '].data.hermatic'
    if (++count > 512) {
      fail(path, 'authored-limit', 'Use at most 512 authored entities per world.')
      break
    }
    const keys = ['palette', 'sprite', 'light', 'dialogue', 'story', 'states', 'mount', 'rest']
    if (!fields(entry, path, [...keys, 'look', 'hero'])) continue
    const { palette, light } = entry
    if (palette !== undefined) {
      if (world.spawn !== entity.id || !object(palette))
        fail(path + '.palette', 'authored-palette', 'Define a palette object on the spawn entity.')
      else if (fields(palette, path + '.palette', Object.keys(palettes.coast)))
        for (const [key, color] of Object.entries(palette))
          if (!hex(color)) fail(path + '.palette.' + key, 'palette-color', 'Use #RRGGBB.')
    }
    if (entry.sprite !== undefined) sprite(entry.sprite, path + '.sprite')
    if (entry.dialogue !== undefined) dialogue(entry.dialogue, path + '.dialogue')
    if (entry.story !== undefined) story(entry.story, path + '.story')
    if (entry.states !== undefined) states(entry.states, path + '.states', entity)
    if (entry.mount !== undefined) mount(entry.mount, path + '.mount', entity)
    if (entry.rest !== undefined) rest(entry.rest, path + '.rest', entity)
    if (entry.look !== undefined) look(entry.look, path + '.look', entity)
    if (entry.hero !== undefined) hero(entry.hero, path + '.hero', entity)
    if (entry.story !== undefined && entry.dialogue !== undefined)
      fail(
        path + '.story',
        'story-dialogue',
        'Use either dialogue lines or story commands on one entity.',
      )
    const glow = ['color', 'radius', 'height', 'flicker', 'embers']
    if (light !== undefined && fields(light, path + '.light', glow)) {
      lights++
      if (!hex(light.color)) fail(path + '.light.color', 'light-color', 'Use #RRGGBB.')
      if (!integer(light.radius, 1, 128))
        fail(path + '.light.radius', 'light-radius', 'Use 1–128 pixels.')
      if (light.height !== undefined && !integer(light.height, 0, 120))
        fail(path + '.light.height', 'light-height', 'Use 0–120 pixels above ground.')
      const { flicker } = light
      if (flicker !== undefined && !(typeof flicker === 'number' && flicker >= 0 && flicker <= 3))
        fail(path + '.light.flicker', 'light-flicker', 'Use 0 for a steady light, up to 3 for a fire.')
      if (light.embers !== undefined && !integer(light.embers, 0, 16))
        fail(path + '.light.embers', 'light-embers', 'Use 0–16 embers.')
    }
    if (lights > 64 || drawn.cells > 262144 || characters > 65536) {
      fail(
        path,
        'authored-limit',
        'Use up to 64 lights, 262144 sprite cells and 65536 dialogue characters per world.',
      )
      break
    }
  }
  // Where birds can stand depends on the art, so that has to be sound first.
  if (world.ecology && !errors.some(({ severity }) => severity === 'error'))
    for (const issue of validateEcology(world)) report(errors, issue)
  return errors
}

export function authoredOptions(world: World) {
  const error = validateAuthored(world).find(({ severity }) => severity === 'error')
  if (error) throw new Error(`${error.path} [${error.code}] ${error.message}`)
  return buildAuthoredOptions(world)
}
