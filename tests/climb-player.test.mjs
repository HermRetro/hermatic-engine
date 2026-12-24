import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createSimulation, HZ } from '../lib/simulation/index.js'
import { compiled, until } from './support/house.mjs'

const wire = (value) => JSON.parse(JSON.stringify(value))
const landed = ({ player }) => player.ground !== null
const halfway = ({ player }) => player.climb?.at >= 0.5

test('Up climbs the stairs, and letting go stops on them until the player goes on or turns back', () => {
  const sim = createSimulation(compiled())
  const { player } = sim
  assert.deepEqual(
    sim.climbs().map(({ input, to, label, locked }) => [input, to, label, locked]),
    [['up', 'head', 'Go up', false]],
  )
  until(sim, { up: true }, halfway)
  assert.equal(player.ground, null)
  // The feet stay on the line from one end to the other.
  assert.ok(Math.abs(player.x - 120 - (200 - player.y)) < 1e-9 && player.y < 151 && player.y > 148)
  assert.ok(player.vx > 0 && player.vy < 0 && player.dir === 1)
  const { x, y } = player
  for (let i = 0; i < HZ; i++) sim.step({})
  assert.deepEqual([player.x, player.y, player.vx, player.vy], [x, y, 0, 0])
  assert.deepEqual(
    sim.climbs().map(({ input, to }) => [input, to]),
    [
      ['up', 'head'],
      ['down', 'foot'],
    ],
  )
  until(sim, { down: true }, landed)
  assert.deepEqual([player.ground, player.climb, player.x, player.y], ['hall', null, 120, 200])
  assert.equal(player.dir, -1)
  until(sim, { up: true }, landed, 1)
  sim.step({ up: true })
  until(sim, { up: true }, landed)
  assert.deepEqual([player.ground, player.x, player.y], ['landing', 220, 100])
  // Holding up at the top changes nothing.
  const top = wire(player)
  for (let i = 0; i < 30; i++) sim.step({ up: true })
  assert.deepEqual(wire(player), top)
})

test('Left and right walk the stairs but neither starts them nor climbs a ladder', () => {
  const sim = createSimulation(compiled())
  for (let i = 0; i < 60; i++) sim.step({ right: true })
  assert.equal(sim.player.ground, 'hall')

  const stairs = createSimulation(compiled())
  stairs.step({ up: true })
  until(stairs, { right: true }, landed)
  assert.equal(stairs.player.ground, 'landing')
  assert.ok(stairs.player.vx > 0, 'Walking off the top step carries on')

  const ladder = createSimulation(compiled('ladder'))
  until(ladder, { up: true }, halfway)
  const { y } = ladder.player
  for (let i = 0; i < 30; i++) ladder.step({ right: true })
  assert.deepEqual([ladder.player.x, ladder.player.y], [120, y])
})

test('A jump leaves the flight, and the player falls to the floor below', () => {
  for (const via of ['stairs', 'ladder']) {
    const events = []
    const sim = createSimulation(compiled(via), { onEvent: ({ type }) => events.push(type) })
    until(sim, { up: true }, ({ player }) => player.climb?.at > 0.2)
    const { x, y } = sim.player
    sim.step({ jump: true, held: true, left: true })
    assert.equal(sim.player.climb, null)
    assert.ok(sim.player.vy < 0 && sim.player.y < y)
    until(sim, { left: true }, landed)
    assert.equal(sim.player.ground, 'hall')
    assert.ok(sim.player.x < x - 20)
    assert.deepEqual(events, ['jump', 'land'])
  }
})

test('A step or two short of the foot, up walks there first', () => {
  const sim = createSimulation(compiled('ladder', ({ entities }) => (entities[0].x = 106)))
  until(sim, { up: true }, ({ player }) => player.climb !== null)
  assert.equal(sim.player.x, 120)
  const far = createSimulation(compiled('ladder', ({ entities }) => (entities[0].x = 90)))
  assert.deepEqual(far.climbs(), [])
  for (let i = 0; i < 30; i++) far.step({ up: true, down: false })
  assert.deepEqual([far.player.x, far.player.climb], [90, null])
})

test('Every kind of climb reaches the other floor and comes back, and a door is used', () => {
  for (const via of ['stairs', 'steps', 'ladder', 'rope', 'vine', 'lift']) {
    const sim = createSimulation(compiled(via))
    for (const [to, ground] of [
      ['head', 'landing'],
      ['foot', 'hall'],
    ]) {
      let ticks = 0
      for (let input; (input = sim.climbTo(to)); ticks++) sim.step(input)
      assert.equal(sim.player.ground, ground, via + ' to ' + to)
      assert.ok(ticks > 60 && ticks < 480, via + ' takes ' + ticks)
    }
    assert.equal(sim.action(), null)
    assert.equal(sim.climbTo('mat'), null)
  }
  const sim = createSimulation(compiled('door'))
  assert.deepEqual(sim.climbs(), [])
  assert.equal(sim.step({ use: true }).to, 'head')
  assert.equal(sim.player.ground, 'landing')
})

test('A lift carries on by itself until it is sent back', () => {
  const sim = createSimulation(compiled('lift'))
  sim.step({ up: true })
  until(sim, {}, halfway)
  sim.step({ down: true })
  until(sim, {}, landed)
  assert.equal(sim.player.ground, 'hall')
})

test('A gate locks the foot of a flight, and a one-way flight is entered at one end only', () => {
  const gated = createSimulation(
    compiled('stairs', ({ entities }) => {
      entities[1].requires = ['key']
      entities[1].label = 'Up to the attic'
      entities.push({ id: 'key', surface: 'hall', x: 60, kind: 'pickup' })
    }),
  )
  const [climb] = gated.climbs()
  assert.deepEqual([climb.label, climb.locked, climb.reason], ['Up to the attic', true, 'Requires key'])
  gated.step({ up: true })
  assert.deepEqual([gated.player.climb, gated.climbTo('head'), gated.action()], [null, null, null])

  const chute = createSimulation(
    compiled('rope', ({ links, entities }) => {
      links[0] = { ...links[0], from: 'head', to: 'foot', bidirectional: false }
      entities[0].surface = 'landing'
    }),
  )
  assert.deepEqual(
    chute.climbs().map(({ input }) => input),
    ['down'],
  )
  until(chute, { down: true }, ({ player }) => player.ground === 'hall')
  assert.deepEqual(chute.climbs(), [])
})

test('A save on the stairs reloads exactly, and the rest of the run repeats', () => {
  const map = compiled()
  const inputs = [
    [30, {}],
    [50, { up: true }],
    [40, {}],
    [20, { left: true }],
    [1, { waitHours: 5 }],
    [30, { up: true }],
    [1, { jump: true, right: true }],
    [200, { right: true }],
    [90, { left: true }],
  ].flatMap(([ticks, input]) => Array.from({ length: ticks }, () => input))
  const run = createSimulation(map)
  let copy
  for (const [i, input] of inputs.entries()) {
    run.step(input)
    copy?.step(input)
    if (i === 100) {
      assert.ok(run.player.climb.at > 0.2)
      copy = createSimulation(map)
      copy.load(wire(run.save()))
      assert.deepEqual(copy.save(), run.save())
    }
  }
  assert.deepEqual(copy.save(), run.save())
  const replay = createSimulation(map)
  for (const input of inputs) replay.step(input)
  assert.deepEqual(replay.save(), run.save())
  assert.equal(run.player.climb, null)
})

test('A save from before climbing loads, and one on stairs that are gone lands on a floor', () => {
  const map = compiled()
  const sim = createSimulation(map)
  const old = wire(sim.save())
  delete old.player.climb
  sim.step({ up: true })
  sim.load(old)
  assert.equal(sim.player.climb, null)
  assert.equal(sim.player.ground, 'hall')

  until(sim, { up: true }, halfway)
  const saved = wire(sim.save())
  const without = createSimulation(compiled('stairs', (world) => (world.links = [])))
  without.load(saved)
  assert.equal(without.player.climb, null)
  until(without, {}, landed)
  assert.equal(without.player.ground, 'hall')

  for (const climb of [{ link: 'flight', at: 2 }, { link: 4, at: 0.5 }, 'flight'])
    assert.throws(() => sim.load({ ...saved, player: { ...saved.player, climb } }), /climb/)
  assert.throws(
    () => sim.load({ ...saved, player: { ...saved.player, ground: 'hall' } }),
    /Invalid simulation save/,
  )
})

test('A save in the middle of any climb loads though the player can hardly jump', () => {
  for (const via of ['stairs', 'ladder', 'lift']) {
    const map = compiled(via)
    const options = { movement: { jumpSpeed: 40 } }
    const sim = createSimulation(map, options)
    until(sim, { up: true }, halfway)
    assert.ok(sim.player.vy < -40, via)
    const saved = wire(sim.save())
    const copy = createSimulation(map, options)
    copy.load(saved)
    assert.deepEqual(copy.save(), sim.save())
    const { climb, ...falling } = saved.player
    assert.ok(climb)
    assert.throws(() => copy.load({ ...saved, player: falling }), /Invalid simulation save/)
  }
})

test('Stairs that a later map has in another region drop the player to the floor and keep the rest', () => {
  const sim = createSimulation(compiled())
  until(sim, { up: true }, halfway)
  sim.flags.add('opened')
  const moved = createSimulation(
    compiled('stairs', (world) => {
      world.regions.push({ ...world.regions[0], id: 'annex' })
      world.surfaces.push(
        ...world.surfaces.map((floor) => ({ ...floor, id: 'annex-' + floor.id, region: 'annex' })),
      )
      for (const entity of world.entities)
        if (entity.id !== 'mat') entity.surface = 'annex-' + entity.surface
    }),
  )
  moved.load(wire(sim.save()))
  assert.equal(moved.player.climb, null)
  until(moved, {}, landed)
  assert.deepEqual([moved.player.region, moved.player.ground], ['house', 'hall'])
  assert.ok(moved.flags.has('opened'))
})

test('Hours pass on the stairs without moving the player, and changing region leaves them behind', () => {
  const map = compiled('stairs', (world) => {
    world.regions.push({ ...world.regions[0], id: 'yard', kind: 'outdoor', room: undefined })
    delete world.regions[1].room
    world.surfaces.push({ ...world.surfaces[0], id: 'grass', region: 'yard', style: 'ground' })
    world.entities.push(
      { id: 'back', surface: 'landing', x: 260, kind: 'door' },
      { id: 'gate', surface: 'grass', x: 50, kind: 'door' },
    )
    world.links.push({ id: 'way', from: 'back', to: 'gate', bidirectional: true })
  })
  const sim = createSimulation(map)
  until(sim, { up: true }, halfway)
  const before = wire(sim.player)
  sim.step({ waitHours: 6 })
  assert.equal(Math.round(sim.environment.hour), 14)
  assert.deepEqual(wire(sim.player), { ...before, vx: 0, vy: 0 })
  sim.setHour(23)
  until(sim, { up: true }, landed)
  until(sim, { right: true }, ({ player }) => player.x >= 256)
  assert.equal(sim.step({ use: true }).to, 'gate')
  assert.deepEqual([sim.player.region, sim.player.climb, sim.player.ground], ['yard', null, 'grass'])
  assert.deepEqual(sim.climbs(), [])
})
