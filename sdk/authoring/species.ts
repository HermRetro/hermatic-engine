import { percher } from '../ecology/perches.ts'
import type { EcologyOptions } from '../ecology/types.ts'
import { buildWorld } from '../world/build.ts'
import { report } from '../world/diagnostics.ts'
import { defaultRadius } from '../world/spatial.ts'
import { bodies, knownSpecies, natures, speciesOf } from '../world/species.ts'
import { depthOf } from '../world/traits.ts'
import type { Diagnostic, World } from '../world/types.ts'

const either = (names: Iterable<string>) => [...names].join(', ')

/** Check the species of a world and the names its wildlife goes by. */
export function validateSpecies(world: World): Diagnostic[] {
  const found: Diagnostic[] = []
  const names = either([...bodies, ...Object.keys(world.species ?? {})])
  for (const [name, { hours, call }] of Object.entries(world.species ?? {})) {
    if (call !== undefined && call !== 'none' && !Object.hasOwn(natures, call))
      report(found, {
        path: `$.species.${name}.call`,
        code: 'unknown-call',
        message: `No animal sounds like "${call}", so a ${name} is silent. Use one of ${either(bodies)}, or none on purpose.`,
        severity: 'warning',
      })
    if (hours && (hours[0] === hours[1] || hours[0] > 23))
      report(found, {
        path: `$.species.${name}.hours`,
        code: 'species-hours',
        message: 'Use distinct integer hours [start, end], e.g. [18, 6].',
        severity: 'error',
      })
  }
  for (const [i, { id, kind, data }] of world.entities.entries()) {
    const species = data?.species
    if (kind !== 'wildlife' || species === undefined) continue
    if (typeof species !== 'string' || !knownSpecies(world, species))
      report(found, {
        path: `$.entities[${i}].data.species`,
        code: 'unknown-species',
        message: `"${id}" is a "${species}", which nothing describes, so it is a hare. Use one of ${names}, or add it under species.`,
        severity: 'warning',
      })
  }
  return found
}

/**
 * Check that everything an ecology names is there. Pass the options a game gives in code to check
 * those, with the path they are reported under.
 */
export function validateEcology(
  world: World,
  { habitats = [], fauna = [] }: EcologyOptions = world.ecology ?? {},
  root = '$.ecology',
): Diagnostic[] {
  const found: Diagnostic[] = []
  const add = (severity: Diagnostic['severity']) => (path: string, code: string, message: string) =>
    report(found, { path: root + path, code, message, severity })
  const [fail, warn] = [add('error'), add('warning')]
  const entities = new Map(world.entities.map((entity) => [entity.id, entity]))
  const surfaces = new Map(world.surfaces.map((surface) => [surface.id, surface]))
  const regionOf = (id: string) =>
    world.regions.find((region) => region.id === surfaces.get(entities.get(id)!.surface)?.region)
  const homes = new Set(habitats.map(({ id }) => id))
  const names = new Set<string>()
  const unique = (id: string, path: string) => {
    if (names.has(id))
      fail(path + '.id', 'duplicate-id', `Another habitat, plant or animal is called "${id}".`)
    names.add(id)
  }
  // An entity by the same name would answer for it in every tool.
  const apart = (id: string, path: string) => {
    if (entities.has(id))
      warn(
        path + '.id',
        'shared-id',
        `"${id}" is an entity too, so nothing can ask after one of the two. Give it a name of its own.`,
      )
  }

  for (const [i, { id, flora = [] }] of habitats.entries()) {
    const path = `.habitats[${i}]`
    unique(id, path)
    const anchor = entities.get(id)
    if (!anchor) fail(path + '.id', 'unknown-habitat', `Create the entity "${id}" to lie around.`)
    else if (depthOf(anchor) < 1)
      fail(path + '.id', 'distant-habitat', `"${id}" is in the distance. Put the habitat on the path.`)
    const radius = anchor?.radius ?? defaultRadius
    const points = anchor && surfaces.get(anchor.surface)?.points
    const left = Math.max((anchor?.x ?? 0) - radius, points?.[0][0] ?? -Infinity)
    const right = Math.min((anchor?.x ?? 0) + radius, points?.at(-1)![0] ?? Infinity)
    for (const [j, plant] of flora.entries()) {
      const at = `${path}.flora[${j}]`
      unique(plant.id, at)
      apart(plant.id, at)
      if (anchor && plant.x !== undefined && (plant.x < left || plant.x > right))
        fail(
          at + '.x',
          'plant-outside',
          `Plant "${plant.id}" between ${left} and ${right} on "${anchor.surface}", or give "${id}" a larger radius where the ground goes on.`,
        )
    }
  }

  const still = fauna.some(({ perches }) => perches) && percher(buildWorld(world))
  for (const [i, { id, species, home, migration = {}, perches = [], burrow }] of fauna.entries()) {
    const path = `.fauna[${i}]`
    unique(id, path)
    apart(id, path)
    if (!knownSpecies(world, species))
      warn(
        path + '.species',
        'unknown-species',
        `Nothing describes a "${species}", so "${id}" is a hare. Use one of ${either([...bodies, ...Object.keys(world.species ?? {})])}, or add it under species.`,
      )
    const { body } = speciesOf(world, species)
    const { flies } = natures[body]
    for (const [at, place] of [
      ['home', home],
      ...Object.entries(migration).map(([season, to]) => ['migration.' + season, to]),
    ])
      if (!homes.has(place))
        fail(`${path}.${at}`, 'unknown-home', `List "${place}" under habitats, or correct the name.`)
    const anchor = entities.get(home)
    const housed = body === 'cat' && !!anchor && regionOf(home)?.kind === 'interior'
    if (body === 'cat' && anchor && !housed)
      warn(
        path + '.home',
        'cat-outdoors',
        `"${home}" is outdoors, so "${id}" lives in the open like a fox. Give it a habitat inside a house, such as one around its hearth.`,
      )
    if (housed && Object.values(migration).some((place) => place !== home))
      warn(
        path + '.migration',
        'ignored-migration',
        `"${id}" is a cat and stays at "${home}" all year. Leave out its migration.`,
      )
    if (perches.length && !flies)
      warn(path + '.perches', 'ignored-perches', `A ${body} does not fly, so "${id}" uses no perches.`)
    for (const [j, perch] of perches.entries()) {
      const post = entities.get(perch)
      if (!post)
        fail(
          `${path}.perches[${j}]`,
          'unknown-perch',
          `Create the entity "${perch}" or correct the name.`,
        )
      else if (still && !still.tops(still.map.entities.get(perch)!).length)
        warn(
          `${path}.perches[${j}]`,
          'unfit-perch',
          `Nothing can stand on "${perch}", a ${post.kind}. Name something with a top that keeps still, such as a house, a tree, a fence or a rock.`,
        )
    }
    if (burrow === undefined) continue
    const den = entities.get(burrow)
    if (!den)
      fail(path + '.burrow', 'unknown-burrow', `Create the entity "${burrow}" or correct the name.`)
    else if (housed)
      warn(path + '.burrow', 'ignored-burrow', `"${id}" is a cat and sleeps in the house.`)
    else if (!flies && anchor) {
      const radius = anchor.radius ?? defaultRadius
      if (den.surface !== anchor.surface || Math.abs(den.x - anchor.x) > radius)
        warn(
          path + '.burrow',
          'burrow-out-of-reach',
          `"${burrow}" lies outside "${home}", so "${id}" never gets there. Put it on "${anchor.surface}" within ${radius} px of "${home}".`,
        )
    }
  }
  return found
}
