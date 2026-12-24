import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createSimulation, meets } from '../lib/simulation/index.js'
import { createStory } from '../lib/story/index.js'
import { compileWorld } from '../lib/world/index.js'
import { scene } from './support/states.mjs'

test('every key of a condition must hold, and one the context cannot answer does not', () => {
  const context = {
    flags: new Set(['lens']),
    items: new Set(['oil']),
    restored: new Set(['pier']),
    hour: 23,
    weather: 'rain',
    night: true,
    season: 'winter',
    snow: false,
  }
  const holding = {
    flags: ['lens'],
    without: ['storm'],
    items: ['oil'],
    restored: ['pier'],
    hours: [18, 6],
    weather: ['snow', 'rain'],
    night: true,
    season: ['autumn', 'winter'],
    snow: false,
  }
  const failing = {
    flags: ['lens', 'map'],
    without: ['lens'],
    items: ['rope'],
    restored: ['mill'],
    hours: [6, 23],
    weather: ['clear'],
    night: false,
    season: ['spring'],
    snow: true,
  }
  assert.ok(meets(holding, context))
  assert.ok(meets({}, {}))
  for (const [key, value] of Object.entries(failing)) {
    assert.ok(meets({ [key]: holding[key] }, context), key)
    assert.equal(meets({ ...holding, [key]: value }, context), false, key)
    // Nothing is known, so only a rule about what is absent can hold.
    assert.equal(meets({ [key]: holding[key] }, {}), key === 'without', key)
  }
})

test('entity gates open at the same moments and give the same reasons', () => {
  const climate = { night: false, weather: 'clear', tide: 1 }
  const world = scene()
  const open = {
    day: [{ night: false }, { night: true }, 'Come back during the day'],
    night: [{ night: true }, { night: false }, 'Come back at night'],
    rain: [{ weather: 'rain' }, { weather: 'snow' }, 'Wait for rain'],
    'low-tide': [{ tide: 0.25 }, { tide: 0.26 }, 'Wait for low tide'],
  }
  for (const [when, [held, missed, reason]] of Object.entries(open)) {
    Object.assign(world.entities[1], { label: 'Open', when })
    const prompt = (now) =>
      createSimulation(compileWorld(world), { climate: () => ({ ...climate, ...now }) }).action()
    assert.equal(prompt(held).locked, false, when)
    assert.equal(prompt(missed).reason, reason, when)
  }
})

test('a story names the same blocker for each condition, checked in the same order', () => {
  const when = {
    hours: [20, 6],
    weather: 'rain',
    flags: ['open'],
    unless: ['shut'],
    restored: ['mill'],
    items: { oil: 2 },
  }
  const story = createStory({
    id: 'gates',
    flags: ['open', 'shut'],
    items: ['oil'],
    locations: [{ id: 'mill', restore: { label: 'Mend', set: ['shut'] } }],
    actions: [
      { id: 'try', label: 'Try', when },
      { id: 'unlock', label: 'Unlock', set: ['open'] },
      { id: 'clear', label: 'Clear', clear: ['shut'] },
      { id: 'draw', label: 'Draw', give: { oil: 1 } },
    ],
  })
  const night = { hour: 5.9, weather: 'rain' }
  const reason = (context) => story.check({ type: 'action', id: 'try' }, context).reason
  const act = (type, id) => assert.ok(story.act({ type, id }).ok)
  for (const hour of [undefined, NaN, -1, 24, 6, 19.9])
    assert.deepEqual(reason({ hour, weather: 'rain' }), { code: 'hours' })
  assert.deepEqual(reason({ hour: 20 }), { code: 'weather' })
  assert.deepEqual(reason(night), { code: 'flag', id: 'open' })
  act('action', 'unlock')
  assert.deepEqual(reason(night), { code: 'restoration', id: 'mill' })
  act('restore', 'mill')
  assert.deepEqual(reason(night), { code: 'excluded', id: 'shut' })
  act('action', 'clear')
  act('action', 'draw')
  assert.deepEqual(reason(night), { code: 'item', id: 'oil', required: 2, actual: 1 })
  act('action', 'draw')
  assert.equal(reason(night), undefined)
})
