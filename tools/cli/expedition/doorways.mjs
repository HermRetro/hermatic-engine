import { doorsFrom, flightsOf } from '../../../lib/world/flights.js'
import { defaultRadius } from '../../../lib/world/index.js'
import { Visibility } from '../../../lib/world/visibility.js'
import { stairsNear } from '../stairs.mjs'

// Two prompts closer than their radii plus this margin swap as the player shuffles.
const elbowRoom = 16

const radius = (e) => e.radius ?? defaultRadius
const where = (e) => `"${e.id}" in "${e.region}"`

// An end this close to the edge of its region leaves by that side.
const edge = 120

function side(map, e) {
  const { left, right } = map.regions.get(e.region).bounds
  const reach = Math.min((right - left) / 3, edge)
  return e.x < left + reach ? 'left' : e.x > right - reach ? 'right' : null
}

// Arriving through a door and using it again should lead back the way you came.
function checkReturn(map, id, from, to, report) {
  const back = doorsFrom(map, to.id)[0]
  if (back === undefined || back === from.id) return
  const target = map.entities.get(back)
  if (target.region === from.region && Math.abs(target.x - from.x) <= radius(from) + radius(target))
    return
  report('unreturning-link', {
    id,
    from: from.id,
    to: to.id,
    back,
    message: `${where(from)} leads to ${where(to)}, but "${to.id}" leads back to ${where(target)} instead of "${from.id}".`,
  })
}

// Walking right out of one outdoor region should arrive on the left of the next.
function checkSides(map, id, from, to, report) {
  if (from.region === to.region) return
  if (map.regions.get(from.region).kind !== 'outdoor' || map.regions.get(to.region).kind !== 'outdoor')
    return
  const leaving = side(map, from)
  if (!leaving || leaving !== side(map, to)) return
  report('same-side-link', {
    id,
    from: from.id,
    to: to.id,
    side: leaving,
    message: `${where(from)} and ${where(to)} both stand at the ${leaving} edge. A player who walks ${leaving} to leave arrives at the ${leaving} again. Move one end to the other side.`,
  })
}

function checkCrowding(map, linked, report) {
  const visibility = new Visibility(map.entities)
  const byRegion = new Map()
  for (const e of linked) {
    if (!doorsFrom(map, e.id).length) continue
    if (!byRegion.has(e.region)) byRegion.set(e.region, [])
    byRegion.get(e.region).push(e)
  }
  for (const doors of byRegion.values()) {
    doors.sort((a, b) => a.x - b.x)
    for (const [i, a] of doors.entries()) {
      for (const b of doors.slice(i + 1)) {
        const room = radius(a) + radius(b) + elbowRoom
        if (b.x - a.x >= room) break
        const apart =
          (a.when === 'day' && b.when === 'night') || (a.when === 'night' && b.when === 'day')
        if (apart || !visibility.together(a, b) || Math.abs(a.y - b.y) > 48) continue
        const to = (e) => doorsFrom(map, e.id)[0]
        report('crowded-doorways', {
          id: a.id,
          other: b.id,
          message: `"${a.id}" (to "${to(a)}") and "${b.id}" (to "${to(b)}") stand ${Math.round(b.x - a.x)} px apart in "${a.region}", so their prompts compete. Leave at least ${room} px between them.`,
        })
      }
    }
  }
}

const ladder = /\bladders?\b/i
// Places where people really do climb.
const climbed =
  /\b(tree\w*|ship\w*|boats?|masts?|hatch|silos?|barns?|haylofts?|mines?|(mine)?shafts?|wells?)\d*\b/i

// IDs such as "loft-ladder" and "ladder_2" name one too.
const words = (...names) =>
  names
    .filter(Boolean)
    .join(' ')
    .replace(/[-_]|(?<=[a-z])(?=[A-Z])/g, ' ')

// Rooms with no floor for a proper flight.
const rough = ['ship', 'tree', 'cave']

function checkLadders(map, report) {
  const flights = flightsOf(map)
  const climbs = map.world.links.filter(({ id, from, to, via }) => {
    const ends = [map.entities.get(from), map.entities.get(to)]
    const named = words(id, ...ends.flatMap((e) => [e.id, e.kind, e.label]))
    const places = words(...ends.flatMap((e) => [e.region, map.regions.get(e.region).name, e.surface]))
    const rungs = via ? via === 'ladder' : ladder.test(named)
    return rungs && !climbed.test(named + ' ' + places)
  })
  for (const { id } of climbs) {
    const flight = flights.get(id)
    if (!flight || rough.includes(map.regions.get(flight.lower.region).room?.material)) continue
    const { upper, lower } = flight
    const floors = [lower, upper].map(({ surface }) => map.surfaces.get(surface))
    const place = stairsNear(map, floors, lower.x, flight)
    if (!place) continue
    const moves = [
      [lower, place.foot],
      [upper, place.head],
    ].filter(([e, x]) => Math.round(e.x) !== Math.round(x))
    report('stairs-would-fit', {
      id,
      from: lower.id,
      to: upper.id,
      message: `"${id}" is a ladder where stairs fit. ${moves.map(([e, x], i) => `${i ? 'move' : 'Move'} ${where(e)} to x ${Math.round(x)}`).join(', ')} and set via to "stairs".`,
    })
  }
  if (climbs.length < 2 || climbs.length * 2 <= map.world.links.length) return
  const ids = climbs.map(({ id }) => id)
  report('ladder-first', {
    links: ids.slice(0, 8),
    message: `${climbs.length} of ${map.world.links.length} links are ladders: ${ids
      .slice(0, 8)
      .map((id) => `"${id}"`)
      .join(
        ', ',
      )}. Join most places with stairs, a door, steps or a slope, and keep ladders for a treehouse, a ship, a barn loft or a shaft.`,
  })
}

/** Heuristics for doorways that lead somewhere a player would not expect. */
export function checkDoorways(map, report) {
  const linked = new Set()
  for (const { id, from, to, bidirectional } of map.world.links) {
    const a = map.entities.get(from),
      b = map.entities.get(to)
    linked.add(a).add(b)
    checkSides(map, id, a, b, report)
    checkReturn(map, id, a, b, report)
    if (bidirectional) checkReturn(map, id, b, a, report)
  }
  checkCrowding(map, linked, report)
  checkLadders(map, report)
}
