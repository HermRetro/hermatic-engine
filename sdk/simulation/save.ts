import { heroSize, terminalSpeed } from '../../engine/physics/collision.js'
import { at } from './motion.ts'
import { flightsOf, pointOn } from '../world/flights.ts'
import { heightAt } from '../world/spatial.ts'
import type { Climbing, CompiledWorld } from '../world/types.ts'
import type { Movement, Player, SimulationSave } from './types.ts'

function digest(hash: number, data: unknown) {
  const text = JSON.stringify(data)
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619) >>> 0
  return hash
}

// Cache a revision for the immutable geometry, not for cosmetics or quests.
// The stamps only distinguish edited terrain or tuning from a damaged body snapshot.
const stamps = new WeakMap<CompiledWorld, number>()
export function terrainStamp(map: CompiledWorld) {
  const saved = stamps.get(map)
  if (saved !== undefined) return saved
  let hash = 2166136261
  for (const { id, bounds } of map.regions.values()) hash = digest(hash, [id, bounds])
  for (const { id, region, points } of map.surfaces.values()) hash = digest(hash, [id, region, points])
  for (const { id, region, kind, bounds } of map.volumes.values())
    hash = digest(hash, [id, region, kind, bounds])
  stamps.set(map, hash)
  return hash
}

export function tuningStamp({ speed, jumpSpeed, gravity, coyoteTime = 0, maxSlope }: Movement) {
  return digest(2166136261, [speed, jumpSpeed, gravity, coyoteTime, maxSlope ?? null])
}

function valid(condition: unknown, field: string): asserts condition {
  if (!condition) throw Error('Invalid simulation save: ' + field)
}

function counter(n: unknown): n is number {
  return typeof n === 'number' && Number.isSafeInteger(n) && n >= 0 && n < Number.MAX_SAFE_INTEGER
}

function strings(values: unknown): values is string[] {
  return (
    Array.isArray(values) &&
    values.every((s) => typeof s === 'string' && s.trim()) &&
    new Set(values).size === values.length
  )
}

function stands(map: CompiledWorld, region: string, x: number, y: number, ground: string) {
  const surface = map.surfaces.get(ground)
  if (surface)
    return (
      surface.region === region &&
      x >= surface.points[0][0] &&
      x <= surface.points.at(-1)![0] &&
      y === heightAt(surface, x)
    )
  const block = map.volumes.get(ground)
  return (
    block?.kind === 'solid' &&
    block.region === region &&
    x > block.bounds.left - heroSize.half &&
    x < block.bounds.right + heroSize.half &&
    y === block.bounds.top
  )
}

// A block added by a map revision can enclose a body that stood in the open.
function buried(map: CompiledWorld, region: string, x: number, y: number) {
  const { half, height } = heroSize
  const body = { left: x - half, right: x + half, top: y - height, bottom: y }
  return map
    .volumesIn(region, body)
    .some(
      ({ kind, bounds }) =>
        kind === 'solid' &&
        body.right > bounds.left &&
        body.left < bounds.right &&
        body.bottom > bounds.top &&
        body.top < bounds.bottom,
    )
}

/** Read a saved place on a climb, or null when the map no longer has that climb in the region. */
export function readClimb(map: CompiledWorld, region: string, data: Climbing): Climbing | null {
  const { link, at } = data
  valid(typeof link === 'string' && Number.isFinite(at) && at >= 0 && at <= 1, 'climb')
  return flightsOf(map).get(link)?.lower.region === region ? { link, at } : null
}

function readPlayer(map: CompiledWorld, movement: Movement, data: unknown): Player | null {
  valid(data && typeof data === 'object', 'player')
  const saved = data as Player
  const { region, vx, vy, dir, ground, landing, buffer, coyote = 0, lastFloor } = saved
  valid(saved.climb === undefined || saved.climb === null || typeof saved.climb === 'object', 'climb')
  valid(!saved.climb || ground === null, 'climb')
  // Off a climb that a map revision removed or moved, the player drops to the floor below.
  const climb = saved.climb ? readClimb(map, region, saved.climb) : null
  const { x, y } = climb ? pointOn(flightsOf(map).get(climb.link)!, climb) : saved
  const bounds = map.regions.get(region)?.bounds
  valid(typeof region === 'string' && (ground === null || typeof ground === 'string'), 'player location')
  valid([x, y, vx, vy, landing, buffer, lastFloor].every(Number.isFinite), 'player motion')
  valid(dir === 1 || dir === -1, 'player.dir')
  valid(landing >= 0 && landing <= 0.08 && buffer >= 0 && buffer <= 0.115, 'player timers')
  valid(Number.isFinite(coyote) && coyote >= 0 && vy <= terminalSpeed, 'player motion')
  // Retuned movement can leave an honest snapshot outside the current limits. A climb may rise
  // faster than a low jump.
  const lift = saved.climb ? movement.speed : movement.jumpSpeed
  if (Math.abs(vx) > movement.speed || vy < -lift || coyote > (movement.coyoteTime ?? 0)) return null
  if (!bounds || x < bounds.left || x > bounds.right || y > bounds.bottom) return null
  const maxRise = movement.jumpSpeed ** 2 / (2 * movement.gravity)
  if (y < bounds.top - maxRise) return null
  if (ground !== null) {
    valid(vy === 0 && coyote === 0, 'player.ground motion')
    if (!stands(map, region, x, y, ground)) return null
  }
  if (!climb && buried(map, region, x, y)) return null
  // The simulation works out the water again from the position.
  return { region, x, y, vx, vy, dir, ground, water: null, climb, landing, buffer, coyote, lastFloor }
}

// Project onto known fields before changing the live state. This also keeps
// unknown keys from a JSON file out of Object.assign on the physics body.
export function readSave(map: CompiledWorld, movement: Movement, data: unknown): SimulationSave {
  valid(data && typeof data === 'object', 'document')
  const { version, terrain, tuning, world, seed, tick, clock, player, flags, inventory } =
    data as SimulationSave
  const saved = (data as SimulationSave).checkpoint
  valid(version === 1, 'version')
  valid(world === map.world.id && seed === map.world.seed, 'world or seed')
  valid(counter(tick) && counter(clock), 'time')
  valid(typeof saved === 'string', 'checkpoint')
  valid(strings(flags) && strings(inventory), 'flags or inventory')
  for (const stamp of [terrain, tuning])
    valid(stamp === undefined || (counter(stamp) && stamp <= 0xffffffff), 'terrain or tuning')
  // A map revision can retire a checkpoint. Progress continues from the start.
  const checkpoint = map.entities.has(saved) ? saved : map.world.spawn
  const body = readPlayer(map, movement, player)
  const edited = terrain !== undefined && terrain !== terrainStamp(map)
  valid(body || edited || tuning !== tuningStamp(movement), 'player position or contact')
  return {
    version,
    world,
    seed,
    tick,
    clock,
    checkpoint,
    player: body ?? at(map.entities.get(checkpoint)!),
    flags,
    inventory,
    // The story and the ecology read their own parts.
    story: (data as SimulationSave).story,
    ecology: (data as SimulationSave).ecology,
  }
}
