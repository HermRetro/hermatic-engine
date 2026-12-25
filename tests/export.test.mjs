import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtemp, readFile, readdir, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'
import { exportWeb } from '@hermretro/hermatic-engine/export/web'
import { createSession } from '@hermretro/hermatic-engine/editor/session'

test('A standalone project exports only its runtime and produces a verifiable manifest', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'hermatic-test-'))
  t.after(async () => {
    const files = await readdir(root)
    assert.deepEqual(files.sort(), ['dist', 'index.html', 'main.js', 'theme.css'])
    await rm(root, { recursive: true })
  })
  await writeFile(join(root, 'index.html'), '<script type="module" src="./main.js"></script>')
  await writeFile(
    join(root, 'main.js'),
    "import './theme.css'; if(import.meta.env.DEV) console.log('editor-only'); document.title='game'",
  )
  await writeFile(join(root, 'theme.css'), 'body { color: red }')
  const options = { root, id: 'coast' }
  await assert.rejects(exportWeb({ ...options, entry: '../index.html' }), /filename/)
  const result = await exportWeb(options)
  const dist = join(root, 'dist')
  assert.deepEqual(
    JSON.parse(await readFile(join(dist, 'manifest.json'), 'utf8')),
    JSON.parse(JSON.stringify(result)),
  )
  assert.equal(Object.keys(result.files).length, 3)
  for (const [name, hash] of Object.entries(result.files)) {
    const bytes = await readFile(join(dist, name))
    assert.equal(createHash('sha256').update(bytes).digest('hex'), hash)
    assert.ok(!bytes.includes('editor-only'))
  }
  assert.match(await readFile(join(dist, 'index.html'), 'utf8'), /src="\/assets\/coast\//)
  assert.deepEqual(await exportWeb(options), result)
})

test('Editor sessions validate before committing and isolate undo history by project', () => {
  const Session = createSession(
    { x: 1 },
    (doc) => {
      if (doc.x < 0) throw Error('Outside')
      return doc.x
    },
    'fixture',
  )
  const a = new Session(),
    b = new Session()
  a.change((doc) => {
    doc.x = 5
  })
  assert.throws(() => a.replace({ x: -8 }), /Outside/)
  assert.equal(a.map, 5)
  assert.equal(b.map, 1)
  a.history(true)
  assert.equal(a.dirty, false)
  a.history(false)
  assert.equal(a.map, 5)
})

test('A failed export preserves the last good build and refuses linked output directories', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'hermatic-output-'))
  const { rename, symlink } = await import('node:fs/promises')
  t.after(async () => {
    const names = await readdir(root)
    assert.ok(names.every((name) => ['dist', 'index.html', 'previous'].includes(name)))
    await rm(root, { recursive: true })
  })
  const opts = { id: 'isle', root, logLevel: 'silent' }
  const page = join(root, 'index.html')
  await writeFile(page, '<h1>Playable</h1>')
  await exportWeb(opts)
  const file = join(root, 'dist', 'index.html')
  const html = await readFile(file, 'utf8')
  await writeFile(page, '<script type="module" src="./absent.js"></script>')
  // Agents see the bundler's reason. The host path stays private.
  await assert.rejects(exportWeb(opts), (error) => {
    assert.equal(error.code, 'BUILD')
    assert.match(error.message, /^Web export failed\. .*absent\.js/s)
    assert.ok(!error.message.includes(root) && !error.message.includes('\u001b'))
    return true
  })
  assert.equal(await readFile(file, 'utf8'), html)
  await rename(join(root, 'dist'), join(root, 'previous'))
  await symlink(join(root, 'previous'), join(root, 'dist'), 'dir')
  await assert.rejects(exportWeb(opts), /regular dist/)
  assert.equal(await readFile(file, 'utf8'), html)
})

test('Scenes that share small modules in many combinations leave few files, and none of it in the start', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'hermatic-streaming-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  await writeFile(join(root, 'index.html'), '<script type="module" src="./main.js"></script>')
  const scenes = ['bay', 'loft', 'pier', 'hill', 'inn', 'mill']
  const shared = scenes.flatMap((a, i) => scenes.slice(i + 1).map((b) => [a, b]))
  for (const [a, b] of shared)
    await writeFile(
      join(root, `${a}-${b}.js`),
      `export default (x) => document.title + x + 'between ${a} and ${b}'`,
    )
  for (const scene of scenes) {
    const own = shared.filter((pair) => pair.includes(scene))
    const lines = own.map(([a, b], n) => `import f${n} from './${a}-${b}.js'`)
    await writeFile(
      join(root, scene + '.js'),
      `${lines.join('\n')}\nexport const enter = () => [${own.map((_, n) => `f${n}('${scene}')`)}]`,
    )
  }
  await writeFile(
    join(root, 'main.js'),
    `const scenes = { ${scenes.map((name) => `${name}: () => import('./${name}.js')`)} }
addEventListener('click', async ({ target }) => (await scenes[target.id]()).enter())`,
  )
  const { files, stats } = await exportWeb({ id: 'scenes', root, streaming: true, logLevel: 'silent' })
  // Six scenes and fifteen modules, each shared by another two.
  assert.ok(Object.keys(files).length < 12, Object.keys(files).join(' '))
  const read = (names) => Promise.all(names.map((name) => readFile(join(root, 'dist', name), 'utf8')))
  assert.doesNotMatch((await read(Object.keys(stats.startup))).join(''), /between/)
  const deferred = (await read(Object.keys(stats.deferred))).join('')
  for (const [a, b] of shared) assert.ok(deferred.includes(`between ${a} and ${b}`))
})

test('Shared files that need each other run every module after the ones it imports', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'hermatic-order-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  await writeFile(join(root, 'package.json'), '{ "type": "module" }')
  await writeFile(join(root, 'index.html'), '<script type="module" src="./main.js"></script>')
  // What each part calls as soon as it is loaded. Two of them are too large to be joined with others.
  const needs = [[], [0], [0, 1], [1], [0, 2, 3]]
  const large = [0, 2]
  const scenes = { bay: [2, 4], loft: [1, 3], pier: [3, 4], hill: [0, 1, 2] }
  const imports = (name, list) =>
    list.map((n) => `import { ${name}${n} } from './part${n}.js'\n`).join('')
  for (const [i, list] of needs.entries())
    await writeFile(
      join(root, `part${i}.js`),
      `${imports('make', list)}const text = '${'x'.repeat(large.includes(i) ? 70_000 : 1)}'
export const make${i} = (by) => 'made by ${i} for ' + by + text.length
export const kept${i} = [${list.map((n) => `make${n}(${i})`)}]`,
    )
  for (const [name, list] of Object.entries(scenes))
    await writeFile(
      join(root, name + '.js'),
      `${imports('kept', list)}export const enter = () => [${list.map((n) => 'kept' + n)}]`,
    )
  await writeFile(
    join(root, 'main.js'),
    `const scenes = { ${Object.keys(scenes).map((name) => `${name}: () => import('./${name}.js')`)} }
addEventListener('click', async ({ target }) => (await scenes[target.id]()).enter())`,
  )
  const { stats } = await exportWeb({ id: 'order', root, streaming: true, logLevel: 'silent' })
  const made = (i) => needs[i].map((n) => `made by ${n} for ${i}${large.includes(n) ? 70_000 : 1}`)
  const entered = []
  for (const name of Object.keys(stats.deferred)) {
    const { enter } = await import(pathToFileURL(join(root, 'dist', name)))
    if (enter) entered.push(JSON.stringify(enter()))
  }
  assert.deepEqual(
    entered.sort(),
    Object.values(scenes)
      .map((list) => JSON.stringify(list.map(made)))
      .sort(),
  )
})

test('Portable HTML keeps explicitly linked icons and no external script or image files', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'hermatic-icon-'))
  t.after(async () => {
    assert.deepEqual((await readdir(root)).sort(), ['dist', 'icon.png', 'index.html', 'main.js'])
    await rm(root, { recursive: true })
  })
  await writeFile(join(root, 'icon.png'), Buffer.from([137, 80, 78, 71]))
  await writeFile(
    join(root, 'index.html'),
    '<link rel="icon" href="/icon.png"><script type="module" src="./main.js"></script>',
  )
  await writeFile(join(root, 'main.js'), 'document.title="Sky"')
  const manifest = await exportWeb({ id: 'fixture', root, target: 'portable', logLevel: 'silent' })
  assert.deepEqual(Object.keys(manifest.files), ['index.html'])
  assert.match(
    await readFile(join(root, 'dist/index.html'), 'utf8'),
    /href="data:image\/png;base64,iVBORw=="/,
  )
})
