import { east, hollow } from '../regions/lantern-hollow.js'
import { clamp } from '../../../engine/core/math.js'
import { cabinCoin, floorAt, nearest, regionAt } from '../atlas.js'
import { combination, fixture } from './places.js'

function throughDoor(g, x, ground, y = ground.y) {
  Object.assign(g.hero, { x, y, lastFloor: y, ground, vx: 0, vy: 0, landing: 0, buffer: 0 })
  g.region = regionAt(g.room?.outside ?? x)
  g.quiet = g.duration = 0
  g.warp++
}

export function enter(g, gate) {
  const { place, floor, x, outside } = gate
  g.room = { place, outside, floor, scope: null, slope: 0 }
  g.discoveries.add(floor.id)
  if (place.id === 'cabin') g.coins.add(cabinCoin.id)
  throughDoor(g, x, floor)
  return place.id
}

export function useFixture(g, input) {
  const p = fixture(g)
  if (!p) return
  const { room, hero: h } = g
  if (p.goal) {
    const down = p.goal.y > h.y
    if (!input.use && !(down ? input.drop : input.upTap)) return
    h.x = p.x
    room.slope = (p.end - p.x) / (p.goal.y - h.y)
    h.climbing = p.goal
    h.ground = null
    h.vx = h.buffer = 0
    if (room.slope) h.dir = Math.sign(p.end - p.x)
    return 'climb'
  }
  if (!input.use && !input.upTap) return
  if (p.outside !== undefined) {
    g.room = null
    throughDoor(
      g,
      p.outside,
      g.trail === hollow ? east : nearest(p.outside),
      p.altitude ?? floorAt(p.outside),
    )
    return 'leave'
  }
  if (p.dial !== undefined) {
    g.dials[p.dial] = (g.dials[p.dial] + 1) % 3
    if (!combination.every((v, i) => g.dials[i] === v)) return 'turn'
  }
  if (p.unlock) {
    g.discoveries.add(p.unlock)
    return 'unlock'
  }
  h.vx = h.buffer = 0
  room.scope = { x: 0, target: 0, dir: 0 }
  return 'scope'
}

export const sights = [
  'Whispering Pines',
  'Keeper’s Cabin',
  'Windmill',
  'Twilight Ruins',
  'Crystal Caverns',
]
export const spacing = 165
export function panScope(g, input, dt) {
  if (input.use || input.drop || input.upTap) {
    g.room.scope = null
    return 'back'
  }
  const dir = Number(!!input.right) - Number(!!input.left)
  const scope = g.room.scope
  const end = (sights.length - 1) * spacing
  // A tap selects a full view. A hold pans freely past it, then settles at the closest sight.
  if (dir && dir !== scope.dir) {
    scope.target = clamp(scope.target + dir * spacing, 0, end)
  }
  scope.dir = dir
  if (dir) {
    scope.x = clamp(scope.x + dir * 145 * dt, 0, end)
    if ((scope.x - scope.target) * dir > spacing / 2) scope.target += dir * spacing
  } else {
    const delta = scope.target - scope.x
    scope.x += Math.abs(delta) < 0.25 ? delta : delta * 9 * dt
  }
}
export function roomName(room) {
  return room.scope === null ? room.floor.name : sights[Math.round(room.scope.x / spacing)]
}
