import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Batch, capacity, stride, cool, warm } from '../engine/rendering/batch.js'
import { beginLights, emit, illuminate } from '../games/world-404/lighting/lights.js'
import { wave } from '../games/world-404/lighting/water.js'
import { motes, atmosphere } from '../games/world-404/lighting/air.js'
import { particles } from '../games/world-404/lighting/particles.js'
import { pool, boards } from '../games/world-404/regions/lantern-hollow.js'

test('One bounded lighting buffer culls offscreen work and can hold thousands of particles', () => {
  const b = new Batch(),
    storage = b.data
  b.reset(500, 320)
  b.rect(501, 4, 2, 1, cool)
  b.glow(-40, 25, 10, 10, warm, 0.5)
  assert.equal(b.count, 0)
  b.reflection(0, 3, 12, 2, 13, 7, 0.5)
  assert.ok(b.mirrored)
  assert.ok(capacity >= 10000)
  for (let i = 0; i < capacity * 2; i++) b.rect((i % 500) + 0.6, 22.4, 1, 1, cool)
  assert.equal(b.count, capacity)
  assert.ok(b.data.every(Number.isFinite))
  assert.deepEqual([...b.data.slice(stride, stride + 4)], [1, 22, 1, 1])
  b.reset(220, 370)
  assert.equal(b.count, 0)
  assert.equal(b.mirrored, false)
  assert.equal(b.data, storage)
})

test('Light sources follow translated art, switch shadow direction and reset at a doorway', () => {
  const b = new Batch()
  b.reset(500, 320)
  const lights = [],
    ctx = { canvas: b, getTransform: () => ({ e: -100, f: 10 }) }
  beginLights(ctx, lights)
  emit(ctx, 123, 70, 60, warm)
  emit(ctx, 180, 70, 60, cool)
  emit(ctx, 900, 70, 60, cool)
  assert.equal(lights.length, 2)
  const scene = { t: 2, ox: 100, hero: { x: 29, y: 99 } }
  assert.equal(illuminate(b, lights, scene).key.x, 23)
  scene.hero.x = 75
  assert.equal(illuminate(b, lights, scene).key.x, 80)
  beginLights(ctx, lights)
  assert.equal(illuminate(b, lights, scene).peak, 0)
  assert.equal(lights.length, 0)
})

test('Mist, shafts and leaves keep world positions when the view pans', () => {
  function forest(ox) {
    const b = new Batch()
    const scene = { ox, oy: 0, W: 880, H: 320, t: 3 }
    b.reset(scene.W, scene.H)
    atmosphere(b, scene)
    motes(b, scene, [])
    const inner = []
    for (let i = 0; i < b.count * stride; i += stride) {
      const x = b.data[i] + ox
      if (x > -1800 && x < -1350) inner.push([x, ...b.data.slice(i + 1, i + stride)])
    }
    return inner
  }
  const a = forest(-1980)
  assert.ok(a.length > 100)
  assert.deepEqual(forest(-1930), a)
  const shifts = Array.from({ length: 80 }, (_, i) => wave(8, i * 0.13))
  assert.ok(shifts.every((n) => Number.isInteger(n) && Math.abs(n) <= 3))
  assert.ok(new Set(shifts).size >= 4)
})

test('Splashes, wake and broken boards expire, clear on warp and respect reduced motion', () => {
  const b = new Batch(),
    events = particles()
  const hero = { x: 123, y: pool.top + 12, swimming: false, vx: 55 }
  const g = { hero, warp: 0, discoveries: new Set() }
  function draw(t, reduced = false) {
    b.reset(1050, 370)
    events(b, { hero, g, t, reduced, ox: 0, oy: 385 })
    return b.count
  }
  assert.equal(draw(0), 0)
  hero.swimming = true
  assert.ok(draw(0.05) > 15)
  assert.ok(draw(0.8) > 0)
  hero.vx = 0
  assert.equal(draw(2), 0)
  g.discoveries.add(boards.id)
  assert.ok(draw(2.05) >= 12)
  g.warp++
  assert.equal(draw(2.1), 0)
  hero.swimming = false
  assert.ok(draw(2.2) > 0)
  assert.equal(draw(2.3, true), 0)
  assert.equal(draw(2.4), 0)
})
