import { ecologyOf, seasons } from '../../../lib/ecology/index.js'
import { inviting, percher } from '../../../lib/ecology/perches.js'
import { defaultRadius } from '../../../lib/world/index.js'
import { natures, speciesOf } from '../../../lib/world/species.js'
import { depthOf, statesOf } from '../../../lib/world/traits.js'

// Something to slip behind or into.
const cover = new Set([
  ...['tree', 'rock', 'ruin', 'entrance', 'house', 'tavern', 'windmill', 'tent', 'boat', 'well'],
  ...['stall', 'cactus', 'bridge'],
])
// These hide a hare, and nothing larger.
const undergrowth = new Set(['flower', 'mushroom', 'fence', 'barrel', 'plant'])
// How far past the edge of a habitat its cover may stand.
const near = 40
// How far a bird goes to a perch it is given, and how far it looks for one of its own.
const flight = 480
const flightRange = 220
// What makes a good perch, to suggest one.
const treetops = ['tree', 'house', 'tower', 'ruin']

const quoted = (names) => names.map((name) => `"${name}"`).join(', ')
const px = (n) => Math.round(n) + ' pixels'
const nearestTo = (x) => (a, b) => Math.abs(a.x - x) - Math.abs(b.x - x)

// Each habitat with the open ground it covers and the animals that ever live there.
function sitesOf(map, { habitats = [], fauna = [] }) {
  const animals = fauna.map((animal) => ({ ...animal, kin: speciesOf(map.world, animal.species) }))
  return habitats.flatMap(({ id, flora = [] }) => {
    const anchor = map.entities.get(id)
    if (!anchor) return []
    const { points } = map.surfaces.get(anchor.surface)
    const radius = anchor.radius ?? defaultRadius
    const left = Math.max(points[0][0], anchor.x - radius)
    const right = Math.min(points.at(-1)[0], anchor.x + radius)
    const residents = animals.filter(
      ({ home, migration = {} }) => home === id || Object.values(migration).includes(id),
    )
    return [{ anchor, flora, left, right, residents }]
  })
}

function checkCover(scenery, sites, report) {
  for (const { anchor, flora, left, right, residents } of sites) {
    // A cat has its house, a frog its pond and a bird the air.
    const exposed = residents.filter(
      ({ kin, burrow }) => !burrow && !natures[kin.body].flies && !['cat', 'frog'].includes(kin.body),
    )
    if (!exposed.length) continue
    const small = exposed.every(({ kin }) => kin.body === 'hare')
    if (small && flora.length) continue
    const hides = scenery
      .filter(({ surface }) => surface === anchor.surface)
      .filter(({ kind }) => cover.has(kind) || (small && undergrowth.has(kind)))
      .sort(nearestTo(anchor.x))
    if (hides.some(({ x }) => x >= left - near && x <= right + near)) continue
    const animals = exposed.map(({ id }) => id)
    const remedy = hides.length
      ? `Move "${anchor.id}" beside "${hides[0].id}" at x ${Math.round(hides[0].x)}, or place a tree or a rock near x ${Math.round(anchor.x)}.`
      : `Place a tree or a rock on "${anchor.surface}" near x ${Math.round(anchor.x)}.`
    report('habitat-without-cover', {
      id: anchor.id,
      region: anchor.region,
      animals,
      message: `Habitat "${anchor.id}" in "${anchor.region}" is open ground, so ${quoted(animals)} can come and go only in plain sight. ${remedy}`,
    })
  }
}

function checkPerches(map, scenery, sites, { fauna = [] }, report) {
  let stands
  const holds = (e) => (stands ??= percher(map)).tops(e).length > 0
  const within = ({ anchor }, e, range) =>
    e.region === anchor.region && Math.abs(e.x - anchor.x) <= range
  for (const { id, species, perches } of fauna) {
    const { body } = speciesOf(map.world, species)
    // A bird that moves with the seasons has perches at each of its homes.
    const homes = sites.filter(({ residents }) => residents.some((resident) => resident.id === id))
    if (!natures[body].flies || !homes.length) continue
    const [{ anchor }] = homes
    const reached = (e) => homes.some((home) => within(home, e, flight))
    const instead = () =>
      scenery
        .filter((e) => treetops.includes(e.kind) && !perches?.includes(e.id) && reached(e) && holds(e))
        .sort(nearestTo(anchor.x))[0]
    const tell = (why, extra) => {
      const other = instead()
      const remedy = other
        ? `Name "${other.id}" as a perch, or move the habitat.`
        : `Place ${body === 'gull' ? 'a mooring post or a house' : 'a tree'} within ${px(flight)} of the habitat and name it as a perch.`
      report('perch-out-of-reach', { id, region: anchor.region, ...extra, message: `${why}. ${remedy}` })
    }
    if (!perches) {
      // A gull is at home on the water and the ground.
      const bare = homes.find(
        (home) => !scenery.some((e) => within(home, e, flightRange) && inviting(e) && holds(e)),
      )
      if (body !== 'gull' && bare)
        tell(
          `"${id}" finds nothing to land on within ${px(flightRange)} of habitat "${bare.anchor.id}" in "${bare.anchor.region}"`,
        )
      continue
    }
    // Validation tells when nothing can stand on a perch.
    const failing = perches.map((perch) => map.entities.get(perch)).find((e) => e && !reached(e))
    if (!failing) continue
    const why =
      failing.region !== anchor.region
        ? `stands in "${failing.region}", and "${id}" lives in "${anchor.region}"`
        : `is ${px(Math.abs(failing.x - anchor.x))} from habitat "${anchor.id}" in "${anchor.region}", too far for "${id}"`
    tell(`Perch "${failing.id}" ${why}`, { perch: failing.id })
  }
}

function checkCrowds(sites, report) {
  for (const { anchor, left, right, residents } of sites) {
    const walkers = residents.filter(({ kin }) => !natures[kin.body].flies)
    const [most] = seasons
      .map((season) => walkers.filter((r) => (r.migration?.[season] ?? r.home) === anchor.id))
      .sort((a, b) => b.length - a.length)
    const room = right - left
    const need = most.reduce((sum, { kin }) => sum + natures[kin.body].room * kin.size, 0)
    if (most.length < 2 || need <= room) continue
    const animals = most.map(({ id }) => id)
    report('crowded-habitat', {
      id: anchor.id,
      region: anchor.region,
      animals,
      message: `${quoted(animals)} share ${px(room)} of ground at habitat "${anchor.id}" in "${anchor.region}", so they stand inside each other. Set its radius to ${Math.ceil(need / 2)} where the ground is that wide, or give "${animals.at(-1)}" another home.`,
    })
  }
}

function checkSilence(map, scenery, sites, report) {
  const alive = new Set(
    sites.filter(({ residents }) => residents.length).map(({ anchor }) => anchor.region),
  )
  for (const { id, name, kind, bounds } of map.regions.values()) {
    const here = scenery.filter((e) => e.region === id)
    if (kind !== 'outdoor' || alive.has(id) || here.some((e) => e.kind === 'wildlife')) continue
    const tree = here.find((e) => e.kind === 'tree')
    const water = map.volumesIn(id, bounds).some((volume) => volume.kind === 'water')
    const guest = tree
      ? `a songbird or an owl with its home beside "${tree.id}" at x ${Math.round(tree.x)}`
      : water
        ? 'a gull or a frog with its home beside the water'
        : 'a hare with its home beside a rock or a tree'
    report('silent-region', {
      id,
      message: `Nothing lives in "${name}" at any hour. Place a habitat there and add ${guest} to the ecology of the world.`,
    })
  }
}

/** Hints about habitats that suit nobody, and about places with no life in them. */
export function checkWildlife(map, hooked, report) {
  const ecology = ecologyOf(map.world, hooked) ?? {}
  // Whatever stands where the player walks and is there without conditions.
  const scenery = [...map.entities.values()].filter(
    (e) =>
      depthOf(e) === 1 && !statesOf(e)?.some(({ when, set }) => set.hidden && !Object.keys(when).length),
  )
  const sites = sitesOf(map, ecology)
  checkCover(scenery, sites, report)
  checkPerches(map, scenery, sites, ecology, report)
  checkCrowds(sites, report)
  checkSilence(map, scenery, sites, report)
}
