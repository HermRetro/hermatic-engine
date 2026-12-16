import { report, truncated } from '../world/diagnostics.ts'
import type { Diagnostic } from '../world/types.ts'
import { artKeys, artPalettes } from './profiles.ts'
import type { ArtPiece } from './types.ts'

type Fields = Record<string, unknown>
type Test = (value: unknown) => boolean
type Field = { test: Test; hint: string; optional?: boolean }
type Schema = Record<string, Field>
const field = (test: Test, hint: string): Field => ({ test, hint })
const optional = (def: Field): Field => ({ ...def, optional: true })
function range(lo: number, hi: number, continuous = false) {
  return field(
    (value) =>
      typeof value === 'number' && (continuous || Number.isInteger(value)) && value >= lo && value <= hi,
    'Use ' + (continuous ? 'a number' : 'an integer') + ' from ' + lo + ' to ' + hi + '.',
  )
}
const oneOf = (...choices: string[]) =>
  field(
    (value) => typeof value === 'string' && choices.includes(value),
    'Choose ' + choices.join(', ') + '.',
  )
const flag = optional(field((v) => typeof v === 'boolean', 'Use true or false.'))
const unit = optional(range(0, 1, true))
const wind = optional(range(0, 5))
const seed = optional(range(0, 0xffffffff))
const coordinate = range(-1024, 1024)
const size = range(1, 512)
const role = optional(oneOf(...Object.keys(artKeys)))
const pieceFields: Record<ArtPiece['kind'], Schema> = {
  tree: {
    height: range(12, 384),
    species: optional(oneOf('pine', 'oak', 'birch')),
    lean: optional(range(-0.5, 0.5, true)),
    density: unit,
    snow: unit,
    wind,
  },
  cabin: {
    width: range(40, 384),
    height: range(32, 256),
    roof: optional(oneOf('gable', 'shed', 'gambrel')),
    floors: optional(range(1, 3)),
    chimney: flag,
    lit: flag,
    snow: unit,
  },
  cliff: { width: range(8, 512), height: range(4, 512), moss: unit, snow: unit },
  meadow: { width: size, height: range(2, 32), density: unit, flower: role, wind },
  lantern: { height: range(10, 128), radius: optional(range(0, 48)), lit: flag },
  block: {
    width: size,
    height: size,
    color: oneOf(...Object.keys(artKeys), 'clear'),
    texture: optional(oneOf('flat', 'dither', 'boards', 'brick')),
    detail: role,
  },
  stamp: {
    rows: field((v) => Array.isArray(v) && size.test(v.length), 'Provide 1–512 rows.'),
    flipX: flag,
    flipY: flag,
  },
}
function object(value: unknown): value is Fields {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}
const indexes = new Set<string>(['.', ...Object.values(artKeys)])
function stampCells(rows: string[]) {
  const width = rows[0]?.length
  if (!size.test(width)) return 0
  for (const row of rows) {
    if (typeof row !== 'string' || row.length !== width) return 0
    for (const key of row) if (!indexes.has(key)) return 0
  }
  return width * rows.length
}

// Bound painting work even for objects mostly clipped out of a tiny canvas.
function cost(piece: ArtPiece) {
  switch (piece.kind) {
    case 'stamp':
      return stampCells(piece.rows)
    case 'tree':
      return piece.height * piece.height
    case 'meadow':
      return piece.width * piece.height * 2
    case 'lantern':
      return (2 * (piece.radius ?? 9) + 1) ** 2 + 5 * piece.height
    default:
      return piece.width * piece.height
  }
}

export function validateArt(value: unknown): Diagnostic[] {
  const issues: Diagnostic[] = []
  function fail(path: string, message: string, code = 'art-field') {
    report(issues, { path, message, code, severity: 'error' })
  }
  function check(value: unknown, path: string, schema: Schema): value is Fields {
    if (!object(value)) {
      fail(path, 'Expected an object.')
      return false
    }
    for (const key of Object.keys(value)) {
      if (!Object.hasOwn(schema, key)) {
        fail(path + '.' + key.slice(0, 48), 'Unknown field. Use ' + Object.keys(schema).join(', ') + '.')
        return false
      }
    }
    let valid = true
    for (const [key, rule] of Object.entries(schema)) {
      if (rule.optional && !Object.hasOwn(value, key)) continue
      if (!Object.hasOwn(value, key) || !rule.test(value[key])) {
        fail(path + '.' + key, rule.hint)
        valid = false
      }
    }
    return valid
  }
  if (
    !check(value, '$', {
      width: size,
      height: size,
      seed,
      style: optional(oneOf(...Object.keys(artPalettes))),
      palette: optional(field(object, 'Provide named color roles.')),
      frames: optional(range(1, 8)),
      ticks: optional(range(1, 1200)),
      layers: field((v) => Array.isArray(v) && range(1, 16).test(v.length), 'Provide 1–16 layers.'),
    })
  )
    return issues
  if (value.palette) {
    const color = optional(
      field((v) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v), 'Use #RRGGBB.'),
    )
    check(value.palette, '$.palette', Object.fromEntries(Object.keys(artKeys).map((k) => [k, color])))
  }
  const layers = value.layers as unknown[]
  const frames = Number(value.frames ?? 1)
  if (Number(value.width) * Number(value.height) * frames * layers.length > 1048576) {
    fail('$.layers', 'At most 1,048,576 pixels across all layers and frames.', 'art-limit')
    return issues
  }
  const ids = new Set()
  let pieces = 0
  let work = 0
  for (const [index, layer] of layers.entries()) {
    const path = '$.layers[' + index + ']'
    if (
      !check(layer, path, {
        id: field(
          (v) => typeof v === 'string' && /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(v),
          'Use 1–64 letters, digits, underscores or hyphens, starting with a letter or digit.',
        ),
        visible: flag,
        pieces: field((v) => Array.isArray(v) && v.length <= 256, 'Provide up to 256 pieces.'),
      })
    )
      continue
    if (ids.has(layer.id)) fail(path + '.id', 'Layer IDs must be unique.')
    ids.add(layer.id)
    for (const [index, raw] of (layer.pieces as unknown[]).entries()) {
      if (truncated(issues)) return issues
      const at = path + '.pieces[' + index + ']'
      if (++pieces > 256) {
        fail(at, 'At most 256 pieces total.', 'art-limit')
        return issues
      }
      if (!object(raw) || typeof raw.kind !== 'string' || !Object.hasOwn(pieceFields, raw.kind)) {
        fail(at + '.kind', 'Choose ' + Object.keys(pieceFields).join(', ') + '.')
        continue
      }
      if (
        !check(raw, at, {
          kind: oneOf(raw.kind),
          x: coordinate,
          y: coordinate,
          seed,
          frame: optional(range(0, frames - 1)),
          ...pieceFields[raw.kind as ArtPiece['kind']],
        })
      )
        continue
      const piece = raw as unknown as ArtPiece
      const area = cost(piece)
      if (!area) fail(at + '.rows', 'Use equal-width rows of 1–512 art keys or . for transparent cells.')
      if (piece.kind === 'cabin' && piece.height < (piece.floors ?? 1) * 22 + 10)
        fail(at + '.height', 'Allow 22 pixels per floor plus 10 pixels for the roof.')
      if (
        piece.kind === 'block' &&
        piece.color === 'clear' &&
        (piece.detail || (piece.texture && piece.texture !== 'flat'))
      )
        fail(at + '.color', 'Clear blocks must be flat, without a detail color.')
      work += area * (piece.frame === undefined ? frames : 1)
      if (work > 4194304) {
        fail(at, 'Brush area exceeds 4,194,304 cells including repeated frames.', 'art-limit')
        return issues
      }
    }
  }
  return issues
}
