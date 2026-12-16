import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { chromium } from 'playwright-core'
import { exportWeb } from '@hermretro/hermatic-engine/export/web'
import { icon } from '../../tools/pwa/icon.mjs'
import { startupFiles } from '../../tools/web/streaming.mjs'

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'hermatic-stream-'))
  const source = {
    '404.html': `<!doctype html><html><head><script type="module" src="./main.js"></script></head>
      <body><button>Enter</button><img src="./boat@2x.png"></body></html>`,
    'main.js': `import './shell.css'
      import { enter } from 'registration'
      import 'physics'
      document.title = 'Bay'
      document.querySelector('button').onclick = async () => {
        const { place, image } = await enter()
        const view = document.querySelector('img')
        view.src = image
        await view.decode()
        document.title = place
      }`,
    'shell.css': 'body { color: navy }',
    'regions.js': "export const enter = () => import('./cave.floor.js')",
    'cave.floor.js': `import './cave.css'
      export { default as image } from './cave@2x.png'
      export const place = 'Grotte ✦'`,
    'cave.css': 'body { color: coral }',
    'boat@2x.png': Buffer.concat([icon(16), Buffer.alloc(4096)]),
    'cave@2x.png': Buffer.concat([icon(32), Buffer.alloc(4096)]),
  }
  t.after(async () => {
    assert.deepEqual((await readdir(root)).sort(), [...Object.keys(source), 'dist'].sort())
    await rm(root, { recursive: true })
  })
  for (const [name, contents] of Object.entries(source)) await writeFile(join(root, name), contents)
  return {
    root,
    id: 'coast',
    entry: '404.html',
    revision: '1'.repeat(40),
    engineRevision: '2'.repeat(40),
    alias: {
      registration: join(root, 'regions.js'),
      physics: fileURLToPath(new URL('../../engine/physics/traverse.js', import.meta.url)),
    },
    streaming: true,
    logLevel: 'silent',
  }
}

async function verify(options) {
  const { stats, ...manifest } = await exportWeb(options)
  const dist = join(options.root, 'dist')
  assert.deepEqual(JSON.parse(await readFile(join(dist, 'manifest.json'))), manifest)
  const names = []
  for (const group of ['startup', 'deferred']) {
    let total = 0
    assert.deepEqual(Object.keys(stats[group]), Object.keys(stats[group]).sort())
    for (const [name, size] of Object.entries(stats[group])) {
      const bytes = await readFile(join(dist, name))
      assert.equal(createHash('sha256').update(bytes).digest('hex'), manifest.files[name])
      assert.equal(bytes.length, size)
      total += size
      names.push(name)
    }
    assert.equal(stats[group + 'Bytes'], total)
  }
  assert.deepEqual(names.sort(), Object.keys(manifest.files).sort())
  return { dist, manifest, stats }
}

test('Startup follows static imports across cycles and counts shared assets only once', () => {
  const chunk = (fileName, imports, importedCss = [], importedAssets = []) => ({
    type: 'chunk',
    fileName,
    imports,
    viteMetadata: { importedCss, importedAssets },
  })
  const entry = '404.html'
  const output = [
    { fileName: entry, type: 'asset', source: '<script src="/main.js"></script>' },
    { ...chunk('main.js', ['runtime.js']), isEntry: true, dynamicImports: ['later.js'] },
    chunk('runtime.js', ['shared.js']),
    chunk('shared.js', ['runtime.js'], ['theme.css'], ['map.png']),
    chunk('later.js', ['shared.js'], ['later.css'], ['map.png']),
  ]
  assert.deepEqual(
    startupFiles(output, entry),
    new Set([entry, 'main.js', 'runtime.js', 'shared.js', 'theme.css', 'map.png']),
  )
})

test('A nested 404 page loads only the startup files until entering a region', async (t) => {
  const options = await fixture(t)
  options.wasm = existsSync(
    new URL('../../target/wasm32-unknown-unknown/release/hermatic_traverse.wasm', import.meta.url),
  )
  const { dist, manifest, stats } = await verify(options)
  assert.deepEqual(await exportWeb(options), { ...manifest, stats })
  if (options.wasm) assert.equal(manifest.wasm, true)
  for (const name of Object.keys(manifest.files)) {
    if (name !== manifest.entry) assert.match(name, /^assets\/coast\/[\w-]+\.(js|css|png)$/)
  }
  const html = await readFile(join(dist, manifest.entry), 'utf8')
  for (const url of Object.keys(stats.deferred)) assert.ok(!html.includes(url))
  assert.deepEqual(
    Object.keys(stats.deferred)
      .map((name) => name.split('.').at(-1))
      .sort(),
    ['css', 'js', 'png'],
  )

  const browser = await chromium.launch({ executablePath: process.env.BROWSER_EXECUTABLE_PATH })
  t.after(() => browser.close())
  const page = await browser.newPage()
  page.setDefaultTimeout(5000)
  const url = 'https://game.test/lost/at/sea?x=1'
  const requests = new Set()
  await page.route('**/*', (route) => {
    const request = new URL(route.request().url())
    const entry = request.href === url
    const name = entry ? manifest.entry : request.pathname.slice(1)
    requests.add(name)
    if (request.origin !== new URL(url).origin || !Object.hasOwn(manifest.files, name))
      return route.abort()
    return route.fulfill({ status: entry ? 404 : 200, path: join(dist, name) })
  })
  assert.equal((await page.goto(url)).status(), 404)
  assert.equal(await page.title(), 'Bay')
  if (options.wasm) assert.equal(await page.evaluate(() => typeof globalThis.__traverse), 'function')
  assert.deepEqual([...requests].sort(), Object.keys(stats.startup))
  await page.getByRole('button').click()
  await page.waitForFunction(() => document.title === 'Grotte ✦')
  assert.deepEqual([...requests].sort(), Object.keys(manifest.files).sort())
})

test('Portable streaming games play directly from one offline HTML file', async (t) => {
  const options = await fixture(t)
  const { dist, manifest, stats } = await verify({ ...options, target: 'portable' })
  assert.deepEqual(Object.keys(stats.startup), [manifest.entry])
  assert.equal(stats.deferredBytes, 0)
  const browser = await chromium.launch({ executablePath: process.env.BROWSER_EXECUTABLE_PATH })
  t.after(() => browser.close())
  const page = await browser.newPage({ offline: true })
  page.setDefaultTimeout(5000)
  await page.goto(pathToFileURL(join(dist, manifest.entry)).href)
  await page.getByRole('button').click()
  await page.waitForFunction(() => document.title === 'Grotte ✦')
})

test('The PWA precache and games without split points count all files at startup', async (t) => {
  const options = await fixture(t)
  assert.equal((await verify({ ...options, target: 'pwa' })).stats.deferredBytes, 0)
  await writeFile(
    options.alias.registration,
    "import * as cave from './cave.floor.js'; export const enter = () => cave",
  )
  assert.equal((await verify(options)).stats.deferredBytes, 0)
  assert.ok(!('stats' in (await exportWeb({ ...options, streaming: false }))))
})
