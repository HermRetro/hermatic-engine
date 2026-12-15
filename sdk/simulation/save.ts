import { terminalSpeed } from '../../engine/physics/collision.js'
import { at } from './motion.ts'
import { heightAt } from '../world/spatial.ts'
import type { CompiledWorld } from '../world/types.ts'
import type { Movement, Player, SimulationSave } from './types.ts'

// Cache a revision for the immutable geometry, not for cosmetics or quests.
// The stamp only distinguishes edited terrain from a damaged body snapshot.
const stamps = new WeakMap<CompiledWorld, number>()
export function terrainStamp(map: CompiledWorld) {
  const saved = stamps.get(map)
  if (saved !== undefined) return saved
  let hash = 2166136261
  function add(data: unknown) {
    const text = JSON.stringify(data)
    for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619) >>> 0
  }
  for (const { id, bounds } of map.regions.values()) add([id, bounds])
  for (const { id, region, points } of map.surfaces.values()) add([id, region, points])
  stamps.set(map, hash)
  return hash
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

function readPlayer(map: CompiledWorld, movement: Movement, data: unknown): Player | null {
  valid(data && typeof data === 'object', 'player')
  const { region, x, y, vx, vy, dir, ground, landing, buffer, coyote = 0, lastFloor } = data as Player
  const bounds = map.regions.get(region)?.bounds
  valid(typeof region === 'string' && (ground === null || typeof ground === 'string'), 'player location')
  valid([x, y, vx, vy, landing, buffer, lastFloor].every(Number.isFinite), 'player motion')
  valid(dir === 1 || dir === -1, 'player.dir')
  valid(
    Math.abs(vx) <= movement.speed && vy >= -movement.jumpSpeed && vy <= terminalSpeed,
    'player velocity',
  )
  valid(landing >= 0 && landing <= 0.08 && buffer >= 0 && buffer <= 0.115, 'player timers')
  valid(
    Number.isFinite(coyote) && coyote >= 0 && coyote <= (movement.coyoteTime ?? 0),
    'player grace period',
  )
  if (!bounds || x < bounds.left || x > bounds.right || y > bounds.bottom) return null
  const maxRise = movement.jumpSpeed ** 2 / (2 * movement.gravity)
  if (y < bounds.top - maxRise) return null
  if (ground !== null) {
    const surface = map.surfaces.get(ground)
    valid(vy === 0 && coyote === 0, 'player.ground motion')
    if (
      !surface ||
      surface.region !== region ||
      x < surface.points[0][0] ||
      x > surface.points.at(-1)![0] ||
      y !== heightAt(surface, x)
    )
      return null
  }
  return { region, x, y, vx, vy, dir, ground, landing, buffer, coyote, lastFloor }
}

// Project onto known fields before changing the live state. This also keeps
// unknown keys from a JSON file out of Object.assign on the physics body.
export function readSave(map: CompiledWorld, movement: Movement, data: unknown): SimulationSave {
  valid(data && typeof data === 'object', 'document')
  const { version, terrain, world, seed, tick, clock, checkpoint, player, flags, inventory } =
    data as SimulationSave
  valid(version === 1, 'version')
  valid(world === map.world.id && seed === map.world.seed, 'world or seed')
  valid(counter(tick) && counter(clock), 'time')
  valid(map.entities.has(checkpoint), 'checkpoint')
  valid(strings(flags) && strings(inventory), 'flags or inventory')
  valid(terrain === undefined || (counter(terrain) && terrain <= 0xffffffff), 'terrain')
  const body = readPlayer(map, movement, player)
  valid(body || (terrain !== undefined && terrain !== terrainStamp(map)), 'player position or contact')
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
  }
}
