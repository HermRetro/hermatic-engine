// Which animals live where, and when a visitor can see them.
import { ecologyOf, seasons } from '../../lib/ecology/index.js'
import { createSimulation, HZ } from '../../lib/simulation/index.js'
import { speciesOf } from '../../lib/world/species.js'
import { lifeIn } from './whereabouts.mjs'

// Looks at each hour, so that a nap on the hour does not hide a waking animal.
const looks = [0.1, 0.35, 0.6, 0.85]

// What an animal does because the player of the survey stands there.
const provoked = new Set(['alert', 'greet'])

// Neighboring hours as ranges, with a day that never ends as one.
function rangesOf(hours) {
  const ranges = []
  for (const hour of [...hours].sort((a, b) => a - b))
    if (ranges.at(-1)?.[1] === hour) ranges.at(-1)[1]++
    else ranges.push([hour, hour + 1])
  if (ranges.length > 1 && ranges[0][0] === 0 && ranges.at(-1)[1] === 24)
    ranges.unshift([ranges.pop()[0], ranges.shift()[1]])
  return ranges
}

const surveys = new WeakMap()

// Regions with a habitat and those a door leads to from there, where a cat goes out.
function rangeOf(map, habitats) {
  const regionOf = (id) => map.entities.get(id).region
  const homes = new Set(habitats.map(({ id }) => regionOf(id)))
  const steps = map.world.links
    .map(({ from, to }) => [regionOf(from), regionOf(to)])
    .filter((ends) => ends.some((region) => homes.has(region)))
  return new Set([...homes, ...steps.flat()])
}

/**
 * Every animal of a world by season: the habitat it keeps to, the regions and
 * hours it can be seen in, those it is up and what it does then. Looks at three
 * days of each season, so that one wet day does not hide an animal.
 */
export function wildlife(map, options) {
  const { fauna = [], habitats = [], seasonDays = 7 } = ecologyOf(map.world, options.ecology) ?? {}
  if (!fauna.length) return []
  const known = surveys.get(map)
  if (known && known.ecology === options.ecology) return known.animals
  const sim = createSimulation(map, { ...options, story: undefined, onEvent: undefined })
  const start = sim.save()
  const day = Math.round((options.daySeconds ?? 240) * HZ)
  const regions = rangeOf(map, habitats)
  const found = new Map(
    fauna.map(({ id }) => [
      id,
      seasons.map(() => ({ regions: new Set(), seen: new Set(), up: new Set(), doing: new Set() })),
    ]),
  )
  const days = new Set([0, Math.floor(seasonDays / 2), seasonDays - 1])
  for (const i of seasons.keys())
    for (const date of days)
      for (let hour = 0; hour < 24; hour++)
        for (const part of looks) {
          sim.load({ ...start, clock: Math.round((i * seasonDays + date + (hour + part) / 24) * day) })
          for (const region of regions)
            for (const { id, activity } of lifeIn(sim, region).fauna) {
              const here = found.get(id)[i]
              here.regions.add(region)
              here.seen.add(hour)
              if (activity === 'rest') continue
              here.up.add(hour)
              if (!provoked.has(activity)) here.doing.add(activity)
            }
        }
  const animals = fauna.map(({ id, species, home, migration = {} }) => {
    const { body, temperament, call } = speciesOf(map.world, species)
    // A cat keeps to its house all year.
    const { region } = map.entities.get(home)
    const housed = body === 'cat' && map.regions.get(region).kind === 'interior'
    const year = found.get(id).map(({ regions, seen, up, doing }, i) => ({
      season: seasons[i],
      habitat: (!housed && migration[seasons[i]]) || home,
      regions: [...regions],
      seen: rangesOf(seen),
      up: rangesOf(up),
      doing: [...doing].sort(),
    }))
    return { id, species, body, temperament, call, home, year }
  })
  surveys.set(map, { ecology: options.ecology, animals })
  return animals
}

/** The animals that can be met in some habitats, with only the seasons they spend there. */
export function residentsOf(map, options, habitats) {
  return wildlife(map, options)
    .map((animal) => ({ ...animal, year: animal.year.filter(({ habitat }) => habitats.has(habitat)) }))
    .filter(({ year }) => year.length)
}

/** The habitats of a region, or of the part of it within some bounds. */
export function habitatsIn(map, options, region, bounds) {
  const ids = new Set()
  for (const { id } of ecologyOf(map.world, options.ecology)?.habitats ?? []) {
    const e = map.entities.get(id)
    const reach = e.radius ?? 0
    if (
      e.region === region &&
      (!bounds ||
        (e.x + reach >= bounds.left &&
          e.x - reach <= bounds.right &&
          e.y >= bounds.top &&
          e.y <= bounds.bottom))
    )
      ids.add(id)
  }
  return ids
}
