import { depthOf } from '../world/traits.ts'
import { defaultRadius, heightAt } from '../world/spatial.ts'
import type { Bounds, CompiledWorld, PlacedEntity } from '../world/types.ts'
import { mix } from './environment.ts'
import { HZ } from './types.ts'

function patrol(map: CompiledWorld, entity: PlacedEntity, roam: number) {
  const surface = map.surfaces.get(entity.surface)!
  const left = Math.max(surface.points[0][0], entity.x - roam)
  const right = Math.min(surface.points.at(-1)![0], entity.x + roam)
  let phase = map.world.seed
  for (const char of entity.id) phase = mix(phase, char.codePointAt(0)!)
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
    return { ...shown, dir, x, y: heightAt(surface, x) }
  }
  return { sample, vertical }
}

/** Ticks each roaming actor has stood still to talk. Its patrol resumes from where it stopped. */
export interface ActorSave {
  paused: Record<string, number>
  /** The actor whose conversation is open. */
  speaker?: string
}

function valid(condition: unknown, field: string): asserts condition {
  if (!condition) throw Error('Invalid simulation save: actors.' + field)
}

/** Read the optional `actors` part of a save. An older save has no pauses and no speaker. */
export function readActors(map: CompiledWorld, data: unknown, tick: number) {
  const pauses = new Map<string, number>()
  if (data === undefined) return { pauses, speaker: null }
  valid(data && typeof data === 'object', 'document')
  const { paused, speaker = null } = data as ActorSave
  valid(paused && typeof paused === 'object' && !Array.isArray(paused), 'paused')
  valid(speaker === null || typeof speaker === 'string', 'speaker')
  for (const [id, ticks] of Object.entries(paused)) {
    valid(Number.isSafeInteger(ticks) && ticks > 0 && ticks <= tick, 'paused')
    // A map revision can retire an actor. Its pause no longer matters.
    if (map.entities.has(id)) pauses.set(id, ticks)
  }
  return { pauses, speaker: speaker !== null && map.entities.has(speaker) ? speaker : null }
}

export function population(
  map: CompiledWorld,
  pauses: ReadonlyMap<string, number>,
  look: (entity: PlacedEntity) => PlacedEntity | null,
) {
  const movers = new Map<string, (tick: number, shown: PlacedEntity) => PlacedEntity>()
  const scenery = new Map<string, PlacedEntity[]>()
  const reach = new Map<string, { x: number; y: number }>()
  for (const entity of map.entities.values()) {
    if (depthOf(entity) < 1) {
      if (!scenery.has(entity.region)) scenery.set(entity.region, [])
      scenery.get(entity.region)!.push(entity)
      continue
    }
    if (entity.kind !== 'npc' && entity.kind !== 'wildlife') continue
    const roam = entity.data?.roam
    if (typeof roam !== 'number' || !(roam > 0)) continue
    const distance = Math.min(128, roam)
    const { sample, vertical } = patrol(map, entity, distance)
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

  function nearby(region: string, left: number, right: number, tick: number, view?: Bounds) {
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
      if (depthOf(entity) < 1) continue
      const shown = look(entity)
      if (!shown) continue
      const actor = movers.get(entity.id)?.(tick - (pauses.get(entity.id) ?? 0), shown) ?? shown
      const radius = actor.radius ?? defaultRadius
      if (actor.x + radius < left || actor.x - radius > right) continue
      if (view && (actor.y + radius < view.top || actor.y - radius > view.bottom)) continue
      entities[count++] = actor
    }
    entities.length = count
    return entities
  }
  return { nearby, distant, roams: (id: string) => movers.has(id) }
}
