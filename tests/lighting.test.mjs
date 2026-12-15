import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Batch, capacity, stride, cool, warm } from '../engine/rendering/batch.js'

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
