import { climbs, storey, walked, type Flight } from './flights.ts'
import { heightAt } from './spatial.ts'
import type { Entity, Link, Region, Surface, World } from './types.ts'

type Tell = (path: string, code: string, message: string) => void

/** Stairs may rise this many times as far as they run. Steeper than that is a ladder. */
const steepest = 1.5
/** How far a ladder may lean, and a rope or lift may be out of line. */
const lean = 16

/** Check the shell of an interior with these floors. */
export function checkRoom(
  { id, kind, room }: Region,
  floors: readonly Surface[],
  path: string,
  error: Tell,
) {
  if (!room) return
  if (kind !== 'interior')
    error(
      path,
      'room-kind',
      `"${id}" is outdoors, where there are no walls to draw. Remove its room, or make the region an interior.`,
    )
  const { chimney, roof } = room
  if (chimney === undefined) return
  // The walls follow the floors, so a chimney past the end of them would stand on air.
  const left = Math.min(...floors.map(({ points }) => points[0][0]))
  const right = Math.max(...floors.map(({ points }) => points.at(-1)![0]))
  if (floors.length && (chimney <= left || chimney >= right))
    error(
      path + '.chimney',
      'room-chimney',
      `Place the chimney between x ${left} and ${right}, over the floors of "${id}".`,
    )
  else if (roof === 'none')
    error(
      path + '.chimney',
      'room-chimney',
      'A room with no roof has nothing for a chimney to stand on.',
    )
}

interface End {
  entity: Entity
  surface: Surface
  y: number
}

/** A link that is climbed in place, with its ends sorted by height. */
export interface Rise {
  link: Link
  index: number
  via: Flight['via']
  lower: End
  upper: End
}

/** Every link of a valid world that is climbed in place. */
export function risesOf(
  { links }: World,
  entities: ReadonlyMap<string, Entity>,
  surfaces: ReadonlyMap<string, Surface>,
) {
  const rises: Rise[] = []
  for (const [index, link] of links.entries()) {
    const ends = [link.from, link.to].map((id) => {
      const entity = entities.get(id)
      const surface = surfaces.get(entity?.surface ?? '')
      return entity && surface && { entity, surface, y: heightAt(surface, entity.x) }
    })
    const [from, to] = ends
    if (!from || !to || !climbs(link.via, from.surface, to.surface)) continue
    const [lower, upper] = to.y < from.y ? [from, to] : [to, from]
    rises.push({ link, index, via: link.via as Flight['via'], lower, upper })
  }
  return rises
}

/** Check that each climb joins two floors at a slope a person could manage. */
export function checkRises(rises: Rise[], error: Tell) {
  for (const { index, via, lower, upper } of rises) {
    const path = `$.links[${index}]`
    const rise = lower.y - upper.y
    const run = Math.abs(upper.entity.x - lower.entity.x)
    const [foot, head] = [lower.entity.id, upper.entity.id]
    if (rise < storey)
      error(
        path + '.via',
        'climb-floor',
        `"${foot}" and "${head}" are at one height, so there is no upper floor for the ${via} to reach. Put one end on a surface above the other, or remove via.`,
      )
    else if (walked(via) && run * steepest < rise)
      error(
        path + '.via',
        'climb-steep',
        `The ${via} rise ${Math.round(rise)} px over ${Math.round(run)}. Move "${head}" or "${foot}" until they are at least ${Math.ceil(rise / steepest)} px apart along x.`,
      )
    else if (!walked(via) && run > lean)
      error(
        path + '.via',
        'climb-lean',
        `The ${via} goes straight up, but its ends are ${Math.round(run)} px apart along x. Bring "${head}" within ${lean} px of x ${lower.entity.x}, or use stairs.`,
      )
  }
}

/** Hints at climbs that work badly: blocked by a wall, or hidden behind a nearer one. */
export function checkFlights({ volumes = [] }: World, rises: Rise[], warn: Tell) {
  for (const [i, { index, via, lower, upper }] of rises.entries()) {
    const path = `$.links[${index}].via`
    const { x } = lower.entity
    const slope = (upper.entity.x - x) / (upper.y - lower.y)
    const wall = volumes.find(({ kind, region, bounds }) => {
      if (kind !== 'solid' || region !== lower.surface.region) return false
      const top = Math.max(bounds.top, upper.y)
      const bottom = Math.min(bounds.bottom, lower.y)
      if (top >= bottom) return false
      const [a, b] = [x + (top - lower.y) * slope, x + (bottom - lower.y) * slope]
      return Math.max(a, b) > bounds.left && Math.min(a, b) < bounds.right
    })
    if (wall)
      warn(path, 'climb-blocked', `The ${via} pass through the block "${wall.id}". Move one of them.`)
    for (const other of rises.slice(0, i))
      for (const end of ['lower', 'upper'] as const) {
        const [a, b] = [rises[i][end].entity, other[end].entity]
        if (a.surface !== b.surface || a.x !== b.x) continue
        warn(
          path,
          'climb-hidden',
          `"${rises[i].link.id}" and "${other.link.id}" both go ${end === 'lower' ? 'up' : 'down'} from x ${a.x} on "${a.surface}", so only one of them can be climbed. Move them apart.`,
        )
      }
  }
}
