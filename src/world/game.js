import { clamp } from '../math.js'
import {
  ledges,
  start,
  summit,
  regionAt,
  regions,
  cartridges,
  totalCoins,
  camps,
  paths,
  nearbyShafts,
  nearbyLocations,
  spawnX,
  spawnY,
  nearest,
  floorAt,
  coinX,
  coinY,
  cabinCoin,
  poolCoin,
  poolX,
} from './atlas.js'

import { entrance, fixture, combination } from './interiors/places.js'
import { enter, useFixture, panScope } from './interiors/visit.js'

export const step = 1 / 120
export const complete = (g) => g.coins.size === totalCoins && g.carts.size === cartridges.length
export function percent(g) {
  const total = totalCoins + cartridges.length + camps.length + 1
  return Math.floor((100 * (g.coins.size + g.carts.size + g.fires.size + Number(g.restored))) / total)
}
function spawn(ground) {
  return {
    x: ground === start ? spawnX : ground.x,
    y: ground === start ? spawnY : ground.y,
    vx: 0,
    vy: 0,
    dir: 1,
    ground,

    buffer: 0,
    landing: 0,
    climbing: null,
    lastFloor: ground === start ? spawnY : ground.y,
  }
}
export function newGame() {
  return {
    hero: spawn(start),
    coins: new Set(),
    carts: new Set(),
    fires: new Set([start.id]),
    seen: new Set(
      ledges
        .filter((p) => Math.abs(p.x - spawnX) < 125 && Math.abs(p.y - spawnY) < 130)
        .map((p) => p.id),
    ),
    room: null,
    discoveries: new Set(),
    dials: combination.map((v, i) => (v + 1 + (i % 2)) % 3),
    quiet: 0,
    checkpoint: start,
    atCamp: start,
    saveAge: Infinity,
    phase: 'playing',
    started: false,
    notice: '',
    duration: 0,
    bells: 0,
    restored: false,
    secret: false,
    region: start.region,
    trail: '',
    warp: 0,
  }
}

function announce(g, label) {
  g.notice = label
  g.duration = 1.7
}
function arrive(g, p) {
  g.room = null
  g.quiet = 0
  g.hero = spawn(p)
  g.atCamp = p.camp ? p : null
  g.saveAge = Infinity
  g.warp++
  g.region = p.region
  g.trail = p.trail
  g.phase = 'playing'
}
export function respawn(g) {
  arrive(g, g.checkpoint)
}
export function nearbyLadder(h) {
  if (!h.ground) return null
  return nearbyShafts(h.x - 23, h.x + 23).find(
    (s) => Math.abs(s.x - h.x) < 23 && (h.ground === s.top || h.ground === s.bottom),
  )
}
function feature(g) {
  const p = g.hero.ground
  if (!p || Math.abs(g.hero.x - p.x) > 32) return null
  return p
}
export function action(g) {
  if (g.room) return fixture(g)?.label ?? null
  if (entrance(g)) return 'Enter'
  const p = feature(g)
  if (!p) return null
  if (p === summit) return g.carts.size < 3 ? 'Check' : g.restored ? 'Finish' : 'Restore'
  if (p.bell) return g.bells & p.bell ? null : 'Ring'
  if (p.requiresBells && g.bells !== 3) return 'Check'
  if (p.door !== null) return 'Enter'

  return null
}
function interact(g) {
  const gate = entrance(g)
  if (gate) return enter(g, gate)
  const p = feature(g)
  if (!p) return
  if (p.id === summit.id && g.carts.size < 3) {
    announce(g, 'Cartridges ' + g.carts.size + '/3')
    return 'locked'
  }
  if (p.requiresBells && g.bells !== 3) {
    announce(g, 'Bells ' + Number(!!g.bells) + '/2')
    return 'locked'
  }
  if (p.id === summit.id && g.carts.size >= 3) {
    g.restored = true
    g.secret = complete(g) && g.fires.size === camps.length
    g.phase = 'won'
    g.hero.vx = g.hero.landing = 0
    g.hero.dir = -1
    return 'win'
  }
  if (p.bell) {
    g.bells |= p.bell
    announce(g, g.bells === 3 ? 'Bell Tower unlocked' : 'Bells 1/2')
    return 'bell'
  }
  if (p.door !== null) {
    arrive(g, ledges[p.door])
    announce(g, g.trail || 'Underground passage')
    return 'passage'
  }
}

export const speed = 196

function climb(h, shaft) {
  h.x = shaft.x
  h.climbing = h.ground === shaft.top ? shaft.bottom : shaft.top
  h.ground = null
  h.vx = h.buffer = 0
}
function move(g, input) {
  const h = g.hero
  if (h.climbing) {
    const goal = h.climbing
    const delta = goal.y - h.y
    h.vy = Math.sign(delta) * 155
    const travel = clamp(delta, -155 * step, 155 * step)
    if (g.room) h.x += travel * g.room.slope
    h.y = h.lastFloor = h.y + travel
    if (h.y === goal.y) {
      h.ground = goal
      h.climbing = null
      h.vy = 0
      if (g.room) {
        g.room.floor = goal
        g.discoveries.add(goal.id)
        return
      }
      g.trail = goal.trail
      announce(g, goal.trail || regions[goal.region].name)
    }
    return
  }
  const direction = Number(!!input.right) - Number(!!input.left)
  if (direction) {
    h.dir = direction
    if (h.vx * direction <= 0) h.vx = direction * 104
  }
  const push = (direction ? 2000 : 4800) * step
  h.vx += clamp(direction * speed - h.vx, -push, push)
  h.buffer = input.jump ? 0.115 : Math.max(0, h.buffer - step)
  h.landing = Math.max(0, h.landing - step)
  if (h.buffer > 0 && h.ground) {
    h.ground = null
    h.vy = -350
    h.buffer = 0
  }
  const route = paths.get(g.trail)
  const deck = g.room?.floor
  const x = clamp(h.x + h.vx * step, deck?.left ?? route[0].x, deck?.right ?? route.at(-1).x)
  if (h.x === x) h.vx = 0
  h.x = x
  const floor = deck?.y ?? floorAt(h.x, g.trail)
  if (!h.ground) {
    h.vy = Math.min(540, h.vy + (h.vy < 0 && !input.held ? 2100 : 960) * step)
    h.y += h.vy * step
    if (h.y < floor) return
    h.landing = 0.08
  }
  h.y = h.lastFloor = floor
  h.vy = 0
  h.ground = deck ?? nearest(h.x, g.trail)
}
export function visibleCoin(g, item) {
  return (
    item.coin && !g.coins.has(item.id) && item !== cabinCoin && (item !== poolCoin || g.quiet >= 1.25)
  )
}
function discover(g) {
  const h = g.hero
  const still = h.ground && !g.trail && Math.abs(h.x - poolX) < 100 && !h.vx
  g.quiet = clamp(g.quiet + (still ? step : -step * 4), 0, 5)
  g.region = regionAt(h.x)
  let event
  for (const item of nearbyLocations(h.x - 125, h.x + 125)) {
    const dx = Math.abs(h.x - item.x),
      dy = Math.abs(h.y - item.y)
    if (dx < 125 && dy < 130) g.seen.add(item.id)
    if (visibleCoin(g, item)) {
      const inReach =
        item === poolCoin
          ? still && g.quiet >= 2.1
          : Math.abs(h.x - coinX(item)) < 21 && Math.abs(h.y - coinY(item) + 15) < 43
      if (inReach) {
        g.coins.add(item.id)
        event = 'coin'
      }
    }
    if (
      dx < 21 &&
      dy < 36 &&
      item.cart >= 0 &&
      !g.carts.has(item.cart) &&
      (!item.requiresBells || g.bells === 3)
    ) {
      g.carts.add(item.cart)
      announce(g, cartridges[item.cart].name + ' · ' + g.carts.size + '/' + cartridges.length)
      event = 'cart'
    }
  }
  // Leaving the fire arms a new visit. Spawning, waiting or jumping in place doesn't save.
  if (g.atCamp && (g.trail !== g.atCamp.trail || Math.abs(h.x - g.atCamp.x) >= 35)) g.atCamp = null
  const p = h.ground
  if (p?.camp && p !== g.atCamp && Math.abs(h.x - p.x) < 35) {
    g.atCamp = p
    g.checkpoint = p
    g.fires.add(p.id)
    announce(g, 'Checkpoint')
    return 'camp'
  }
  return event
}
export function advance(g, input) {
  if (g.phase === 'won') return
  if (!g.started) {
    const moving = input.left || input.right || input.jump || input.drop || input.upTap || input.up
    if (!moving && !(input.use && (action(g) || nearbyLadder(g.hero)))) return
    g.started = true
  }
  g.duration = Math.max(0, g.duration - step)
  g.saveAge += step
  if (g.room) {
    if (g.room.scope !== null) return panScope(g, input, step)
    if (input.use || input.upTap || input.drop) {
      const event = useFixture(g, input)
      if (event) return event
    }
    move(g, input)
    return
  }
  const shaft = nearbyLadder(g.hero)
  if (
    shaft &&
    (input.use ||
      (input.drop && g.hero.ground === shaft.top) ||
      ((input.upTap || input.up) && g.hero.ground === shaft.bottom))
  ) {
    climb(g.hero, shaft)
  } else if (input.use || input.upTap || input.drop) {
    const event = interact(g)
    if (event) return event
  }
  move(g, input)
  return discover(g)
}
