import { depthOf } from '../world/traits.ts'
import { defaultRadius, heightAt } from '../world/spatial.ts'
import type { Bounds, CompiledWorld, PlacedEntity } from '../world/types.ts'
import { seedOf } from './environment.ts'
import { readClimb } from './save.ts'
import { footing } from './routes.ts'
import type { Routines, Stray } from './routines.ts'
import { HZ, type Player } from './types.ts'

/** The furthest anyone on a patrol goes from where they stand, each way. */
export const roamLimit = 128

// A patrol that starts on dry, open ground stays there.
function patrol(
  map: CompiledWorld,
  { clear, stretch }: ReturnType<typeof footing>,
  entity: PlacedEntity,
  roam: number,
) {
  const surface = map.surfaces.get(entity.surface)!
  const ends = [
    Math.max(surface.points[0][0], entity.x - roam),
    Math.min(surface.points.at(-1)![0], entity.x + roam),
  ] as const
  const open = clear(surface.id, entity.x, entity.x) && stretch(surface.id, entity.x, ...ends)
  const [left, right] = open || ends
  const phase = seedOf(map.world.seed, entity.id)
  const speed = entity.kind === 'wildlife' ? 44 : 17
  const travel = Math.max(1, Math.round(((right - left) / speed) * HZ))
  const half = travel + HZ / 2 + (phase % HZ)
  // Keep the view query narrow even when an actor crosses a steep incline.
  let vertical = Math.max(
    Math.abs(entity.y - heightAt(surface, left)),
    Math.abs(entity.y - heightAt(surface, right)),
  )
  let from = 0,
    to = surface.points.length
  while (from < to) {
    const mid = Math.floor((from + to) / 2)
    if (surface.points[mid][0] < left) from = mid + 1
    else to = mid
  }
  for (let i = from; i < surface.points.length; i++) {
    const [x, y] = surface.points[i]
    if (x > right) break
    if (x > left) vertical = Math.max(vertical, Math.abs(entity.y - y))
  }
  function sample(tick: number, shown: PlacedEntity): PlacedEntity {
    const t = (tick + phase) % (2 * half)
    const dir = t < half ? 1 : -1
    const distance = (right - left) * Math.min(1, (t % half) / travel)
    const x = dir === 1 ? left + distance : right - distance
    const walking = t % half < travel
    return { ...shown, dir, x, y: heightAt(surface, x), ...(walking && { walking }) }
  }
  return { sample, vertical }
}

/** Ticks each roaming actor has stood still to talk. Its patrol resumes from where it stopped. */
export interface ActorSave {
  paused: Record<string, number>
  /** The actor whose conversation is open. */
  speaker?: string
  /** People bound to a story who are away from their plan, and where they walk on from. */
  strays?: Record<string, Stray>
}

function valid(condition: unknown, field: string): asserts condition {
  if (!condition) throw Error('Invalid simulation save: actors.' + field)
}

const count = (n: unknown): n is number => Number.isSafeInteger(n) && (n as number) >= 0
const record = (value: unknown) => !!value && typeof value === 'object' && !Array.isArray(value)

function readStray(map: CompiledWorld, data: Stray, clock: number): Stray | null {
  valid(record(data), 'strays')
  const { surface, x, dir, toward, deeds } = data
  valid(typeof surface === 'string' && Number.isFinite(x) && (dir === 1 || dir === -1), 'strays')
  valid(count(data.clock) && data.clock <= clock && (toward === undefined || count(toward)), 'strays')
  valid(deeds === undefined || Array.isArray(deeds), 'strays.deeds')
  valid(data.climb === undefined || record(data.climb), 'strays.climb')
  const region = map.surfaces.get(surface)?.region ?? ''
  const climb = data.climb && readClimb(map, region, data.climb)
  // Someone whose stairs were edited away is back on their plan.
  if (climb === null) return null
  const done = deeds?.map(({ id, clock: at, set }) => {
    valid(
      typeof id === 'string' && Number.isSafeInteger(at) && at <= clock && record(set),
      'strays.deeds',
    )
    const { lit, hidden, variant } = set
    return {
      id,
      clock: at,
      set: {
        ...(typeof lit === 'boolean' && { lit }),
        ...(typeof hidden === 'boolean' && { hidden }),
        ...(typeof variant === 'string' && { variant }),
      },
    }
  })
  return {
    surface,
    x,
    dir,
    clock: data.clock,
    ...(climb && { climb }),
    ...(toward !== undefined && { toward }),
    ...(done && { deeds: done }),
  }
}

/** Read the optional `actors` part of a save. An older save has no pauses, no speaker and nobody astray. */
export function readActors(map: CompiledWorld, data: unknown, tick: number, clock: number) {
  const pauses = new Map<string, number>()
  const strays = new Map<string, Stray>()
  if (data === undefined) return { pauses, strays, speaker: null }
  valid(data && typeof data === 'object', 'document')
  const { paused, speaker = null, strays: away = {} } = data as ActorSave
  valid(paused && typeof paused === 'object' && !Array.isArray(paused), 'paused')
  valid(speaker === null || typeof speaker === 'string', 'speaker')
  for (const [id, ticks] of Object.entries(paused)) {
    valid(Number.isSafeInteger(ticks) && ticks > 0 && ticks <= tick, 'paused')
    // A map revision can retire an actor. Its pause no longer matters.
    if (map.entities.has(id)) pauses.set(id, ticks)
  }
  valid(record(away), 'strays')
  for (const [id, saved] of Object.entries(away)) {
    const stray = readStray(map, saved, clock)
    if (!stray) continue
    const points = map.surfaces.get(stray.surface)?.points
    // Someone whose ground was edited away is back on their plan.
    if (points && (stray.climb || (stray.x >= points[0][0] && stray.x <= points.at(-1)![0])))
      strays.set(id, stray)
  }
  return { pauses, strays, speaker: speaker !== null && map.entities.has(speaker) ? speaker : null }
}

export function population(
  map: CompiledWorld,
  pauses: ReadonlyMap<string, number>,
  look: (entity: PlacedEntity) => PlacedEntity | null,
  routines: Routines | null,
  player: Readonly<Player>,
) {
  const movers = new Map<string, (tick: number, shown: PlacedEntity) => PlacedEntity>()
  const scenery = new Map<string, PlacedEntity[]>()
  const reach = new Map<string, { x: number; y: number }>()
  const ground = footing(map)
  for (const entity of map.entities.values()) {
    if (depthOf(entity) < 1) {
      if (!scenery.has(entity.region)) scenery.set(entity.region, [])
      scenery.get(entity.region)!.push(entity)
      continue
    }
    if (routines?.has(entity.id)) continue
    if (entity.kind !== 'npc' && entity.kind !== 'wildlife') continue
    const roam = entity.data?.roam
    if (typeof roam !== 'number' || !(roam > 0)) continue
    const distance = Math.min(roamLimit, roam)
    const { sample, vertical } = patrol(map, ground, entity, distance)
    movers.set(entity.id, sample)
    const margin = reach.get(entity.region) ?? { x: 0, y: 0 }
    margin.x = Math.max(margin.x, distance)
    margin.y = Math.max(margin.y, vertical)
    reach.set(entity.region, margin)
  }

  // Scenery slides past more slowly than the path, so a view reaches further into the
  // distance. An entity right behind the middle of the view stands at its own x.
  function distant(region: string, { left, right }: Bounds) {
    const middle = (left + right) / 2
    const seen: PlacedEntity[] = []
    for (const entity of scenery.get(region) ?? []) {
      const offset = Math.abs(entity.x - middle) * depthOf(entity)
      const shown = offset - (entity.radius ?? defaultRadius) <= right - middle && look(entity)
      if (shown) seen.push(shown)
    }
    return seen
  }

  function within(
    { x, y, radius = defaultRadius }: Pick<PlacedEntity, 'x' | 'y' | 'radius'>,
    view: Bounds,
  ) {
    return (
      x + radius >= view.left &&
      x - radius <= view.right &&
      y + radius >= view.top &&
      y - radius <= view.bottom
    )
  }

  // People with a routine turn up in whichever region it has taken them to.
  function residents(region: string, bounds: Bounds, clock: number) {
    const seen: PlacedEntity[] = []
    for (const person of routines?.people.values() ?? []) {
      const now = routines!.show(person, clock, player, pauses)
      const shown = now?.region === region && look(person.entity)
      if (!shown) continue
      const actor = { ...shown, ...now }
      if (within(actor, bounds)) seen.push(actor)
    }
    return seen
  }

  // Nobody leaves anything behind while a state hides them.
  function stations(region: string, bounds: Bounds) {
    const near = (routines?.stations ?? []).filter(
      (station) => station.region === region && within(station, bounds),
    )
    return near.filter(({ id }) => look(map.entities.get(id)!))
  }

  function nearby(
    region: string,
    left: number,
    right: number,
    tick: number,
    clock: number,
    view?: Bounds,
  ) {
    const margin = reach.get(region)
    const horizontal = margin?.x ?? 0
    const vertical = margin?.y ?? 0
    const bounds = view ?? map.regions.get(region)!.bounds
    const entities = map.entitiesIn(region, {
      left: left - horizontal,
      right: right + horizontal,
      top: bounds.top - vertical,
      bottom: bounds.bottom + vertical,
    })
    let count = 0
    for (const entity of entities) {
      if (depthOf(entity) < 1 || routines?.has(entity.id)) continue
      const shown = look(entity)
      if (!shown) continue
      const actor = movers.get(entity.id)?.(tick - (pauses.get(entity.id) ?? 0), shown) ?? shown
      const radius = actor.radius ?? defaultRadius
      if (actor.x + radius < left || actor.x - radius > right) continue
      if (view && (actor.y + radius < view.top || actor.y - radius > view.bottom)) continue
      entities[count++] = actor
    }
    entities.length = count
    if (routines)
      entities.push(
        ...residents(region, view ?? { left, right, top: -Infinity, bottom: Infinity }, clock),
      )
    return entities
  }
  return { nearby, distant, residents, stations, roams: (id: string) => movers.has(id) }
}
