import { defaultRadius, heightAt } from '../../../lib/world/index.js'

// Buildings that should stand on something wider than a lone plank.
const buildings = new Set(['door', 'house', 'tower', 'beacon'])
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
  const back = map.connections(to.id)[0]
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

const endsOf = ({ points }) => [points[0], points.at(-1)]

// A deck is held up by the side of its region, by ground or a block it meets,
// or by another deck that is. Follow joined decks until something bears the weight.
function grounded(map, deck) {
  const { id, bounds } = map.regions.get(deck.region)
  const surfaces = [...map.surfaces.values()].filter((s) => s.region === id)
  const touches = (surface, [x, y]) => {
    const [from, to] = endsOf(surface)
    return x >= from[0] && x <= to[0] && Math.abs(heightAt(surface, x) - y) <= 1
  }
  const queue = [deck]
  const seen = new Set(queue)
  for (const current of queue) {
    const ends = endsOf(current)
    const [[left], [right]] = ends
    if (left <= bounds.left || right >= bounds.right) return true
    for (const { kind, bounds: block } of map.volumesIn(id, { ...bounds, left, right }))
      if (kind === 'solid' && bears(current, block)) return true
    for (const other of surfaces) {
      if (seen.has(other)) continue
      const joined =
        ends.some((point) => touches(other, point)) ||
        endsOf(other).some((point) => touches(current, point))
      if (!joined) continue
      if (!other.style || other.style === 'ground') return true
      seen.add(other)
      queue.push(other)
    }
  }
  return false
}

// A block bears a deck that lies on its top or runs into its side.
function bears(deck, block) {
  const [[left], [right]] = endsOf(deck)
  const x = Math.max(left, block.left)
  if (x > Math.min(right, block.right)) return false
  const y = heightAt(deck, x)
  return y >= block.top - 1 && y <= block.bottom
}

function checkFooting(map, linked, report) {
  for (const e of linked) {
    const surface = map.surfaces.get(e.surface)
    if (!buildings.has(e.kind) || surface.style !== 'deck' || grounded(map, surface)) continue
    report('floating-doorway', {
      id: e.id,
      surface: surface.id,
      message: `${where(e)} is a linked ${e.kind} on the deck "${surface.id}", which nothing holds up. Stand it on ground, or join the deck to land or rest it on a solid block.`,
    })
  }
}

function checkCrowding(map, linked, report) {
  const byRegion = new Map()
  for (const e of linked) {
    if (!map.connections(e.id).length) continue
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
        if (apart || Math.abs(a.y - b.y) > 48) continue
        const to = (e) => map.connections(e.id)[0]
        report('crowded-doorways', {
          id: a.id,
          other: b.id,
          message: `"${a.id}" (to "${to(a)}") and "${b.id}" (to "${to(b)}") stand ${Math.round(b.x - a.x)} px apart in "${a.region}", so their prompts compete. Leave at least ${room} px between them.`,
        })
      }
    }
  }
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
  checkFooting(map, linked, report)
  checkCrowding(map, linked, report)
}
