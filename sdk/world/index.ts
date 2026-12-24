import { report } from './diagnostics.ts'
import { analyze } from './analysis.ts'
import { matchesSchema } from './shape.ts'
import { checkRises, checkRoom, risesOf } from './building.ts'
import { assemble, linkIndex } from './build.ts'
import type { CompiledWorld, Diagnostic, World } from './types.ts'

export type * from './types.ts'
export { buildWorld } from './build.ts'
export { defaultRadius, heightAt } from './spatial.ts'
export { bodies, natures, speciesOf, type Kin } from './species.ts'
export { flightsOf, pointOn, type Flight } from './flights.ts'
export {
  furnishing,
  furniture,
  type Anchor,
  type Furniture,
  type FurnitureKind,
  type Use,
} from './furniture.ts'

/** Contextual typing for TypeScript authors. Validation runs at the compiler boundary. */
export function defineWorld(world: World): World {
  return world
}

export class WorldValidationError extends Error {
  readonly diagnostics: Diagnostic[]
  constructor(diagnostics: Diagnostic[]) {
    const first = diagnostics[0]
    super(`${first.path} [${first.code}] ${first.message}`)
    this.name = 'WorldValidationError'
    this.diagnostics = diagnostics
  }
}

function inspect(input: unknown, diagnostics: Diagnostic[], snapshot = false) {
  if (!matchesSchema(input, diagnostics)) return
  const world = snapshot ? structuredClone(input) : input
  function error(path: string, code: string, message: string) {
    report(diagnostics, { path, code, message, severity: 'error' })
  }
  function index<T extends { id: string }>(items: T[], name: string) {
    const map = new Map<string, T>()
    for (const [i, item] of items.entries()) {
      if (map.has(item.id))
        error(
          `$.${name}[${i}].id`,
          'duplicate-id',
          `Choose a unique ID. "${item.id}" is already used in ${name}.`,
        )
      map.set(item.id, item)
    }
    return map
  }
  const regions = index(world.regions, 'regions')
  const surfaces = index(world.surfaces, 'surfaces')
  const entities = index(world.entities, 'entities')
  index(world.links, 'links')
  if (!entities.has(world.spawn))
    error('$.spawn', 'unknown-spawn', `Set spawn to an entity ID. "${world.spawn}" does not exist.`)

  for (const [i, region] of world.regions.entries()) {
    const { bounds, kind, backdrop } = region
    const floors = world.surfaces.filter((surface) => surface.region === region.id)
    checkRoom(region, floors, `$.regions[${i}].room`, error)
    if (bounds.left >= bounds.right || bounds.top >= bounds.bottom)
      error(`$.regions[${i}].bounds`, 'invalid-bounds', 'Set left < right and top < bottom.')
    if (backdrop && (backdrop === 'cabin' || backdrop === 'cave') !== (kind === 'interior'))
      error(
        `$.regions[${i}].backdrop`,
        'backdrop-kind',
        kind === 'interior'
          ? 'Use cabin or cave for an interior region.'
          : 'Use lake, ocean, woods, peaks or dunes for an outdoor region.',
      )
  }
  for (const [i, { region, points }] of world.surfaces.entries()) {
    const path = `$.surfaces[${i}]`
    const bounds = regions.get(region)?.bounds
    if (!bounds) error(path + '.region', 'unknown-region', `Create or correct region "${region}".`)
    for (const [j, [x, y]] of points.entries()) {
      const point = `${path}.points[${j}]`
      if (j > 0 && x <= points[j - 1][0])
        error(point + '[0]', 'point-order', 'Place each point strictly to the right of its predecessor.')
      if (bounds && (x < bounds.left || x > bounds.right || y < bounds.top || y > bounds.bottom))
        error(point, 'out-of-bounds', `Move this point inside region "${region}" or extend its bounds.`)
    }
  }
  index(world.volumes ?? [], 'volumes')
  for (const [i, { id, region, bounds }] of (world.volumes ?? []).entries()) {
    const path = `$.volumes[${i}]`
    const limits = regions.get(region)?.bounds
    // The simulation names the player's footing by one ID, whether ground or a block.
    if (surfaces.has(id))
      error(path + '.id', 'duplicate-id', `Choose a unique ID. "${id}" is already used in surfaces.`)
    if (!limits) error(path + '.region', 'unknown-region', `Create or correct region "${region}".`)
    if (bounds.left >= bounds.right || bounds.top >= bounds.bottom)
      error(path + '.bounds', 'invalid-bounds', 'Set left < right and top < bottom.')
    else if (
      limits &&
      (bounds.left < limits.left ||
        bounds.right > limits.right ||
        bounds.top < limits.top ||
        bounds.bottom > limits.bottom)
    )
      error(path + '.bounds', 'out-of-bounds', `Keep this volume inside region "${region}".`)
  }
  for (const [i, { surface, x }] of world.entities.entries()) {
    const path = `$.entities[${i}]`
    const points = surfaces.get(surface)?.points
    if (!points) error(path + '.surface', 'unknown-surface', `Create or correct surface "${surface}".`)
    else if (x < points[0][0] || x > points.at(-1)![0])
      error(
        path + '.x',
        'off-surface',
        `Place x between ${points[0][0]} and ${points.at(-1)![0]} on "${surface}".`,
      )
  }

  for (const [i, { from, to }] of world.links.entries()) {
    if (!entities.has(from))
      error(`$.links[${i}].from`, 'unknown-entity', `Create or correct source entity "${from}".`)
    if (!entities.has(to))
      error(`$.links[${i}].to`, 'unknown-entity', `Create or correct destination entity "${to}".`)
  }
  const rises = risesOf(world, entities, surfaces)
  checkRises(rises, error)
  if (diagnostics.length) return
  const exits = linkIndex(world)
  analyze(world, entities, exits, rises, diagnostics)
  return { world, regions, surfaces, exits }
}

export function validateWorld(input: unknown): Diagnostic[] {
  const diagnostics: Diagnostic[] = []
  inspect(input, diagnostics)
  return diagnostics
}

export function compileWorld(input: unknown): CompiledWorld {
  const diagnostics: Diagnostic[] = []
  const checked = inspect(input, diagnostics, true)
  if (!checked) throw new WorldValidationError(diagnostics)
  const { world, regions, surfaces, exits } = checked
  return assemble(world, regions, surfaces, exits)
}
