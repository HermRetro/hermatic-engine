import assert from 'node:assert/strict'
import { test } from 'node:test'
import { newGame, advance, restore, save, respawn, percent } from '../src/world/game.js'
import { ledges, trails, mainTrail, camps, summit } from '../src/world/atlas.js'

test('The full route can be completed through movement inputs in both directions', () => {
  const g = newGame(),
    h = g.hero
  const main = (i) => mainTrail[i + 24]
  const tick = (input = {}) => {
    const event = advance(g, input)
    assert.notEqual(event, 'fall', 'fell near ' + h.x + ' at ' + h.y)
  }
  function walk(target, limit = 180) {
    for (let i = 0; i < limit; i++) {
      const d = target() - h.x
      if (Math.abs(d) < 2 && Math.abs(h.vx) < 15) return
      const stop = (h.vx * Math.abs(h.vx)) / (h.ground ? 3000 : 1780)
      tick({ left: d < stop - 1, right: d > stop + 1 })
    }
    assert.fail('Could not settle near ' + target())
  }
  function jump(base) {
    const dest = g.ledges[base.id]
    const sign = Math.sign(dest.x - h.x)
    const ground = h.ground
    walk(() => (sign > 0 ? ground.right - 16 : ground.left + 16))
    for (let i = 0; i < 140; i++) {
      const d = dest.x - h.x,
        stop = (h.vx * Math.abs(h.vx)) / 1780
      tick({ jump: i === 0, held: true, left: d < stop - 1, right: d > stop + 1 })
      if (h.ground) break
    }
    assert.equal(
      h.ground?.id,
      dest.id,
      'jump from ' + ground.id + ' to ' + dest.id + ' at ' + h.x + ',' + h.y,
    )
    walk(() => dest.x)
  }
  function descend(dest) {
    while (h.ground.id !== dest.id) {
      tick({ drop: true })
      for (let i = 0; !h.ground && i < 120; i++) tick()
      assert.ok(h.ground)
      if (h.ground.coin) walk(() => h.ground.x)
      walk(() => dest.x)
    }
  }
  function climb(dest) {
    for (let i = 0; h.ground?.id !== dest.id && i < 740; i++) tick({ up: true })
    assert.equal(h.ground?.id, dest.id)
  }
  for (let i = -1; i >= -24; i--) jump(main(i))
  for (let i = -23; i <= 87; i++) {
    jump(main(i))
    if (h.ground.bell) tick({ use: true })
    const trail = trails.find((t) => t.from === i)
    if (!trail) continue
    if (trail.name === 'Bell Tower') {
      for (let k = i + 1; k <= 29; k++) jump(main(k))
      tick({ use: true })
      for (let k = 28; k >= i; k--) jump(main(k))
    }
    const route = ledges.filter((p) => p.trail === trail.name && Math.abs(p.x % 110) === 55)
    if (trail.rise > 0) descend(route[0])
    else climb(route[0])
    for (const p of route.slice(1)) jump(p)
    for (const p of route.slice(0, -1).reverse()) jump(p)
    if (trail.rise > 0) climb(main(i))
    else descend(main(i))
  }
  assert.equal(h.ground.id, summit.id)
  assert.deepEqual(
    ledges.filter((p) => p.coin && !g.coins.has(p.id)).map((p) => p.id),
    [],
  )
  assert.equal(g.coins.size, 100)
  assert.equal(g.carts.size, 5)
  assert.equal(g.fires.size, camps.length)
  tick({ use: true })
  assert.equal(g.phase, 'won')
  assert.ok(g.secret)
  assert.equal(percent(g), 100)
})

test('Both sides of each waterfall passage round trip and retain the active camp', () => {
  const g = newGame()
  const gates = ledges.filter((p) => p.door !== null)
  assert.equal(gates.length, 6)
  for (const gate of gates) {
    g.hero.ground = gate
    assert.equal(advance(g, { use: true }), 'passage')
    assert.equal(g.hero.ground.id, gate.door)
    assert.equal(advance(g, { upTap: true }), 'passage')
    assert.equal(g.hero.ground.id, gate.id)
  }
  respawn(g)
  assert.equal(g.hero.ground.id, g.checkpoint.id)
})

test('Restoration accepts three cartridges, and a new visit resumes at the lit camp', () => {
  const g = newGame()
  const camp = camps.at(-1)
  Object.assign(g.hero, { ground: camp, x: camp.x, y: camp.y })
  advance(g, { left: true })
  assert.equal(g.checkpoint.id, camp.id)
  Object.assign(g.hero, { ground: summit, x: summit.x, y: summit.y })
  advance(g, { use: true })
  assert.equal(g.phase, 'playing')
  g.carts = new Set([0, 1, 3])
  advance(g, { use: true })
  assert.ok(g.restored && !g.secret)
  const data = new Map()
  const storage = { getItem: (key) => data.get(key), setItem: (key, value) => data.set(key, value) }
  save(g, storage)
  const next = restore(storage)
  assert.equal(next.hero.ground.id, camp.id)
  assert.equal(next.best, g.best)
  assert.deepEqual(next.carts, g.carts)
  assert.equal(next.phase, 'playing')
  assert.equal(restore({ getItem: () => '{' }).started, false)
})
