import assert from 'node:assert/strict'
import { test } from 'node:test'
import { authoredOptions, projectOptions } from '../lib/authoring/index.js'
import { createSimulation } from '../lib/simulation/index.js'
import { compileWorld } from '../lib/world/index.js'
import { scene } from './support/states.mjs'

const view = { left: 100, top: 0, right: 500, bottom: 270 }
const start = (world, options) => createSimulation(compileWorld(world), options)
const seen = (sim, id = 'beacon', bounds = view) => sim.actors(bounds).find((e) => e.id === id)
const press = (sim) => sim.step({ use: true })
const reload = (world, sim, options) => {
  const next = start(world, options)
  next.load(JSON.parse(JSON.stringify(sim.save())))
  return next
}

test('a beacon goes from dark to lit when its flag is granted and stays lit after a reload', () => {
  const world = scene({
    states: [
      { when: { flags: ['relit'] }, set: { lit: true, label: 'Look out to sea' } },
      { when: {}, set: { lit: false } },
    ],
  })
  Object.assign(world.entities[1], { label: 'Light the beacon', grants: ['relit'] })
  const { simulation, art } = authoredOptions(world)
  assert.deepEqual(art, {})
  const sim = start(world, simulation)
  const dark = seen(sim)
  assert.deepEqual(dark.state, { lit: false })
  assert.equal(seen(sim), dark, 'one object per state, so a renderer can cache by it')
  assert.equal(press(sim).label, 'Light the beacon')
  assert.deepEqual(seen(sim).state, { lit: true, label: 'Look out to sea' })
  assert.equal(seen(sim).label, 'Look out to sea')
  assert.deepEqual(Object.keys(sim.save()).sort(), Object.keys(start(scene()).save()).sort())
  assert.equal(seen(reload(world, sim, simulation)).state.lit, true)
})

test('the action finder offers the label of the state that holds', () => {
  const world = scene({ states: [{ when: { hours: [18, 6] }, set: { label: 'Listen' } }] })
  world.entities[1].label = 'Look'
  const sim = start(world)
  assert.equal(sim.action().label, 'Look')
  sim.setHour(20)
  assert.equal(sim.action().label, 'Listen')
})

test('the hour, night and weather change a state as soon as they change', () => {
  const world = scene({
    states: [
      { when: { weather: ['rain'] }, set: { variant: 'wet' } },
      { when: { night: true, hours: [20, 24] }, set: { variant: 'evening' } },
      { when: { night: true }, set: { variant: 'dark' } },
    ],
  })
  let weather = 'clear'
  const options = { climate: () => ({ weather }) }
  const sim = start(world, options)
  assert.equal(seen(sim).state, undefined)
  sim.setHour(18)
  assert.equal(seen(sim).state.variant, 'dark')
  sim.setHour(20)
  assert.equal(seen(sim).state.variant, 'evening')
  assert.equal(seen(reload(world, sim, options)).state.variant, 'evening')
  weather = 'rain'
  sim.step({})
  assert.equal(seen(sim).state.variant, 'wet')
})

const story = {
  id: 'repairs',
  flags: ['asked'],
  items: ['lens'],
  locations: [{ id: 'tower', restore: { label: 'Mend', consume: { lens: 1 } } }],
  actions: [{ id: 'ask', label: 'Ask', when: { unless: ['asked'] }, set: ['asked'], give: { lens: 1 } }],
}

test('a story flag, a held item and a restored location each change a state', () => {
  const world = scene({
    story: [
      { type: 'action', id: 'ask' },
      { type: 'restore', id: 'tower' },
    ],
    states: [
      { when: { restored: ['tower'] }, set: { lit: true } },
      { when: { items: ['lens'], flags: ['asked'] }, set: { variant: 'open' } },
      { when: { without: ['asked'] }, set: { lit: false } },
    ],
  })
  const { simulation } = projectOptions(world, { story })
  const sim = start(world, simulation)
  assert.deepEqual(seen(sim).state, { lit: false })
  press(sim)
  assert.deepEqual(seen(sim).state, { variant: 'open' })
  const untouched = reload(world, sim, simulation)
  press(sim)
  assert.deepEqual(seen(sim).state, { lit: true })
  assert.deepEqual(seen(reload(world, sim, simulation)).state, { lit: true })
  assert.deepEqual(seen(untouched).state, { variant: 'open' })
  // A save from before the repair takes it back.
  sim.load(untouched.save())
  assert.deepEqual(seen(sim).state, { variant: 'open' })
})

test('a tended habitat counts as restored and the season and snow come from the ecology', () => {
  const world = scene({
    states: [
      { when: { restored: ['post'] }, set: { variant: 'tended' } },
      { when: { season: ['winter'], snow: true }, set: { variant: 'snowed in' } },
      { when: { season: ['autumn'], snow: false }, set: { variant: 'green' } },
    ],
  })
  world.links = []
  world.entities[2].x = 340
  const options = {
    ecology: {
      seasonDays: 1,
      habitats: [{ id: 'post', degraded: true }],
      precipitation: { spring: 0, summer: 0, autumn: 0, winter: 1 },
    },
  }
  const sim = start(world, options)
  assert.equal(seen(sim).state, undefined)
  // Days pass from spring to a dry autumn afternoon, then into the winter snow.
  for (const waitHours of [24, 24, 6]) sim.step({ waitHours })
  assert.equal(seen(sim).state.variant, 'green')
  sim.step({ waitHours: 24 })
  assert.equal(seen(sim).state.variant, 'snowed in')
  while (sim.player.x < 335) sim.step({ right: true })
  assert.equal(press(sim).ecology, 'restore')
  assert.equal(seen(sim).state.variant, 'tended')
  assert.equal(seen(reload(world, sim, options)).state.variant, 'tended')
})

test('hidden entities are not drawn and offer no action, nor does anything they hold up', () => {
  const world = scene({ states: [{ when: { without: ['built'] }, set: { hidden: true } }] })
  world.entities[1].label = 'Ring'
  world.entities.push({
    id: 'lantern',
    surface: 'path',
    x: 300,
    kind: 'lamp',
    label: 'Read the sign',
    data: { hermatic: { mount: { as: 'hang', lift: 40, on: 'beacon' } } },
  })
  const sim = start(world, authoredOptions(world).simulation)
  assert.equal(sim.action(), null)
  assert.equal(press(sim), null)
  assert.equal(seen(sim), undefined)
  assert.equal(seen(sim, 'lantern'), undefined)
  sim.flags.add('built')
  assert.equal(sim.action().label, 'Ring')
  assert.ok(seen(sim) && seen(sim, 'lantern'))
})

test('scenery keeps to its parallax, holds no prompt and never leaves early', () => {
  const world = scene({ mount: { as: 'stand', lift: 0, depth: 0.25 } })
  const sim = start(world)
  assert.equal(sim.action(), null)
  // Whoever looks for something near the player never finds what is only painted behind it.
  assert.equal(seen(sim), undefined)
  // A quarter of the speed keeps it in view four times as far.
  for (const [middle, shown] of [
    [300, true],
    [1090, true],
    [1190, false],
  ]) {
    const bounds = { left: middle - 200, right: middle + 200, top: 900, bottom: 1000 }
    assert.equal(
      sim.scenery(bounds).some(({ id }) => id === 'beacon'),
      shown,
      String(middle),
    )
  }
  assert.equal(sim.actors(view, 'hill').length, 1)
})

test('a roaming villager keeps walking while its state changes', () => {
  const world = scene({ states: [{ when: { night: true }, set: { variant: 'lantern' } }] })
  Object.assign(world.entities[1], { kind: 'npc' })
  world.entities[1].data.roam = 60
  const plain = structuredClone(world)
  delete plain.entities[1].data.hermatic
  const [a, b] = [start(world), start(plain)]
  for (const sim of [a, b]) {
    for (let i = 0; i < 300; i++) sim.step({})
    sim.setHour(22)
  }
  assert.deepEqual(seen(a).state, { variant: 'lantern' })
  const { x, y, dir } = seen(b)
  assert.deepEqual([seen(a).x, seen(a).y, seen(a).dir], [x, y, dir])
})

test('states, mounts and kind art leave the terrain stamp and old saves alone', () => {
  const plain = scene()
  const rich = scene({
    states: [{ when: { night: true }, set: { hidden: true } }],
    mount: { as: 'stand', lift: 0 },
  })
  rich.art = { beacon: { sprite: { colors: { a: '#ffffff' }, frames: [['a']] } } }
  const old = start(plain)
  for (let i = 0; i < 40; i++) old.step({ right: true })
  assert.equal(start(rich).save().terrain, old.save().terrain)
  assert.deepEqual(reload(rich, old).save(), old.save())
})

test('what hangs from a pickup goes when it is taken, and the furthest holder hides a whole stack', () => {
  const on = (holder, more) => ({ mount: { as: 'stand', lift: 8, on: holder }, ...more })
  const world = scene()
  world.entities.push(
    { id: 'crate', surface: 'path', x: 310, kind: 'pickup', grants: ['oil'] },
    { id: 'jar', surface: 'path', x: 310, kind: 'lantern', data: { hermatic: on('crate') } },
    { id: 'moth', surface: 'path', x: 310, kind: 'sign', data: { hermatic: on('jar') } },
  )
  const sim = start(world)
  assert.ok(seen(sim, 'crate') && seen(sim, 'jar') && seen(sim, 'moth'))
  while (sim.action()?.id !== 'crate') sim.step({ right: true })
  press(sim)
  assert.deepEqual([...sim.inventory], ['oil'])
  for (const id of ['crate', 'jar', 'moth']) assert.equal(seen(sim, id), undefined, id)
  const states = [{ when: { flags: ['oil'] }, set: { hidden: true } }]
  Object.assign(world.entities.at(-3), { kind: 'barrel', data: { hermatic: { states } } })
  const again = start(world)
  assert.ok(seen(again, 'moth'))
  again.flags.add('oil')
  assert.equal(seen(again, 'moth'), undefined)
})

test('without an ecology snow lies while it falls, and only a habitat counts as restored', () => {
  const world = scene({ states: [{ when: { snow: true }, set: { variant: 'white' } }] })
  let weather = 'rain'
  const sim = start(world, { climate: () => ({ weather }) })
  assert.equal(seen(sim).state, undefined)
  weather = 'snow'
  sim.step({})
  assert.equal(seen(sim).state.variant, 'white')

  world.links = []
  world.entities[1].data.hermatic.states = [
    { when: { restored: ['berry'] }, set: { variant: 'picked' } },
  ]
  world.entities[2].x = 300
  const flora = [{ id: 'berry', species: 'bramble', fruit: 'spring', regrowDays: 1 }]
  const meadow = start(world, { ecology: { habitats: [{ id: 'post', flora }] } })
  let picked
  for (let i = 0; i < 80 && picked !== 'harvest'; i++) picked = meadow.step({ use: true }).ecology
  assert.equal(picked, 'harvest')
  assert.equal(seen(meadow).state, undefined)
})

test('a hidden habitat offers and shows nothing, and none can stand in the distance', () => {
  const world = scene()
  world.links = []
  const states = [{ when: { flags: ['drained'] }, set: { hidden: true } }]
  Object.assign(world.entities[2], { x: 300, data: { hermatic: { states } } })
  const options = { ecology: { habitats: [{ id: 'post', degraded: true }] } }
  const sim = start(world, options)
  const patches = () => sim.ecology.sample(view, 'quay').habitats.length
  assert.deepEqual([sim.action()?.label, patches()], ['Restore', 1])
  sim.flags.add('drained')
  assert.deepEqual([sim.action()?.label, patches()], [undefined, 0])
  world.entities[2].data.hermatic = { mount: { as: 'stand', lift: 0, depth: 0.5 } }
  assert.throws(() => start(world, options), /habitat in the distance: post/)
})
