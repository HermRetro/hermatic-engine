import {
  DiagnosticInputError,
  inspectDensity,
  inspectPuzzle,
  inspectSupports,
  inspectWater,
} from '../../../engine/core/diagnostics.js'
import { groundFor } from '../../../lib/art/support.js'
import { depthOf } from '../../../lib/world/traits.js'
import { ProjectError } from '../../problem.mjs'
import { sample } from './shared.mjs'

const defaults = { width: 480, kinds: ['house', 'door', 'tavern', 'tower', 'beacon', 'npc'] }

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
  // Scenery in the distance crowds nobody.
  const near = [...map.entities.values()].filter((e) => depthOf(e) === 1)
  const peaks = checked('density', () => inspectDensity(near, { width, kinds }))
  if (max !== undefined)
    for (const peak of peaks)
      if (peak.count > max) report('crowded-surface', { ...peak, max, width }, 'authored')
  return { width, ...sample(peaks, 12, 8192) }
}
