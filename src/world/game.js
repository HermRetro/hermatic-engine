import { clamp } from '../math.js'
import { ledges, start, summit, left, right, regionAt, cartridges, totalCoins, camps } from './atlas.js'

export const step = 1 / 120
export const saveKey = 'hermretro.world404.explore.v1'
const bestKey = saveKey + '.best'
const ladders = ledges.filter((p) => p.ladder)
const movers = ledges.filter((p) => p.dx || p.dy)
export const complete = (g) => g.coins.size === totalCoins && g.carts.size === cartridges.length
export function percent(g) {
  const total = totalCoins + cartridges.length + camps.length + 1
  return Math.floor((100 * (g.coins.size + g.carts.size + g.fires.size + Number(g.restored))) / total)
}
function spawn(ground) {
  return {
    x: ground === start ? 78 : ground.x,
    y: ground.y,
    vx: 0,
    vy: 0,
    dir: 1,
    ground,
    grace: 0,
    buffer: 0,
    landing: 0,
    climbing: null,
    lastFloor: ground.y,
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
    ledges: ledges.map((p) => ({ ...p, previousY: p.y })),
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
  g.hero = spawn(p)
  g.warp++
  g.region = p.region
  g.trail = p.trail
  g.phase = 'playing'
}
export function respawn(g) {
  arrive(g, g.checkpoint)
}
export function action(g) {
  const p = g.hero.ground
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
  const p = g.hero.ground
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
function moveLedges(g) {
  for (const base of movers) {
    const p = g.ledges[base.id]
    const wave = Math.sin(g.clock * 1.9 + base.id)
    const shift = base.dx * wave
    if (g.hero.ground?.id === p.id) g.hero.x += base.x + shift - p.x
    p.x = base.x + shift
    p.left = base.left + shift
    p.right = base.right + shift
    p.previousY = p.y
    p.y = base.y + base.dy * wave
  }
}
export function nearbyLadder(h) {
  return ladders.find((l) => Math.abs(l.x - h.x) < 25 && h.y <= l.y + 4 && h.y > l.y - l.ladder + 1)
}
function move(h, platforms, input) {
  const direction = Number(!!input.right) - Number(!!input.left)
  if (input.up && !h.climbing) h.climbing = nearbyLadder(h)
  if (h.climbing) {
    if (input.jump || input.drop || (direction && !input.up)) {
      h.climbing = null
      h.vy = 0
      h.grace = input.jump ? 0.09 : 0
    } else {
      const ladder = h.climbing
      h.x = ladder.x
      h.vx = h.buffer = 0
      h.vy = input.up ? -115 : 0
      h.ground = null
      h.y = Math.max(ladder.y - ladder.ladder, h.y - (input.up ? 115 * step : 0))
      h.lastFloor = h.y
      if (h.y === ladder.y - ladder.ladder) {
        h.climbing = null
        h.vy = 0
        h.ground = platforms.find((p) => p.x === h.x && p.y === h.y)
      }
      return
    }
  }
  const push = h.ground ? 1500 : 890
  if (direction) h.dir = direction
  h.vx += clamp(direction * 169 - h.vx, -push * step, push * step)
  h.landing = Math.max(0, h.landing - step)
  h.grace = h.ground ? 0.09 : Math.max(0, h.grace - step)
  h.buffer = input.jump ? 0.115 : Math.max(0, h.buffer - step)
  if (input.drop && h.ground && !h.ground.solid) {
    // Let a deliberate drop at the head of a ladder line up with its rungs.
    const shaft = ladders.find((l) => Math.abs(h.x - l.x) < 25 && h.y === l.y - l.ladder)
    if (shaft && !direction) {
      h.x = shaft.x
      h.vx = 0
    }
    h.y = h.ground.y + 1
    h.vy = 60
    h.ground = null
    h.grace = h.buffer = 0
  }
  if (h.grace > 0 && h.buffer > 0) {
    h.vy = -350
    h.ground = null
    h.grace = h.buffer = 0
  }
  h.x = clamp(h.x + h.vx * step, left + 25, right - 25)
  const above = (p) => h.x >= p.left - 3 && h.x <= p.right + 3
  if (h.ground) {
    h.y = h.lastFloor = h.ground.y
    if (above(h.ground)) return
    h.ground = null
  }
  const previous = h.y
  h.vy = Math.min(460, h.vy + (h.vy < 0 && !input.held ? 2100 : 960) * step)
  h.y += h.vy * step
  if (h.vy < 0) return
  for (const p of platforms) {
    if (!above(p) || previous > p.previousY || h.y < p.y) continue
    h.y = h.lastFloor = p.y
    h.vy = 0
    h.ground = p
    h.landing = 0.08
    break
  }
}
export function advance(g, input) {
  if (g.phase === 'won') return
  if (!g.started) {
    if (!(input.left || input.right || input.jump || input.drop || input.up || input.use)) return
    g.started = true
  }
  g.clock += step
  if (!g.restored) g.elapsed += step
  g.duration = Math.max(0, g.duration - step)
  if (g.phase === 'fallen') {
    g.delay -= step
    if (g.delay <= 0) {
      respawn(g)
      return 'spawn'
    }
    return
  }
  moveLedges(g)
  const h = g.hero
  if (input.use || (input.upTap && h.ground?.door != null)) {
    const event = interact(g)
    if (event) return event
  }
  move(h, g.ledges, input)
  if (h.y > h.lastFloor + 162) {
    g.phase = 'fallen'
    g.delay = 0.36
    return 'fall'
  }
  const p = h.ground
  g.region = regionAt(h.x)
  if (p && p.trail !== g.trail) {
    g.trail = p.trail
    if (g.trail) announce(g, g.trail)
  }
  if (p && p.camp && g.checkpoint.id !== p.id) {
    g.checkpoint = ledges[p.id]
    g.fires.add(p.id)
    g.revision++
    announce(g, 'Checkpoint')
  }
  for (const item of g.ledges) {
    if (Math.abs(h.x - item.x) > 125 || Math.abs(h.y - item.y) > 130) continue
    if (!g.seen.has(item.id)) {
      g.seen.add(item.id)
      g.revision++
    }
    if (Math.abs(h.x - item.x) > 17 || h.y < item.y - 34 || h.y > item.y + 14) continue
    if (item.coin && !g.coins.has(item.id)) {
      g.coins.add(item.id)
      g.revision++
      return 'coin'
    }
    if (item.cart >= 0 && !g.carts.has(item.cart) && (item.cart !== 2 || g.bells === 3)) {
      g.carts.add(item.cart)
      g.revision++
      announce(g, cartridges[item.cart][0] + ' · ' + g.carts.size + '/5')
      return 'cart'
    }
  }
}
