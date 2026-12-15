import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chunkWindow, spatialIndex, width, height } from '../engine/physics/chunks.js'
import { box, contour, sweep, heroSize } from '../engine/physics/collision.js'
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
