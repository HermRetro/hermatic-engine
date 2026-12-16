import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtemp, readFile, readdir, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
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
