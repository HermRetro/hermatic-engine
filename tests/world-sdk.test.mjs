import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  buildWorld,
  compileWorld,
  defaultRadius,
  defineWorld,
  heightAt,
  validateWorld,
  WorldValidationError,
} from '../lib/world/index.js'
import schema from '../sdk/world/schema.json' with { type: 'json' }

function fixture() {
  const bounds = { left: -256, top: -128, right: 256, bottom: 128 }
  return defineWorld({
    version: 1,
    id: 'test',
    seed: 11,
    spawn: 'start',
    regions: [
      { id: 'valley', name: 'Valley', kind: 'outdoor', bounds },
      { id: 'den', name: 'Den', kind: 'interior', bounds: { ...bounds } },
    ],
    surfaces: [
      {
        id: 'slope',
        region: 'valley',
        points: [
          [-256, 100],
          [-128, 100],
          [0, 36],
        ],
      },
      {
        id: 'ridge',
        region: 'valley',
        points: [
          [0, 36],
          [256, 36],
        ],
      },
      {
        id: 'floor',
        style: 'stone',
        region: 'den',
        points: [
          [-128, 36],
          [128, 36],
        ],
      },
    ],
    entities: [
      { id: 'start', kind: 'marker', surface: 'slope', x: -64 },
      { id: 'gate', kind: 'door', surface: 'ridge', x: 100, requires: ['ticket'] },
      { id: 'back', kind: 'door', surface: 'floor', x: 100 },
      { id: 'ticket', kind: 'pickup', surface: 'ridge', x: 0 },
    ],
    links: [{ id: 'tunnel', from: 'gate', to: 'back', bidirectional: true }],
  })
}

const codes = (world) => validateWorld(world).map((d) => d.code)
const ids = (items) => items.map((item) => item.id)
const point = (x, y) => ({ left: x, right: x, top: y, bottom: y })

test('Validated and prechecked worlds preserve placement, seams, slope samples and link order', () => {
  const world = fixture()
  assert.equal(defaultRadius, schema.$defs.entity.properties.radius.default)
  assert.deepEqual(validateWorld(world), [])
  for (const compile of [compileWorld, buildWorld]) {
    const map = compile(world)
    assert.deepEqual(map.entities.get('start'), { ...world.entities[0], region: 'valley', y: 68 })
    assert.equal(world.entities[0].y, undefined)
    const slope = map.surfaces.get('slope')
    assert.deepEqual(
      [-500, -128, -1, 1].map((x) => heightAt(slope, x)),
      [100, 100, 36.5, 36],
    )
    assert.deepEqual(map.connections('gate'), ['back'])
    assert.throws(() => map.connections('back').pop(), TypeError)
    assert.deepEqual(map.connections('back'), ['gate'])
    assert.deepEqual(map.connections('absent'), [])
    assert.deepEqual(ids(map.query('valley', point(0, 36)).surfaces), ['slope', 'ridge'])
    assert.deepEqual(map.query('valley', point(-128, 36)).surfaces, [])
    assert.deepEqual(ids(map.query('valley', point(116, 36)).entities), ['gate'])
    assert.deepEqual(map.query('valley', point(117, 36)).entities, [])
  }
})

test('Region index separates stacked floors, deduplicates segments and scales with geometry across huge spans', () => {
  const world = fixture()
  const n = 1_000_000_000
  const bounds = { left: -n, top: -n, right: n, bottom: n }
  world.regions[0].bounds = bounds
  for (let row = 0; row < 200; row++) {
    world.surfaces.push({
      id: 'deck' + row,
      region: 'valley',
      style: 'deck',
      points: [
        [-n, -row],
        [0, -row],
        [n, -row],
      ],
    })
  }
  const map = compileWorld(world)
  assert.deepEqual(ids(map.query('valley', point(0, -66)).surfaces), ['deck66'])
  assert.deepEqual(
    ids(map.query('valley', bounds).surfaces),
    ids(world.surfaces.filter((s) => s.region === 'valley')),
  )
  assert.deepEqual(ids(map.query('den', bounds).surfaces), ['floor'])
  assert.deepEqual(map.query('unknown', bounds), { surfaces: [], entities: [], volumes: [] })
})

test('Unknown input produces diagnostics with paths instead of index or interpolation failures', () => {
  for (const input of [null, 1, [], {}, { ...fixture(), entities: [null] }]) {
    const errors = validateWorld(input)
    assert.ok(
      errors.length &&
        errors.every((e) => e.path.startsWith('$') && e.severity === 'error' && e.message && e.code),
    )
    assert.throws(
      () => compileWorld(input),
      (e) => {
        assert.ok(e instanceof WorldValidationError)
        assert.deepEqual(e.diagnostics, errors)
        return true
      },
    )
  }
  const w = fixture()
  w.version = 2
  delete w.regions[0].id
  w.seed = 1.2
  w.surfaces[0].points[0][0] = NaN
  w.entities[0].x = 1e50
  w.entities[1].requires = ['x', 'x']
  w.entities[1].data = { cycle: w }
  w.links[0].bidirection = true
  assert.deepEqual(
    validateWorld(w).map((d) => d.path),
    [
      '$.version',
      '$.seed',
      '$.regions[0].id',
      '$.surfaces[0].points[0][0]',
      '$.entities[0].x',
      '$.entities[1].requires[1]',
      '$.entities[1].data',
      '$.links[0].bidirection',
    ],
  )
})

test('Reference and geometry checks collect independent errors in one pass', () => {
  const w = fixture()
  w.spawn = 'missing'
  w.regions[0].bounds.left = 900
  w.surfaces[0].points[1][0] = -256
  w.surfaces[1].region = 'missing'
  w.entities[1].surface = 'missing'
  w.entities[2].x = 150
  w.links.push({ id: 'tunnel', from: 'missing', to: 'unknown' })
  assert.deepEqual(
    new Set(codes(w)),
    new Set([
      'unknown-spawn',
      'invalid-bounds',
      'point-order',
      'out-of-bounds',
      'unknown-region',
      'unknown-surface',
      'off-surface',
      'unknown-entity',
      'duplicate-id',
    ]),
  )
})

test('A backdrop must suit its region and name a built-in scene', () => {
  const w = fixture()
  w.regions[0].backdrop = 'dunes'
  w.regions[1].backdrop = 'cave'
  assert.deepEqual(codes(w), [])
  w.regions[0].backdrop = 'cave'
  w.regions[1].backdrop = 'ocean'
  assert.deepEqual(
    validateWorld(w).map((d) => [d.path, d.code]),
    [
      ['$.regions[0].backdrop', 'backdrop-kind'],
      ['$.regions[1].backdrop', 'backdrop-kind'],
    ],
  )
  w.regions[0].backdrop = 'swamp'
  assert.equal(validateWorld(w)[0].path, '$.regions[0].backdrop')
})

test('Action diagnostics distinguish mutual exclusion, locked actions and touching radius boundaries', () => {
  const w = fixture()
  const gate = w.entities[1]
  gate.when = 'night'
  const ladder = { id: 'ladder', kind: 'ladder', label: 'Climb', surface: 'ridge', x: 132 }
  w.entities.push(ladder)
  assert.deepEqual(codes(w), ['overlapping-actions'])
  ladder.when = 'day'
  assert.deepEqual(codes(w), [])
  ladder.when = 'rain'
  assert.deepEqual(codes(w), ['overlapping-actions'])
  ladder.radius = 15
  assert.deepEqual(codes(w), [])
})

test('Route analysis accounts for one-way links, keys behind gates, alternate grants and dependencies', () => {
  const w = fixture()
  w.links[0].bidirectional = false
  w.spawn = 'back'
  assert.deepEqual(codes(w), ['unreachable-region'])
  w.spawn = 'start'
  w.entities[3].surface = 'floor'
  assert.deepEqual(codes(w), ['unreachable-grant', 'unreachable-region'])
  w.entities[3].surface = 'ridge'
  w.entities[3].requires = ['coin']
  assert.deepEqual(codes(w), ['missing-grant'])
  w.entities.push({ id: 'coin', kind: 'pickup', surface: 'slope', x: -120, requires: ['ticket'] })
  assert.ok(codes(w).includes('requirement-cycle'))
  assert.ok(validateWorld(w).every((d) => d.severity === 'warning'))
  assert.doesNotThrow(() => compileWorld(w))
  w.entities.push({ id: 'bonus', kind: 'gift', surface: 'ridge', x: 200, grants: ['coin'] })
  assert.deepEqual(codes(w), [])
  w.surfaces.push({
    id: 'overlook',
    region: 'valley',
    points: [
      [-128, 0],
      [128, 0],
    ],
  })
  assert.deepEqual(codes(w), ['unreachable-surface'])
})

test('compile snapshots the editor document and both indexes agree with combined queries', () => {
  const source = fixture()
  source.entities[0].data = { custom: { rank: 1 } }
  const map = compileWorld(source)
  source.surfaces[0].points[1][1] = 0
  source.entities[0].data.custom.rank = 2
  source.regions[0].bounds.left = 900
  source.links[0].from = 'other'
  assert.equal(map.world.links[0].from, 'gate')
  assert.equal(map.regions.get('valley').bounds.left, -256)
  assert.equal(map.entities.get('start').data.custom.rank, 1)
  assert.equal(heightAt(map.surfaces.get('slope'), -128), 100)
  const area = point(-64, 68)
  const floors = map.surfacesIn('valley', area)
  const entities = map.entitiesIn('valley', area)
  assert.deepEqual(ids(floors), ['slope'])
  assert.deepEqual(ids(entities), ['start'])
  assert.deepEqual(map.query('valley', area), { surfaces: floors, entities, volumes: [] })
})

test('cap shape errors, semantic errors and warnings without obscuring the first failure', () => {
  const rows = Array.from({ length: 1000 }, (_, i) => ({
    id: 'actor' + i,
    surface: 'ridge',
    x: 200,
    kind: 'npc',
    label: 'Talk',
  }))
  for (const [items, first] of [
    [rows.map(() => null), 'invalid-value'],
    [rows.map((e) => ({ ...e, x: 350 })), 'off-surface'],
    [rows, 'overlapping-actions'],
  ]) {
    const w = fixture()
    w.entities.push(...items)
    const diagnostics = validateWorld(w)
    assert.equal(diagnostics.length, 100)
    assert.equal(diagnostics[0].code, first)
    assert.equal(diagnostics.at(-1).code, 'diagnostic-limit')
    assert.equal(diagnostics.at(-1).severity, diagnostics[0].severity)
  }
})

test('schema and validator constrain seeds to the same unsigned 32-bit range', () => {
  const w = fixture()
  for (const seed of [0, 0xffffffff]) assert.deepEqual(codes({ ...w, seed }), [])
  for (const seed of [-1, 0x100000000]) assert.deepEqual(codes({ ...w, seed }), ['invalid-value'])
  assert.equal(schema.properties.seed.maximum, 0xffffffff)
})

test('self links are diagnosed and dialogue grants and items can supply a gate', () => {
  const w = fixture()
  w.links.push({ id: 'stay', from: 'start', to: 'start' })
  assert.deepEqual(codes(w), ['self-link'])
  w.links.pop()
  w.entities[3].kind = 'npc'
  w.entities[3].data = {
    hermatic: { dialogue: [{ label: 'Board', grants: ['ticket'], gives: ['pass'] }] },
  }
  w.entities[1].requires.push('pass')
  assert.deepEqual(codes(w), [])
  w.entities[3].surface = 'floor'
  assert.deepEqual(codes(w), ['unreachable-grant', 'unreachable-grant', 'unreachable-region'])
  w.entities[3].data.hermatic.dialogue[0].reason = 'No ship'
  assert.deepEqual(codes(w), ['missing-grant', 'missing-grant'])
})

test('World IDs are valid asset directory names at every entry point', () => {
  for (const id of ['Two Words', '123', '../game', 'a/b', '_start'])
    assert.ok(validateWorld({ ...fixture(), id }).some((d) => d.code === 'invalid-game-id'))
})

test('Volumes are indexed by region and returned in authored order', () => {
  const w = fixture()
  const block = (id, region, left, right) => ({
    id,
    region,
    kind: 'solid',
    bounds: { left, top: 0, right, bottom: 20 },
  })
  w.volumes = [
    block('east', 'valley', 100, 120),
    block('west', 'valley', -120, -100),
    block('cellar', 'den', 0, 20),
  ]
  const map = compileWorld(w)
  const all = { left: -256, top: -128, right: 256, bottom: 128 }
  assert.deepEqual(ids(map.volumesIn('valley', all)), ['east', 'west'])
  assert.deepEqual(ids(map.query('den', all).volumes), ['cellar'])
  assert.deepEqual(ids(map.volumesIn('valley', point(-110, 20))), ['west'])
  assert.deepEqual(map.volumesIn('valley', point(0, 10)), [])
  assert.equal(map.volumes.get('cellar').region, 'den')
  assert.equal(buildWorld(w).volumes.size, 3)
  assert.equal(buildWorld(fixture()).volumes.size, 0)
})
