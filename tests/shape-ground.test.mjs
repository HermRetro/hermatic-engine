import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { test } from 'node:test'
import { heightAt } from '../lib/world/index.js'
import { analyze } from '../tools/cli/expedition.mjs'
import { profiles, shapeSurface, shapeWorld } from '../tools/cli/shape.mjs'
import { registerExpedition } from '../tools/mcp/expedition.mjs'
import { projects } from '../tools/mcp/projects.mjs'
import { compileWorld } from '../tools/project.mjs'

const region = {
  id: 'vale',
  name: 'Vale',
  kind: 'outdoor',
  bounds: { left: 0, top: -100, right: 1600, bottom: 300 },
}
const bounds = (left, top, right, bottom) => ({ left, top, right, bottom })
const vale = () => ({
  version: 1,
  id: 'vale',
  seed: 11,
  spawn: 'start',
  regions: [region],
  surfaces: [
    {
      id: 'field',
      region: 'vale',
      points: [
        [0, 180.5],
        [400, 170],
        [900, 200],
        [1200, 190],
      ],
    },
    {
      id: 'far',
      region: 'vale',
      points: [
        [1200, 190],
        [1600, 190],
      ],
    },
    {
      id: 'jetty',
      region: 'vale',
      style: 'deck',
      points: [
        [900, 200],
        [1000, 200],
      ],
    },
  ],
  entities: [
    { id: 'start', surface: 'field', x: 40, kind: 'spawn' },
    { id: 'inn', surface: 'field', x: 400, kind: 'house', label: 'Enter' },
    { id: 'arch', surface: 'field', x: 640, kind: 'sign', label: 'Go' },
    { id: 'end', surface: 'far', x: 1500, kind: 'sign', label: 'Back' },
    { id: 'pine', surface: 'field', x: 200, kind: 'tree' },
  ],
  links: [{ id: 'way', from: 'arch', to: 'end', bidirectional: true }],
  volumes: [{ id: 'pond', region: 'vale', kind: 'water', bounds: bounds(1080, 170, 1140, 220) }],
})

const slopes = (points) =>
  points.slice(1).map(([x, y], i) => Math.abs(y - points[i][1]) / (x - points[i][0]))

for (const profile of profiles)
  test(`${profile} ground keeps its ends, its shelves and the slope limit at any size`, () => {
    const map = compileWorld(vale())
    const before = map.surfaces.get('field')
    for (const seed of [0, 1, 2, 3])
      for (const [amplitude, wavelength] of [[], [160, 32], [4, 900], [60, 120]]) {
        const { points, kept, steepest } = shapeSurface(map, 'field', {
          profile,
          seed,
          amplitude,
          wavelength,
        })
        const after = { points }
        assert.deepEqual([points[0], points.at(-1)], [before.points[0], before.points.at(-1)])
        assert.ok(points.every(([x], i) => !i || x > points[i - 1][0]))
        assert.ok(points.every(([, y]) => y >= -100 && y <= 300))
        // Level ground under the inn's walls and at the linked arch.
        for (const [id, half] of [
          ['inn', 34],
          ['arch', 2],
        ]) {
          const { x } = map.entities.get(id)
          const at = heightAt(after, x)
          for (const dx of [-half, half]) assert.equal(heightAt(after, x + dx), at, id)
          assert.ok(kept.some(({ holds, from, to }) => holds.includes(id) && from < x && to > x))
        }
        // The jetty's ends and the pond's banks stay where they were.
        for (const x of [900, 1000, 1080, 1110, 1140])
          assert.ok(Math.abs(heightAt(after, x) - heightAt(before, x)) < 1e-9, String(x))
        assert.ok(Math.max(...slopes(points)) <= 2)
        assert.ok(Math.abs(steepest - Math.max(...slopes(points))) < 0.0051)
      }
    const { world, report } = shapeWorld(vale(), 'field', { profile })
    assert.deepEqual(report.findings, [])
    assert.equal(analyze(compileWorld(world)).counts['steep-segment'], undefined)
    assert.deepEqual(world.surfaces.slice(1), vale().surfaces.slice(1))
    assert.notDeepEqual(report.points, vale().surfaces[0].points)
  })

test('Art given to a kind keeps the ground under all of its base, and distant scenery keeps none', () => {
  const world = vale()
  world.art = { shed: { sprite: { colors: { k: '#29233e' }, frames: [['k'.repeat(60)]] } } }
  world.entities.push(
    { id: 'shed', surface: 'field', x: 420, kind: 'shed' },
    {
      id: 'mill',
      surface: 'field',
      x: 640,
      kind: 'windmill',
      data: { hermatic: { mount: { as: 'stand', lift: 0, depth: 0.5 } } },
    },
  )
  const { kept } = shapeSurface(compileWorld(world), 'field', { profile: 'rolling' })
  const shelf = kept.find(({ holds }) => holds.includes('shed'))
  assert.ok(shelf.from <= 390 && shelf.to >= 449, JSON.stringify(shelf))
  assert.ok(!kept.some(({ holds }) => holds.includes('mill')))
  const { density } = analyze(compileWorld(world))
  world.entities.at(-1).kind = 'house'
  assert.deepEqual(analyze(compileWorld(world)).density, density)
})

test('A seed repeats exactly, another differs, and a slope limit of the game holds', () => {
  const map = compileWorld(vale())
  const shape = (options) => shapeSurface(map, 'field', options).points
  assert.deepEqual(shape({ seed: 5 }), shape({ seed: 5 }))
  assert.notDeepEqual(shape({ seed: 5 }), shape({ seed: 6 }))
  assert.deepEqual(shape({}), shape({ seed: 11 }))
  for (const profile of profiles)
    for (const maxSlope of [0.2, 0.7]) {
      const points = shape({ profile, maxSlope, amplitude: 80, wavelength: 80 })
      assert.ok(Math.max(...slopes(points)) <= maxSlope + 1e-9, profile)
    }
})

test('Shaping refuses decks, unknown surfaces and settings out of range', () => {
  const map = compileWorld(vale())
  const refuses = (id, options, message) => assert.throws(() => shapeSurface(map, id, options), message)
  refuses('jetty', {}, /deck, which is built level/)
  refuses('moor', {}, /No surface "moor"/)
  refuses('field', { profile: 'spiky' }, /rolling, dune, terrace, cliff-edge/)
  refuses('field', { amplitude: 0 }, /amplitude between 1 and 160/)
  refuses('field', { wavelength: 'long' }, /wavelength between 32 and 4000/)
  refuses('field', { seed: 1.5 }, /whole number for seed/)
  refuses('field', { maxSlope: 0 }, /allows no slopes/)
})

test('The shape command previews by default and saves plain points on request', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'hermatic-shape-'))
  t.after(() => rmSync(root, { recursive: true }))
  const file = join(root, 'world.json')
  writeFileSync(file, JSON.stringify(vale()))
  const cli = (...args) =>
    spawnSync(process.execPath, [resolve('tools/cli/main.mjs'), 'shape', ...args], {
      cwd: root,
      encoding: 'utf8',
    })
  const args = ['field', '--profile', 'dune', '--amplitude', '20', '--seed', '3']
  const preview = JSON.parse(cli(...args).stdout)
  assert.equal(preview.saved, false)
  assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), vale())
  const saved = JSON.parse(cli(...args, '--save').stdout)
  assert.deepEqual(saved, { ...preview, saved: true })
  const world = JSON.parse(readFileSync(file, 'utf8'))
  assert.deepEqual(world.surfaces[0], { ...vale().surfaces[0], points: preview.points })
  const refused = cli('jetty')
  assert.equal(refused.status, 1)
  assert.match(refused.stderr, /built level/)
})

test('world_shape previews in a read-only session and saves with a revision', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'hermatic-shape-'))
  t.after(() => rmSync(root, { recursive: true }))
  writeFileSync(join(root, 'world.json'), JSON.stringify(vale()))
  const store = projects({ project: root })
  const tools = (options) => {
    const found = {}
    registerExpedition(
      (id, description, fields, run, mode = 'read') => (found[id] = { fields, run, mode }),
      store,
      options,
    )
    return found.world_shape
  }
  const reader = tools({ readOnly: true })
  assert.equal(reader.mode, 'read')
  assert.ok(!('save' in reader.fields))
  const options = { surface: 'field', profile: 'terrace', seed: 2 }
  const preview = await reader.run({ ...options, includeWorld: true })
  assert.equal(preview.saved, false)
  assert.deepEqual(store.open().world, vale())
  assert.deepEqual(preview.world.surfaces[0].points, preview.points)

  const writer = tools()
  assert.equal(writer.mode, 'replace')
  await assert.rejects(writer.run({ ...options, save: true }), /current revision/)
  await assert.rejects(
    writer.run({ ...options, save: true, revision: 'f'.repeat(64) }),
    /Stale revision/,
  )
  const saved = await writer.run({ ...options, save: true, revision: preview.revision })
  assert.equal(saved.saved, true)
  assert.deepEqual(
    saved.diagnostics.map((d) => d.code),
    ['unreachable-surface'],
  )
  assert.equal(store.open().revision, saved.revision)
  assert.deepEqual(store.open().world, preview.world)
})

test('Shaping leaves a stone walk level and keeps the flights cut into the ground', () => {
  const world = vale()
  const steps = [0, 1, 2, 3].flatMap((i) => [
    [600 + i * 14, 184 + i * 8],
    [601 + i * 14, 192 + i * 8],
  ])
  world.surfaces[0].points = [[0, 180], [400, 184], ...steps, [900, 216], [1200, 190]]
  world.surfaces[2].style = 'stone'
  world.entities = world.entities.filter(({ id }) => ['start', 'end'].includes(id))
  world.links = []
  const map = compileWorld(world)
  assert.throws(() => shapeSurface(map, 'jetty', {}), /"jetty" is a stone walk, which is built level/)
  const { points, kept } = shapeSurface(map, 'field', { profile: 'rolling', seed: 2 })
  assert.ok(kept.some(({ holds, from, to }) => holds.includes('field') && from <= 600 && to >= 643))
  for (let x = 600; x <= 643; x += 0.5)
    assert.equal(
      heightAt({ points }, x),
      heightAt(world.surfaces[0], x),
      'the flight is untouched at ' + x,
    )
  assert.ok([100, 200, 300].some((x) => heightAt({ points }, x) !== heightAt(world.surfaces[0], x)))
})

test('A rock at the foot of a knoll follows the slope, and buildings that must share a shelf say so', () => {
  const knoll = (entities) => ({
    ...vale(),
    surfaces: [
      {
        id: 'field',
        region: 'vale',
        points: [
          [0, 190],
          [360, 190],
          [420, 160],
          [1200, 160],
        ],
      },
    ],
    entities: [vale().entities[0], ...entities.map((e) => ({ ...e, surface: 'field' }))],
    links: [],
  })
  const rock = { id: 'boulder', x: 350, kind: 'rock' }
  const mill = { id: 'mill', x: 440, kind: 'windmill' }
  const alone = shapeWorld(knoll([rock, mill]), 'field', { profile: 'rolling' })
  assert.equal(compileWorld(alone.world).entities.get('mill').y, 160)
  assert.ok(!alone.report.findings.some(({ code }) => code === 'moved-ground'))
  // The inn is wider, so the mill moves down to it.
  const inn = { id: 'inn', x: 330, kind: 'house', label: 'Enter' }
  const { world, report } = shapeWorld(knoll([inn, mill]), 'field', { profile: 'rolling' })
  const map = compileWorld(world)
  assert.equal(map.entities.get('inn').y, 190)
  assert.equal(map.entities.get('mill').y, 190)
  const [moved, ...more] = report.findings.filter(({ code }) => code === 'moved-ground')
  assert.deepEqual([moved.id, more.length], ['mill', 0])
  assert.match(moved.message, /sank 30 px/)
  // The same holds with the inn on the right, at the top.
  const swapped = [
    { ...mill, x: 330 },
    { ...inn, x: 440 },
  ]
  const above = shapeWorld(knoll(swapped), 'field', { profile: 'rolling' })
  assert.equal(compileWorld(above.world).entities.get('inn').y, 160)
  assert.equal(above.report.findings.find(({ code }) => code === 'moved-ground').id, 'mill')
})
