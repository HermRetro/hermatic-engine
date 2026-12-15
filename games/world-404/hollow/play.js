import { spatialIndex } from '../../../engine/physics/chunks.js'
import { integrate } from '../../../engine/physics/collision.js'
import { liftAction, machines, updateCrate, updateLift } from '../../../engine/physics/entities.js'
import {
  hollow,
  objects,
  crates,
  floors,
  vines,
  chamber,
  lift,
  plate,
  relic,
  bridge,
  basin,
  west,
  east,
} from '../regions/lantern-hollow.js'

const geometry = spatialIndex([...floors, ...objects])
const actors = spatialIndex(crates.map((c) => ({ ...c, top: c.y - 70, bottom: c.y + 70 })))
export const createMachines = (signals) => machines([...crates, lift, plate], signals)

export function connection(g) {
  const h = g.hero
  if (!h.ground || g.room) return
  for (const v of vines) {
    if (Math.abs(v.x - h.x) > 21) continue
    for (const down of [true, false]) {
      const from = down ? v.top : v.bottom,
        goal = down ? v.bottom : v.top
      if (g.trail === from.trail && Math.abs(h.y - from.y) < 17)
        return { x: v.x, id: v.id, goal, down, label: down ? 'Down' : 'Climb' }
    }
  }
}
export function mechanism(g) {
  const h = g.hero
  if (g.trail !== hollow || !h.ground || h.climbing) return
  for (const p of geometry(h.x - 30, h.y - 34, h.x + 30, h.y + 4)) {
    if (g.discoveries.has(p.id)) continue
    if (p.kind === 'lift') {
      const action = liftAction(p, g.machines[p.id], h)
      if (action) return { ...action, id: p.id }
    }
    if (p.kind === 'breakable') return { label: 'Break', id: p.id }
    if (p.kind === 'switch') return { label: 'Light', id: p.id }
  }
  if (h.ground === bridge) return { label: 'Drop', id: bridge.id }
}
export function operate(g, input) {
  const link = connection(g)
  const h = g.hero
  if (link && (input.use || (link.down ? input.drop : input.upTap))) {
    h.swimming = false
    h.climbing = { ...link.goal, via: link.id }
    h.x = link.x
    h.vx = h.buffer = 0
    h.ground = null
    return 'climb'
  }
  const device = mechanism(g)
  if (!device) return
  if (device.id === bridge.id) {
    if (!input.use && !input.drop) return
    h.ground = null
    h.vy = 90
    h.y += 3
  } else if (input.use || input.upTap) {
    if ('y' in device) g.machines[device.id].target = device.y
    else g.discoveries.add(device.id)
  } else return
  return 'operate'
}

export function explore(g, input, dt) {
  const h = g.hero
  const nearby = geometry(h.x - 210, h.y - 122, h.x + 210, h.y + 122)
  const water = nearby.find((p) => p.kind === 'water')
  const solids = nearby.filter((p) => !p.kind || (p.solid && !g.discoveries.has(p.signal ?? p.id)))
  const platform = nearby.find((p) => p.kind === 'lift')
  if (platform) solids.push(updateLift(platform, g.machines[platform.id], h, dt))
  const plates = nearby.filter((p) => p.kind === 'plate')
  for (const actor of actors(h.x - 128, h.y - 100, h.x + 128, h.y + 100)) {
    const crate = g.machines[actor.id]
    const base = geometry(crate.x - 22, crate.y - 35, crate.x + 22, crate.y + 12).filter((p) => !p.kind)
    solids.push(updateCrate(actor, crate, h, input, dt, base, water, plates, g.discoveries))
  }
  h.swimming =
    !!water && h.x >= water.left && h.x <= water.right && h.y > water.top + 5 && h.y <= water.bottom
  const right = h.y > 540 ? basin.right : east.right
  integrate(h, input, dt, solids, { left: west.left, right }, h.swimming ? water : null)
  const area = chamber(h)
  if (area) g.discoveries.add(area.id)
  if (h.x >= relic.left && h.x <= relic.right && h.y >= relic.top && !g.discoveries.has(relic.id)) {
    g.discoveries.add(relic.id)
    return 'relic'
  }
}
