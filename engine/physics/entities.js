import { clamp } from '../core/math.js'
import { box, heroSize, sweep } from './collision.js'

// Only durable facts (latched plates, broken seals, etc.) belong to the save.
// Motion is visit-local and can sleep indefinitely outside the active cells.
export function machines(actors, signals = new Set()) {
  const state = {}
  for (const a of actors) {
    if (state[a.id]) throw Error('Duplicate actor ' + a.id)
    if (a.kind === 'lift') state[a.id] = { y: a.top, target: a.top }
    if (a.kind === 'crate') {
      const plate = a.plate && signals.has(a.plate) && actors.find((p) => p.id === a.plate)
      const x = plate ? (plate.left + plate.right) / 2 : a.x
      state[a.id] = { x, y: a.y, vx: 0, vy: 0, ground: null }
    }
  }
  return state
}
export function liftAction(actor, state, hero) {
  if (state.y !== state.target || !hero.ground) return
  const inCar = hero.x >= actor.left && hero.x <= actor.right
  if (inCar && Math.abs(hero.y - state.y) < 2)
    return { label: 'Ride', y: state.y === actor.top ? actor.bottom : actor.top }
  if (hero.x < actor.left - 30 || hero.x > actor.right + 30) return
  for (const y of [actor.top, actor.bottom]) {
    if (Math.abs(hero.y - y) < 2 && Math.abs(state.y - y) > 2) return { label: 'Call', y }
  }
}
export function updateLift(actor, state, h, dt) {
  const delta = clamp(state.target - state.y, -115 * dt, 115 * dt)
  if (delta && h.x >= actor.left && h.x <= actor.right && h.ground && Math.abs(h.y - state.y) < 0.01) {
    h.y += delta
    h.lastFloor = h.y
  }
  state.y += delta
  // An open cage can be walked through from below without trapping the player.
  return { id: actor.id, left: actor.left, right: actor.right, top: state.y, bottom: state.y + 7 }
}
export function updateCrate(actor, body, h, input, dt, solids, water, plates, signals) {
  const locked = actor.plate && signals.has(actor.plate)
  const dir = Number(!!input.right) - Number(!!input.left)
  const gap = dir * (body.x - h.x) - heroSize.half - actor.half
  const touching =
    gap >= -0.01 && gap < 2 && h.y > body.y - actor.height + 1 && h.y - heroSize.height < body.y
  const pushing = !locked && touching && dir && (h.ground || h.swimming)
  body.vx = pushing ? dir * 90 : 0
  const floating =
    actor.buoyant && water && body.x >= water.left && body.x <= water.right && body.y > water.top
  const acceleration = floating ? (water.top + actor.height * 0.4 - body.y) * 50 - body.vy * 11 : 960
  body.vy = clamp(body.vy + acceleration * dt, -90, 330)
  const x = clamp(body.x + body.vx * dt, actor.left, actor.right)
  const oldY = body.y
  sweep(body, actor, x - body.x, body.vy * dt, solids)
  if (h.ground?.id === actor.id) h.y += body.y - oldY
  for (const plate of plates) {
    if (plate.id !== actor.plate || !body.ground || actor.weight < (plate.weight ?? 1)) continue
    if (
      locked ||
      (body.x >= plate.left && body.x <= plate.right && Math.abs(body.y - plate.bottom) < 4)
    ) {
      signals.add(plate.id)
      body.x = (plate.left + plate.right) / 2
    }
  }
  return box(body.x - actor.half, body.y - actor.height, body.x + actor.half, body.y, { id: actor.id })
}
