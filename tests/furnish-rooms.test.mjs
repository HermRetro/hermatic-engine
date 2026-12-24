import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { test } from 'node:test'
import { furnishing } from '../lib/world/furniture.js'
import { densities, furnishWorld, purposes } from '../tools/cli/furnish.mjs'
import { boxOf } from '../tools/cli/rooms.mjs'
import { registerExpedition } from '../tools/mcp/expedition.mjs'
import { projects } from '../tools/mcp/projects.mjs'
import { compileWorld, validateWorld } from '../tools/project.mjs'
import { hall } from './support/hall.mjs'

const materials = { chapel: 'stone', 'ship-cabin': 'ship', shop: 'brick', kitchen: 'plaster' }
const pieces = (world, surface) => world.entities.filter((e) => e.id.startsWith(surface + '/'))
const mount = (e) => e.data?.hermatic.mount

for (const purpose of purposes)
  test(`A ${purpose} is furnished without a finding, for any seed and density`, () => {
    for (const density of densities)
      for (const seed of [1, 2, 3, 4, 5]) {
        const { report, world } = furnishWorld(
          hall({ material: materials[purpose] ?? 'timber' }),
          'hall',
          {
            purpose,
            density,
            seed,
          },
        )
        const odd = report.findings.filter(({ code }) => code !== 'interior-mismatch')
        assert.deepEqual(odd, [], `${density} ${seed}`)
        assert.ok(!validateWorld(world).some((d) => d.severity === 'error'))
        assert.ok(report.entities.length >= 6, `${density} ${seed}`)
        // The door, the foot of the stairs and the opening over them.
        const map = compileWorld(world)
        for (const { id } of report.entities) {
          const e = map.entities.get(id)
          const { left, right, bottom } = boxOf(map, e)
          if (e.kind === 'rug' || bottom >= 20) continue
          const [from, to] = e.surface === 'floor' ? [28, 52] : [303, 365]
          assert.ok(right <= from || left >= to, `${id} at ${e.x} blocks the way`)
          if (e.surface === 'floor') assert.ok(right <= 246 || left >= 374, `${id} stands on the stairs`)
        }
      }
  })

test('What belongs together stands together', () => {
  const { world, report } = furnishWorld(hall(), 'hall', { purpose: 'home', seed: 4 })
  assert.equal(report.storeys[1].purpose, 'bedroom')
  const down = pieces(world, 'floor')
  const table = down.find(({ kind }) => kind === 'table')
  const chairs = down.filter(({ kind, x }) => kind === 'chair' && Math.abs(x - table.x) < 45)
  assert.ok(chairs.some(({ x }) => x < table.x) && chairs.some(({ x }) => x > table.x))
  const hearth = down.find(({ kind }) => kind === 'hearth')
  assert.ok(down.some(({ kind, x }) => kind === 'rug' && x === hearth.x))
  const bed = pieces(world, 'loft').find(({ kind }) => kind === 'bed')
  const lamp = pieces(world, 'loft').find((e) => e.kind === 'lantern' && mount(e).as === 'stand')
  const stand = world.entities.find(({ id }) => id === mount(lamp).on)
  assert.ok(Math.abs(stand.x - bed.x) < 45)
  for (const floor of ['floor', 'loft'])
    assert.ok(
      pieces(world, floor).some(({ kind }) => kind === 'window'),
      floor + ' has daylight',
    )
})

test('A fire burns under the chimney of its room', () => {
  for (const chimney of [120, 200]) {
    const { world } = furnishWorld(hall({ chimney }), 'hall', { purpose: 'home' })
    assert.equal(world.entities.find(({ kind }) => kind === 'hearth').x, chimney)
  }
})

test('A kitchen cooks at the hearth it already has', () => {
  const world = hall()
  world.entities.push({ id: 'fire', surface: 'floor', x: 120, kind: 'hearth' })
  const { world: furnished } = furnishWorld(world, 'hall', { purpose: 'kitchen', surface: 'floor' })
  const kinds = pieces(furnished, 'floor').map(({ kind }) => kind)
  assert.ok(kinds.includes('sink') && !kinds.includes('stove'), kinds.join(', '))
})

test('Nothing hangs on the breast of a chimney, and a fire that does not fit under it is told of', () => {
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    const room = { material: 'brick', chimney: 130 }
    const { world, report } = furnishWorld(hall(room), 'hall', {
      purpose: 'shop',
      seed,
      density: 'full',
    })
    assert.deepEqual(report.findings, [])
    const map = compileWorld(world)
    for (const { id } of report.entities.filter((e) => mount(e)?.as === 'wall')) {
      const { left, right } = boxOf(map, map.entities.get(id))
      assert.ok(right <= 106 || left >= 154, id)
    }
  }
  // The stairs run from 270 to 350, so nothing burns at 300.
  const { report } = furnishWorld(hall({ chimney: 300 }), 'hall', { purpose: 'home' })
  assert.deepEqual(
    report.findings.map(({ code }) => code),
    ['hearth-off-chimney'],
  )
  // A few pixels aside still lie under it.
  const near = furnishWorld(hall({ chimney: 225 }), 'hall', { purpose: 'home', surface: 'floor' })
  const { x } = near.world.entities.find(({ kind }) => kind === 'hearth')
  assert.ok(x !== 225 && Math.abs(x - 225) <= 20)
  assert.ok(!near.report.findings.some(({ code }) => code === 'hearth-off-chimney'))
})

test('A hint for what does not fit names only the floor that is left', () => {
  let told = 0
  for (const purpose of purposes)
    for (const seed of [1, 2, 3]) {
      const { report } = furnishWorld(hall({ chimney: 200 }), 'hall', { purpose, seed })
      for (const { surface, noRoomFor, hint } of report.storeys) {
        if (!noRoomFor) continue
        told++
        const standing = report.entities.filter((e) => e.surface === surface && !mount(e))
        for (const [, from, to] of hint.matchAll(/(\d+) to (\d+)/g))
          for (const { id, x } of standing)
            assert.ok(x < from || x > to, `${id} stands at ${x} in ${purpose} ${seed}: ${hint}`)
      }
    }
  assert.ok(told > 0)
})

test('A seed repeats exactly and a second run replaces only what the first one placed', () => {
  const start = hall()
  start.entities.push({ id: 'heirloom', surface: 'floor', x: 100, kind: 'clock' })
  const first = furnishWorld(start, 'hall', { seed: 1 })
  assert.deepEqual(furnishWorld(start, 'hall', { seed: 1 }), first)
  assert.deepEqual(furnishWorld(first.world, 'hall', { seed: 1 }).world, first.world)
  const second = furnishWorld(first.world, 'hall', { seed: 9, purpose: 'tavern' })
  assert.deepEqual(second.world, furnishWorld(start, 'hall', { seed: 9, purpose: 'tavern' }).world)
  assert.deepEqual(second.report.removed.sort(), first.report.entities.map(({ id }) => id).sort())
  for (const e of start.entities)
    assert.ok(second.world.entities.some((other) => other === e || other.id === e.id))
  const loft = furnishWorld(first.world, 'hall', { surface: 'loft', purpose: 'study', seed: 3 })
  assert.deepEqual(pieces(loft.world, 'floor'), pieces(first.world, 'floor'))
  assert.equal(loft.report.storeys[0].purpose, 'study')
})

test('A piece the game has come to use stays through another run', () => {
  const { world, report } = furnishWorld(hall(), 'hall', { seed: 1 })
  const bed = report.entities.find(({ kind }) => kind === 'bed').id
  const table = report.entities.find(({ kind }) => kind === 'table').id
  world.entities.find(({ id }) => id === table).label = 'Read the map'
  const story = { locations: [{ id: 'sleep', spot: { entity: bed } }] }
  const shelf = report.entities.find(({ kind }) => kind === 'chest' || kind === 'cupboard').id
  world.ecology = {
    habitats: [{ id: table }],
    fauna: [{ id: 'mouser', species: 'owl', home: table, perches: [shelf] }],
  }
  const again = furnishWorld(world, 'hall', { seed: 7, story })
  assert.deepEqual(again.report.kept.sort(), [bed, shelf, table].sort())
  assert.equal(again.world.entities.filter(({ kind }) => kind === 'bed').length, 1)
  assert.deepEqual(again.report.findings, [])
})

test('Only the walls a room has hold anything', () => {
  const held = (room, options) =>
    furnishWorld(hall(room), 'hall', options).report.entities.filter(
      (e) => furnishing(e.kind)?.place === 'wall' || mount(e)?.as === 'wall',
    )
  assert.deepEqual(held(null), [])
  assert.deepEqual(held({ material: 'cave' }), [])
  assert.ok(
    held({ material: 'ship' }, { purpose: 'ship-cabin' }).some(({ kind }) => kind === 'porthole'),
  )
  assert.match(furnishWorld(hall(null), 'hall').report.hint, /no room field/)
})

test('A cellar holds stores without daylight, and the floor over it is lived in', () => {
  const { report } = furnishWorld(hall({ cellar: true }), 'hall', { purpose: 'tavern' })
  assert.deepEqual(
    report.storeys.map(({ surface, purpose }) => [surface, purpose]),
    [
      ['floor', 'storeroom'],
      ['loft', 'tavern'],
    ],
  )
  assert.ok(!report.entities.some(({ surface, kind }) => surface === 'floor' && kind === 'painting'))
  const panes = report.entities.filter(({ kind }) => kind === 'window')
  assert.ok(panes.length && panes.every(({ surface }) => surface === 'loft'))
})

test('Furniture leaves room for the picture a world draws itself', () => {
  const world = hall()
  const ball = [{ kind: 'block', color: 'ink', x: 0, y: 0, width: 60, height: 40 }]
  world.art = {
    globe: { recipe: { width: 60, height: 40, layers: [{ id: 'globe', pieces: ball }] } },
  }
  world.entities.push({ id: 'globe', surface: 'floor', x: 140, kind: 'globe' })
  const map = compileWorld(furnishWorld(world, 'hall').world)
  for (const { id, kind } of pieces(map.world, 'floor')) {
    const { left, right, bottom } = boxOf(map, map.entities.get(id))
    assert.ok(kind === 'rug' || bottom >= 40 || right <= 110 || left >= 170, id)
  }
})

test('Upstairs keeps clear of the chimney', () => {
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    const { world } = furnishWorld(hall(), 'hall', { seed })
    const map = compileWorld(world)
    const { x } = world.entities.find(({ kind }) => kind === 'hearth')
    for (const { id, kind } of pieces(world, 'loft')) {
      const { left, right } = boxOf(map, map.entities.get(id))
      assert.ok(
        kind === 'rug' || kind === 'lantern' || right <= x - 18 || left >= x + 18,
        `${id} ${seed}`,
      )
    }
  }
})

test('Furnishing refuses the open air, unknown rooms and unknown settings', () => {
  const refuses = (id, options, message) =>
    assert.throws(() => furnishWorld(hall(), id, options), message)
  refuses('street', {}, /out of doors/)
  refuses('attic', {}, /No region "attic"/)
  refuses('hall', { purpose: 'dungeon' }, /purpose of home, tavern/)
  refuses('hall', { density: 'heaped' }, /sparse, lived-in, full/)
  refuses('hall', { surface: 'road' }, /no level floor "road"/)
  refuses('hall', { seed: 1.5 }, /whole number for seed/)
})

function saved(t) {
  const root = mkdtempSync(join(tmpdir(), 'hermatic-furnish-'))
  t.after(() => rmSync(root, { recursive: true }))
  const file = join(root, 'world.json')
  writeFileSync(file, JSON.stringify(hall()))
  return { root, read: () => JSON.parse(readFileSync(file, 'utf8')) }
}

test('The furnish command previews by default and saves plain entities on request', (t) => {
  const { root, read } = saved(t)
  const cli = (...args) =>
    spawnSync(process.execPath, [resolve('tools/cli/main.mjs'), 'furnish', ...args], {
      cwd: root,
      encoding: 'utf8',
    })
  const args = ['hall', '--purpose', 'tavern', '--density', 'full', '--seed', '3']
  const preview = JSON.parse(cli(...args).stdout)
  assert.equal(preview.saved, false)
  assert.deepEqual(read(), hall())
  assert.deepEqual(JSON.parse(cli(...args, '--save').stdout), { ...preview, saved: true })
  assert.deepEqual(read().entities, [...hall().entities, ...preview.entities])
  const refused = cli('street')
  assert.equal(refused.status, 1)
  assert.match(refused.stderr, /out of doors/)
})

test('world_furnish previews in a read-only session and saves with a revision', async (t) => {
  const { root } = saved(t)
  const store = projects({ project: root })
  const tool = (options) => {
    const found = {}
    registerExpedition(
      (id, description, fields, run, mode = 'read') => (found[id] = { fields, run, mode }),
      store,
      options,
    )
    return found.world_furnish
  }
  const reader = tool({ readOnly: true })
  assert.equal(reader.mode, 'read')
  assert.ok(!('save' in reader.fields))
  const options = { region: 'hall', purpose: 'workshop', density: 'sparse', seed: 2 }
  const preview = await reader.run({ ...options, includeWorld: true })
  assert.equal(preview.saved, false)
  assert.deepEqual(store.open().world, hall())
  const writer = tool()
  assert.equal(writer.mode, 'replace')
  await assert.rejects(writer.run({ ...options, save: true }), /current revision/)
  const written = await writer.run({ ...options, save: true, revision: preview.revision })
  assert.equal(written.saved, true)
  assert.deepEqual(store.open().world, preview.world)
  assert.equal(store.open().revision, written.revision)
})
