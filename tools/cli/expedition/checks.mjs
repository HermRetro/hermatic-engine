import {
  DiagnosticInputError,
  inspectDensity,
  inspectPuzzle,
  inspectSupports,
  inspectWater,
} from '../../../engine/core/diagnostics.js'
import { bearings, footprint, groundFor } from '../../../lib/art/support.js'
import { ProjectError } from '../../problem.mjs'
import { sample } from './shared.mjs'

// Only describe the built-in art. An outdoor door includes a house, and a
// missing corner of that house need not imply a gap under its doorway.
export function missingContacts(map, entity) {
  if (entity.data?.hermatic?.sprite) return []
  const ground = groundFor(map, entity)
  const x = Math.round(entity.x)
  const contacts = []
  function check(part, [start, end]) {
    const columns = []
    for (let at = x + start; at <= x + end; at++) if (ground(at) === undefined) columns.push(at)
    if (columns.length) contacts.push({ part, columns })
  }
  if (entity.kind === 'bridge') {
    const [left, right] = bearings(entity, false)
    check('left-post', left)
    check('right-post', right)
  } else if (['house', 'door', 'beacon', 'tower'].includes(entity.kind)) {
    check('doorway', footprint('door', true))
  }
  return contacts
}

const defaults = { width: 480, kinds: ['house', 'door', 'tower', 'beacon', 'npc'] }

function fields(value, keys, label) {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    Object.keys(value).some((key) => !keys.includes(key))
  )
    throw new ProjectError('Expected ' + label + ' object with fields ' + keys.join(', '))
}

function checked(label, inspect) {
  try {
    return inspect()
  } catch (error) {
    if (error instanceof DiagnosticInputError) throw new ProjectError(label + ' ' + error.message)
    throw error
  }
}

export function checkDesign(map, checks = {}, report) {
  fields(checks, ['density', 'supports', 'water', 'puzzles'], 'checks')
  const { density = {}, supports = [], water = [], puzzles = [] } = checks
  fields(density, ['width', 'kinds', 'max'], 'density')
  const { width, kinds, max } = { ...defaults, ...density }
  if (max !== undefined && (!Number.isSafeInteger(max) || max < 0))
    throw new ProjectError('Expected a nonnegative integer density max')
  function each(rows, label, keys, inspect) {
    if (!Array.isArray(rows)) throw new ProjectError('Expected an array for ' + label)
    for (const [index, row] of rows.entries()) {
      const path = label + '[' + index + ']'
      fields(row, keys, path)
      const issues = checked(path, () => inspect(row))
      for (const { code, ...details } of issues) report(code, details, 'authored')
    }
  }
  each(puzzles, 'puzzles', ['id', 'start', 'states', 'minMoves'], inspectPuzzle)
  each(water, 'water', ['id', 'source', 'fall', 'pool', 'drain'], inspectWater)
  let remaining = 4096
  each(supports, 'supports', ['id', 'points', 'tolerance'], (entry) => {
    const entity = map.entities.get(entry.id)
    if (!entity) throw new DiagnosticInputError('Unknown support entity')
    // Sampling distant columns can cross many joined surfaces.
    if (Array.isArray(entry.points)) remaining -= entry.points.length
    if (remaining < 0) throw new DiagnosticInputError('Use at most 4096 support points in total')
    return inspectSupports(entry, groundFor(map, entity))
  })
  const peaks = checked('density', () => inspectDensity(map.entities.values(), { width, kinds }))
  if (max !== undefined)
    for (const peak of peaks)
      if (peak.count > max) report('crowded-surface', { ...peak, max, width }, 'authored')
  return { width, ...sample(peaks, 12, 8192) }
}
