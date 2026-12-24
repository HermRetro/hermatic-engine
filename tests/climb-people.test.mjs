import assert from 'node:assert/strict'
import { test } from 'node:test'
import { validateRoutines } from '../lib/authoring/index.js'
import { createSimulation } from '../lib/simulation/index.js'
import { furnishing, furniture } from '../lib/world/index.js'
import { household, until } from './support/house.mjs'

const wire = (value) => JSON.parse(JSON.stringify(value))
const all = { left: 0, top: -80, right: 480, bottom: 260 }
const person = (sim, id) => sim.actors(all).find((actor) => actor.id === id)
/** Step on and fail when somebody leaps. Returns where they stopped to work. */
function follow(sim, id, ticks, input = () => ({})) {
  const stops = new Map()
  let last = person(sim, id)
  for (let tick = 0; tick < ticks; tick++) {
    sim.step(input(tick))
    const now = person(sim, id)
    assert.ok(Math.hypot(now.x - last.x, now.y - last.y) < 1, id + ' leaps at tick ' + tick)
    if (now.working) stops.set(now.x + ',' + now.y, now.surface)
    last = now
  }
  return stops
}
const seats = (sim) =>
  Object.fromEntries(
    ['ann', 'bo', 'cy'].map((id) => {
      const { seat, x } = person(sim, id)
      return [id, seat ? [seat.on, seat.use, x, seat.y] : null]
    }),
  )

test('People share out the places of a bench, a chair and a bunk, one each', () => {
  const { map, story, world } = household()
  const sim = createSimulation(map, { story, hour: 12 })
  assert.deepEqual(seats(sim), {
    ann: ['bench', 'sit', 289, 7],
    bo: ['bench', 'sit', 311, 7],
    cy: null,
  })
  sim.setHour(2)
  assert.deepEqual(seats(sim), {
    ann: ['bunk', 'sleep', 340, 11],
    bo: ['bunk', 'sleep', 340, 41],
    cy: null,
  })
  // The third sleeps on the floor beside the bunk, and the check says so.
  assert.equal(person(sim, 'cy').activity, 'sleep')
  assert.ok(Math.abs(person(sim, 'cy').x - 340) >= 48)
  assert.deepEqual(
    validateRoutines(world, story)
      .filter(({ code }) => code === 'shared-bed')
      .map(({ path }) => path),
    ['story:$.characters[2].schedule[1].location'],
  )
})

test('A seat is free though its sitter with a home was first put down beside it', () => {
  const { map, story } = household(({ entities }) => {
    entities.find(({ id }) => id === 'cy').x = 291
  })
  const sim = createSimulation(map, { story, hour: 12 })
  assert.equal(person(sim, 'ann').seat.on, 'bench')
  assert.equal(person(sim, 'bo').seat.on, 'bench')
})

test('Nobody takes a place while someone else has it, and shifts can share one', () => {
  const { map, story } = household((world, { characters }) => {
    world.entities.find(({ id }) => id === 'bunk').kind = 'bed'
    characters[0].schedule[1].when = { hours: [20, 2] }
    characters[1].schedule[1].when = { hours: [2, 8] }
    for (const character of characters) delete character.home
  })
  const sim = createSimulation(map, { story, hour: 1 })
  assert.deepEqual(person(sim, 'ann').seat, { on: 'bunk', use: 'sleep', y: 11 })
  sim.setHour(6)
  assert.equal(person(sim, 'bo').seat.on, 'bunk')
  assert.equal(person(sim, 'ann').seat, undefined)
})

test('Whoever sits at a table faces it, and a cook works at the fire', () => {
  const { map, story } = household((world, { characters, locations }) => {
    locations[0].spot = { entity: 'chair' }
    world.entities.push({ id: 'stove', surface: 'landing', x: 60, kind: 'stove' })
    locations.push({ id: 'kitchen', spot: { surface: 'landing', x: 80 } })
    characters[1].schedule[0] = { location: 'kitchen', activity: 'cook' }
  })
  const sim = createSimulation(map, { story, hour: 12 })
  const ann = person(sim, 'ann')
  assert.deepEqual([ann.seat.on, ann.x, ann.dir], ['chair', 366, 1])
  const bo = person(sim, 'bo')
  assert.deepEqual([bo.seat.on, bo.seat.use, bo.x, bo.dir], ['stove', 'work', 73, -1])
})

test('People take the stairs in the open, at the pace the player does', () => {
  const { map, story } = household()
  const sim = createSimulation(map, { story, hour: 7.9 })
  let from = null
  let to = null
  for (let tick = 0; tick < 4000 && to === null; tick++) {
    sim.step({ right: tick < 200 })
    const ann = person(sim, 'ann')
    assert.ok(ann, 'Nobody vanishes on the stairs')
    if (ann.climb) {
      from ??= sim.tick
      assert.ok(Math.abs(ann.x - 120 - (200 - ann.y)) < 1e-6 && ann.walking)
    } else if (from !== null) to = sim.tick
  }
  // 141 pixels of stairs at 0.7 of 48 pixels a second.
  assert.ok(Math.abs(to - from - (Math.hypot(100, 100) / (48 * 0.7)) * 120) < 4)
})

test('Work on both floors is done on one walk, with no leap anywhere on the way', () => {
  const { map, story } = household((world, { characters, locations }) => {
    for (const [id, surface, x] of [
      ['low', 'hall', 100],
      ['foot-lamp', 'hall', 120],
      ['high', 'landing', 240],
    ])
      world.entities.push({ id, surface, x, kind: 'lamp' })
    locations.push({ id: 'round', spot: { surface: 'landing', x: 420 } })
    characters.length = 1
    characters[0].schedule = [
      {
        when: { hours: [18, 24] },
        location: 'round',
        activity: 'tend',
        affects: { kind: 'lamp', radius: 8, set: { lit: true } },
      },
    ]
    delete characters[0].home
  })
  const sim = createSimulation(map, { story, hour: 17.9 })
  let last = person(sim, 'ann')
  const stops = new Set()
  for (let tick = 0; tick < 3000; tick++) {
    sim.step({ right: tick < 300 })
    const now = person(sim, 'ann')
    assert.ok(Math.hypot(now.x - last.x, now.y - last.y) < 1, 'tick ' + tick)
    if (now.working) stops.add(now.x)
    last = now
  }
  assert.deepEqual([...stops], [100, 120, 240])
  assert.deepEqual([last.x, last.y], [420, 100])
  for (const id of ['low', 'foot-lamp', 'high']) assert.equal(person(sim, id).state.lit, true)
})

test('Work right at either end of a flight is done on the floor it is on', () => {
  for (const [from, to, lamp] of [
    ['hall', 'landing', 220],
    ['hall', 'landing', 215],
    ['landing', 'hall', 120],
  ]) {
    const { map, story } = household((world, { characters, locations }) => {
      world.entities.push({ id: 'lamp', surface: to, x: lamp, kind: 'lamp' })
      Object.assign(
        world.entities.find(({ id }) => id === 'ann'),
        { surface: from, x: 40 },
      )
      locations.push({ id: 'round', spot: { surface: to, x: 420 } })
      characters.length = 1
      delete characters[0].home
      characters[0].schedule = [
        {
          when: { hours: [18, 24] },
          location: 'round',
          activity: 'tend',
          affects: { kind: 'lamp', set: { lit: true } },
        },
      ]
    })
    const sim = createSimulation(map, { story, hour: 17.9 })
    const stops = follow(sim, 'ann', 3000, (tick) => ({ right: tick < 300 }))
    assert.deepEqual([...stops.values()], [to], to + ' ' + lamp)
    assert.equal(person(sim, 'lamp').state.lit, true)
  }
})

test('New orders reach someone on a flight, who climbs on from there', () => {
  for (const via of ['stairs', 'ladder', 'lift']) {
    const { map, story } = household((world, story) => {
      const { characters, locations, dialogues } = story
      world.links[0].via = via
      if (via !== 'stairs') world.entities.find(({ id }) => id === 'head').x = 120
      world.entities.find(({ id }) => id === 'mat').x = 300
      locations.push({ id: 'below', spot: { entity: 'foot' } })
      characters.length = 1
      delete characters[0].home
      characters[0].schedule = [
        { when: { flags: ['called'] }, location: 'below' },
        { when: { hours: [8, 20] }, location: 'beds' },
        { location: 'below' },
      ]
      story.flags = ['called']
      dialogues[0].nodes[0].choices = [{ id: 'call', label: 'Come down', set: ['called'] }]
    })
    const talk = { type: 'talk', id: 'chat' }
    const entityBehaviors = { bench: () => ({ label: 'Call', story: talk }) }
    const sim = createSimulation(map, { story, hour: 7.9, entityBehaviors })
    until(sim, {}, () => person(sim, 'ann').climb?.at > 0.5, 6000)
    sim.step({ use: true })
    const { climb } = person(sim, 'ann')
    follow(sim, 'ann', 1200, (tick) => (tick === 0 ? { choose: 'call' } : {}))
    assert.ok(climb && sim.flags.has('called'), via)
    assert.deepEqual([person(sim, 'ann').x, person(sim, 'ann').surface], [120, 'hall'])
  }
})

test('Whoever was held on the stairs walks on over a crate or a pool that lies under them', () => {
  for (const kind of ['solid', 'water']) {
    const { map, story } = household((world) => {
      world.entities.find(({ id }) => id === 'bench').x = 60
      const bounds = { left: 160, right: 200, top: 180, bottom: 200 }
      world.volumes = [{ id: 'crate', region: 'house', kind, bounds }]
    })
    const sim = createSimulation(map, { story, hour: 19.9 })
    until(sim, { up: true }, ({ player }) => player.climb?.at > 0.8)
    let met = 0
    follow(sim, 'ann', 4000, () => {
      met += Number(!!person(sim, 'ann').climb && !!person(sim, 'ann').greeting)
      return {}
    })
    assert.ok(met > 100, 'She waits on the stairs')
    assert.equal(person(sim, 'ann').seat.on, 'bunk')
  }
})

test('A lift stops for a conversation and goes on when it is over', () => {
  const { map, story } = household((world, { characters }) => {
    world.links[0].via = 'lift'
    world.entities.find(({ id }) => id === 'head').x = 120
    world.entities.find(({ id }) => id === 'ann').x = 110
    characters.splice(0, 3, { id: 'ann' })
  })
  const talk = { type: 'talk', id: 'chat' }
  const entityBehaviors = { ann: () => ({ label: 'Talk', story: talk }) }
  const sim = createSimulation(map, { story, hour: 12, entityBehaviors })
  for (let i = 0; i < 6; i++) sim.step({ up: true })
  assert.equal(sim.step({ use: true }).id, 'ann')
  const { y } = sim.player
  for (let i = 0; i < 300; i++) sim.step({})
  assert.deepEqual([sim.player.y, sim.speaker], [y, 'ann'])
  sim.step({ leave: true })
  sim.step({ up: true })
  until(sim, {}, ({ player }) => player.ground === 'landing')
})

test('Someone met on the stairs stops to talk, and goes on from there after a reload', () => {
  const { map, story } = household((world) => {
    const talk = { hermatic: { story: [{ type: 'talk', id: 'chat' }] } }
    world.entities.find(({ id }) => id === 'ann').data = talk
  })
  const options = {
    story,
    hour: 7.9,
    entityBehaviors: {
      ann: () => ({ label: 'Talk', story: { type: 'talk', id: 'chat' } }),
    },
  }
  const sim = createSimulation(map, options)
  until(sim, { up: true }, ({ player }) => player.climb?.at > 0.6)
  until(sim, {}, () => person(sim, 'ann').climb && sim.action()?.id === 'ann', 6000)
  assert.equal(sim.step({ use: true }).label, 'Talk')
  assert.equal(sim.speaker, 'ann')
  assert.deepEqual([sim.climbs(), sim.climbTo('head')], [[], null])
  const [me, ann] = [wire(sim.player), person(sim, 'ann')]
  assert.ok(ann.greeting)
  for (let i = 0; i < 700; i++) sim.step({ up: true, right: true })
  assert.deepEqual([sim.player.climb, person(sim, 'ann').climb], [me.climb, ann.climb])

  const saved = wire(sim.save())
  assert.ok(saved.actors.strays.ann.climb.at > 0)
  const copy = createSimulation(map, options)
  copy.load(saved)
  assert.deepEqual(copy.save(), sim.save())
  for (const each of [sim, copy]) {
    each.step({ leave: true })
    until(each, { up: true }, ({ player }) => player.ground === 'landing')
    for (let i = 0; i < 1600; i++) each.step({ right: true })
  }
  assert.deepEqual(copy.save(), sim.save())
  assert.deepEqual([person(sim, 'ann').seat.on, person(sim, 'ann').climb], ['bench', undefined])

  // Stairs that a later map no longer has put her back on her plan.
  const gone = household((world) => (world.links = []))
  const other = createSimulation(gone.map, { ...options, story: gone.story })
  other.load(saved)
  assert.equal(person(other, 'ann').climb, undefined)
})

test('A bed offers a rest that passes the hours, unless every place in it is taken', () => {
  const { map, story } = household((world, { characters }) => {
    const bunk = world.entities.find(({ id }) => id === 'bunk')
    bunk.data = { hermatic: { rest: { until: 7 } } }
    const bench = world.entities.find(({ id }) => id === 'bench')
    bench.data = { hermatic: { rest: { hours: 2 } } }
    bench.label = 'Sit a while'
    world.entities[0].surface = 'landing'
    world.entities[0].x = 330
    characters.pop()
  })
  const sim = createSimulation(map, { story, hour: 12 })
  assert.deepEqual(sim.action(), { id: 'bunk', label: 'Sleep', locked: false, rest: 19 })
  sim.step({ use: true })
  assert.equal(Math.round(sim.environment.hour), 7)
  assert.equal(sim.environment.day, 1)
  sim.setHour(2)
  assert.deepEqual(sim.action(), {
    id: 'bunk',
    label: 'Sleep',
    locked: true,
    reason: 'Somebody is using it',
    rest: 5,
  })
  const hour = sim.environment.hour
  sim.step({ use: true })
  assert.ok(sim.environment.hour - hour < 0.01)
})

test('One table says what a person can use, whoever draws it', () => {
  for (const [kind, piece] of Object.entries(furniture)) {
    assert.equal(furnishing(kind), piece)
    assert.ok(piece.width > 0 && piece.height > 0 && piece.art, kind)
    for (const { x } of piece.anchors) assert.ok(Math.abs(x) <= piece.width, kind)
  }
  const drawn = { sprite: { colors: { a: '#123456' }, frames: [['a']] }, rest: 14 }
  assert.deepEqual(
    furnishing('sofa', { sofa: drawn }).anchors.map(({ use, y }) => [use, y]),
    [
      ['sit', 14],
      ['sit', 14],
    ],
  )
  assert.equal(furnishing('dragon'), undefined)
  assert.equal(furnishing('constructor'), undefined)
})
