import { doorsFrom } from '../../../lib/world/flights.js'
import { ProjectError } from '../../problem.mjs'

export function limit(value, name, max) {
  const n = Number(value)
  if (!Number.isInteger(n) || n < 1 || n > max)
    throw new ProjectError('Expected ' + name + ' between 1 and ' + max)
  return n
}

export function interactive(map, options, e) {
  return !!(
    e.label ||
    e.grants?.length ||
    doorsFrom(map, e.id).length ||
    e.kind === 'pickup' ||
    e.kind === 'checkpoint' ||
    e.data?.hermatic?.dialogue ||
    Object.hasOwn(options.behaviors ?? {}, e.kind) ||
    Object.hasOwn(options.entityBehaviors ?? {}, e.id)
  )
}

// IDs, labels and hook results can be arbitrarily long. Never slice a route
// into a misleading partial reproduction to make it fit the response.
export function sample(rows, count, bytes) {
  const items = []
  for (const row of rows.slice(0, count)) {
    const size = Buffer.byteLength(JSON.stringify(row))
    if (size > bytes) continue
    items.push(row)
    bytes -= size
  }
  return { items, omitted: rows.length - items.length }
}
