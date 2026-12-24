import assert from 'node:assert/strict'
import { test } from 'node:test'
import { callerIn } from '../lib/shell/calls.js'
import { soundtrack } from '../lib/shell/sound.js'
import { createSimulation } from '../lib/simulation/index.js'
import { compileWorld } from '../lib/world/index.js'

const bounds = { left: 0, top: -120, right: 900, bottom: 270 }

// A tree, a pond and a post by the water, with an owl, a songbird, a gull and a frog.
function marsh({ rain = 0, species } = {}) {
  const at = (id, kind, x, more) => ({ id, kind, surface: 'reeds', x, ...more })
  return compileWorld({
    version: 1,
    id: 'marsh',
    seed: 11,
    spawn: 'start',
    regions: [{ id: 'fen', name: 'Fen', kind: 'outdoor', bounds }],
    surfaces: [
      {
        id: 'reeds',
        region: 'fen',
        points: [
          [0, 180],
          [500, 180],
          [530, 226],
          [700, 226],
          [730, 180],
          [900, 180],
        ],
      },
    ],
    volumes: [
      {
        id: 'pond',
        region: 'fen',
        kind: 'water',
        bounds: { left: 500, top: 188, right: 730, bottom: 226 },
      },
    ],
    entities: [
      at('start', 'spawn', 420),
      at('oak', 'tree', 300),
      at('hut', 'house', 180),
      at('post', 'bollard', 470),
      at('copse', 'habitat', 300, { radius: 90 }),
      at('edge', 'habitat', 500, { radius: 60 }),
    ],
    links: [],
    ...(species && { species }),
    ecology: {
      temperatures: { spring: 15, summer: 20, autumn: 15, winter: 12 },
      precipitation: { spring: rain, summer: rain, autumn: rain, winter: rain },
      habitats: [{ id: 'copse' }, { id: 'edge' }],
      fauna: [
        { id: 'hoot', species: 'owl', home: 'copse', perches: ['oak', 'hut'] },
        { id: 'wren', species: species ? 'mimic' : 'songbird', home: 'copse', perches: ['oak'] },
        { id: 'mew', species: 'gull', home: 'edge', perches: ['post'] },
        { id: 'croak', species: 'frog', home: 'edge' },
      ],
    },
  })
}

// How often each voice is heard at an hour, over many turns of the clock.
function heardAt(map, hour, turns = 400) {
  const sim = createSimulation(map)
  sim.setHour(hour)
  const life = sim.ecology.sample(bounds, 'fen')
  const heard = {}
  for (let slot = 0; slot < turns; slot++) {
    const caller = callerIn(sim, life, slot)
    if (caller) heard[caller.call] = (heard[caller.call] ?? 0) + 1
  }
  return (name) => (heard[name] ?? 0) / turns
}

test('An owl calls by night, a gull by day and a songbird most of all at dawn', () => {
  const map = marsh()
  const [dawn, noon, night] = [6.5, 13, 23].map((hour) => heardAt(map, hour))
  assert.ok(night('owl') > 0.15)
  assert.equal(noon('owl'), 0)
  assert.ok(noon('gull') > 0.1)
  assert.equal(night('gull'), 0)
  assert.ok(dawn('songbird') > 3 * noon('songbird') && noon('songbird') > 0)
  assert.equal(night('songbird'), 0)
})

test('Frogs call after rain far more than in a dry spell', () => {
  const [dry, wet] = [0, 1].map((rain) => heardAt(marsh({ rain }), 21)('frog'))
  assert.ok(wet > 0.3 && dry < 0.2 && dry > 0, `${wet} in the wet, ${dry} in the dry`)
})

test('A species keeps the voice it is given, and one nobody knows stays silent', () => {
  const [croaks, mute] = ['frog', 'brass-band'].map((call) =>
    heardAt(marsh({ species: { mimic: { body: 'songbird', call } } }), 6.5),
  )
  assert.ok(croaks('frog') > 0.05)
  assert.equal(croaks('songbird') + mute('songbird') + mute('brass-band'), 0)
})

// Both players send their sound here, against a host clock the test advances.
function listen(t, map, hour) {
  const heard = []
  let milliseconds = 0
  globalThis.__hermaticAudio = (json) => heard.push({ at: milliseconds / 1000, ...JSON.parse(json) })
  globalThis.__now = () => milliseconds
  t.after(() => {
    delete globalThis.__hermaticAudio
    delete globalThis.__now
  })
  const sim = createSimulation(map)
  sim.setHour(hour)
  const sound = soundtrack(sim)
  const play = (seconds, input = {}) => {
    for (let i = 0; i < seconds * 60; i++) {
      sim.step(input)
      sim.step(input)
      milliseconds += 1000 / 60
      sound.update()
    }
  }
  return { sim, play, heard }
}

test('Through the game calls are seldom, soft and never on top of one another', (t) => {
  const { play, heard } = listen(t, marsh(), 21)
  play(60)
  // An owl has a slow attack and a frog a low croak. The rest of the ambience is water and weather.
  const notes = heard.filter(
    ({ bus, attack, cutoff }) => bus === 'ambience' && (attack === 0.07 || cutoff === 640),
  )
  assert.ok(notes.length > 8)
  assert.ok(notes.every(({ gain }) => gain < 0.08))
  // One turn in three seconds at most. Notes of one call are sent together.
  const starts = [...new Set(notes.map(({ at }) => at))]
  assert.ok(starts.length > 4 && starts.length <= 21, starts.length + ' calls in a minute')
  for (const [i, at] of starts.entries()) {
    const mine = notes.filter((note) => note.at === at)
    const end = at + Math.max(...mine.map(({ delay, duration }) => delay + duration))
    assert.ok(i + 1 === starts.length || starts[i + 1] > end)
  }
})

test('Wings clap once where a bird is put to flight', (t) => {
  const { sim, play, heard } = listen(t, marsh(), 10)
  const save = sim.save()
  const bird = () => sim.ecology.sample(bounds, 'fen').fauna.find(({ id }) => id === 'wren')
  // Find a morning hour with the songbird down on the grass, and run at it.
  let hour = 7
  for (; hour < 18; hour += 0.25) {
    sim.load(save)
    sim.setHour(hour)
    if (bird()?.activity === 'forage') break
  }
  const { x } = bird()
  const claps = () =>
    heard.filter(({ wave, cutoff, duration }) => wave === 'noise' && cutoff === 900 && duration === 0.06)
  const input = x < sim.player.x ? { left: true } : { right: true }
  for (let i = 0; i < 60 && !sim.disturbances.some(({ id }) => id === 'wren'); i++) play(0.1, input)
  assert.ok(sim.disturbances.some(({ kind, id }) => kind === 'flush' && id === 'wren'))
  play(0.1)
  const first = claps().length
  assert.equal(first, 4)
  play(1)
  assert.equal(claps().length, first)
})
