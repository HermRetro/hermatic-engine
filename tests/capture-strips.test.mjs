import assert from 'node:assert/strict'
import { test } from 'node:test'
import { stripOf } from '../tools/cli/capture.mjs'

test('Strip options pick hours or spaced frames and reject everything else', () => {
  assert.equal(stripOf({}), null)
  assert.deepEqual(stripOf({ hours: [6, 22] }), { hours: [6, 22] })
  assert.deepEqual(stripOf({ frames: 4 }), { frames: 4, every: 30 })
  for (const [options, message] of [
    [{ hours: [] }, /1–12 hours/],
    [{ hours: [24] }, /1–12 hours/],
    [{ hours: [NaN] }, /1–12 hours/],
    [{ hour: 6, hours: [7] }, /one of/],
    [{ hours: [6], frames: 2 }, /one of/],
    [{ frames: 1 }, /2–24 frames/],
    [{ frames: 3, every: 0 }, /every/],
    [{ every: 30 }, /Set frames/],
    [{ hours: [6], every: 30 }, /every with frames, not hours/],
  ])
    assert.throws(() => stripOf(options), message)
})
