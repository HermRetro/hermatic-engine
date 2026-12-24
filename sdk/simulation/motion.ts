import { box, defaultMovement, integrate, terminalSpeed } from '../../engine/physics/collision.js'
import { heightAt } from '../world/spatial.ts'
import type { CompiledWorld, PlacedEntity, Volume } from '../world/types.ts'
import { HZ, type Input, type Movement, type Player } from './types.ts'

/** Water over the ankles is swum. Anything shallower is waded through. */
export const wading = 5

/** Ground contours carry the player from above only. Blocks stop the body from every side. */
interface Shape {
  id: string
  left: number
  right: number
  top?: number
  bottom?: number
  solid?: boolean
  points?: readonly (readonly number[])[]
  surface?(x: number): number
}

export function at(entity: PlacedEntity): Player {
  return {
    region: entity.region,
    x: entity.x,
    y: entity.y,
    vx: 0,
    vy: 0,
    dir: 1,
    ground: entity.surface,
    water: null,
    climb: null,
    coyote: 0,
    buffer: 0,
    landing: 0,
    lastFloor: entity.y,
  }
}

export function motion(map: CompiledWorld, settings?: Partial<Movement>) {
  // The hero is drawn 20 pixels tall, so a resting swimmer keeps head and shoulders dry.
  const movement = { ...defaultMovement, coyoteTime: 0.08, floatDepth: 9, ...settings }
  for (const value of [movement.speed, movement.jumpSpeed, movement.gravity])
    if (!Number.isFinite(value) || value <= 0) throw Error('Movement values must be positive and finite')
  if (
    !Number.isFinite(movement.coyoteTime) ||
    movement.coyoteTime < 0 ||
    !Number.isFinite(movement.floatDepth) ||
    movement.floatDepth < 0 ||
    (movement.maxSlope !== undefined && (!Number.isFinite(movement.maxSlope) || movement.maxSlope < 0))
  )
    throw Error('Movement slope, grace period and float depth must be non-negative and finite')

  const shapes = new Map<string, Shape>()
  for (const [id, surface] of map.surfaces) {
    shapes.set(id, {
      id,
      points: surface.points,
      left: surface.points[0][0],
      right: surface.points.at(-1)![0],
      surface: (x) => heightAt(surface, x),
    })
  }
  for (const [id, { kind, bounds }] of map.volumes)
    if (kind === 'solid')
      shapes.set(id, box(bounds.left, bounds.top, bounds.right, bounds.bottom, { id }))
  const local: Shape[] = []
  const pools: Volume[] = []
  const reach = movement.speed / HZ
  const rise = movement.jumpSpeed / HZ
  const body = { ...at(map.entities.get(map.world.spawn)!), ground: null as Shape | null }
  let cachedRegion: string | undefined
  const area = { left: 0, right: 0, top: 0, bottom: 0 }

  function refresh({ x, y, region }: Player, ground: Shape | null) {
    const left = x - reach
    const right = x + reach
    let top = y - rise
    let bottom = y + terminalSpeed / HZ
    // Include both extremes of the stride. Clamping in heightAt covers
    // endpoints and steep interior segments, independently of cache history.
    if (ground?.surface) {
      const a = ground.surface(left),
        b = ground.surface(right)
      top = Math.min(top, a, b)
      bottom = Math.max(bottom, a, b)
    }
    if (
      cachedRegion === region &&
      area.left <= left &&
      area.right >= right &&
      area.top <= top &&
      area.bottom >= bottom
    )
      return
    cachedRegion = region
    area.left = left - 64
    area.right = right + 64
    area.top = top - 48
    area.bottom = bottom + 48
    local.length = pools.length = 0
    for (const surface of map.surfacesIn(region, area)) local.push(shapes.get(surface.id)!)
    for (const volume of map.volumesIn(region, area)) {
      if (volume.kind === 'water') pools.push(volume)
      else local.push(shapes.get(volume.id)!)
    }
  }

  function pool({ x, y }: Player) {
    for (const volume of pools) {
      const { left, right, top, bottom } = volume.bounds
      if (x >= left && x <= right && y > top + wading && y <= bottom) return volume
    }
    return null
  }

  /** Work out the water again after a load, respawn, climb or travel. */
  function settle(player: Player) {
    refresh(player, null)
    player.water = player.climb ? null : (pool(player)?.id ?? null)
  }

  function move(player: Player, input: Input) {
    if (
      player.ground &&
      !player.vx &&
      !input.left &&
      !input.right &&
      !input.jump &&
      !player.buffer &&
      !player.landing &&
      !player.water
    )
      return
    const bounds = map.regions.get(player.region)!.bounds
    // Physics tracks contact by contour reference. Public state and saves use IDs.
    Object.assign(body, player)
    body.ground = player.ground === null ? null : shapes.get(player.ground)!
    refresh(player, body.ground)
    const water = player.water === null ? null : map.volumes.get(player.water)!.bounds
    integrate(body, input, 1 / HZ, local, bounds, water, movement)
    Object.assign(player, body)
    player.ground = body.ground?.id ?? null
    player.water = pool(player)?.id ?? null
  }
  return { move, movement, settle }
}
