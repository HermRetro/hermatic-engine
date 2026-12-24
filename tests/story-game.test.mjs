import assert from 'node:assert/strict'
import { test } from 'node:test'
import { projectOptions, validateAuthored } from '../lib/authoring/index.js'
import { createSimulation } from '../lib/simulation/index.js'
import { compileWorld } from '../lib/world/index.js'
import { explore } from '../tools/cli/explore.mjs'
import { journey } from '../tools/cli/expedition.mjs'
import { runScenario } from '../tools/cli/scenario.mjs'
import { standard } from '../tools/native/standard.mjs'
import { host } from './support/raster.mjs'
import { village } from './support/village.mjs'

const story = {
  id: 'market',
  items: ['tool', 'board', 'shelf'],
  flags: ['open'],
  characters: [{ id: 'maker', name: 'The Maker' }],
  locations: [
    {
      id: 'stall',
      restore: {
        label: 'Install the shelf',
        consume: { shelf: 1 },
        advance: { repair: 'install' },
        set: ['open'],
      },
    },
  ],
  quests: [
    {
      id: 'repair',
      steps: [
        { id: 'build', label: 'Make a shelf' },
        { id: 'install', label: 'Fit it to the stall' },
      ],
    },
  ],
  dialogues: [
    {
      id: 'request',
      label: 'Ask about the stall',
      when: { unless: ['open'] },
      nodes: [
        {
          id: 'offer',
          speaker: 'maker',
          text: 'Can you make a shelf?',
          choices: [
            {
              id: 'help',
              label: 'I can help.',
              advance: { repair: 'inactive' },
              give: { tool: 1 },
              next: 'thanks',
            },
            { id: 'later', label: 'Maybe later.' },
          ],
        },
        { id: 'thanks', speaker: 'maker', text: 'Take this tool.' },
      ],
    },
    {
      id: 'open',
      label: 'Chat',
      when: { flags: ['open'] },
      nodes: [{ id: 'hello', text: 'Business is good.' }],
    },
  ],
  actions: [{ id: 'gather', label: 'Collect a board', give: { board: 1 } }],
  recipes: [
    {
      id: 'shelf',
      label: 'Make a shelf',
      when: { items: { tool: 1 } },
      consume: { board: 2 },
      give: { shelf: 1 },
      advance: { repair: 'build' },
    },
  ],
}

const offers = (...commands) => ({ hermatic: { story: commands.map(([type, id]) => ({ type, id })) } })
const world = {
  version: 1,
  id: 'market',
  seed: 3,
  spawn: 'start',
  regions: [
    {
      id: 'square',
      name: 'Square',
      kind: 'outdoor',
      bounds: { left: 0, top: 0, right: 600, bottom: 270 },
    },
  ],
  surfaces: [
    {
      id: 'street',
      region: 'square',
      points: [
        [0, 200],
        [600, 200],
      ],
    },
  ],
  entities: [
    { id: 'start', surface: 'street', x: 30, kind: 'spawn' },
    {
      id: 'maker',
      surface: 'street',
      x: 90,
      kind: 'npc',
      data: offers(['talk', 'request'], ['talk', 'open']),
    },
    { id: 'pile', surface: 'street', x: 170, kind: 'crate', data: offers(['action', 'gather']) },
    { id: 'bench', surface: 'street', x: 250, kind: 'crate', data: offers(['craft', 'shelf']) },
    { id: 'stall', surface: 'street', x: 330, kind: 'crate', data: offers(['restore', 'stall']) },
    { id: 'gate', surface: 'street', x: 410, kind: 'door', label: 'Enter', requires: ['open'] },
    { id: 'yard', surface: 'street', x: 560, kind: 'door' },
  ],
  links: [{ id: 'way', from: 'gate', to: 'yard' }],
}

function game(events) {
  const { simulation } = projectOptions(world, { story })
  return createSimulation(compileWorld(world), {
    ...simulation,
    onEvent: (event) => events?.push(event),
  })
}

function walk(sim, id) {
  const { x } = sim.map.entities.get(id)
  const input = x < sim.player.x ? { left: true } : { right: true }
  while (Math.abs(sim.player.x - x) > 3) sim.step(input)
  for (let i = 0; i < 30; i++) sim.step({})
}

test('a bound entity opens a conversation that holds the player until it ends', () => {
  const events = []
  const sim = game(events)
  assert.deepEqual(validateAuthored(world), [])
  walk(sim, 'maker')
  assert.deepEqual(sim.action(), {
    id: 'maker',
    label: 'Ask about the stall',
    locked: false,
    story: { type: 'talk', id: 'request' },
  })
  sim.step({ use: true })
  const line = sim.story.line(sim.environment)
  assert.deepEqual([line.name, line.text], ['The Maker', 'Can you make a shelf?'])
  assert.deepEqual(
    line.choices.map((choice) => [choice.command.choice, choice.label, choice.blocked]),
    [
      ['help', 'I can help.', null],
      ['later', 'Maybe later.', null],
    ],
  )
  const { x } = sim.player
  const tick = sim.tick
  for (let i = 0; i < 60; i++) sim.step({ right: true, jump: i === 0, use: i === 5 })
  assert.deepEqual([sim.player.x, sim.action(), sim.tick], [x, null, tick + 60])
  sim.step({ choose: 'missing' })
  assert.equal(sim.story.line().node, 'offer')
  sim.step({ choose: 'help' })
  assert.deepEqual(
    [sim.story.line().node, sim.story.quest('repair'), sim.story.count('tool')],
    ['thanks', 'build', 1],
  )
  assert.ok(sim.flags.has('tool') && sim.inventory.has('tool'))
  sim.step({ leave: true })
  assert.equal(sim.story.line(), null)
  assert.deepEqual(
    events.map(({ type, command }) => [type, command?.type]),
    [
      ['story', 'talk'],
      ['story', 'choose'],
      ['story', 'leave'],
    ],
  )
  sim.step({ right: true })
  assert.ok(sim.player.x > x)
})

test('story progress gates prompts and doors and survives a save', () => {
  const sim = game()
  walk(sim, 'maker')
  sim.step({ use: true })
  sim.step({ choose: 'help' })
  sim.step({ leave: true })
  walk(sim, 'stall')
  assert.equal(sim.action().reason, 'Requires 1 shelf')
  walk(sim, 'gate')
  assert.deepEqual(sim.action(), {
    id: 'gate',
    label: 'Enter',
    locked: true,
    reason: 'Requires open',
    to: 'yard',
  })
  walk(sim, 'bench')
  assert.deepEqual(sim.action(), {
    id: 'bench',
    label: 'Make a shelf',
    locked: true,
    reason: 'Requires 2 board',
  })
  sim.step({ use: true })
  assert.equal(sim.story.count('shelf'), 0)
  walk(sim, 'pile')
  sim.step({ use: true })
  sim.step({ use: true })
  assert.deepEqual([sim.story.count('board'), sim.inventory.has('board')], [2, true])
  walk(sim, 'bench')
  sim.step({ use: true })
  assert.deepEqual(
    [
      sim.story.count('board'),
      sim.story.count('shelf'),
      sim.inventory.has('board'),
      sim.flags.has('shelf'),
    ],
    [0, 1, false, true],
  )
  assert.equal(sim.action().reason, 'Requires 2 board')
  walk(sim, 'stall')
  assert.equal(sim.action().label, 'Install the shelf')
  sim.step({ use: true })
  assert.deepEqual(
    [sim.story.quest('repair'), sim.story.isRestored('stall'), sim.flags.has('open'), sim.action()],
    ['complete', true, true, null],
  )
  walk(sim, 'maker')
  assert.deepEqual(sim.action().story, { type: 'talk', id: 'open' })

  const save = JSON.parse(JSON.stringify(sim.save()))
  assert.deepEqual([save.flags, save.inventory, save.story.flags], [[], [], ['open']])
  const copy = game()
  copy.load(save)
  assert.deepEqual(copy.story.save(), sim.story.save())
  assert.deepEqual([...copy.flags].sort(), [...sim.flags].sort())
  walk(copy, 'gate')
  assert.equal(copy.step({ use: true }).locked, false)
  assert.equal(copy.player.x, 560)

  // A save from before the game had a story starts the story afresh.
  const { story: _, ...older } = save
  copy.load(older)
  assert.deepEqual([copy.story.quest('repair'), copy.flags.has('open')], ['inactive', false])
  // A story the game no longer tells is refused before any progress changes.
  const before = JSON.stringify(sim.save())
  assert.throws(() => sim.load({ ...save, story: { ...save.story, revision: 2 } }), /revision/)
  assert.throws(() => sim.load({ ...save, tick: -1, story: older.story }), /time/)
  assert.equal(JSON.stringify(sim.save()), before)
})

test('a conversation resumes from a save and bindings are checked against the story', () => {
  const sim = game()
  walk(sim, 'maker')
  sim.step({ use: true })
  const copy = game()
  copy.load(JSON.parse(JSON.stringify(sim.save())))
  assert.equal(copy.action(), null)
  copy.step({ choose: 'later' })
  assert.equal(copy.story.line(), null)
  assert.equal(copy.action().label, 'Ask about the stall')

  // Without a story the bound entities are plain scenery.
  const plain = createSimulation(compileWorld(world), projectOptions(world).simulation)
  walk(plain, 'maker')
  assert.deepEqual([plain.action(), plain.story], [null, undefined])

  const entity = (data) => ({ ...world, entities: [world.entities[0], { ...world.entities[1], data }] })
  assert.throws(
    () => projectOptions(entity(offers(['talk', 'rumour'])), { story }),
    /maker offers the unknown story talk rumour/,
  )
  const codes = (data) =>
    validateAuthored(entity({ hermatic: data })).map(({ code, path }) => [code, path])
  const at = '$.entities[1].data.hermatic.story'
  assert.deepEqual(codes({ story: [] }), [['story-commands', at]])
  assert.deepEqual(codes({ story: [{ type: 'choose', id: 'request' }] }), [
    ['story-command', at + '[0].type'],
  ])
  assert.deepEqual(codes({ story: [{ type: 'talk', id: '' }] }), [['story-command', at + '[0].id']])
  assert.deepEqual(codes({ story: [{ type: 'talk', id: 'request', node: 'offer' }] }), [
    ['authored-field', at + '[0].node'],
  ])
  assert.deepEqual(codes({ story: [{ type: 'talk', id: 'request' }], dialogue: [{ label: 'Hello' }] }), [
    ['story-dialogue', at],
  ])
})

test('scripted playtests answer conversations and searches talk their way through', () => {
  const map = compileWorld(world)
  const { simulation } = projectOptions(world, { story })
  const steps = [
    { walk: 'maker' },
    { use: 'maker' },
    { choose: 'help' },
    { reload: true },
    { leave: true },
    { walk: 'pile' },
    { use: 'pile' },
    { use: 'pile' },
    { walk: 'bench' },
    { use: 'bench' },
    { walk: 'stall' },
    { use: 'stall' },
    { has: 'open' },
    { walk: 'gate' },
    { use: 'gate' },
  ]
  const { sim } = runScenario(map, steps, simulation)
  assert.deepEqual([sim.player.x, sim.story.quest('repair')], [560, 'complete'])
  const fails = (extra, message) =>
    assert.throws(() => runScenario(map, [{ walk: 'maker' }, ...extra], simulation), message)
  fails([{ leave: true }], /No conversation is open/)
  fails([{ use: 'maker' }, { choose: 'haggle' }], /No reply haggle at request offer/)
  fails([{ use: 'maker' }, { walk: 'pile' }], /Could not walk to pile/)

  const found = explore(map, 'maker', simulation)
  assert.equal(found.found, true)
  assert.deepEqual(found.steps, [
    { walk: 'maker' },
    { use: 'maker' },
    { choose: 'help' },
    { leave: true },
  ])
  assert.equal(found.story.quests[0].stage, 'build')
  const trip = journey(map, simulation, { target: 'bench' })
  assert.equal(trip.found, true)
  const route = trip.routes.items.find(({ id }) => id === 'bench').steps
  assert.ok(route.some((step) => step.choose === 'help'))
  assert.equal(route.filter((step) => step.use === 'pile').length, 2)
})

test('a villager stays put while their conversation is open and walks on without a jump', () => {
  const village = compileWorld({
    version: 1,
    id: 'chat',
    seed: 5,
    spawn: 'start',
    regions: [
      {
        id: 'lane',
        name: 'Lane',
        kind: 'outdoor',
        bounds: { left: 0, top: -60, right: 960, bottom: 270 },
      },
    ],
    surfaces: [
      {
        id: 'road',
        region: 'lane',
        points: [
          [0, 200],
          [960, 200],
        ],
      },
    ],
    entities: [
      { id: 'start', surface: 'road', x: 240, kind: 'spawn' },
      {
        id: 'sol',
        surface: 'road',
        x: 240,
        kind: 'npc',
        data: { roam: 60, hermatic: { story: [{ type: 'talk', id: 'chat' }] } },
      },
    ],
    links: [],
  })
  const story = {
    id: 'chat',
    characters: [{ id: 'sol' }],
    dialogues: [{ id: 'chat', label: 'Talk', nodes: [{ id: 'start', speaker: 'sol', text: 'Nets.' }] }],
  }
  const { simulation } = projectOptions(village.world, { story })
  const sim = createSimulation(village, simulation)
  const where = (s) =>
    s.actors({ left: 0, right: 960, top: -60, bottom: 270 }).find((e) => e.id === 'sol').x
  while (sim.action()?.id !== 'sol') assert.ok(sim.step({}) === null && sim.tick < 1200)
  sim.step({ use: true })
  assert.ok(sim.story.save().conversation)
  const stopped = where(sim)
  const saved = sim.save()
  for (let i = 0; i < 600; i++) {
    sim.step({})
    assert.equal(where(sim), stopped)
  }
  // A reload in the middle of the conversation keeps the villager where they stopped.
  const reloaded = createSimulation(village, simulation)
  reloaded.load(JSON.parse(JSON.stringify(saved)))
  assert.equal(where(reloaded), stopped)
  for (let i = 0; i < 600; i++) reloaded.step({})
  assert.deepEqual(reloaded.save(), sim.save())

  sim.step({ leave: true })
  assert.equal(sim.story.save().conversation, null)
  let previous = where(sim)
  assert.ok(Math.abs(previous - stopped) < 1)
  const moved = new Set()
  for (let i = 0; i < 1200; i++) {
    sim.step({})
    const x = where(sim)
    assert.ok(Math.abs(x - previous) < 1, 'The villager jumped from ' + previous + ' to ' + x)
    moved.add(x)
    previous = x
  }
  assert.ok(moved.size > 100)
  const resumed = createSimulation(village, simulation)
  resumed.load(JSON.parse(JSON.stringify(sim.save())))
  assert.equal(where(resumed), previous)
  assert.throws(() => resumed.load({ ...sim.save(), actors: { paused: { sol: -1 } } }), /actors.paused/)
  // A save from before villagers paused still loads, with the patrol on its own clock.
  const { actors, ...older } = sim.save()
  assert.ok(actors.paused.sol > 600)
  resumed.load(older)
  assert.notEqual(where(resumed), previous)
})

test('The native game saves after a reply, not only when a prompt opens', (t) => {
  host(t)
  const saves = new Map()
  globalThis.localStorage = {
    getItem: (key) => saves.get(key) ?? null,
    setItem: (key, v) => saves.set(key, v),
  }
  t.after(() => delete globalThis.localStorage)
  const { world, story } = village()
  world.entities.find(({ id }) => id === 'arrival').x = 420
  const canvas = Object.assign(document.createElement('canvas'), { width: 480, height: 270 })
  const game = standard(world, { story, simulation: { hour: 10 } })({ canvas })
  const flags = () => JSON.parse(saves.get('lane.save.v1')).story
  for (let i = 0; i < 5; i++) game.step({}, {})
  game.step({}, { use: true })
  assert.ok(flags().conversation, 'saved as it opens')
  game.step({}, { use: true })
  assert.ok(!game.inspect().story.conversation)
  assert.ok(!flags().conversation, 'and as it ends')
})
