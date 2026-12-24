import assert from 'node:assert/strict'
import { test } from 'node:test'
import { compileWorld, heightAt } from '../lib/world/index.js'
import { createSimulation, HZ } from '../lib/simulation/index.js'
import { household } from './support/house.mjs'

const bounds = { left: -100, top: -100, right: 400, bottom: 180 }
const field = { id: 'field', kind: 'outdoor', name: 'Field', bounds }
const floor = {
  id: 'path',
  region: 'field',
  points: [
    [-100, 100],
    [300, 100],
  ],
}
const start = { id: 'start', kind: 'spawn', x: 0, surface: 'path' }

function scene(entities = [], extra = {}) {
  return compileWorld({
    version: 1,
    id: 'fixture',
    seed: 17,
    spawn: 'start',
    regions: [field],
    surfaces: [floor],
    links: [],
    ...extra,
    entities: [start, ...entities.map((e) => ({ x: 0, surface: 'path', ...e }))],
  })
}

function run(sim, ticks, input = {}) {
  for (let i = 0; i < ticks; i++) sim.step(input)
}

test('walking follows connected slopes and jumping crosses a gap to a higher platform', () => {
  const map = scene([], {
    surfaces: [
      {
        ...floor,
        points: [
          [-100, 100],
          [20, 100],
        ],
      },
      {
        ...floor,
        id: 'slope',
        points: [
          [20, 100],
          [60, 120],
          [90, 120],
        ],
      },
      {
        ...floor,
        id: 'ledge',
        points: [
          [160, 90],
          [310, 90],
        ],
      },
    ],
  })
  const sim = createSimulation(map)
  run(sim, 44, { right: true })
  assert.equal(sim.player.ground, 'slope')
  assert.equal(sim.player.y, 120)
  sim.step({ jump: true, right: true, held: true })
  assert.equal(sim.player.ground, null)
  run(sim, 95, { right: true, held: true })
  assert.equal(sim.player.ground, 'ledge')
  assert.equal(sim.player.y, 90)
  run(sim, 10)
  assert.equal(sim.player.vx, 0)
})

test('movement tuning is instance-local and a short tap gives a lower jump', () => {
  const map = scene()
  const slow = createSimulation(map, { movement: { speed: 30, gravity: 700, jumpSpeed: 200 } })
  const standard = createSimulation(map)
  run(slow, HZ, { right: true })
  run(standard, HZ, { right: true })
  assert.equal(slow.player.x, 30)
  assert.equal(standard.player.vx, 196)
  slow.step({ jump: true, held: true })
  assert.ok(slow.player.vy > -200 && slow.player.vy < -190)
  const tap = createSimulation(map)
  tap.step({ jump: true })
  standard.step({ jump: true, held: true })
  run(tap, 30)
  run(standard, 30, { held: true })
  assert.ok(tap.player.y > standard.player.y)
  assert.throws(() => createSimulation(map, { movement: { gravity: 0 } }), /Movement/)
})

test('nearest usable prompt wins, locked gates never give rewards, and links restore a local checkpoint', () => {
  const map = scene(
    [
      { id: 'gate', kind: 'door', requires: ['key'], grants: ['entered'], when: 'night' },
      { id: 'key', kind: 'pickup', x: 16 },
      { id: 'back', kind: 'door', surface: 'tile', x: 25, label: 'Leave' },
    ],
    {
      regions: [field, { ...field, kind: 'interior', id: 'room' }],
      surfaces: [
        floor,
        {
          id: 'tile',
          region: 'room',
          points: [
            [0, 120],
            [50, 120],
          ],
        },
      ],
      links: [{ id: 'threshold', from: 'gate', to: 'back', bidirectional: true }],
    },
  )
  const sim = createSimulation(map)
  assert.equal(sim.action().id, 'key')
  assert.deepEqual(sim.step({ use: true }), {
    id: 'key',
    label: 'Collect',
    locked: false,
    grants: ['key'],
    items: ['key'],
  })
  assert.deepEqual([...sim.inventory], ['key'])
  assert.ok(!sim.actors(bounds).some((e) => e.id === 'key'))
  const locked = sim.action()
  assert.match(locked.reason, /night/)
  assert.deepEqual(sim.step({ use: true }), locked)
  assert.deepEqual([...sim.flags], ['key'])
  assert.equal(sim.player.region, 'field')
  sim.setHour(21)
  const prompt = sim.action()
  assert.equal(prompt.locked, false)
  assert.deepEqual(sim.step({ use: true }), prompt)
  assert.equal(sim.player.region, 'room')
  assert.ok(sim.flags.has('entered'))
  run(sim, 26, { right: true })
  assert.equal(sim.player.ground, null)
  run(sim, 50)
  assert.equal(sim.player.x, 25)
  assert.equal(sim.player.ground, 'tile')
  assert.equal(sim.step({ use: true }).label, 'Leave')
  assert.equal(sim.player.ground, 'path')
})

test('ground, radius, day and tie breaking use the same rule in the prompt and on use', () => {
  const sim = createSimulation(
    scene(
      [
        { id: 'b', kind: 'sign', label: 'East', x: 12, when: 'day' },
        { id: 'a', kind: 'sign', label: 'West', x: -12, when: 'day' },
        { id: 'night', kind: 'sign', label: 'Moon', when: 'night' },
        { id: 'outside', kind: 'sign', label: 'Too far', radius: 0, x: 1 },
        { id: 'above', kind: 'sign', label: 'Up', surface: 'upper' },
      ],
      {
        surfaces: [
          floor,
          {
            ...floor,
            id: 'upper',
            points: [
              [-10, 10],
              [20, 10],
            ],
          },
        ],
      },
    ),
    { hour: 17, daySeconds: 0.2 },
  )
  assert.equal(sim.action().id, 'a')
  assert.equal(sim.step({ use: true }).label, 'West')
  assert.equal(sim.environment.hour, 18)
  assert.equal(sim.action().label, 'Moon')
  sim.step({ jump: true })
  assert.equal(sim.action(), null)
  assert.equal(sim.step({ use: true }), null)
})

test('behaviors choose authored routes, can hide actions, and cannot bypass gates', () => {
  const map = scene(
    [
      { id: 'ferry', kind: 'ferry', requires: ['pass'], grants: ['crossed'] },
      { id: 'east', kind: 'pier', x: 100 },
      { id: 'west', kind: 'pier', x: -50 },
      { id: 'prop', kind: 'constructor' },
    ],
    {
      links: [
        { id: 'out', from: 'ferry', to: 'east' },
        { id: 'alternate', from: 'ferry', to: 'west' },
      ],
    },
  )
  const sim = createSimulation(map, {
    behaviors: {
      ferry: ({ environment }) =>
        environment.night ? null : { label: 'Sail', to: 'west', grants: ['aboard'], items: ['ticket'] },
    },
  })
  assert.equal(sim.step({ use: true }).reason, 'Requires pass')
  assert.equal(sim.flags.size, 0)
  sim.flags.add('pass')
  sim.setHour(0)
  assert.equal(sim.action(), null)
  sim.setHour(11)
  assert.equal(sim.step({ use: true }).label, 'Sail')
  assert.equal(sim.player.x, -50)
  assert.deepEqual([...sim.flags], ['pass', 'crossed', 'aboard', 'ticket'])
  assert.deepEqual([...sim.inventory], ['ticket'])
  assert.equal(sim.action(), null)
  const broken = createSimulation(map, { behaviors: { ferry: () => ({ label: 'Bad', to: 'start' }) } })
  assert.throws(() => broken.step({ use: true }), /No connection/)
  assert.equal(broken.tick, 0)
})

test('weather, tides and roaming actors are deterministic even with different camera queries', () => {
  const map = scene(
    [
      { id: 'tide', kind: 'sign', label: 'Check tide', when: 'low-tide' },
      { id: 'bird', kind: 'wildlife', x: 50, radius: 0, data: { roam: 96 } },
      { id: 'guide', kind: 'npc', x: 200, data: { roam: 18 } },
    ],
    {
      surfaces: [
        {
          ...floor,
          points: [
            [-100, 100],
            [0, 100],
            [100, 0],
            [300, 60],
          ],
        },
      ],
    },
  )
  const a = createSimulation(map, { hour: 0, daySeconds: 4 })
  const b = createSimulation(map, { hour: 0, daySeconds: 4 })
  const first = a.actors(bounds)
  const bird = first.find((e) => e.id === 'bird')
  assert.equal(bird.y, heightAt(map.surfaces.get('path'), bird.x))
  assert.ok(
    a.actors({ left: bird.x, right: bird.x, top: bird.y, bottom: bird.y }).some((e) => e.id === 'bird'),
  )
  assert.equal(a.action().locked, false)
  let rain = 0
  let before = bird
  for (let t = 0; t < 4 * HZ; t++) {
    if (a.environment.weather === 'rain') rain++
    if (t === HZ) {
      assert.equal(a.environment.tide, 1)
      assert.equal(a.action().locked, true)
    }
    const now = a.actors(bounds).find((e) => e.id === 'bird')
    assert.ok(now.x === before.x || now.walking || before.walking, 'it moves only on its feet')
    before = now
    a.step({})
    b.step({})
  }
  assert.ok(rain >= (4 * HZ * 2) / 24 && rain <= (4 * HZ * 8) / 24)
  assert.equal(a.environment.day, 1)
  assert.deepEqual(a.environment, b.environment)
  assert.deepEqual(a.actors(bounds), b.actors(bounds))
  assert.notDeepEqual(a.actors(bounds), first)
  assert.throws(() => a.setHour(24), /Hour/)
})

test('JSON save restores an exact mid-air replay, including inventory, environment and checkpoint', () => {
  const map = scene([
    { id: 'stone', kind: 'pickup' },
    { id: 'camp', x: 42, kind: 'checkpoint' },
  ])
  const sim = createSimulation(map)
  sim.step({ use: true })
  run(sim, 27, { right: true })
  assert.equal(sim.step({ use: true }).id, 'camp')
  sim.setHour(23.99)
  sim.step({ jump: true, held: true })
  run(sim, 10, { held: true, right: true })
  const save = JSON.parse(JSON.stringify(sim.save()))
  assert.equal(save.player.ground, null)
  const resumed = createSimulation(map)
  resumed.load(save)
  assert.equal(resumed.save().checkpoint, 'camp')
  for (let t = 0; t < 220; t++) {
    const input = { right: t < 180, held: t < 30 }
    sim.step(input)
    resumed.step(input)
  }
  assert.deepEqual(resumed.save(), sim.save())
  assert.deepEqual(resumed.environment, sim.environment)
  assert.equal(resumed.player.x, 42)
  assert.ok(resumed.inventory.has('stone'))
})

test('malformed or mismatched saves leave prior state unchanged', () => {
  const sim = createSimulation(scene())
  const save = sim.save()
  sim.flags.add('keep')
  const before = sim.save()
  for (const bad of [
    { version: 2 },
    { world: 'other' },
    { seed: 0 },
    { checkpoint: 7 },
    { clock: -1 },
    { tick: 1.5 },
    { inventory: [1] },
    { flags: [''] },
    ...[{ x: NaN }, { y: 5 }, { vy: Infinity }, { ground: 'missing' }, { region: 'elsewhere' }].map(
      (player) => ({ player: { ...save.player, ...player } }),
    ),
  ]) {
    assert.throws(() => sim.load({ ...save, ...bad }), /Invalid simulation save/)
    assert.deepEqual(sim.save(), before)
  }
})

test('crossing steep joins stays grounded even on the first tick of a fresh load', () => {
  for (const end of [20, 180]) {
    for (const join of [0.85, 0.9, 0.95, 1]) {
      const map = scene([], {
        surfaces: [
          {
            ...floor,
            points: [
              [0, 100],
              [join, end],
            ],
          },
          {
            ...floor,
            id: 'other',
            points: [
              [join, end],
              [100, end],
            ],
          },
        ],
      })
      const sim = createSimulation(map, { movement: { speed: 300, jumpSpeed: 250 } })
      sim.step({ right: true })
      assert.equal(sim.player.ground, 'other')
      assert.equal(sim.player.y, end)
      assert.equal(sim.player.landing, 0)
    }
  }
})

test('walkable slope limit prevents climbing a cliff, and geometry is queried only on cache misses', () => {
  const map = scene([], {
    surfaces: [
      {
        ...floor,
        points: [
          [-100, 100],
          [100, 100],
          [110, 0],
        ],
      },
    ],
  })
  let queries = 0
  const sim = createSimulation(
    {
      ...map,
      surfacesIn(...args) {
        queries++
        return map.surfacesIn(...args)
      },
    },
    { movement: { maxSlope: 1 } },
  )
  run(sim, HZ, { right: true })
  assert.ok(sim.player.x > 97 && sim.player.x < 101)
  assert.ok(queries < 4)
  assert.equal(sim.player.ground, 'path')
})

test('coyote jump, landing and respawn hooks are emitted only on transitions', () => {
  const map = scene([], {
    surfaces: [
      {
        ...floor,
        points: [
          [-100, 100],
          [5, 100],
        ],
      },
    ],
  })
  const events = []
  const sim = createSimulation(map, { onEvent: (e) => events.push(e) })
  run(sim, 7, { right: true })
  assert.equal(sim.player.ground, null)
  const saved = sim.save()
  sim.load(saved)
  assert.deepEqual(sim.save(), saved)
  sim.step({ jump: true, held: true, left: true })
  assert.ok(sim.player.vy < 0)
  run(sim, 10, { left: true })
  run(sim, 90)
  assert.equal(sim.player.ground, 'path')
  run(sim, 25, { right: true })
  run(sim, HZ)
  assert.deepEqual(
    events.map((e) => e.type),
    ['jump', 'land', 'respawn'],
  )
  assert.equal(sim.player.x, 0)
  const strict = createSimulation(map, { movement: { coyoteTime: 0 } })
  run(strict, 7, { right: true })
  strict.step({ jump: true })
  assert.ok(strict.player.vy > 0)
})

test('joined paths share prompts but separated platforms do not', () => {
  const map = scene(
    [
      { kind: 'sign', id: 'near', surface: 'east', x: 4, label: 'Cross' },
      { kind: 'sign', id: 'gap', surface: 'west', x: -3, label: 'Wrong' },
    ],
    {
      surfaces: [
        {
          ...floor,
          points: [
            [-2, 100],
            [1, 100],
          ],
        },
        {
          ...floor,
          id: 'east',
          points: [
            [1, 100],
            [20, 101],
          ],
        },
        {
          ...floor,
          id: 'west',
          points: [
            [-20, 100],
            [-3, 100],
          ],
        },
      ],
    },
  )
  const sim = createSimulation(map)
  assert.equal(sim.action().label, 'Cross')
  assert.equal(sim.step({ use: true }).id, 'near')
})

test('rewards and checkpoints are idempotent and permanent landmarks stay visible', () => {
  const map = scene([
    { kind: 'tower', id: 'tower', grants: ['fire'] },
    { kind: 'house', id: 'house', x: 1, label: 'Open', grants: ['fire'] },
    { kind: 'checkpoint', id: 'camp', x: 2 },
  ])
  const sim = createSimulation(map)
  assert.equal(sim.step({ use: true }).id, 'tower')
  assert.equal(sim.step({ use: true }).id, 'camp')
  assert.equal(sim.action(), null)
  assert.deepEqual(
    sim.actors(bounds).map((a) => a.id),
    ['start', 'tower', 'house', 'camp'],
  )
})

test('terrain edits recover the body at the checkpoint without resetting time or progress', () => {
  const entities = [
    { kind: 'pickup', id: 'gem' },
    { kind: 'checkpoint', id: 'camp', x: 15 },
  ]
  const sim = createSimulation(scene(entities))
  sim.step({ use: true })
  sim.step({ use: true })
  run(sim, 30, { right: true })
  const saved = sim.save()
  const changed = scene(entities, {
    surfaces: [
      {
        ...floor,
        points: [
          [-100, 70],
          [300, 70],
        ],
      },
    ],
  })
  const recovered = createSimulation(changed)
  recovered.load(saved)
  assert.equal(recovered.tick, sim.tick)
  assert.equal(recovered.player.x, 15)
  assert.equal(recovered.player.y, 70)
  assert.ok(recovered.inventory.has('gem') && recovered.flags.has('gem'))
  const imported = createSimulation(changed, { migrateSave: (data) => ({ ...data, version: 1 }) })
  imported.load({ ...saved, version: 0 })
  assert.deepEqual(imported.save(), recovered.save())
})

test('retuned movement and a retired checkpoint keep progress and recover the body', () => {
  const entities = [
    { kind: 'pickup', id: 'gem' },
    { kind: 'checkpoint', id: 'camp', x: 15 },
  ]
  const sim = createSimulation(scene(entities))
  sim.step({ use: true })
  sim.step({ use: true })
  run(sim, 30, { right: true })
  const saved = JSON.parse(JSON.stringify(sim.save()))
  assert.equal(saved.player.vx, 196)

  const slower = createSimulation(scene(entities), { movement: { speed: 120 } })
  slower.load(saved)
  assert.equal(slower.player.x, 15)
  assert.equal(slower.player.vx, 0)
  assert.equal(slower.tick, sim.tick)
  assert.ok(slower.inventory.has('gem'))
  // The same tuning still rejects a body that could not have been simulated.
  assert.throws(
    () => sim.load({ ...saved, player: { ...saved.player, vx: 900 } }),
    /player position or contact/,
  )

  const retired = createSimulation(scene([entities[0]]))
  retired.load(saved)
  assert.equal(retired.save().checkpoint, 'start')
  assert.equal(retired.player.x, saved.player.x)
  assert.ok(retired.inventory.has('gem'))
})

test('patrol facing, dwell times and weather ramps replay across arbitrary save points', () => {
  const map = scene([{ kind: 'wildlife', id: 'hare', x: 50, data: { roam: 15 } }])
  const a = createSimulation(map, { daySeconds: 4 })
  const b = createSimulation(map, { daySeconds: 4 })
  let previous
  let stopped = false
  let ramp = false
  const facing = new Set()
  const weather = new Set()
  for (let i = 0; i < 1200; i++) {
    a.step({})
    if (i % 11 === 0) {
      b.load(JSON.parse(JSON.stringify(a.save())))
      assert.deepEqual(a.save(), b.save())
      assert.deepEqual(a.environment, b.environment)
      assert.deepEqual(a.actors(bounds), b.actors(bounds))
    }
    const hare = a.actors(bounds).find((e) => e.id === 'hare')
    if (previous) {
      if (previous.x === hare.x) stopped = true
      else assert.equal(Math.sign(hare.x - previous.x), hare.dir)
    }
    previous = hare
    facing.add(hare.dir)
    const { weather: kind, rainIntensity } = a.environment
    weather.add(kind)
    if (rainIntensity > 0 && rainIntensity < 1) ramp = true
  }
  assert.ok(stopped && ramp)
  assert.equal(weather.size, 2)
  assert.equal(facing.size, 2)
})

test('custom climates, per-entity behaviors and rest commands work without skipping physics', () => {
  const map = scene([{ kind: 'sign', id: 'post', when: 'rain' }])
  const events = []
  const sim = createSimulation(map, {
    hour: 23,
    daySeconds: 24,
    climate: ({ hour }) => ({ weather: hour < 12 ? 'rain' : 'snow' }),
    behaviors: { sign: () => ({ label: 'Sign' }) },
    entityBehaviors: { post: () => ({ label: 'Raining' }) },
    onEvent: (e) => events.push(e),
  })
  assert.equal(sim.action().locked, true)
  sim.step({ waitHours: 2 })
  assert.equal(sim.tick, 1)
  assert.equal(sim.environment.day, 1)
  assert.equal(sim.action().locked, false)
  assert.equal(sim.action().label, 'Raining')
  assert.throws(() => sim.step({ waitHours: -1 }))
  assert.equal(sim.tick, 1)
  sim.setHour(5)
  assert.deepEqual(events, [{ type: 'hour', tick: 1, hour: 5 }])
})

test('Steep interior descents land identically regardless of the cache at the save tick', () => {
  const map = scene([], {
    regions: [{ ...field, bounds: { ...bounds, right: 600, bottom: 450 } }],
    surfaces: [
      {
        ...floor,
        points: [
          [0, 100],
          [300, 250],
          [301, 330],
          [600, 330],
        ],
      },
      {
        ...floor,
        id: 'platform',
        points: [
          [301, 290],
          [500, 290],
        ],
      },
    ],
  })
  function journey(split) {
    let sim = createSimulation(map)
    run(sim, split, { right: true })
    if (split) {
      const save = sim.save()
      sim = createSimulation(map)
      sim.load(save)
    }
    run(sim, 230 - split, { right: true })
    return sim.save()
  }
  const baseline = journey(0)
  for (const split of [99, 115, 135, 150, 160, 180]) assert.deepEqual(journey(split), baseline)
})

test('darkness follows the hour through twilight and a climate that holds night or day', () => {
  const world = scene()
  const darkness = (climate) => {
    const sim = createSimulation(world, climate && { climate })
    return [12, 17, 18, 19.5, 0, 6].map((hour) => {
      sim.setHour(hour)
      return Math.round(sim.environment.darkness * 100) / 100
    })
  }
  const clock = darkness()
  assert.deepEqual(clock, [0, 0, 0.5, 1, 1, 0.5])
  // A climate that repeats the clock ramps with it. One that ignores it holds steady.
  assert.deepEqual(
    darkness(({ hour }) => ({ night: hour >= 18 || hour < 6 })),
    clock,
  )
  assert.deepEqual(new Set(darkness(() => ({ night: true }))), new Set([1]))
  assert.deepEqual(new Set(darkness(() => ({ night: false }))), new Set([0]))
})

test('A rejected climate update leaves time, state and the next weather sample intact', () => {
  const map = scene()
  let fail = false
  const sim = createSimulation(map, {
    climate() {
      if (fail) throw Error('climate')
      return {}
    },
  })
  const past = sim.save()
  sim.step({ right: true, waitHours: 24 })
  const state = sim.save(),
    weather = { ...sim.environment }
  fail = true
  for (const attempt of [
    () => sim.load(past),
    () => sim.setHour(20),
    () => sim.step({ jump: true, waitHours: 22 }),
  ]) {
    assert.throws(attempt, /climate/)
    assert.deepEqual(sim.save(), state)
    assert.deepEqual(sim.environment, weather)
  }
  fail = false
  sim.step({})
  const fresh = createSimulation(map)
  fresh.load(state)
  fresh.step({})
  assert.deepEqual(sim.environment, fresh.environment)
})

test('A steep branch cannot block a walkable fork or pull the player off a crossing', () => {
  for (const branch of [
    [
      [100, 100],
      [110, -100],
    ],
    [
      [100, 100],
      [101, -400],
      [300, -400],
    ],
    [
      [90, 300],
      [110, -100],
      [300, -100],
    ],
  ]) {
    const fork = branch.length === 2
    const surfaces = [
      {
        ...floor,
        points: [
          [0, 100],
          [fork ? 100 : 400, 100],
        ],
      },
      { ...floor, id: 'branch', points: branch },
    ]
    if (fork)
      surfaces.push({
        ...floor,
        id: 'road',
        points: [
          [100, 100],
          [400, 100],
        ],
      })
    for (const order of [surfaces, surfaces.slice().reverse()]) {
      const map = scene([], {
        surfaces: order,
        regions: [{ ...field, bounds: { ...bounds, top: -500, bottom: 400 } }],
      })
      const sim = createSimulation(map, { movement: { maxSlope: 1 } })
      run(sim, 120, { right: true })
      assert.ok(sim.player.x > 150)
      assert.equal(sim.player.y, 100)
    }
  }
})

test('A nearby chest hundreds of pixels above the player stays out of reach', () => {
  const map = scene([{ id: 'chest', kind: 'chest', x: 104, grants: ['treasure'] }], {
    surfaces: [
      {
        ...floor,
        points: [
          [0, 100],
          [100, 100],
          [101, -400],
          [300, -400],
        ],
      },
    ],
    regions: [{ ...field, bounds: { ...bounds, top: -500 } }],
  })
  const sim = createSimulation(map, { movement: { maxSlope: 1 } })
  run(sim, 120, { right: true })
  assert.ok(sim.player.x < 100)
  assert.equal(sim.step({ use: true }), null)
  assert.equal(sim.flags.size, 0)
})

test('Straddling a moderate slope never pins a walker at a fork or crossing', () => {
  for (const crossing of [false, true])
    for (const reverse of [false, true])
      for (let offset = 0; offset < 20; offset++) {
        const main = {
          ...floor,
          points: [
            [0, 100],
            [crossing ? 400 : 100, 100],
          ],
        }
        const branch = {
          ...floor,
          id: 'steep',
          points: crossing
            ? [
                [90, 120],
                [200, -100],
              ]
            : [
                [100, 100],
                [200, -100],
              ],
        }
        const road = {
          ...floor,
          id: 'road',
          points: [
            [100, 100],
            [400, 100],
          ],
        }
        const surfaces = crossing ? [main, branch] : [main, branch, road]
        const map = scene([{ id: 'approach', kind: 'spawn', x: offset / 10 }], {
          spawn: 'approach',
          surfaces: reverse ? surfaces.reverse() : surfaces,
        })
        const sim = createSimulation(map, { movement: { maxSlope: 1 } })
        run(sim, 120, { right: true })
        assert.ok(sim.player.x > 150)
        assert.equal(sim.player.y, 100)
      }
})

const basin = {
  regions: [{ ...field, bounds: { left: -100, top: -100, right: 900, bottom: 400 } }],
  surfaces: [
    {
      ...floor,
      points: [
        [-100, 100],
        [300, 100],
        [350, 200],
        [550, 200],
        [600, 100],
        [900, 100],
      ],
    },
  ],
}
const volume = (id, kind, left, top, right, bottom) => ({
  id,
  region: 'field',
  kind,
  bounds: { left, top, right, bottom },
})

test('a solid block stops a walker, carries a jumper and bumps a head from below', () => {
  const events = []
  const map = scene([], {
    ...basin,
    volumes: [volume('crate', 'solid', 100, 60, 160, 100), volume('lintel', 'solid', 680, 40, 800, 62)],
  })
  const sim = createSimulation(map, { onEvent: ({ type }) => events.push(type) })
  const { player } = sim
  run(sim, 240, { right: true })
  assert.deepEqual([player.x, player.y, player.ground, player.vx], [92, 100, 'path', 0])
  sim.step({ right: true, jump: true, held: true })
  run(sim, 50, { right: true, held: true })
  run(sim, 30)
  assert.deepEqual([player.y, player.ground], [60, 'crate'])
  assert.ok(player.x > 100 && player.x < 160)
  assert.equal(sim.action(), null)

  // A save taken on the block restores the same footing.
  const save = JSON.parse(JSON.stringify(sim.save()))
  const copy = createSimulation(map)
  copy.load(save)
  assert.deepEqual(copy.player, player)
  run(sim, 30, { left: true })
  run(copy, 30, { left: true })
  assert.deepEqual(copy.player, player)
  assert.equal(player.ground, 'crate')
  run(sim, 60, { left: true })
  assert.deepEqual([player.y, player.ground], [100, 'path'])
  // The side of the block is a wall from the west as well.
  run(sim, 120, { right: true })
  assert.equal(player.x, 92)

  // Standing 38 pixels under a lintel leaves 4 pixels of headroom.
  Object.assign(player, { x: 740, y: 100, vx: 0, vy: 0 })
  sim.step({ jump: true, held: true })
  let top = player.y
  for (let i = 0; i < 60; i++) {
    sim.step({ held: true })
    top = Math.min(top, player.y)
  }
  assert.equal(top, 62 + 34)
  assert.deepEqual(
    events.filter((type) => type === 'splash'),
    [],
  )
})

test('water floats a swimmer, lets them dive and hop out, and survives a save', () => {
  const events = []
  const map = scene([], { ...basin, volumes: [volume('pool', 'water', 300, 110, 600, 200)] })
  const sim = createSimulation(map, { onEvent: ({ type }) => events.push(type) })
  const { player } = sim
  // Wading in is still walking until the water reaches past the ankles.
  while (player.x < 304) sim.step({ right: true })
  assert.deepEqual([player.ground, player.water], ['path', null])
  run(sim, 200, { right: true })
  assert.deepEqual([player.ground, player.water], [null, 'pool'])
  assert.deepEqual(events, ['splash'])
  run(sim, 240)
  assert.ok(Math.abs(player.y - 119) < 0.5, 'A resting swimmer floats 9 pixels deep')
  assert.equal(sim.action(), null)

  const save = JSON.parse(JSON.stringify(sim.save()))
  const copy = createSimulation(map)
  copy.load(save)
  assert.deepEqual(copy.player, player)
  run(sim, 200, { down: true })
  run(copy, 200, { down: true })
  assert.deepEqual(copy.player, player)
  assert.deepEqual([player.y, player.ground, player.water], [200, 'path', 'pool'])
  run(sim, 240)
  assert.equal(player.ground, null)

  // Swimming is slower than walking, and a jump at the surface clears the bank.
  const from = player.x
  run(sim, 60, { right: true })
  assert.ok(player.x - from < 65 && player.x - from > 50)
  Object.assign(player, { x: 590, vx: 0 })
  run(sim, 120)
  sim.step({ right: true, jump: true, held: true })
  run(sim, 90, { right: true, held: true })
  run(sim, 60)
  assert.deepEqual([player.y, player.ground, player.water], [100, 'path', null])
  assert.ok(player.x > 600)
  assert.deepEqual(events, ['splash', 'land', 'land'])
})

test('a drained pool drops its swimmer and volumes stay inside their region', () => {
  const pool = volume('pool', 'water', 300, 110, 600, 200)
  const world = { ...basin, volumes: [pool] }
  const sim = createSimulation(scene([], world))
  run(sim, 400, { right: true })
  assert.equal(sim.player.water, 'pool')
  const save = sim.save()
  const drained = createSimulation(scene([], { ...basin, volumes: [] }))
  drained.load(save)
  assert.deepEqual([drained.tick, drained.player.water, drained.player.ground], [400, null, null])
  run(drained, 120)
  assert.deepEqual([drained.player.y, drained.player.ground], [200, 'path'])
  // A block that replaced the footing sends the body back to the checkpoint.
  const filled = createSimulation(
    scene([], { ...basin, volumes: [volume('pool', 'solid', 300, 110, 600, 200)] }),
  )
  run(sim, 200, { down: true })
  assert.equal(sim.player.ground, 'path')
  filled.load(sim.save())
  assert.deepEqual([filled.tick, filled.player.x, filled.player.y], [600, 0, 100])

  const codes = (volumes) => {
    try {
      scene([], { ...basin, volumes })
      return []
    } catch (error) {
      return error.diagnostics.map((d) => d.path + ' ' + d.code)
    }
  }
  assert.deepEqual(
    codes([
      volume('path', 'solid', 0, 0, 10, 10),
      volume('deep', 'water', 0, 0, 10, 900),
      volume('thin', 'solid', 5, 0, 5, 10),
      { ...pool, region: 'missing' },
      pool,
      pool,
    ]),
    [
      '$.volumes[4].id duplicate-id',
      '$.volumes[5].id duplicate-id',
      '$.volumes[0].id duplicate-id',
      '$.volumes[1].bounds out-of-bounds',
      '$.volumes[2].bounds invalid-bounds',
      '$.volumes[3].region unknown-region',
    ],
  )
})

test('What an end of the stairs requires stops the player and not the people who live there', () => {
  const { map, story } = household((world) => {
    for (const { via, from, to } of world.links)
      if (via)
        for (const entity of world.entities)
          if (entity.id === from || entity.id === to)
            Object.assign(entity, { requires: ['key'], when: 'rain' })
  })
  const sim = createSimulation(map, { story, hour: 19.9 })
  const climbing = new Set()
  for (let tick = 0; tick < 40 * HZ; tick++) {
    sim.step({})
    for (const { id, climb } of sim.actors({ left: 0, top: -80, right: 480, bottom: 260 }))
      if (climb) climbing.add(id)
  }
  assert.deepEqual([...climbing].sort(), ['ann', 'bo', 'cy'])
  assert.deepEqual(
    sim.climbs().map(({ input, locked }) => [input, locked]),
    [['up', true]],
  )
})
