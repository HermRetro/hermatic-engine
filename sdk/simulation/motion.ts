import {
  defaultMovement,
  integrate,
  terminalSpeed,
  type Contour,
} from '../../engine/physics/collision.js'
import { heightAt } from '../world/spatial.ts'
import type { CompiledWorld, PlacedEntity } from '../world/types.ts'
import { HZ, type Input, type Movement, type Player } from './types.ts'

export function at(entity: PlacedEntity): Player {
  return {
    region: entity.region,
    x: entity.x,
    y: entity.y,
    vx: 0,
    vy: 0,
    dir: 1,
    ground: entity.surface,
    coyote: 0,
    buffer: 0,
    landing: 0,
    lastFloor: entity.y,
  }
}

export function motion(map: CompiledWorld, settings?: Partial<Movement>) {
  const movement = { ...defaultMovement, coyoteTime: 0.08, ...settings }
  for (const value of [movement.speed, movement.jumpSpeed, movement.gravity])
    if (!Number.isFinite(value) || value <= 0) throw Error('Movement values must be positive and finite')
  if (
    !Number.isFinite(movement.coyoteTime) ||
    movement.coyoteTime < 0 ||
    (movement.maxSlope !== undefined && (!Number.isFinite(movement.maxSlope) || movement.maxSlope < 0))
  )
    throw Error('Movement slope and grace period must be non-negative and finite')

  const contours = new Map<string, Contour>()
  for (const [id, surface] of map.surfaces) {
    contours.set(id, {
      id,
      left: surface.points[0][0],
      right: surface.points.at(-1)![0],
      surface: (x) => heightAt(surface, x),
    })
  }
  const local: Contour[] = []
  const reach = movement.speed / HZ
  const rise = movement.jumpSpeed / HZ
  const body = { ...at(map.entities.get(map.world.spawn)!), ground: null as Contour | null }
  let cachedRegion: string | undefined
  const area = { left: 0, right: 0, top: 0, bottom: 0 }

  function refresh({ x, y, region }: Player, ground: Contour | null) {
    const left = x - reach
    const right = x + reach
    let top = y - rise
    let bottom = y + terminalSpeed / HZ
    // A grounded stride can cross a seam far above or below the free-flight
    // envelope. Include the exact endpoint heights even for near-vertical joins.
    if (ground) {
      if (left <= ground.left) {
        const edge = ground.surface(ground.left)
        top = Math.min(top, edge)
        bottom = Math.max(bottom, edge)
      }
      if (right >= ground.right) {
        const edge = ground.surface(ground.right)
        top = Math.min(top, edge)
        bottom = Math.max(bottom, edge)
      }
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
    local.length = 0
    for (const surface of map.surfacesIn(region, area)) local.push(contours.get(surface.id)!)
  }

  function move(player: Player, input: Input) {
    if (
      player.ground &&
      !player.vx &&
      !input.left &&
      !input.right &&
      !input.jump &&
      !player.buffer &&
      !player.landing
    )
      return
    const bounds = map.regions.get(player.region)!.bounds
    // Physics tracks contact by contour reference. Public state and saves use IDs.
    Object.assign(body, player)
    body.ground = player.ground === null ? null : contours.get(player.ground)!
    refresh(player, body.ground)
    integrate(body, input, 1 / HZ, local, bounds, null, movement)
    Object.assign(player, body)
    player.ground = body.ground?.id ?? null
  }
  return { move, movement }
}
