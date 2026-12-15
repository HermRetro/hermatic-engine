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
  shafts,
  nearest,
  floorAt,
  coinX,
  coinY,
  cabinCoin,
  poolCoin,
  cabinX,
  poolX,
} from './atlas.js'

export const step = 1 / 120
export const saveKey = 'hermretro.world404.explore.v1'
const bestKey = saveKey + '.best'
export const complete = (g) => g.coins.size === totalCoins && g.carts.size === cartridges.length
export function percent(g) {
  const total = totalCoins + cartridges.length + camps.length + 1
  return Math.floor((100 * (g.coins.size + g.carts.size + g.fires.size + Number(g.restored))) / total)
}
function spawn(ground) {
  return {
    x: ground === start ? 78 : ground.x,
    y: ground === start ? floorAt(78) : ground.y,
    vx: 0,
    vy: 0,
    dir: 1,
    ground,

    buffer: 0,
    landing: 0,
    climbing: null,
    lastFloor: ground === start ? floorAt(78) : ground.y,
  }
}
export function newGame() {
  return {
    hero: spawn(start),
    coins: new Set(),
    carts: new Set(),
    fires: new Set([start.id]),
    seen: new Set(
      ledges.filter((p) => Math.abs(p.x - 78) < 125 && Math.abs(p.y - 238) < 130).map((p) => p.id),
    ),
    cabin: false,
    quiet: 0,
    target: null,
    tour: null,
    waiting: 0,
    checkpoint: start,
    phase: 'playing',
    started: false,
    elapsed: 0,
    clock: 0,
    delay: 0,
    notice: '',
    duration: 0,
    bells: 0,
    restored: false,
    secret: false,
    best: 0,
    region: start.region,
    trail: '',
    revision: 0,
    warp: 0,
  }
}

export function save(g, storage) {
  try {
    storage ??= window.localStorage
    storage.setItem(
      saveKey,
      JSON.stringify({
        coins: [...g.coins],
        carts: [...g.carts],
        fires: [...g.fires],
        seen: [...g.seen],
        checkpoint: g.checkpoint.id,
        elapsed: g.elapsed,
        bells: g.bells,
        restored: g.restored,
        secret: g.secret,
      }),
    )
    if (g.best) storage.setItem(bestKey, String(g.best))
  } catch {
    /* Storage can be disabled. */
  }
}
export function restore(storage) {
  const g = newGame()
  try {
    storage ??= window.localStorage
    const best = Number(storage.getItem(bestKey))
    if (Number.isFinite(best) && best > 0) g.best = best
    const data = JSON.parse(storage.getItem(saveKey))
    if (!data || !ledges[data.checkpoint]?.camp || !Number.isFinite(data.elapsed) || data.elapsed < 0)
      return g
    const ids = (list, valid) => new Set(list.filter((i) => Number.isInteger(i) && valid(i)))
    const coins = ids(data.coins, (i) => ledges[i]?.coin)
    const carts = ids(data.carts, (i) => !!cartridges[i])
    const fires = ids(data.fires, (i) => ledges[i]?.camp)
    const seen = ids(data.seen, (i) => !!ledges[i])
    const checkpoint = ledges[data.checkpoint]
    fires.add(start.id)
    fires.add(checkpoint.id)
    const restored = !!data.restored && carts.size >= 3
    Object.assign(g, {
      coins,
      carts,
      fires,
      seen,
      checkpoint,
      hero: spawn(checkpoint),
      region: checkpoint.region,
      elapsed: data.elapsed,
      bells: data.bells & 3,
      restored,
      secret: restored && !!data.secret,
      started: data.elapsed > 0,
    })
  } catch {
    /* Ignore corrupt or inaccessible saves. */
  }
  return g
}

function announce(g, label) {
  g.notice = label
  g.duration = 1.7
}
function arrive(g, p) {
  cancelTravel(g)
  g.cabin = false
  g.quiet = 0
  g.hero = spawn(p)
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
  return shafts.find((s) => Math.abs(s.x - h.x) < 23 && (h.ground === s.top || h.ground === s.bottom))
}
function atCabin(g) {
  return g.hero.ground && !g.trail && Math.abs(g.hero.x - cabinX) < 32
}
function feature(g) {
  const p = g.hero.ground
  if (!p || Math.abs(g.hero.x - p.x) > 32) return null
  return p
}
export function action(g) {
  if (atCabin(g)) return g.cabin ? 'Leave' : 'Enter'
  const shaft = nearbyLadder(g.hero)
  if (shaft) return g.hero.ground === shaft.top ? 'Descend' : 'Climb'
  const p = feature(g)
  if (!p) return null
  if (p.id === summit.id)
    return g.carts.size < 3
      ? 'Cartridges ' + g.carts.size + '/3'
      : g.restored
        ? 'Observatory'
        : 'Restore'
  if (p.bell) return g.bells & p.bell ? 'Lit' : 'Ring'
  if (p.cart === 2 && g.bells !== 3) return 'Bells ' + Number(!!g.bells) + '/2'
  if (p.door !== null) return 'Enter'

  return null
}
function interact(g) {
  if (atCabin(g)) {
    g.cabin = !g.cabin
    if (g.cabin) announce(g, 'Keeper’s cabin')
    return 'cabin'
  }
  const p = feature(g)
  if (!p) return
  if (p.id === summit.id && g.carts.size < 3) {
    announce(g, 'Cartridges ' + g.carts.size + '/3')
    return 'locked'
  }
  if (p.cart === 2 && g.bells !== 3) {
    announce(g, 'Bells ' + Number(!!g.bells) + '/2')
    return 'locked'
  }
  if (p.id === summit.id && g.carts.size >= 3) {
    if (!g.restored) g.best = Math.min(g.best || Infinity, g.elapsed)
    g.restored = true
    g.secret = complete(g) && g.fires.size === camps.length
    g.phase = 'won'
    g.hero.vx = g.hero.landing = 0
    g.hero.dir = -1
    g.revision++
    return 'win'
  }
  if (p.bell) {
    g.bells |= p.bell
    announce(g, g.bells === 3 ? 'Bell Tower unlocked' : 'Bells 1/2')
    g.revision++
    return 'bell'
  }
  if (p.door !== null) {
    arrive(g, ledges[p.door])
    announce(g, g.trail || 'Underground passage')
    return 'passage'
  }
}

export const speed = 196
export function cancelTravel(g) {
  g.tour = null
  g.waiting = 0
  g.target = null
}
export function walkTo(g, x) {
  cancelTravel(g)
  if (g.hero.climbing) return
  const path = paths.get(g.trail)
  g.target = clamp(x, path[0].x, path.at(-1).x)
}
export function explore(g) {
  if (g.tour || g.target !== null) {
    cancelTravel(g)
    return
  }
  if (g.hero.climbing) return
  if (g.trail) {
    const path = paths.get(g.trail)
    walkTo(g, g.hero.dir < 0 ? path[0].x : path.at(-1).x)
    return
  }
  // Beyond the lake, lead to the next junction in the direction of travel.
  if (g.hero.x < -165 || g.hero.x > 2255) {
    const route = paths.get('')
    const options = route.filter(
      (p) => p.camp || p.bell || p.door !== null || p === summit || shafts.some((s) => s.x === p.x),
    )
    const ahead = g.hero.dir > 0 ? options : options.reverse()
    const next = ahead.find((p) => (p.x - g.hero.x) * g.hero.dir > 32)
    walkTo(g, next?.x ?? (g.hero.dir > 0 ? summit.x : route[0].x))
    return
  }
  const outward = [
    [252, 1.1],
    [627, 1.3],
    [poolX, 3.4],
    [1928, 2.2],
    [2218, 1.4],
  ]
  g.tour = outward
    .filter(([x]) => x > g.hero.x + 22)
    .concat([
      [cabinX, 2.4],
      [78, 0],
    ])
}
function guide(g) {
  if (!g.tour || g.target !== null) return
  g.waiting -= step
  if (atCabin(g) && !g.cabin && g.waiting < 1.8 && g.waiting > 0.25) interact(g)
  if (g.waiting > 0) return
  if (g.tour.length) [g.target, g.waiting] = g.tour.shift()
  else cancelTravel(g)
}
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
    h.y = h.lastFloor = h.y + clamp(delta, -155 * step, 155 * step)
    if (h.y === goal.y) {
      h.ground = goal
      h.climbing = null
      h.vy = 0
      g.trail = goal.trail
      announce(g, goal.trail || regions[goal.region].name)
    }
    return
  }
  const direction =
    g.target === null ? Number(!!input.right) - Number(!!input.left) : Math.sign(g.target - h.x)
  const pace = g.tour ? (g.target === cabinX ? 210 : 182) : speed
  if (direction) {
    h.dir = direction
    if (h.vx * direction <= 0) h.vx = direction * 104
  }
  const push = (direction ? 2000 : 4800) * step
  h.vx += clamp(direction * pace - h.vx, -push, push)
  h.buffer = input.jump ? 0.115 : Math.max(0, h.buffer - step)
  h.landing = Math.max(0, h.landing - step)
  if (h.buffer > 0 && h.ground) {
    h.ground = null
    h.vy = -350
    h.buffer = 0
  }
  const route = paths.get(g.trail)
  const x = clamp(h.x + h.vx * step, route[0].x, route.at(-1).x)
  if (g.target !== null && (x - g.target) * (h.x - g.target) <= 0) {
    h.x = g.target
    g.target = null
    h.vx = 0
  } else {
    if (h.x === x) h.vx = 0
    h.x = x
  }
  const floor = floorAt(h.x, g.trail)
  if (!h.ground) {
    h.vy = Math.min(540, h.vy + (h.vy < 0 && !input.held ? 2100 : 960) * step)
    h.y += h.vy * step
    if (h.y < floor) return
    h.landing = 0.08
  }
  h.y = h.lastFloor = floor
  h.vy = 0
  h.ground = nearest(h.x, g.trail)
}
export function visibleCoin(g, item) {
  return (
    item.coin &&
    !g.coins.has(item.id) &&
    (item !== cabinCoin || g.cabin) &&
    (item !== poolCoin || g.quiet >= 1.25)
  )
}
function discover(g) {
  const h = g.hero
  if (!atCabin(g)) g.cabin = false
  const still = h.ground && !g.trail && Math.abs(h.x - poolX) < 100 && !h.vx
  g.quiet = clamp(g.quiet + (still ? step : -step * 4), 0, 5)
  g.region = regionAt(h.x)
  const p = h.ground
  if (p?.camp && Math.abs(p.x - h.x) < 35 && g.checkpoint !== p) {
    g.checkpoint = p
    g.fires.add(p.id)
    g.revision++
    announce(g, 'Checkpoint')
  }
  let event
  for (const item of ledges) {
    const dx = Math.abs(h.x - item.x),
      dy = Math.abs(h.y - item.y)
    if (dx < 125 && dy < 130 && !g.seen.has(item.id)) {
      g.seen.add(item.id)
      g.revision++
    }
    if (visibleCoin(g, item)) {
      const inReach =
        item === poolCoin
          ? still && g.quiet >= 2.1
          : Math.abs(h.x - coinX(item)) < 21 && Math.abs(h.y - coinY(item) + 15) < 43
      if (inReach) {
        g.coins.add(item.id)
        g.revision++
        event = 'coin'
      }
    }
    if (
      dx < 21 &&
      dy < 36 &&
      item.cart >= 0 &&
      !g.carts.has(item.cart) &&
      (item.cart !== 2 || g.bells === 3)
    ) {
      g.carts.add(item.cart)
      g.revision++
      announce(g, cartridges[item.cart][0] + ' · ' + g.carts.size + '/5')
      event = 'cart'
    }
  }
  return event
}
export function advance(g, input) {
  if (g.phase === 'won') return
  const manual = input.left || input.right || input.jump || input.drop || input.upTap || input.use
  if (manual) cancelTravel(g)
  if (!g.started && !manual && !g.tour && g.target === null && !input.up) return
  g.started = true
  g.clock += step
  if (!g.restored) g.elapsed += step
  g.duration = Math.max(0, g.duration - step)
  guide(g)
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
