import { report, truncated } from '../world/diagnostics.ts'
import { palettes } from '../art/palette.ts'
import type { Diagnostic, World } from '../world/types.ts'
import { buildAuthoredOptions } from './build.ts'

export * from './build.ts'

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

/** Validate the optional data.hermatic extension of a structurally valid v1 world. */
export function validateAuthored(world: World): Diagnostic[] {
  const errors: Diagnostic[] = []
  let count = 0
  let cells = 0
  let lights = 0
  let characters = 0

  function fail(path: string, code: string, message: string) {
    report(errors, { path, code, message, severity: 'error' })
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

  function sprite(value: unknown, path: string) {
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
      if (!Array.isArray(rows) || !integer(rows.length, 1, 32) || (height && height !== rows.length))
        return fail(frame, 'sprite-height', 'Use the same 1–32 rows per frame.')
      height = rows.length
      for (const [j, row] of rows.entries()) {
        const at = frame + '[' + j + ']'
        if (typeof row !== 'string' || !integer(row.length, 1, 32) || (width && width !== row.length))
          return fail(at, 'sprite-width', 'Use the same 1–32 characters per row.')
        width = row.length
        cells += width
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
      const hours = line.hours
      if (
        hours !== undefined &&
        !(
          Array.isArray(hours) &&
          hours.length === 2 &&
          integer(hours[0], 0, 23) &&
          integer(hours[1], 0, 24) &&
          hours[0] !== hours[1]
        )
      )
        fail(at + '.hours', 'dialogue-hours', 'Use distinct integer hours [start, end], e.g. [18, 6].')
      for (const key of ['flags', 'items', 'grants', 'gives']) {
        const ids = line[key]
        if (ids === undefined) continue
        if (
          !Array.isArray(ids) ||
          !integer(ids.length, 1, 8) ||
          new Set(ids).size !== ids.length ||
          ids.some((id) => !text(id, 64))
        )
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

  for (const [i, entity] of world.entities.entries()) {
    if (truncated(errors)) break
    const entry = entity.data?.hermatic
    if (entry === undefined) continue
    const path = '$.entities[' + i + '].data.hermatic'
    if (++count > 512) {
      fail(path, 'authored-limit', 'Use at most 512 authored entities per world.')
      break
    }
    if (!fields(entry, path, ['palette', 'sprite', 'light', 'dialogue', 'story'])) continue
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
    if (lights > 64 || cells > 262144 || characters > 65536) {
      fail(
        path,
        'authored-limit',
        'Use up to 64 lights, 262144 sprite cells and 65536 dialogue characters per world.',
      )
      break
    }
  }
  return errors
}

export function authoredOptions(world: World) {
  const errors = validateAuthored(world)
  if (errors.length) {
    const { path, code, message } = errors[0]
    throw new Error(`${path} [${code}] ${message}`)
  }
  return buildAuthoredOptions(world)
}
