import assert from 'node:assert/strict'
import { test } from 'node:test'
import { z } from 'zod'
import { projectOptions } from '../lib/authoring/index.js'
import { compileWorld } from '../tools/project.mjs'
import { analyze, expedition, journey } from '../tools/cli/expedition.mjs'
import { runScenario } from '../tools/cli/scenario.mjs'
import { registerExpedition } from '../tools/mcp/expedition.mjs'
import starter from '../tools/starter/world.json' with { type: 'json' }

const map = compileWorld(starter)
const entity = (world, id) => world.entities.find((e) => e.id === id)

test('Analysis distinguishes static gate, content and link risks from input evidence', () => {
  const world = structuredClone(starter)
  delete world.links[0].bidirectional
  world.links.push({ ...world.links[0], id: 'copy' }, { id: 'second', from: 'tower', to: 'signal' })
  world.entities.push({ ...entity(world, 'pine'), id: 'copy-tree' })
  entity(world, 'tower').requires = ['never']
  entity(world, 'pier').when = 'day'
  entity(world, 'daisies').data = {
    hermatic: { dialogue: [{ label: 'Exchange', items: ['rare'], flags: ['lost'] }] },
  }
  world.surfaces.push({
    id: 'shelf',
    region: 'island',
    points: [
      [10, 100],
      [800, 100],
    ],
  })
  const result = analyze(compileWorld(world))
  for (const code of [
    'duplicate-link',
    'nondefault-link',
    'one-way-trap',
    'duplicate-scenery',
    'missing-grant',
    'gate-without-action',
    'missing-dialogue-item',
    'missing-dialogue-flag',
    'unreachable-surface',
  ])
    assert.ok(result.counts[code], code)
  assert.equal(result.findings.items.find((x) => x.code === 'one-way-trap').evidence, 'heuristic')
  assert.equal(result.gaps.items[0].surface, 'shelf')
  assert.equal(result.gaps.items[0].width, 790)
  assert.equal(analyze(map).counts['one-way-trap'], undefined)
})

test('An indirect return through a seam rules out a one-way trap', () => {
  const world = structuredClone(starter)
  delete world.links[0].bidirectional
  world.surfaces.push({
    id: 'wing',
    region: 'loft',
    points: [
      [430, 200],
      [430.1, 200],
    ],
  })
  world.entities.push({ id: 'exit', kind: 'door', surface: 'wing', x: 430.1 })
  world.links.push({ id: 'return', from: 'exit', to: 'arrival' })
  assert.equal(analyze(compileWorld(world)).counts['one-way-trap'], undefined)
  world.surfaces.at(-1).points[0][1]++
  assert.equal(analyze(compileWorld(world)).counts['one-way-trap'], 2)
  world.links = []
  assert.equal(analyze(compileWorld(world)).counts['unreachable-region'], 1)
})

test('CLI analysis compares earlier save families, terrain, link checkpoints and progression keys', async () => {
  const world = structuredClone(starter)
  world.seed++
  world.links = []
  world.entities = world.entities.filter((e) => e.id !== 'stairs' && e.id !== 'key')
  world.surfaces[0].points[0][1]++
  entity(world, 'tower').x++
  const result = await expedition(
    'analyze',
    compileWorld(world),
    {},
    new URL('../tools/starter/world.json', import.meta.url),
    { gap: '150' },
  )
  assert.equal(result.gap, 150)
  for (const code of [
    'save-family-changed',
    'save-terrain-changed',
    'save-checkpoint-removed',
    'save-checkpoint-moved',
    'save-grant-removed',
  ])
    assert.equal(result.counts[code], 1, code)
  assert.deepEqual(analyze(map, {}, { baseline: map }).counts, {})
})

test('Starter proofs and locked attempts reproduce from spawn with normal playtest inputs', async () => {
  const result = await expedition('journey', map, {}, 'signal', { ticks: '2000', attempts: '12' })
  assert.deepEqual(result, journey(map, {}, { target: 'signal', ticks: 2000, attempts: 12 }))
  assert.equal(result.found, true)
  const goal = result.routes.items[0]
  assert.equal(goal.id, 'signal')
  assert.equal(goal.steps.filter((step) => step.reload).length, 3)
  assert.ok(goal.steps.some((step) => step.input?.includes('right')))
  assert.ok(!goal.steps.some((step) => step.walk || step.hour))
  const { sim } = runScenario(map, goal.steps)
  assert.deepEqual([...sim.flags], ['lens', 'lit'])
  assert.equal(sim.player.x, goal.x)
  const blocked = result.failures.items.find((row) => row.status === 'locked')
  assert.equal(runScenario(map, blocked.steps).events.at(-1).reason, blocked.reason)
  const sweep = journey(map)
  assert.equal(sweep.coverage.reached, 4)
  assert.equal(sweep.stop, 'frontier-empty')
})

test('Two independent pickups can be combined on a single route', () => {
  const world = structuredClone(starter)
  world.entities.push({ id: 'wick', kind: 'pickup', surface: 'shore', x: 80 })
  entity(world, 'tower').requires.push('wick')
  const island = compileWorld(world)
  const result = journey(island, {}, { target: 'signal' })
  assert.equal(result.found, true)
  const { sim } = runScenario(island, result.routes.items[0].steps)
  assert.deepEqual([...sim.inventory].sort(), ['lens', 'wick'])
})

test('A real held jump and rest reach a night pickup across an isolated gap', () => {
  const world = structuredClone(starter)
  delete world.ecology
  world.surfaces = [
    {
      id: 'shore',
      region: 'island',
      points: [
        [0, 180],
        [200, 180],
      ],
    },
    {
      id: 'far',
      region: 'island',
      points: [
        [260, 180],
        [480, 180],
      ],
    },
  ]
  world.entities = [
    world.entities[0],
    { id: 'goal', surface: 'far', x: 320, kind: 'pickup', when: 'night' },
  ]
  world.links = []
  const island = compileWorld(world)
  assert.equal(analyze(island).counts['unreachable-surface'], 1)
  const result = journey(island, {}, { target: 'goal' })
  assert.equal(result.found, true)
  const { steps } = result.routes.items[0]
  assert.ok(steps.some((s) => s.input?.includes('jump')))
  assert.ok(steps.some((s) => s.rest))
  const { sim } = runScenario(island, steps)
  assert.ok(sim.inventory.has('goal'))
  assert.equal(sim.environment.night, true)
})

test('Budget counts replayed prefixes and preserves a partial input trace without claiming failure', () => {
  const result = journey(map, {}, { ticks: 120 })
  assert.equal(result.stop, 'tick-limit')
  assert.equal(result.budget.ticks, 120)
  const trace = result.failures.items[0]
  assert.equal(runScenario(map, trace.steps).sim.tick, trace.tick)
  assert.equal(journey(map, {}, { attempts: 1 }).stop, 'attempt-limit')
  assert.throws(() => journey(map, {}, { ticks: 180001 }), /ticks/)
  assert.throws(() => journey(map, {}, { attempts: 0 }), /attempts/)
  assert.throws(() => journey(map, {}, { target: 'absent' }), /entity/)
  assert.throws(() => analyze(map, {}, { gap: -1 }), /gap/)
})

test('A state-changing save migration or throwing hook produces a scoped trace', () => {
  const changed = journey(map, { migrateSave: (data) => ({ ...data, flags: [] }) }, { target: 'key' })
  assert.equal(changed.stop, 'reload-changed')
  assert.deepEqual(changed.failures.items[0].changed, ['flags'])
  assert.deepEqual(changed.failures.items[0].steps.at(-1), { reload: true })
  assert.equal(changed.found, false)
  const throwing = journey(
    map,
    {
      migrateSave() {
        throw Error('private detail')
      },
    },
    { target: 'key' },
  )
  assert.equal(throwing.stop, 'reload-error')
  assert.doesNotMatch(JSON.stringify(throwing), /private detail/)
})

test('Read-only tools respect workspace names, drafts, authored dialogue, host hooks and bounds', async () => {
  const methods = {}
  const reads = []
  registerExpedition(
    (id, description, fields, run, mode = 'read') => {
      assert.equal(mode, 'read')
      methods[id] = (args) => run(z.strictObject(fields).parse(args))
    },
    {
      async read(name) {
        reads.push(name)
        return { world: starter }
      },
    },
    {
      readOnly: true,
      workspace: true,
      simulation: { behaviors: { tree: () => ({ label: 'Talk', items: ['seed'] }) } },
    },
  )
  assert.throws(() => methods.world_analyze({}))
  assert.throws(() => methods.game_journey({ name: 'bay', ticks: 999999 }))
  assert.equal((await methods.world_analyze({ name: 'bay' })).interactions, 6)
  const world = structuredClone(starter)
  entity(world, 'signal').data = {
    hermatic: { dialogue: [{ label: 'Shine', items: ['seed'], gives: ['sun'] }] },
  }
  const result = await methods.game_journey({ name: 'bay', world, target: 'signal' })
  assert.equal(result.found, true)
  const { simulation } = projectOptions(world, {
    simulation: { behaviors: { tree: () => ({ label: 'Talk', items: ['seed'] }) } },
  })
  assert.ok(
    runScenario(compileWorld(world), result.routes.items[0].steps, simulation).sim.inventory.has('sun'),
  )
  assert.deepEqual(reads, ['bay'])
  await assert.rejects(
    methods.world_analyze({ name: 'bay', world, baseline: { text: 'a'.repeat(4 * 1024 * 1024) } }),
    /too large/,
  )
})

test('Large reports count omitted rows and keep complete routes', () => {
  const world = structuredClone(starter)
  for (let i = 0; i < 120; i++) world.entities.push({ ...entity(world, 'pine'), id: 'tree-' + i })
  const result = analyze(compileWorld(world))
  assert.equal(result.counts['duplicate-scenery'], 120)
  assert.equal(result.findings.items.length, 64)
  assert.equal(result.findings.omitted, 56)
  entity(world, 'key').id = 'k'.repeat(40000)
  const report = journey(compileWorld(world), {}, { attempts: 1 })
  assert.equal(report.routes.omitted, 1)
  assert.ok(JSON.stringify(report).length < 65536)
})

test('Analysis flags near-vertical walkable segments until a slope limit is set', () => {
  const world = structuredClone(starter)
  world.surfaces.push({
    id: 'cliff',
    region: 'island',
    points: [
      [600, 100],
      [660, 100],
      [670, 50],
      [700, 50],
      [704, 40],
    ],
  })
  const steep = (options) =>
    analyze(compileWorld(world), options).findings.items.filter((f) => f.code === 'steep-segment')
  assert.deepEqual(steep(), [
    {
      code: 'steep-segment',
      evidence: 'heuristic',
      surface: 'cliff',
      region: 'island',
      from: [660, 100],
      to: [670, 50],
      slope: 5,
    },
  ])
  assert.deepEqual(steep({ movement: { maxSlope: 1 } }), [])
  assert.equal(analyze(map).counts['steep-segment'], undefined)
})

test('A journey waits for a prompt that a state brings at night', () => {
  const world = structuredClone(starter)
  const states = [{ when: { night: false }, set: { hidden: true } }]
  world.entities.push(
    { id: 'post', surface: 'shore', x: 200, kind: 'fence', data: { hermatic: { states } } },
    {
      id: 'moth',
      surface: 'shore',
      x: 200,
      kind: 'lantern',
      label: 'Watch the moth',
      grants: ['moth'],
      data: { hermatic: { mount: { as: 'stand', lift: 12, on: 'post' } } },
    },
  )
  const result = journey(compileWorld(world), {}, { target: 'moth' })
  assert.equal(result.found, true)
  assert.ok(result.routes.items[0].steps.some((step) => step.rest))
})

test('A rest longer than a day says how long one may be', () => {
  for (const rest of [25, -1, 'long'])
    assert.throws(() => runScenario(map, [{ rest }]), /Rest for 0 to 24 hours/)
})
