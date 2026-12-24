import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import {
  existsSync,
  linkSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { authoredOptions } from '../lib/authoring/index.js'
import { listAssets, readAsset, seedAssets, shareAsset, useAsset } from '../tools/library/assets.mjs'
import { initLibrary } from '../tools/library/registry.mjs'
import { projects } from '../tools/mcp/projects.mjs'
import { ProjectError } from '../tools/problem.mjs'
import starter from '../tools/starter/world.json' with { type: 'json' }

const name = 'sunset.json'
const source = 'assets/evening.json'
const data = { palette: { sky: '#ff6688', sunlit: '#ffee99' } }
const text = JSON.stringify(data, null, 2) + '\n'

function fixture(t) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'hermatic-assets-')))
  const library = join(dir, 'library')
  const registry = initLibrary(library)
  const shared = join(library, 'shared', 'assets')
  const from = join(registry.games, 'isle')
  const to = join(registry.games, 'bay')
  const outside = join(dir, 'outside')
  for (const root of [from, to, outside]) {
    mkdirSync(root)
    writeFileSync(join(root, 'world.json'), JSON.stringify(starter))
  }
  mkdirSync(join(from, 'assets'))
  writeFileSync(join(from, source), text)
  t.after(() => {
    assert.ok(readdirSync(dir).includes('library'))
    rmSync(dir, { recursive: true })
  })
  return { library, registry, shared, from, to, outside }
}

test('Sharing and using art makes independent, byte-exact copies with no host paths', (t) => {
  const { library, shared, from, to } = fixture(t)
  const metadata = {
    name,
    kind: 'palette',
    bytes: Buffer.byteLength(text),
    sha256: createHash('sha256').update(text).digest('hex'),
  }
  assert.deepEqual(listAssets(library), [])
  assert.equal(existsSync(shared), false)
  assert.deepEqual(shareAsset(library, from, { name, source }), metadata)
  writeFileSync(join(from, source), '{}')
  assert.deepEqual(listAssets(library), [metadata])
  assert.deepEqual(readAsset(library, name), { ...metadata, data })
  const path = 'assets/' + name
  assert.deepEqual(useAsset(library, to, { name }), { ...metadata, path })
  assert.equal(readFileSync(join(to, path), 'utf8'), text)
  assert.equal(statSync(join(to, path)).mode & 0o111, 0)
  assert.deepEqual(JSON.parse(readFileSync(join(to, 'world.json'))), starter)
  writeFileSync(join(to, path), 'edited')
  assert.throws(() => useAsset(library, to, { name }), /already exists/)
  assert.equal(readFileSync(join(to, path), 'utf8'), 'edited')
  assert.equal(readFileSync(join(shared, name), 'utf8'), text)
})

test('Starter art is idempotent and can be applied with a revision-checked world_edit', (t) => {
  const { library, to } = fixture(t)
  const seeds = seedAssets(library)
  assert.deepEqual(seedAssets(library), seeds)
  assert.deepEqual(listAssets(library), seeds)
  const store = projects({ project: to })
  const { world, revision } = store.open()
  const palette = readAsset(library, 'twilight.json').data
  const sprite = readAsset(library, 'firefly.json').data
  const operations = [
    [world.spawn, palette],
    ['nell', sprite],
  ].map(([id, art]) => {
    const { data } = world.entities.find((entity) => entity.id === id)
    return {
      op: 'patch',
      collection: 'entities',
      id,
      value: { data: { ...data, hermatic: { ...data?.hermatic, ...art } } },
    }
  })
  const preview = store.apply(undefined, { revision, operations, dryRun: true })
  assert.equal(store.open().revision, revision)
  const saved = store.apply(undefined, { revision, operations })
  assert.deepEqual(saved.world, preview.world)
  const { hermatic } = saved.world.entities.find((entity) => entity.id === 'nell').data
  assert.equal(hermatic.look.body, 'slim')
  const { art } = authoredOptions(saved.world)
  assert.deepEqual(art.palette, palette.palette)
  assert.deepEqual(art.entityArtists.nell.footingFrames, sprite.sprite.frames)
})

test('Seed and share never replace an existing asset or its digest', (t) => {
  const { library, shared, from } = fixture(t)
  const args = { source, name: 'lagoon.json' }
  const custom = shareAsset(library, from, args)
  assert.throws(() => shareAsset(library, from, args), /already exists/)
  seedAssets(library)
  assert.deepEqual(readAsset(library, args.name), { ...custom, data })
  writeFileSync(join(shared, name), 'unmanaged')
  assert.throws(() => shareAsset(library, from, { source, name }), /already exists/)
  assert.equal(readFileSync(join(shared, name), 'utf8'), 'unmanaged')
  assert.equal(existsSync(join(shared, name + '.sha256')), false)
})

test('Only registered external games can share or receive art', (t) => {
  const { library, registry, outside, from } = fixture(t)
  shareAsset(library, from, { name, source })
  assert.throws(() => useAsset(library, outside, { name }), ProjectError)
  assert.equal(existsSync(join(outside, 'assets')), false)
  registry.add('external', outside)
  const { path } = useAsset(library, outside, { name })
  const copy = { source: path, name: 'copy.json' }
  shareAsset(library, outside, copy)
  registry.remove('external')
  assert.throws(() => shareAsset(library, outside, { ...copy, name: 'again.json' }), ProjectError)
  assert.deepEqual(
    listAssets(library).map((item) => item.name),
    [copy.name, name],
  )
})

test('Private paths, traversal, invalid files and secrets stay out of the library and errors', (t) => {
  const { library, from, to } = fixture(t)
  const share = (options) => shareAsset(library, from, { name, source, ...options })
  const safe = (error) =>
    error instanceof ProjectError && !/sensitive|hermatic-assets-/.test(error.message)
  for (const file of [
    '../evening.json',
    './evening.json',
    'a/b.json',
    'a\\b.json',
    '.env',
    '.ssh',
    'private.json',
    'credentials.json',
    'secret.json',
    'client-secret.json',
    'a.local.json',
    'script.js',
    'x.svg',
    'x.json\0',
    '/etc/passwd',
    'x'.repeat(65) + '.json',
  ]) {
    assert.throws(() => share({ name: file }), safe)
    assert.throws(() => share({ source: 'assets/' + file }), safe)
    assert.throws(() => readAsset(library, file), safe)
    assert.throws(() => useAsset(library, to, { name: file }), safe)
  }
  for (const file of ['world.json', '.hermatic/evening.json', join(from, source), '../' + source])
    assert.throws(() => share({ source: file }), safe)
  for (const bad of [
    '{sensitive',
    'null',
    '{}',
    '{"palette":{}}',
    '{"palette":{"sky":"sensitive"}}',
    '{"palette":{"sky":"sensitive","sky":"#ffffff"}}',
    '{"sprite":{"colors":{"A":"sky"},"frames":[["B"]]}}',
    '{"sprite":{"colors":{"A":"sky"},"frames":[["A"]],"script":"sensitive"}}',
    '{"palette":{"sky":"#ffffff"},"token":"sensitive"}',
    '{"dialogue":[{"label":"sensitive"}]}',
    text.padEnd(65537),
  ]) {
    writeFileSync(join(from, source), bad)
    assert.throws(() => share(), safe)
  }
  writeFileSync(join(from, 'assets/run.json'), text, { mode: 0o700 })
  assert.throws(() => share({ source: 'assets/run.json' }), /non-executable/)
  assert.deepEqual(listAssets(library), [])
})

test('Damaged entries cannot be read or copied and leave other assets visible', (t) => {
  const { library, shared, from, to } = fixture(t)
  shareAsset(library, from, { name, source })
  const intact = shareAsset(library, from, { name: 'dawn.json', source })
  const file = join(shared, name)
  writeFileSync(file, text.replace('ff6688', 'ee4488'))
  assert.deepEqual(listAssets(library), [intact])
  assert.throws(() => useAsset(library, to, { name }), /checksum/)
  assert.equal(existsSync(join(to, 'assets')), false)
  writeFileSync(file, text)
  writeFileSync(file + '.sha256', '0'.repeat(64))
  assert.throws(() => readAsset(library, name), /checksum/)
})

test('Replacing the library or games folder with a link cannot redirect an operation', (t) => {
  const { library, from, to, outside } = fixture(t)
  const file = join(outside, 'game')
  mkdirSync(file)
  const linked = join(library, 'games', 'game')
  symlinkSync(file, linked, 'dir')
  seedAssets(library)
  assert.throws(() => useAsset(library, linked, { name: 'firefly.json' }), ProjectError)
  assert.deepEqual(readdirSync(file), [])
  renameSync(join(library, 'games'), join(library, 'old-games'))
  symlinkSync(join(library, 'old-games'), join(library, 'games'), 'dir')
  assert.throws(() => shareAsset(library, from, { name, source }), ProjectError)
  assert.throws(() => useAsset(library, to, { name: 'firefly.json' }), ProjectError)
  renameSync(library, library + '-moved')
  symlinkSync(library + '-moved', library, 'dir')
  assert.throws(() => seedAssets(library), ProjectError)
  assert.throws(() => readAsset(library, 'firefly.json'), ProjectError)
})

test('Symlinks and hard links cannot redirect reads or writes', (t) => {
  const { library, from, to, shared, outside } = fixture(t)
  const share = (file) => shareAsset(library, from, { name, source: 'assets/' + file })
  const external = join(outside, name)
  writeFileSync(external, text)
  symlinkSync(external, join(from, 'assets/sym.json'))
  linkSync(external, join(from, 'assets/hard.json'))
  for (const file of ['sym.json', 'hard.json']) assert.throws(() => share(file), ProjectError)
  share('evening.json')
  symlinkSync(outside, join(to, 'assets'), 'dir')
  assert.throws(() => useAsset(library, to, { name }), ProjectError)
  assert.deepEqual(readdirSync(outside).sort(), [name, 'world.json'])
  symlinkSync(external, join(from, 'assets', name))
  assert.throws(() => useAsset(library, from, { name }), ProjectError)
  assert.equal(readFileSync(external, 'utf8'), text)
  renameSync(join(shared, name), join(shared, 'original'))
  symlinkSync(external, join(shared, name))
  assert.throws(() => readAsset(library, name), ProjectError)
  renameSync(shared, join(library, 'original'))
  symlinkSync(outside, shared, 'dir')
  assert.throws(() => listAssets(library), ProjectError)
  assert.throws(() => seedAssets(library), ProjectError)
  assert.throws(() => share('evening.json'), ProjectError)
})
