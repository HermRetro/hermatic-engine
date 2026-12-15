import assert from 'node:assert/strict'
import { test } from 'node:test'
import { advance, action, newGame, respawn, percent } from '../games/world-404/game.js'
import { loadProgress, saveProgress } from '../games/world-404/progress.js'
import { spawnX, start } from '../games/world-404/atlas.js'
import { chunkWindow, spatialIndex, width, height } from '../engine/physics/chunks.js'
import { box, contour, sweep, heroSize } from '../engine/physics/collision.js'
import {
  hollow,
  wharf,
  bridge,
  lift,
  basin,
  plate,
  boards,
  lamp,
  relic,
} from '../games/world-404/regions/lantern-hollow.js'
import { sceneryWindow } from '../engine/core/stream.js'

test('Swept collisions respect both sides of thin walls, ceilings and stacked floors', () => {
  const wall = box(24, 20, 26, 95),
    slab = box(-80, 40, 10, 45)
  const ramp = contour([
    [-100, 128],
    [0, 110],
    [100, 90],
  ])
  const h = { x: 0, y: 80, vx: 10, vy: -10, ground: null }
  const shapes = [ramp, wall, slab]
  sweep(h, heroSize, 120, 0, shapes)
  assert.equal(h.x, 16)
  h.x = 54
  sweep(h, heroSize, -120, 0, shapes)
  assert.equal(h.x, 34)
  h.x = 0
  sweep(h, heroSize, 0, -100, shapes)
  assert.equal(h.y, 45 + heroSize.height)
  sweep(h, heroSize, 0, 120, shapes)
  assert.equal(h.ground, ramp)
  h.ground = null
  h.y = -20
  sweep(h, heroSize, 0, 180, shapes)
  assert.equal(h.ground, slab)
  assert.throws(
    () =>
      contour([
        [3, 1],
        [3, 5],
      ]),
    /left to right/,
  )
})

test('World cells cover negative coordinates, deduplicate wide objects and release distant rows', () => {
  const crossing = box(-350, -210, 80, 150),
    far = box(-300, 1200, 80, 1300)
  const query = spatialIndex([crossing, far])
  assert.deepEqual(query(-520, -500, 120, 200), [crossing])
  assert.deepEqual(query(-40, 1210, 50, 1260), [far])
  assert.deepEqual(query(-1, 151, 3, 155), [])
  let count = 0
  const read = chunkWindow(() => ++count)
  const near = read(-width, -height, 0, 0)
  assert.equal(near.length, 1)
  assert.equal(read(-width, -height, 0, 0)[0].value, near[0].value)
  read(-width, height * 9, 0, height * 10)
  assert.notEqual(read(-width, -height, 0, 0)[0].value, near[0].value)
  let built = 0
  const layers = sceneryWindow([{ ...far, build: () => ++built }])
  assert.deepEqual(layers(0, 90, 0, 320), [])
  assert.equal(built, 0)
  assert.deepEqual(layers(0, 90, 1000, 1320), [1])
  layers(0, 90, -700, -300)
  assert.deepEqual(layers(0, 90, 1000, 1320), [2])
})

function run(g, frames, input = {}) {
  const events = []
  for (let i = 0; i < frames; i++) {
    const event = advance(g, input)
    if (event) events.push(event)
  }
  return events
}
function walk(g, x, opts = {}) {
  const h = g.hero
  const right = h.x < x
  const events = []
  for (let i = 0; i < 1200 && Math.abs(x - h.x) > 3; i++) {
    const event = advance(g, { left: !right, right, ...opts, jump: !!opts.held && i === 0 })
    if (event) events.push(event)
    assert.ok(Number.isFinite(h.x + h.y) && h.y <= 810)
  }
  events.push(...run(g, 10, { down: opts.down }))
  assert.ok(Math.abs(h.x - x) < 4, 'Expected x=' + x + ', got ' + h.x + ' at y=' + h.y)
  return events
}
function use(g, label, input = { use: true }) {
  assert.equal(action(g), label)
  const event = advance(g, input)
  assert.ok(['operate', 'climb'].includes(event))
  if (event === 'climb') {
    const dest = g.hero.climbing.y
    const y = g.hero.y
    run(g, 36)
    assert.ok(Math.min(dest, y) < g.hero.y && g.hero.y < Math.max(dest, y))
    run(g, 210)
    assert.equal(g.hero.y, dest)
  }
}
function descend() {
  const g = newGame()
  walk(g, 386)
  use(g, 'Down', { drop: true })
  assert.equal(g.trail, hollow)
  return g
}

test('Bridge, waterfall and Sunken Wharf connect through the hollow without warps or stray rewards', () => {
  const g = descend()
  const coins = g.coins.size
  walk(g, 697)
  run(g, 60, { right: true })
  assert.equal(g.hero.x, boards.left - heroSize.half)
  use(g, 'Break')
  walk(g, 825)
  assert.equal(g.coins.size, coins)
  use(g, 'Down')
  assert.equal(g.trail, wharf)
  use(g, 'Climb', { upTap: true })
  walk(g, 1146)
  use(g, 'Climb')
  assert.equal(g.trail, '')
  assert.equal(g.warp, 0)
  assert.equal(g.checkpoint, start)
  use(g, 'Down')
  walk(g, 386)
  use(g, 'Climb')
  assert.equal(g.trail, '')
  assert.equal(g.warp, 0)
})

test('Walking across both bridge seams, riding the lift, pushing a crate and saving the lit works', () => {
  const g = descend()
  const oldPercent = percent(g)
  walk(g, -300)
  assert.equal(g.hero.ground.id, lift.id)
  use(g, 'Ride')
  run(g, 80)
  assert.equal(g.hero.y, g.machines[lift.id].y)
  assert.ok(g.hero.y > lift.top && g.hero.y < lift.bottom)
  run(g, 190)
  use(g, 'Ride')
  run(g, 260)
  walk(g, -491)
  assert.ok(g.discoveries.has(plate.id))
  walk(g, -626, { held: true })
  run(g, 130)
  use(g, 'Light')
  assert.ok(g.discoveries.has(lamp.id))
  walk(g, -300, { held: true })
  walk(g, 0)
  assert.equal(g.hero.ground, bridge)
  walk(g, 386)
  assert.equal(g.hero.y, 477)
  assert.equal(percent(g), oldPercent)
  use(g, 'Climb')
  assert.ok(walk(g, 55).includes('camp'))
  let data
  const storage = {
    setItem: (_, value) => {
      data = value
    },
    getItem: () => data,
  }
  assert.ok(saveProgress(g, storage))
  const restored = loadProgress(storage)
  assert.equal(restored.hero.x, spawnX)
  assert.deepEqual(restored.discoveries, g.discoveries)
  assert.equal(restored.machines.counterweight.x, (plate.left + plate.right) / 2)
  assert.deepEqual(restored.machines[lift.id], newGame().machines[lift.id])
  assert.deepEqual(restored.machines.driftwood, newGame().machines.driftwood)
  assert.equal(restored.trail, '')
})

test('Drop to the pier, dive for the pearl, swim out and climb back to the upper trail', () => {
  const g = descend()
  walk(g, 0)
  use(g, 'Drop', { drop: true })
  run(g, 110)
  assert.equal(g.hero.ground.id, 'keel')
  walk(g, -106)
  run(g, 120)
  assert.ok(g.hero.swimming)
  run(g, 120, { down: true })
  const events = walk(g, 0, { down: true })
  assert.ok(events.includes('relic') && g.discoveries.has(relic.id))
  run(g, 110, { held: true })
  assert.equal(g.hero.y, 720 + heroSize.height)
  walk(g, 188)
  walk(g, 239, { held: true })
  run(g, 110)
  use(g, 'Climb')
  assert.equal(g.hero.y, 452)
  respawn(g)
  assert.equal(g.hero.ground, start)
  assert.ok(!g.hero.swimming)
})

test('A rising swimmer cannot tunnel through the bank or wedge under a floating crate', () => {
  const g = descend()
  walk(g, 239)
  use(g, 'Down')
  walk(g, 145)
  run(g, 120)
  assert.ok(g.machines.driftwood.y > 688 && g.machines.driftwood.y < 704)
  for (let j = 0; j < 500; j++) {
    advance(g, { left: j % 160 < 70, right: j % 160 >= 70, down: j % 70 < 35 })
    assert.ok(g.hero.y <= basin.surface(g.hero.x) + 0.001)
  }
})
