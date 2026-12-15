import assert from 'node:assert/strict'
import { test } from 'node:test'
import { saveProgress, loadProgress, clearProgress } from '../games/world-404/progress.js'
import { newGame, advance, respawn, percent, action } from '../games/world-404/game.js'
import { ledges, shafts, mainTrail, camps, start, summit, cabinX, poolX } from '../games/world-404/atlas.js'

test('The entire world and both ends of every side trail are connected on foot', () => {
  const g = newGame()
  function walk(x) {
    const input = g.hero.x < x ? { right: true } : { left: true }
    for (let j = 0; j < 2600 && Math.abs(g.hero.x - x) > 4; j++) advance(g, input)
    for (let j = 0; j < 6; j++) advance(g, {})
    assert.ok(Math.abs(g.hero.x - x) <= 4, `Missed ${x} at ${g.hero.x}`)
    assert.equal(g.hero.vx, 0)
    assert.ok(g.hero.ground)
  }
  function cross(node) {
    const shaft = shafts.find((s) => s.top === node || s.bottom === node)
    const down = node === shaft.top
    const dest = down ? shaft.bottom : shaft.top
    advance(g, down ? { drop: true } : { upTap: true })
    for (let j = 0; j < 820 && g.hero.climbing; j++) advance(g, {})
    assert.equal(g.hero.ground.id, dest.id)
    assert.equal(g.trail, dest.trail)
    return dest
  }
  walk(cabinX)
  assert.equal(action(g), 'Enter')
  assert.equal(advance(g, { use: true }), 'cabin')
  assert.equal(advance(g, { use: true }), 'leave')
  walk(mainTrail[0].x)
  for (const p of mainTrail) {
    walk(p.x)
    if (p.bell) {
      assert.equal(action(g), 'Ring')
      advance(g, { use: true })
      assert.equal(action(g), null)
    }
    if (Math.abs(p.x - poolX) < 55) for (let j = 0; j < 270; j++) advance(g, {})
  }
  for (let i = mainTrail.length - 1; i >= 0; i--) {
    const p = mainTrail[i]
    walk(p.x)
    if (!shafts.some((s) => s.top === p || s.bottom === p)) continue
    const other = cross(p)
    const end = shafts.find(
      (s) => s.x !== p.x && (s.top.trail === other.trail || s.bottom.trail === other.trail),
    )
    walk(end.x)
    walk(p.x)
    cross(other)
  }
  assert.deepEqual(
    ledges.filter((p) => p.coin && !g.coins.has(p.id)).map((p) => p.id),
    [],
  )
  assert.equal(g.coins.size, 100)
  assert.equal(g.carts.size, 5)
  assert.equal(g.fires.size, camps.length)
  for (const p of mainTrail) walk(p.x)
  assert.equal(action(g), 'Restore')
  assert.equal(advance(g, { use: true }), 'win')
  assert.equal(percent(g), 100)
  assert.ok(g.secret)

  // Continue after winning and walk back to the last fire with the final four coins.
  g.phase = 'playing'
  walk(camps.at(-1).x)
  assert.equal(g.atCamp, camps.at(-1))
  const storage = new Map()
  const local = {
    setItem: (key, value) => storage.set(key, value),
    getItem: (key) => storage.get(key),
    removeItem: (key) => storage.delete(key),
  }
  assert.equal(saveProgress(g, local), true)
  const next = loadProgress(local)
  assert.equal(next.hero.ground, start)
  assert.equal(next.checkpoint, start)
  assert.equal(next.started, false)
  assert.equal(next.phase, 'playing')
  assert.equal(next.bells, 3)
  assert.ok(next.secret && next.restored)
  assert.equal(percent(next), 100)
  for (const field of ['fires', 'seen', 'coins', 'carts']) assert.deepEqual(next[field], g[field])
  clearProgress(local)
  assert.deepEqual(loadProgress(local), newGame())
})
test('Using an empty stretch of trail never starts a walk', () => {
  const g = newGame()
  const startX = g.hero.x
  advance(g, { use: true })
  assert.equal(g.started, false)
  assert.equal(g.hero.x, startX)
  for (let i = 0; i < 108; i++) advance(g, { right: true })
  for (let i = 0; i < 6; i++) advance(g, {})
  const x = g.hero.x
  assert.ok(x > startX)
  assert.equal(action(g), null)
  advance(g, { use: true })
  for (let i = 0; i < 600; i++) advance(g, {})
  assert.equal(g.hero.x, x)
})
test('Both sides of each waterfall passage round trip and retain the active camp', () => {
  const g = newGame()
  const gates = ledges.filter((p) => p.door !== null)
  assert.equal(gates.length, 6)
  for (const gate of gates) {
    Object.assign(g.hero, { ground: gate, x: gate.x, y: gate.y })
    g.trail = gate.trail
    assert.equal(action(g), 'Enter')
    assert.equal(advance(g, { use: true }), 'passage')
    assert.equal(g.hero.ground.id, gate.door)
    assert.equal(advance(g, { upTap: true }), 'passage')
    assert.equal(g.hero.ground.id, gate.id)
  }
  respawn(g)
  assert.equal(g.hero.ground.id, g.checkpoint.id)
})

test('Restoring the Observatory takes three cartridges and checkpoints last one visit', () => {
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
  respawn(g)
  assert.equal(g.hero.ground, camp)
  assert.equal(g.carts.size, 3)
  assert.ok(g.restored)

  const next = newGame()
  assert.equal(next.hero.ground, start)
  assert.equal(next.checkpoint, start)
  assert.deepEqual(next.fires, new Set([start.id]))
  assert.ok(!next.seen.has(camp.id))
  assert.equal(next.carts.size, 0)
  assert.equal(next.restored, false)
  assert.equal(next.started, false)
})

test('Only reaching a fire on foot, including the same fire again, triggers a save', () => {
  const g = newGame()
  let arrivals = 0
  function run(input, frames) {
    for (let i = 0; i < frames; i++) if (advance(g, input) === 'camp') arrivals++
  }
  run({ right: true }, 110)
  assert.equal(arrivals, 0)
  respawn(g)
  run({}, 120)
  assert.equal(arrivals, 0)
  run({ right: true }, 535)
  assert.equal(arrivals, 1)
  const camp = g.checkpoint
  assert.notEqual(camp, start)
  run({}, 120)
  run({ jump: true }, 1)
  run({}, 120)
  assert.equal(arrivals, 1)
  run({ right: true }, 120)
  run({ left: true }, 120)
  assert.equal(g.checkpoint, camp)
  assert.equal(arrivals, 2)
})

test('Missing, damaged or blocked campfire storage leaves a playable game', () => {
  const blocked = () => {
    throw new Error('Storage unavailable')
  }
  const storage = { getItem: blocked, setItem: blocked, removeItem: blocked }
  for (const value of [null, '{', '{"coins":[]}', 'false']) {
    assert.deepEqual(loadProgress({ getItem: () => value }), newGame())
  }
  const g = loadProgress(storage)
  assert.deepEqual(g, newGame())
  assert.equal(saveProgress(g, storage), false)
  clearProgress(storage)
  advance(g, { right: true })
  assert.ok(g.hero.vx > 0)
})
