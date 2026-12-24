import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { projectOptions } from '../lib/authoring/index.js'
import { actionCue, groundAt, soundtrack } from '../lib/shell/sound.js'
import { createSimulation } from '../lib/simulation/index.js'
import { compileWorld } from '../lib/world/index.js'
import { PixelCanvas } from '../tools/native/canvas.mjs'
import { standard } from '../tools/native/standard.mjs'
import { basin } from './support/gallery.mjs'
import { ecology, meadow } from './support/meadow.mjs'

const starter = JSON.parse(await readFile(new URL('../tools/starter/world.json', import.meta.url)))
// Rain and snow change the ground of a world with seasons, as the meadow shows.
const { ecology: _, ...dry } = starter
// Texture cutoffs of each footstep material, from the soundscape's surface table.
const textures = { 1800: 'wood', 5100: 'stone', 1400: 'dirt', 950: 'snow', 4400: 'water' }

// Record what the native bridge receives, against a host clock the test advances.
function bridge(t) {
  const messages = []
  let milliseconds = 0
  globalThis.__hermaticAudio = (json) => messages.push(JSON.parse(json))
  globalThis.__now = () => milliseconds
  t.after(() => {
    delete globalThis.__hermaticAudio
    delete globalThis.__now
  })
  return {
    messages,
    advance(ms) {
      milliseconds += ms
    },
  }
}

const footsteps = (messages) =>
  messages
    .filter((m) => m.type === 'note' && m.bus === 'effects' && m.wave === 'noise')
    .map((m) => textures[m.cutoff])

// Step at 120 Hz and present a frame every two ticks, as a 60 Hz display would.
function play(sim, sound, out, frames, input = {}) {
  for (let i = 0; i < frames; i++) {
    sim.step(input)
    sim.step(input)
    out.advance(1000 / 60)
    sound.update()
  }
}

function boardwalk() {
  const bounds = { left: -100, top: -100, right: 500, bottom: 180 }
  return compileWorld({
    version: 1,
    id: 'boardwalk',
    seed: 5,
    spawn: 'start',
    regions: [{ id: 'quay', name: 'Quay', kind: 'outdoor', bounds }],
    surfaces: [
      {
        id: 'deck',
        region: 'quay',
        style: 'deck',
        points: [
          [-100, 100],
          [200, 100],
        ],
      },
      {
        id: 'quay',
        region: 'quay',
        style: 'stone',
        points: [
          [200, 100],
          [500, 100],
        ],
      },
    ],
    entities: [{ id: 'start', kind: 'spawn', surface: 'deck', x: 0 }],
    links: [],
  })
}

test('a walk across a deck and onto stone steps on wood then stone by distance', (t) => {
  const out = bridge(t)
  const events = []
  let sound
  const sim = createSimulation(boardwalk(), {
    onEvent(event) {
      events.push(event.type)
      sound?.event(event)
    },
  })
  sound = soundtrack(sim)
  play(sim, sound, out, 10)
  assert.deepEqual(footsteps(out.messages), [])
  const from = sim.player.x
  while (sim.player.x < 400) play(sim, sound, out, 1, { right: true })
  const steps = footsteps(out.messages)
  const wood = steps.indexOf('stone')
  assert.ok(wood > 3, 'several steps fall on the deck first')
  assert.deepEqual(new Set(steps.slice(0, wood)), new Set(['wood']))
  assert.deepEqual(new Set(steps.slice(wood)), new Set(['stone']))
  // One footfall every 44 pixels walked, whatever the frame rate.
  assert.equal(steps.length, Math.floor((sim.player.x - from) / 44))

  // Jumping and landing cue the soundscape. The landing strikes the stone harder.
  out.messages.length = 0
  play(sim, sound, out, 1, { jump: true, held: true })
  play(sim, sound, out, 80)
  assert.ok(events.includes('jump') && events.includes('land'))
  const jump = out.messages.filter((m) => m.bus === 'effects' && m.wave === 'square')
  assert.deepEqual(
    jump.map((m) => m.hz),
    [260, 392, 523],
  )
  assert.deepEqual(footsteps(out.messages), ['stone'])
})

test('footsteps follow the ground: deck, stone, earth, rooms, caves, snow and water', () => {
  const at = (world, ground, region = world.regions[0].id, water = null) => {
    const sim = createSimulation(compileWorld(world))
    return groundAt(Object.create(sim, { player: { value: { ...sim.player, region, ground, water } } }))
  }
  const room = (backdrop) => ({
    ...dry,
    regions: starter.regions.map((r) => (r.kind === 'interior' ? { ...r, backdrop } : r)),
  })
  assert.equal(at(dry, 'shore'), 'dirt')
  assert.equal(at(dry, 'shore', 'island', 'pool'), 'water')
  assert.equal(at(room('cabin'), 'floor', 'loft'), 'wood')
  assert.equal(at(room('cave'), 'floor', 'loft'), 'stone')
  assert.equal(at(boardwalk().world, 'deck'), 'wood')
  assert.equal(at(boardwalk().world, 'quay'), 'stone')

  const vale = meadow()
  const { simulation } = projectOptions(vale, { ecology })
  const sim = createSimulation(compileWorld(vale), simulation)
  // Summer earth lies under snow by winter.
  sim.step({ waitHours: 24 })
  sim.setHour(13)
  const summer = groundAt(sim)
  for (let day = 0; day < 2; day++) sim.step({ waitHours: 24 })
  sim.setHour(9)
  assert.deepEqual([summer, groundAt(sim)], ['dirt', 'snow'])
})

test('prompts map to door, pickup and locked cues and a conversation opens with its own', (t) => {
  assert.equal(actionCue({ id: 'gate', label: 'Open', locked: true }), 'locked')
  assert.equal(actionCue({ id: 'gate', label: 'Enter', locked: false, to: 'hall' }), 'door')
  assert.equal(actionCue({ id: 'lens', label: 'Take', locked: false }), 'pickup')
  const talk = { id: 'keeper', label: 'Talk', locked: false, story: { type: 'talk', id: 'keeper' } }
  assert.equal(actionCue(talk), undefined)

  const out = bridge(t)
  const sim = createSimulation(compileWorld(starter))
  const sound = soundtrack(sim)
  sound.update()
  out.messages.length = 0
  for (const command of [{ type: 'talk', id: 'keeper' }, { type: 'leave' }])
    sound.event({ type: 'story', tick: sim.tick, command })
  assert.deepEqual(
    out.messages.map((m) => m.hz),
    [523, 659],
  )
})

test('a swimmer sprays on the way in and bobs quietly afterwards', (t) => {
  const out = bridge(t)
  const entries = []
  let sound
  const map = basin('forest', 'woods')
  const sim = createSimulation(compileWorld(map), {
    onEvent(event) {
      if (event.type === 'splash') entries.push(event.tick)
      sound.event(event)
    },
  })
  sound = soundtrack(sim)
  const sprays = () => out.messages.filter((m) => m.type === 'note' && m.hz === 148).length
  for (let i = 0; i < 300 && !sim.player.water; i++)
    play(sim, sound, out, 1, { right: true, jump: i === 0, held: i < 25 })
  assert.ok(sim.player.water)
  // Holding jump at the surface hops out of the water and back in.
  for (let i = 0; i < 240; i++) play(sim, sound, out, 1, { jump: i % 20 === 0, held: true })
  assert.ok(entries.length > 2, entries.length + ' entries')
  assert.equal(sprays(), 1)
})

test('rain fills the mix and going indoors muffles it', (t) => {
  const out = bridge(t)
  let sound
  const sim = createSimulation(compileWorld(starter), {
    climate: () => ({ weather: 'rain', rainIntensity: 1 }),
    onEvent: (event) => sound.event(event),
  })
  sound = soundtrack(sim)
  const mix = () => out.messages.findLast((m) => m.type === 'mix')
  const walk = (x) => {
    while (sim.player.x < x) play(sim, sound, out, 1, { right: true })
    play(sim, sound, out, 10)
  }
  play(sim, sound, out, 10)
  const [, rain] = mix().beds
  assert.ok(rain.gain > 0.03 && rain.cutoff === 10500)

  walk(235)
  sound.action(sim.step({ use: true }))
  walk(390)
  out.messages.length = 0
  sound.action(sim.step({ use: true }))
  play(sim, sound, out, 10)
  assert.equal(sim.player.region, 'loft')
  const door = out.messages.filter((m) => m.type === 'note' && m.bus === 'effects').slice(0, 2)
  assert.deepEqual(
    door.map((m) => m.hz),
    [220, 165],
  )
  const [wind, inside] = mix().beds
  assert.ok(inside.cutoff < 1000 && wind.cutoff < 100)
  // A clear game with no weather leaves the rain bed silent.
  const dry = createSimulation(compileWorld(starter))
  const quiet = soundtrack(dry)
  quiet.update()
  assert.equal(mix().beds[1].gain, 0)
})

test('the native standard player reaches the audio bridge and pausing stops it', (t) => {
  const out = bridge(t)
  for (const name of ['resize', 'remove', 'fill', 'blit']) globalThis['__' + name] = () => {}
  globalThis.__read = (id, x, y, w, h) => new Uint8Array(w * h * 4)
  globalThis.__write = () => {}
  const store = new Map()
  globalThis.localStorage = {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => store.set(key, value),
  }
  t.after(() => {
    for (const name of ['resize', 'remove', 'fill', 'blit', 'read', 'write'])
      delete globalThis['__' + name]
    delete globalThis.localStorage
  })
  const canvas = new PixelCanvas()
  canvas.width = 480
  canvas.height = 270
  const game = standard(dry, {})({ canvas })
  const idle = {}
  const frame = (held = idle, press = idle) => {
    game.step(held, press)
    game.step(held, idle)
    out.advance(1000 / 60)
    game.draw()
  }
  for (let i = 0; i < 4; i++) frame()
  assert.ok(out.messages.some((m) => m.type === 'mix'))
  assert.ok(out.messages.some((m) => m.type === 'note' && m.bus === 'music'))
  for (let i = 0; i < 40; i++) frame({ right: true })
  assert.ok(footsteps(out.messages).includes('dirt'))

  for (const press of [{ pause: true }, { blur: true }]) {
    frame(idle, press)
    assert.equal(out.messages.at(-1).type, 'stop')
    const stopped = out.messages.length
    for (let i = 0; i < 30; i++) frame()
    assert.equal(out.messages.length, stopped)
    frame(idle, { pause: true })
    assert.notEqual(out.messages.at(-1).type, 'stop')
  }

  // The sound key silences the game, which plays on and remembers the choice.
  frame(idle, { map: true })
  assert.equal(out.messages.at(-1).type, 'stop')
  const muted = out.messages.length
  for (let i = 0; i < 40; i++) frame({ right: true })
  const next = standard(starter, {})({ canvas })
  for (let i = 0; i < 4; i++) {
    next.step(idle, idle)
    next.draw()
  }
  assert.equal(out.messages.length, muted)
  frame(idle, { map: true })
  for (let i = 0; i < 4; i++) frame()
  assert.ok(out.messages.length > muted)
  assert.equal(store.get('first-light.save.v1.sound'), 'on')
})
