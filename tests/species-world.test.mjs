import assert from 'node:assert/strict'
import { test } from 'node:test'
import { projectOptions, validateAuthored, validateEcology } from '../lib/authoring/index.js'
import { ecologyOf } from '../lib/ecology/index.js'
import { createSimulation } from '../lib/simulation/index.js'
import { bodies, compileWorld, speciesOf, validateWorld } from '../lib/world/index.js'
import { wilds } from './support/wilds.mjs'

const everywhere = { left: 0, top: -200, right: 1600, bottom: 300 }
const issues = (change) => validateAuthored(wilds(change)).map(({ path, code }) => [path, code])
const play = (world, options) => createSimulation(compileWorld(world), options)

test('a world written only in JSON has living animals', () => {
  const world = JSON.parse(JSON.stringify(wilds()))
  assert.deepEqual([validateWorld(world), validateAuthored(world)], [[], []])
  const sim = play(world, projectOptions(world).simulation)
  const seen = new Map()
  for (let hour = 0; hour < 24; hour++) {
    sim.setHour(hour)
    for (const region of ['shore', 'room'])
      for (const animal of sim.ecology.sample(everywhere, region).fauna) seen.set(animal.id, animal.body)
  }
  assert.deepEqual(Object.fromEntries([...seen].sort()), {
    ash: 'fox',
    croak: 'frog',
    finch: 'songbird',
    gil: 'gull',
    'gull-2': 'gull',
    hoot: 'owl',
    pip: 'hare',
    tabby: 'cat',
  })
})

test('a species takes what it leaves out from its body, and every body is a species of its own', () => {
  const world = wilds()
  assert.deepEqual(bodies.length, 8)
  for (const body of bodies)
    assert.deepEqual([speciesOf(world, body).body, speciesOf(world, body).call], [body, body])
  const fox = speciesOf(world, 'silver-fox')
  assert.deepEqual([fox.body, fox.size, fox.temperament, fox.call], ['fox', 1.2, 'curious', 'fox'])
  assert.deepEqual(fox.hours, speciesOf(world, 'fox').hours)
  // A game from before species named its animals freely, and they were all drawn as hares.
  assert.equal(speciesOf(world, 'heron').body, 'hare')
})

test('an unknown body is rejected by name', () => {
  const [issue, ...rest] = validateWorld(wilds(({ species }) => (species['silver-fox'].body = 'wolf')))
  assert.deepEqual(rest, [])
  assert.equal(issue.severity, 'error')
  assert.equal(issue.path, '$.species.silver-fox.body')
  assert.match(issue.message, /^Expected fox or .*, not "wolf"$/)
  for (const [field, value] of [
    ['size', 2],
    ['temperament', 'fierce'],
    ['hours', [4]],
    ['palette', { coat: 'grey' }],
  ])
    assert.deepEqual(
      validateWorld(wilds(({ species }) => (species['silver-fox'][field] = value))).map(({ path }) =>
        path.split('.').slice(0, 4).join('.'),
      ),
      ['$.species.silver-fox.' + field],
    )
  const same = issues(({ species }) => (species['silver-fox'].hours = [6, 6]))
  assert.deepEqual(same, [['$.species.silver-fox.hours', 'species-hours']])
})

test('perches and burrows that do not exist are reported, and so is one that is no use', () => {
  const fauna = (change) =>
    issues(({ ecology }) =>
      change(Object.fromEntries(ecology.fauna.map((animal) => [animal.id, animal]))),
    )
  const path = (id, at) =>
    `$.ecology.fauna[${wilds().ecology.fauna.findIndex((a) => a.id === id)}].${at}`
  assert.deepEqual(
    fauna(({ gil, pip }) => {
      gil.perches = ['cottage', 'mast']
      pip.burrow = 'hole'
    }),
    [
      [path('pip', 'burrow'), 'unknown-burrow'],
      [path('gil', 'perches[1]'), 'unknown-perch'],
    ],
  )
  assert.deepEqual(
    fauna(({ gil, pip, ash }) => {
      gil.perches = ['meadow']
      pip.burrow = 'fence'
      ash.perches = ['cottage']
    }),
    [
      [path('pip', 'burrow'), 'burrow-out-of-reach'],
      [path('ash', 'perches'), 'ignored-perches'],
      [path('gil', 'perches[0]'), 'unfit-perch'],
    ],
  )
})

test('an ecology names only what the world has', () => {
  assert.deepEqual(
    issues(({ ecology }) => {
      ecology.habitats[0].flora[0].x = 900
      ecology.habitats.push({ id: 'nowhere' })
      ecology.fauna[0].home = 'burrow'
      ecology.fauna[1].migration = { winter: 'south' }
      ecology.fauna[2].id = 'ash'
      ecology.fauna[7].home = 'green'
    }),
    [
      ['$.ecology.habitats[0].flora[0].x', 'plant-outside'],
      ['$.ecology.habitats[4].id', 'unknown-habitat'],
      ['$.ecology.fauna[0].home', 'unknown-home'],
      ['$.ecology.fauna[1].migration.winter', 'unknown-home'],
      ['$.ecology.fauna[2].id', 'duplicate-id'],
      ['$.ecology.fauna[7].home', 'cat-outdoors'],
    ],
  )
  const heron = issues((world) => {
    world.ecology.fauna[0].species = 'heron'
    world.entities.push({
      id: 'old',
      kind: 'wildlife',
      surface: 'path',
      x: 60,
      data: { species: 'heron' },
    })
  })
  assert.deepEqual(
    heron.map(([, code]) => code),
    ['unknown-species', 'unknown-species'],
  )
  const inCode = { fauna: [{ id: 'pip', species: 'hare', home: 'den' }] }
  assert.equal(validateEcology(wilds(), inCode, 'ecology')[0].path, 'ecology.fauna[0].home')
})

test('what an animal is told to do in vain is reported', () => {
  assert.deepEqual(
    issues(({ species, entities, ecology }) => {
      const back = { hermatic: { mount: { as: 'stand', lift: 0, depth: 0.5 } } }
      species.heron = { body: 'gull', call: 'heron' }
      species.mime = { body: 'songbird', call: 'none' }
      entities.push({ id: 'dunes', surface: 'path', x: 1580, kind: 'habitat', radius: 80 })
      entities.push({ id: 'far', surface: 'path', x: 900, kind: 'habitat', data: back })
      ecology.habitats.push({ id: 'dunes', flora: [{ id: 'reed', species: 'reeds', x: 1620 }] })
      ecology.habitats.push({ id: 'far' })
      ecology.fauna[0].id = 'fence'
      Object.assign(ecology.fauna[7], { migration: { winter: 'green' }, burrow: 'warren' })
    }),
    [
      ['$.species.heron.call', 'unknown-call'],
      // The habitat reaches 80 pixels to either side, and the ground ends first.
      ['$.ecology.habitats[4].flora[0].x', 'plant-outside'],
      ['$.ecology.habitats[5].id', 'distant-habitat'],
      ['$.ecology.fauna[0].id', 'shared-id'],
      ['$.ecology.fauna[7].migration', 'ignored-migration'],
      ['$.ecology.fauna[7].burrow', 'ignored-burrow'],
    ],
  )
  // A cat in the open moves and hides like a fox.
  assert.deepEqual(
    issues(({ ecology }) =>
      Object.assign(ecology.fauna[7], {
        home: 'green',
        migration: { winter: 'meadow' },
        burrow: 'cottage',
      }),
    ).map(([, code]) => code),
    ['cat-outdoors', 'burrow-out-of-reach'],
  )
})

test('options given in code win over the ecology of the world', () => {
  const world = wilds()
  const fauna = [{ id: 'solo', species: 'hare', home: 'meadow' }]
  assert.equal(ecologyOf(world, { fauna }).habitats, world.ecology.habitats)
  const sim = play(world, { ecology: { fauna } })
  sim.setHour(13)
  const scene = sim.ecology.sample(everywhere)
  assert.deepEqual([scene.fauna.map(({ id }) => id), scene.habitats.length], [['solo'], 3])
  assert.equal(ecologyOf({}), undefined)
})

test('a reload keeps harvests, restores and friends, and a save from before still loads', () => {
  const world = wilds(({ ecology }) => {
    ecology.habitats[0].degraded = true
    ecology.habitats[1].flora[0].x = 760
  })
  const sim = play(world)
  const reach = (x) => {
    while (Math.abs(sim.player.x - x) > 3) sim.step(sim.player.x < x ? { right: true } : { left: true })
    sim.step({})
  }
  sim.setHour(12)
  reach(420)
  assert.equal(sim.step({ use: true }).ecology, 'restore')
  reach(762)
  assert.equal(sim.step({ use: true }).ecology, 'harvest')
  const saved = JSON.parse(JSON.stringify(sim.save()))
  assert.deepEqual(Object.keys(saved.ecology).sort(), ['changes', 'seed', 'version', 'world'])
  const again = play(world)
  again.load(saved)
  const state = ({ ecology }) => {
    const { habitats, flora } = ecology.sample(everywhere)
    return [
      habitats.find(({ id }) => id === 'green').degraded,
      flora.find(({ id }) => id === 'clover').stage,
    ]
  }
  assert.deepEqual(
    [state(sim), state(again)],
    [
      [false, 'picked'],
      [false, 'picked'],
    ],
  )

  const old = play(world)
  old.load({
    ...saved,
    ecology: {
      version: 1,
      world: 'wilds',
      seed: 19,
      changes: [
        ['green', 0],
        ['pip', 0],
        ['newt', 0],
      ],
    },
  })
  assert.deepEqual(state(old), [false, 'fruit'])
  assert.equal(
    old.ecology.sample(everywhere).fauna.find(({ id }) => id === 'pip')?.friendly ?? true,
    true,
  )
})
