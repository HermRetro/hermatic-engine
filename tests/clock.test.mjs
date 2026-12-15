import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fixedClock } from '@hermretro/hermatic-engine/core/clock'
import { frameBudget } from '../lib/player/timing.js'

test('Physics keeps the same rate on low and high refresh displays, without a backlog after suspension', () => {
  for (const fps of [30, 60, 90, 144]) {
    const clock = fixedClock()
    let steps = 0
    for (let i = 0; i <= fps * 10; i++) steps += clock.advance((i * 1000) / fps)
    assert.equal(steps, 1200)
    assert.equal(clock.advance(1000000), 12)
    assert.equal(clock.elapsed, 0.1)
    clock.reset()
    assert.equal(clock.advance(3000000), 0)
    assert.equal(clock.elapsed, 0)
  }
  assert.throws(() => fixedClock(-1))
  assert.throws(() => fixedClock().advance(NaN))
})

test('Quality follows sustained work cost, ignores a hitch and recovers', () => {
  const budget = frameBudget()
  for (let i = 0; i < 120; i++) assert.equal(budget(i === 95 ? 900 : 6), false)
  for (let i = 0; i < 119; i++) assert.equal(budget(18), false)
  assert.equal(budget(18), true)
  for (let i = 0; i < 359; i++) assert.equal(budget(6), true)
  assert.equal(budget(6), false)
})

test('Fractional animation time resets without affecting the simulation', () => {
  const clock = fixedClock()
  clock.advance(0)
  assert.equal(clock.advance(12.5), 1)
  assert.equal(clock.alpha, 0.5)
  clock.reset()
  assert.equal(clock.alpha, 0)
})

test('Auto quality settles after a failed recovery probe', () => {
  const budget = frameBudget()
  let low = false,
    changes = 0
  for (let i = 0; i < 3600; i++) {
    const next = budget(low ? 6 : 16)
    if (next !== low) changes++
    low = next
  }
  assert.equal(changes, 3)
  assert.ok(low)
})
