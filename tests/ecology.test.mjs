import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createClimate, createEcology, seasons } from '../lib/ecology/index.js'
import { createSimulation } from '../lib/simulation/index.js'
import { compileWorld, heightAt } from '../lib/world/index.js'

const bounds = { left: -200, right: 500, top: -200, bottom: 200 }
const map = compileWorld({
  version: 1,
  id: 'meadow',
  seed: 2,
  spawn: 'start',
  regions: ['field', 'bay'].map((id) => ({ id, name: id, kind: 'outdoor', bounds })),
  surfaces: [
    {
      id: 'bank',
      region: 'field',
      points: [
        [-200, 0],
        [100, 0],
        [140, -180],
        [180, 0],
        [500, 0],
      ],
    },
    {
      id: 'bridge',
      region: 'field',
      points: [
        [-50, -4],
        [50, -4],
      ],
    },
    {
      id: 'dune',
      region: 'bay',
      points: [
        [-200, 0],
        [500, 70],
      ],
    },
  ],
  entities: [
    { id: 'start', kind: 'spawn', surface: 'bank', x: 0 },
    { id: 'pool', kind: 'habitat', surface: 'bank', x: 0, radius: 60 },
    { id: 'ledge', kind: 'habitat', surface: 'bridge', x: 0 },
    { id: 'hill', kind: 'habitat', surface: 'bank', x: 100, radius: 50 },
    { id: 'cove', kind: 'habitat', surface: 'dune', x: 50, radius: 60 },
  ],
  links: [],
})
const weather = {
  seasonDays: 2,
  temperatures: { spring: 20, summer: 22, autumn: 16, winter: -30 },
  precipitation: { spring: 1, summer: 1, autumn: 1, winter: 1 },
}
const pool = {
  id: 'pool',
  water: { y: 10, runoff: 2, tide: 4 },
  flora: [{ id: 'berry', species: 'bramble', fruit: 'spring', regrowDays: 1 }],
}
const hare = { id: 'pip', species: 'hare', home: 'pool', migration: { winter: 'cove' } }
function start(options = {}) {
  const eco = createEcology(map, {
    ...weather,
    habitats: [pool, { id: 'cove' }],
    fauna: [hare],
    ...options,
  })
  const sim = createSimulation(map, { hour: 9, climate: eco.climate })
  const frame = (region, view = bounds) => eco.sample(sim, view, region)
  return { eco, sim, frame }
}

function rest(sim, days) {
  for (let i = 0; i < days; i++) sim.step({ waitHours: 24 })
  sim.setHour(9)
}

test('season boundaries, seeded fronts and accumulated ground conditions survive random seeks', () => {
  const climate = createClimate(2, weather)
  const other = createClimate(3, weather)
  for (const [i, season] of seasons.entries()) {
    const day = i * 2
    const first = climate({ day, hour: 0 })
    assert.equal(first.season, season)
    assert.equal(first.seasonProgress, 0)
    assert.equal(climate({ day: day + 1, hour: 23.99 }).season, season)
  }
  const time = { day: 7, hour: 9.35 }
  const winter = climate(time)
  assert.equal(winter.weather, 'snow')
  assert.equal(winter.rainIntensity, 0)
  assert.ok(winter.snowIntensity > 0 && winter.snow > 0 && winter.ice > 0.65)
  assert.notEqual(winter.wind, other(time).wind)
  assert.equal(climate({ day: 8, hour: 0 }).season, 'spring')
  const spring = climate({ day: 8, hour: 9 })
  assert.ok(spring.temperature > 0 && spring.snow > 0 && spring.wetness > 0)
  assert.equal(climate({ day: 9, hour: 9 }).snow, 0)
  climate({ day: 10000000000, hour: 22 })
  assert.deepEqual(climate(time), winter)
  const dry = createClimate(2, { precipitation: Object.fromEntries(seasons.map((s) => [s, 0])) })
  assert.equal(dry(time).weather, 'clear')
  assert.equal(dry(time).wetness, 0)
})

test('simulation waits, tides, runoff, freeze and migration agree without any offscreen steps', () => {
  const { eco, sim, frame } = start()
  rest(sim, 1)
  const { climate, habitats, fauna } = frame()
  assert.equal(sim.environment.weather, 'rain')
  assert.equal(sim.environment.rainIntensity, climate.rainIntensity)
  assert.equal(habitats[0].water.y, 10 - 4 * sim.environment.tide - 2 * climate.wetness)
  assert.equal(habitats[0].water.frozen, false)
  assert.equal(fauna[0].away, false)
  assert.deepEqual(frame('bay').fauna, [])
  rest(sim, 6)
  assert.equal(sim.environment.weather, 'snow')
  assert.equal(frame().habitats[0].water.frozen, true)
  assert.deepEqual(frame().fauna, [])
  assert.equal(frame().flora[0].stage, 'dormant')
  const visitor = frame('bay').fauna[0]
  assert.equal(visitor.id, hare.id)
  assert.equal(visitor.habitat, 'cove')
  assert.equal(visitor.away, true)
  assert.equal(visitor.y, heightAt(map.surfaces.get('dune'), visitor.x))
  const resumed = start()
  resumed.sim.load(sim.save())
  assert.deepEqual(resumed.frame('bay'), frame('bay'))
  assert.deepEqual(eco.climate(sim.environment), frame().climate)
  rest(sim, 2)
  assert.equal(frame().habitats[0].water.frozen, false)
  assert.equal(frame().fauna[0].away, false)
})

test('restoring, picking, feeding and regrowth use the displayed prompt and survive JSON saves', () => {
  const options = {
    habitats: [{ ...pool, degraded: true }, { id: 'cove' }, { id: 'ledge', degraded: true }],
  }
  const { eco, sim, frame } = start(options)
  assert.equal(frame().flora[0].stage, 'wilted')
  assert.deepEqual(frame().fauna, [])
  assert.equal(eco.interact(sim, 'ledge'), null)
  assert.equal(eco.interact(sim, 'berry'), null)
  for (const [kind, id] of [
    ['restore', 'pool'],
    ['harvest', 'berry'],
    ['feed', 'pip'],
  ]) {
    const prompt = eco.action(sim)
    assert.deepEqual(prompt, { kind, id })
    assert.deepEqual(eco.interact(sim), prompt)
    assert.equal(eco.interact(sim, id), null)
  }
  assert.equal(frame().flora[0].stage, 'picked')
  assert.equal(frame().fauna[0].activity, 'greet')
  const saved = JSON.parse(JSON.stringify(eco.save()))
  const next = start(options)
  next.eco.load(saved)
  assert.deepEqual(next.frame(), frame())
  rest(next.sim, 1)
  assert.equal(next.frame().flora[0].stage, 'fruit')
  assert.equal(next.eco.action(next.sim).kind, 'harvest')
  next.sim.step({ jump: true })
  assert.equal(next.eco.interact(next.sim), null)
  rest(next.sim, 5)
  assert.equal(next.frame('bay').fauna[0].friendly, true)
  assert.deepEqual(eco.save(), saved)
})

test('animals visit a bank by day, leave stationary fading prints and sleep at night', () => {
  const { sim, frame } = start({
    habitats: [{ id: 'cove', water: { y: 70 } }],
    fauna: [{ id: 'kit', species: 'fox', home: 'cove' }],
  })
  rest(sim, 1)
  assert.equal(frame('bay').fauna[0].activity, 'drink')
  sim.setHour(8.45)
  const first = frame('bay')
  assert.equal(first.fauna[0].activity, 'walk')
  assert.ok(first.tracks.length)
  const print = first.tracks[0]
  assert.equal(print.material, 'mud')
  assert.equal(print.y, heightAt(map.surfaces.get('dune'), print.x))
  sim.setHour(8.48)
  const later = frame('bay')
  assert.notEqual(later.fauna[0].x, first.fauna[0].x)
  assert.equal(later.tracks[0].x, print.x)
  assert.ok(later.tracks[0].freshness < print.freshness)
  sim.setHour(23)
  assert.equal(frame('bay').fauna[0].activity, 'rest')
  assert.deepEqual(frame('bay').tracks, [])
  rest(sim, 6)
  assert.notEqual(frame('bay').fauna[0].activity, 'drink')
  sim.setHour(8.45)
  assert.equal(frame('bay').tracks[0].material, 'snow')
})

test('bounded queries find steep-slope residents and skip distant habitats', () => {
  const { frame, eco, sim } = start({
    habitats: [pool, { id: 'hill', flora: [{ id: 'oak', species: 'oak', x: 140 }] }],
    fauna: [],
  })
  const tiny = { left: 140, right: 140, top: -180, bottom: -180 }
  const scene = frame('field', tiny)
  assert.deepEqual(
    scene.habitats.map((p) => p.id),
    ['hill'],
  )
  assert.equal(scene.flora[0].y, -180)
  assert.equal(eco.action(sim, 'oak'), null)
  assert.deepEqual(frame('field', { ...tiny, top: -179, bottom: -175 }).flora, [])
  assert.deepEqual(frame('bay').habitats, [])
  assert.deepEqual(frame('field', tiny), scene)
})

test('a nocturnal forager follows its route even when only the destination is onscreen', () => {
  const { sim, frame } = start({
    habitats: [{ id: 'cove', flora: [{ id: 'reed', species: 'reed', x: 90 }] }],
    fauna: [{ id: 'doe', species: 'deer', home: 'cove', nocturnal: true }],
  })
  assert.equal(frame('bay').fauna[0].activity, 'rest')
  const y = heightAt(map.surfaces.get('dune'), 90)
  const view = { left: 89, right: 91, top: y - 1, bottom: y + 1 }
  const visits = []
  for (const hour of [19, 21]) {
    sim.setHour(hour)
    const before = sim.save()
    const cropped = frame('bay', view)
    const full = frame('bay')
    if (full.fauna[0].activity === 'forage') {
      assert.deepEqual(cropped.fauna, full.fauna)
      assert.equal(cropped.fauna[0].x, cropped.flora[0].x)
      assert.equal(cropped.fauna[0].y, y)
    } else assert.deepEqual(cropped.fauna, [])
    visits.push(full.fauna[0].activity)
    assert.deepEqual(sim.save(), before)
  }
  assert.deepEqual(visits.sort(), ['forage', 'idle'])
})

test('invalid authoring fails early and invalid changes do not replace live progress', () => {
  for (const options of [
    { seasonDays: 0 },
    { precipitation: { winter: 2 } },
    { habitats: [{ id: 'missing' }] },
    { habitats: [pool, pool] },
    { habitats: [{ ...pool, flora: [{ ...pool.flora[0], x: 90 }] }] },
    { habitats: [pool], fauna: [hare] },
  ])
    assert.throws(() => createEcology(map, options))
  const { eco, sim } = start()
  eco.interact(sim, 'berry')
  const before = eco.save()
  for (const bad of [
    { world: 'elsewhere' },
    { version: 2 },
    { seed: -1 },
    { changes: null },
    {
      changes: [
        ['missing', 1],
        ['missing', 0],
      ],
    },
    { changes: [['pool', 0]] },
    {
      changes: [
        ['pip', 0],
        ['pip', 1],
      ],
    },
    { changes: [['berry', -1]] },
    { changes: [['', 1]] },
    { changes: [['missing', -1]] },
    { changes: [[null, 1]] },
  ]) {
    assert.throws(() => eco.load({ ...before, ...bad }), /Invalid ecology save/)
    assert.deepEqual(eco.save(), before)
  }
})

test('removed sites, flora and residents are reported without discarding surviving progress', () => {
  const { eco, sim } = start({ habitats: [{ ...pool, degraded: true }, { id: 'cove' }] })
  for (const id of ['pool', 'berry', 'pip']) assert.ok(eco.interact(sim, id))
  const saved = eco.save()
  const replanted = start({ habitats: [{ id: 'pool', degraded: true }], fauna: [] })
  assert.deepEqual(replanted.eco.load(saved), { dropped: ['berry', 'pip'] })
  assert.equal(replanted.frame().habitats[0].degraded, false)
  assert.deepEqual(replanted.eco.save().changes, [['pool', 0]])
  const empty = createEcology(map)
  assert.deepEqual(empty.load(saved), { dropped: ['pool', 'berry', 'pip'] })
  assert.deepEqual(empty.save().changes, [])
})

test('prompts share a padded query and skip climate, tracks and unrelated surfaces', () => {
  let queries = 0
  const local = {
    ...map,
    entitiesIn(...args) {
      queries++
      return map.entitiesIn(...args)
    },
  }
  const eco = createEcology(local, {
    habitats: [pool, { id: 'ledge', degraded: true }, { id: 'hill', degraded: true }],
  })
  const sim = createSimulation(local)
  const time = {
    day: 0,
    get hour() {
      return 9
    },
  }
  const probe = { map: local, player: { ...sim.player }, environment: time }
  for (let x = 0; x <= 64; x++) {
    probe.player.x = x
    assert.deepEqual(eco.action(probe), x <= 16 ? { kind: 'harvest', id: 'berry' } : null)
  }
  assert.equal(queries, 1)
  probe.player.x = 100
  assert.deepEqual(eco.action(probe), { kind: 'restore', id: 'hill' })
  assert.equal(queries, 2)
  assert.throws(() => eco.action(start().sim), /simulation map/)
})

test('midnight keeps prints at the old habitat when a nocturnal animal migrates', () => {
  const { sim, frame } = start({
    seasonDays: 1,
    temperatures: Object.fromEntries(seasons.map((s) => [s, -22])),
    fauna: [{ ...hare, nocturnal: true, migration: { summer: 'cove' } }],
  })
  sim.setHour(0)
  assert.deepEqual(frame().tracks, [])
  sim.setHour(23.99)
  const prior = frame().tracks
  assert.ok(prior.length > 0)
  sim.step({ waitHours: 0.03 })
  assert.equal(sim.environment.day, 1)
  assert.equal(frame().fauna.length, 0)
  assert.equal(frame('bay').fauna.length, 1)
  assert.deepEqual(frame('bay').tracks, [])
  const next = frame().tracks
  assert.equal(next[0].x, prior[0].x)
  assert.equal(next[0].y, prior[0].y)
  assert.ok(next[0].freshness < prior[0].freshness)
  sim.setHour(0.6)
  assert.deepEqual(frame().tracks, [])
})

test('a forecast rounds freezing decisions consistently after cache eviction', () => {
  const time = { day: 4, hour: 14 }
  const zero = Object.fromEntries(seasons.map((s) => [s, 0]))
  const offset = createClimate(22, { temperatures: zero })(time).temperature
  const forecast = createClimate(22, {
    temperatures: Object.fromEntries(seasons.map((s) => [s, -offset])),
    precipitation: Object.fromEntries(seasons.map((s) => [s, 1])),
  })
  const frozen = forecast(time)
  assert.equal(frozen.temperature, 0)
  assert.equal(frozen.weather, 'snow')
  for (let day = 0; day < 120; day++) forecast({ day, hour: 6 })
  assert.deepEqual(forecast(time), frozen)
})
