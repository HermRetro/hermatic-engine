import assert from 'node:assert/strict'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { registerAuthoring } from '../tools/mcp/authoring.mjs'
import { projects } from '../tools/mcp/projects.mjs'
import { projectLimit as limit, withLock, writeMap } from '../tools/world-file.mjs'
import { compileWorld } from '../lib/world/index.js'
import { village } from './support/village.mjs'
import starter from '../tools/starter/world.json' with { type: 'json' }

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'hermatic-test-'))
  const workspace = join(dir, 'games')
  const project = join(workspace, 'isle')
  const file = join(project, 'world.json')
  mkdirSync(project, { recursive: true })
  writeFileSync(file, JSON.stringify(starter))
  t.after(() => {
    assert.ok(readdirSync(dir).includes('games'))
    rmSync(dir, { recursive: true })
  })
  return { dir, workspace, project, file, store: projects({ workspace }) }
}

test('Workspace creation returns a playable world and single-project mode hides directory names', async (t) => {
  const { store, workspace, project } = fixture(t)
  const created = await store.create('Coast_2')
  assert.deepEqual(created, store.open('Coast_2'))
  compileWorld(created.world)
  assert.equal(JSON.stringify(created).includes(workspace), false)
  await assert.rejects(store.create('Coast_2'), /already exists/)
  assert.deepEqual(store.list(), ['Coast_2', 'isle'])
  const single = projects({ project })
  assert.deepEqual(single.list(), ['project'])
  assert.deepEqual(single.read(), store.open('isle'))
  assert.deepEqual(single.read('project'), single.read())
  await assert.rejects(single.create('other'), /workspace/)
  assert.throws(() => single.read('Coast_2'), /Unknown project/)
  assert.throws(() => projects({ workspace, project }))
})

const move = { op: 'patch', collection: 'entities', id: 'pine', value: { x: 75 } }

test('A dry run previews an ordered batch validated as one complete world', (t) => {
  const { store } = fixture(t)
  const before = store.read('isle')
  const operations = [
    move,
    { op: 'remove', collection: 'entities', id: 'daisies' },
    { op: 'replace', collection: 'links', id: 'entrance', value: { from: 'tower', to: 'door' } },
    { op: 'add', collection: 'entities', id: 'door', value: { surface: 'step', x: 10, kind: 'portal' } },
    {
      op: 'add',
      collection: 'surfaces',
      id: 'step',
      value: {
        region: 'loft',
        points: [
          [0, 50],
          [25, 50],
        ],
      },
    },
    { op: 'patch', collection: 'regions', id: 'loft', value: { name: 'Attic' } },
  ]
  const args = { revision: before.revision, operations }
  const preview = store.apply('isle', { ...args, dryRun: true })
  assert.deepEqual(store.read('isle'), before)
  const saved = store.apply('isle', args)
  assert.deepEqual(saved, { ...preview, dryRun: false })
  assert.notEqual(saved.revision, before.revision)
  const { world, revision } = store.read('isle')
  assert.equal(revision, saved.revision)
  assert.equal(world.entities.find((e) => e.id === 'pine').x, 75)
  assert.equal(
    world.entities.some((e) => e.id === 'daisies'),
    false,
  )
  assert.equal(world.regions[1].name, 'Attic')
  assert.deepEqual(world.links[0], { id: 'entrance', from: 'tower', to: 'door' })
  assert.deepEqual(store.apply('isle', { revision, world: starter }).world, starter)
})

test('An edit reports kinds nobody draws and roaming nobody does without refusing them', (t) => {
  const { store, project } = fixture(t)
  const cart = { surface: 'shore', x: 700, kind: 'lantern-cart' }
  const operations = [
    { op: 'add', collection: 'entities', id: 'cart', value: cart },
    { ...move, value: { data: { roam: 40 } } },
  ]
  const edit = (store, id) => {
    const { revision } = store.read(id)
    const { diagnostics } = store.apply(id, { revision, operations, dryRun: true })
    return diagnostics.map((d) => d.code)
  }
  assert.deepEqual(edit(store, 'isle'), ['ignored-roam', 'unknown-kind'])
  const hooks = { art: { artists: { 'lantern-cart'() {} } } }
  assert.deepEqual(edit(projects({ project, hooks })), ['ignored-roam'])
})

test('Bad operations, invalid references and oversized edits leave the original bytes intact', (t) => {
  const { store, file } = fixture(t)
  const { revision } = store.read('isle')
  const bytes = readFileSync(file)
  for (const args of [
    {},
    { operations: [] },
    { operations: [move], world: starter },
    { operations: Array(257).fill(move) },
    { operations: [move, { ...move, op: 'add' }] },
    { operations: [move, { ...move, id: 'absent' }] },
    { operations: [{ ...move, collection: '__proto__' }] },
    { operations: [{ ...move, value: { id: 'different' } }] },
    { operations: [{ ...move, value: { label: 'x'.repeat(limit) } }] },
    { operations: [{ ...move, op: 'remove' }] },
  ])
    assert.throws(() => store.apply('isle', { revision, ...args }))
  assert.throws(
    () =>
      store.apply('isle', {
        revision,
        operations: [move, { op: 'remove', collection: 'entities', id: 'arrival' }],
      }),
    (error) => error.diagnostics[0].code === 'unknown-spawn',
  )
  assert.deepEqual(readFileSync(file), bytes)
  writeFileSync(file, ' '.repeat(limit + 1))
  assert.throws(() => store.read('isle'), /too large/)
})

test('Editor and project writes share a lock and reject stale clients in both directions', (t) => {
  const { store, file } = fixture(t)
  const { revision } = store.read('isle')
  const save = () => store.apply('isle', { revision, operations: [move] })
  withLock(file, () => {
    assert.throws(save, /in progress/)
    assert.throws(() => store.snapshot('isle'), /in progress/)
  })
  const edited = { ...starter, seed: 55 }
  writeMap(file, edited, starter, compileWorld)
  assert.throws(save, /Stale/)
  const current = store.read('isle')
  store.apply('isle', { revision: current.revision, operations: [move] })
  assert.throws(() => writeMap(file, starter, edited, compileWorld), /changed/)
  assert.equal(store.read('isle').world.seed, 55)
})

test('Snapshots deduplicate by content, verify integrity and require the current revision to restore', (t) => {
  const { store, project } = fixture(t)
  assert.deepEqual(store.snapshots('isle'), [])
  const { revision, snapshot } = store.snapshot('isle')
  assert.equal(store.snapshot('isle').snapshot, snapshot)
  assert.deepEqual(store.snapshots('isle'), [snapshot])
  const next = store.apply('isle', { revision, operations: [move] })
  assert.throws(() => store.restore('isle', { revision, snapshot }), /Stale/)
  assert.throws(
    () => store.restore('isle', { revision: next.revision, snapshot: '../world' }),
    /Invalid/,
  )
  const restored = store.restore('isle', { revision: next.revision, snapshot })
  assert.deepEqual(restored.world, starter)
  assert.equal(restored.revision, revision)
  // The replaced edit stays recoverable without an earlier manual snapshot.
  assert.equal(restored.replaced, next.revision)
  assert.deepEqual(store.snapshots('isle').sort(), [snapshot, next.revision].sort())
  assert.deepEqual(store.restore('isle', { revision, snapshot: next.revision }).world, next.world)
  assert.equal(store.restore('isle', { revision: next.revision, snapshot }).replaced, next.revision)
  // A hand-damaged world has no snapshot form and can still be replaced.
  writeFileSync(join(project, 'world.json'), '{"version":1}')
  const damaged = store.read('isle').revision
  assert.equal(store.restore('isle', { revision: damaged, snapshot }).replaced, null)
  writeFileSync(join(project, '.hermatic', 'snapshots', snapshot + '.json'), '{}')
  assert.throws(() => store.restore('isle', { revision, snapshot }), /contents changed/)
  assert.equal(store.read('isle').revision, revision)
})

test('Workspace names, game folders, world files and snapshot paths stay within scope', async (t) => {
  const { store, dir, workspace, project, file } = fixture(t)
  for (const name of [undefined, '', '..', '../isle', 'a/b', 'a\\b', 'a'.repeat(65)]) {
    await assert.rejects(store.create(name), /Invalid/)
    assert.throws(() => store.read(name), /Invalid/)
  }
  const { revision } = store.read('isle')
  symlinkSync(dir, join(workspace, 'escape'), 'junction')
  assert.throws(() => store.read('escape'), /directory/)
  assert.deepEqual(store.list(), ['isle'])
  symlinkSync(dir, join(project, '.hermatic'), 'junction')
  assert.throws(() => store.snapshot('isle'), /directory/)
  assert.throws(() => store.snapshots('isle'), /directory/)
  const outside = join(dir, 'world.json')
  renameSync(file, outside)
  symlinkSync(outside, file)
  assert.deepEqual(store.list(), [])
  assert.throws(() => store.apply('isle', { revision, operations: [move] }), /regular/)
  assert.deepEqual(JSON.parse(readFileSync(outside)), starter)
})

test('Replacing the workspace with a symlink cannot redirect new games', async (t) => {
  const { store, dir, workspace } = fixture(t)
  renameSync(workspace, join(dir, 'original'))
  symlinkSync(dir, workspace, 'junction')
  assert.throws(() => store.list(), /directory/)
  await assert.rejects(store.create('new'), /directory/)
  assert.equal(readdirSync(dir).includes('new'), false)
})

test('Dry runs and snapshots enforce the same serialized size limit as saves', (t) => {
  const { store, file } = fixture(t)
  const world = structuredClone(starter)
  world.entities[0].data = { samples: Array(350000).fill(0) }
  writeFileSync(file, JSON.stringify(world))
  const { revision } = store.read('isle')
  assert.throws(() => store.snapshot('isle'), /too large/)
  assert.deepEqual(store.snapshots('isle'), [])
  for (const dryRun of [true, false])
    assert.throws(() => store.apply('isle', { revision, world, dryRun }), /too large/)
})

test('An agent can change identity, spawn and seed, and unset an optional property in a single revision', (t) => {
  const { store } = fixture(t)
  const { revision } = store.open('isle')
  const { world } = store.apply('isle', {
    revision,
    operations: [
      { op: 'set', value: { id: 'sunrise', spawn: 'stairs', seed: 10 } },
      { op: 'patch', collection: 'entities', id: 'tower', value: { requires: null } },
    ],
  })
  assert.equal(world.id, 'sunrise')
  assert.equal(world.spawn, 'stairs')
  assert.equal(world.seed, 10)
  assert.ok(
    !Object.hasOwn(
      world.entities.find((e) => e.id === 'tower'),
      'requires',
    ),
  )
})

test('Kind art is set and removed as a whole and other fields survive every edit', (t) => {
  const { store } = fixture(t)
  const art = { pole: { sprite: { colors: { k: '#29233e' }, frames: [['kk', 'kk']] } } }
  const set = (value) =>
    store.apply('isle', { revision: store.read('isle').revision, operations: [{ op: 'set', value }] })
  assert.deepEqual(set({ art }).world.art, art)
  const { world } = store.apply('isle', { revision: store.read('isle').revision, operations: [move] })
  assert.deepEqual(world.art, art)
  const mounted = (doc) => doc.entities.find((e) => e.id === 'porch').data
  assert.deepEqual(mounted(world), mounted(starter))
  assert.ok(!('art' in set({ art: null }).world))
})

test('Animals and weather are set and removed without sending the rest of the world', (t) => {
  const { store } = fixture(t)
  const set = (value) =>
    store.apply('isle', { revision: store.read('isle').revision, operations: [{ op: 'set', value }] })
  const species = { mouse: { body: 'hare', size: 0.75 } }
  const ecology = { ...starter.ecology, seasonDays: 3 }
  const { world } = set({ species, ecology })
  assert.deepEqual([world.species, world.ecology], [species, ecology])
  assert.deepEqual(world.entities, starter.entities)
  assert.ok(!('species' in set({ species: null }).world))
  assert.deepEqual(set({ seed: 9 }).world.ecology, ecology)
})

test('The full scale benchmark world fits in one editable project and can be restored', async (t) => {
  const { valleyRing } = await import('../tools/scale.mjs')
  const { store } = fixture(t)
  const before = store.open('isle')
  const { revision } = store.apply('isle', { revision: before.revision, world: valleyRing() })
  const { snapshot } = store.snapshot('isle')
  const edit = store.apply('isle', { revision, operations: [{ op: 'set', value: { seed: 14 } }] })
  assert.equal(store.restore('isle', { snapshot, revision: edit.revision }).revision, revision)
})

test('An agent reads and writes the story beside a world, checked against it', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'hermatic-story-'))
  t.after(() => rmSync(root, { recursive: true }))
  const { world, story } = village()
  writeFileSync(join(root, 'world.json'), JSON.stringify(world))
  const store = projects({ project: root })
  const toolsFor = (options) => {
    const methods = {}
    registerAuthoring((id, _, fields, run) => (methods[id] = async (args) => run(args)), store, options)
    return methods
  }
  const { story_open: open, story_edit: edit } = toolsFor({})
  const { revision, story: none } = await open({})
  assert.equal(none, null)
  const file = join(root, 'story.json')

  const lost = structuredClone(story)
  lost.characters[0].actor = 'nobody'
  await assert.rejects(
    edit({ revision, story: lost }),
    (error) => error.diagnostics[0].code === 'unknown-actor',
  )
  assert.deepEqual((await edit({ revision, story, dryRun: true })).diagnostics, [])
  assert.equal(existsSync(file), false)

  const first = await edit({ revision, story })
  assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), story)
  assert.deepEqual(await open({}), { revision: first.revision, story })
  await assert.rejects(edit({ revision, story }), /Stale revision/)
  const renamed = { ...story, id: 'lane-two' }
  await edit({ revision: first.revision, story: renamed })
  assert.equal(JSON.parse(readFileSync(file, 'utf8')).id, 'lane-two')

  await assert.rejects(toolsFor({ story }).story_edit({ revision, story }), /config supplies its story/)
  assert.equal(toolsFor({ readOnly: true }).story_edit, undefined)
})
