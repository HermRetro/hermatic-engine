import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { once } from 'node:events'
import { cp, mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { extname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'
import { icon } from '../../tools/pwa/icon.mjs'
import { exportWeb } from '@hermretro/hermatic-engine/export/web'

const types = {
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.html': 'text/html',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
}

async function fixture(t) {
  const scratch = await mkdtemp(join(tmpdir(), 'hermatic-pwa-'))
  const root = join(scratch, 'game')
  t.after(async () => {
    assert.deepEqual(await readdir(scratch), ['game'])
    await rm(scratch, { recursive: true })
  })
  await cp(new URL('../../tools/starter/', import.meta.url), root, { recursive: true })
  const modules = join(root, 'node_modules/@hermretro')
  await mkdir(modules, { recursive: true })
  await symlink(
    fileURLToPath(new URL('../../', import.meta.url)),
    join(modules, 'hermatic-engine'),
    'dir',
  )
  const files = new Map()
  async function build() {
    const manifest = await exportWeb({ root, id: 'coast', target: 'pwa', logLevel: 'silent' })
    const disk = JSON.parse(await readFile(join(root, 'dist', 'manifest.json')))
    assert.deepEqual(disk, JSON.parse(JSON.stringify(manifest)))
    files.clear()
    for (const [name, hash] of Object.entries(manifest.files)) {
      const bytes = await readFile(join(root, 'dist', name))
      assert.equal(createHash('sha256').update(bytes).digest('hex'), hash)
      files.set('/games/coast/' + name, bytes)
    }
    return manifest
  }
  const host = { clean: false, outside: false }
  const server = createServer((req, res) => {
    if (host.clean && req.url === '/games/coast/index.html')
      return res.writeHead(308, { Location: '/games/coast/' }).end()
    if (host.outside && req.url === '/games/coast/icon-180.png')
      return res.writeHead(302, { Location: '/games/bay/icon-180.png' }).end()
    if (req.url === '/games/bay/icon-180.png')
      return res
        .writeHead(200, { 'Content-Type': 'image/png' })
        .end(files.get('/games/coast/icon-180.png'))
    if (host.clean) res.setHeader('Vary', '*')

    const path = req.url === '/games/coast/' ? req.url + 'index.html' : req.url
    if (!files.has(path)) return res.writeHead(404).end()
    res.writeHead(200, { 'Content-Type': types[extname(path)], 'Cache-Control': 'no-store' })
    res.end(files.get(path))
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  return { host, files, root, build, url: 'http://127.0.0.1:' + server.address().port + '/games/coast/' }
}

test(
  'A scoped PWA installs, plays offline, and upgrades without deleting sibling caches',
  { timeout: 30000 },
  async (t) => {
    const { root, build, url } = await fixture(t)
    const manifest = await build()
    const browser = await chromium.launch()
    t.after(() => browser.close())
    const context = await browser.newContext()
    const page = await context.newPage()
    page.setDefaultTimeout(5000)
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.goto(url)
    await page.waitForFunction(() => navigator.serviceWorker.controller)
    const details = await page.evaluate(async () => {
      const registration = await navigator.serviceWorker.ready
      const manifest = await (await fetch(document.querySelector('link[rel=manifest]').href)).json()
      for (const icon of manifest.icons) {
        const image = new Image()
        image.src = icon.src
        await image.decode()
        if (image.naturalWidth + 'x' + image.naturalHeight !== icon.sizes)
          throw Error('Invalid icon size')
      }
      await caches.open('hermatic-pwa:' + location.origin + '/games/bay/#1')
      return { scope: registration.scope, manifest, keys: await caches.keys() }
    })
    assert.equal(details.scope, url)
    assert.equal(details.manifest.name, 'First Light')
    assert.equal(details.manifest.display, 'standalone')
    assert.deepEqual(
      details.manifest.icons.map((icon) => icon.sizes),
      ['192x192', '512x512'],
    )
    assert.equal(details.keys.length, 2)
    assert.equal(
      await page.evaluate(async () => !!(await navigator.serviceWorker.getRegistration('/other/'))),
      false,
    )

    await context.setOffline(true)
    await page.clock.install({ time: new Date('2025-01-01T00:00:00Z') })
    await page.clock.pauseAt(new Date('2025-01-01T00:01:00Z'))
    for (const path of ['', details.manifest.start_url]) {
      const response = await page.goto(new URL(path, url).href)
      assert.equal(response.fromServiceWorker(), true)
      assert.equal(await page.locator('.hm-place').textContent(), 'Wren Island')
    }
    await page.getByRole('button', { name: 'Play' }).click()
    await page.clock.runFor(32)
    await page.keyboard.down('ArrowRight')
    await page.clock.runFor(416)
    await page.keyboard.up('ArrowRight')
    await page.clock.runFor(64)
    assert.equal(await page.locator('.hm-prompt').textContent(), 'Take lens')
    assert.deepEqual(errors, [])

    await context.setOffline(false)
    const entry = join(root, 'index.html')
    await writeFile(entry, (await readFile(entry, 'utf8')).replace('First Light', 'Second Light'))
    const next = await build()
    assert.notEqual(next.files['sw.js'], manifest.files['sw.js'])
    // Hold the new worker on an unrelated page while the old game is still open.
    const sibling = await context.newPage()
    await sibling.goto(new URL('/other/', url).href)
    await page.evaluate(() => {
      window.notified = new Promise((resolve) =>
        window.addEventListener('hermatic:update-ready', () => resolve(true), { once: true }),
      )
    })
    const worker = await sibling.evaluateHandle(async (url) => {
      const registration = await navigator.serviceWorker.getRegistration(url)
      await registration.update()
      return registration.installing ?? registration.waiting
    }, url)
    assert.equal(await page.evaluate(() => window.notified), true)
    await page.close()
    const keys = await worker.evaluate(async (worker) => {
      if (worker.state !== 'activated')
        await new Promise((resolve, reject) => {
          worker.onstatechange = () => {
            if (worker.state === 'activated') resolve()
            if (worker.state === 'redundant') reject(Error('Update failed'))
          }
        })
      return caches.keys()
    })
    assert.equal(keys.length, 2)
    assert.ok(keys.includes(details.keys.find((key) => key.includes('/games/bay/'))))
    assert.ok(!keys.includes(details.keys.find((key) => key.includes('/games/coast/'))))
    await context.setOffline(true)
    await sibling.goto(url)
    assert.equal(await sibling.title(), 'Second Light')
  },
)

test(
  'A clean URL host can redirect the entry under its scope and return Vary: *',
  { timeout: 20000 },
  async (t) => {
    const { host, files, root, build, url } = await fixture(t)
    host.clean = true
    const entry = join(root, 'index.html')
    const custom = icon(192)
    await writeFile(join(root, 'sprite@2x.png'), Buffer.concat([custom, Buffer.alloc(5000)]))
    await writeFile(join(root, 'beacon.png'), custom)
    await writeFile(
      entry,
      (await readFile(entry, 'utf8')).replace(
        '<title>First Light</title>',
        `<title>Moon &amp; stars &#x2726; &#33;</title>
    <meta name="theme-color" content="#229988">
    <link rel="preload" as="image" href="./sprite@2x.png">
    <link rel="icon" href="./beacon.png" type="image/png" sizes="192x192">`,
      ),
    )
    await build()
    const app = JSON.parse(files.get('/games/coast/game.webmanifest'))
    assert.equal(app.name, 'Moon & stars ✦ !')
    assert.equal(app.theme_color, '#229988')
    assert.equal(app.icons[0].purpose, 'any')
    assert.deepEqual(files.get('/games/coast/icon-192.png'), custom)
    const browser = await chromium.launch()
    t.after(() => browser.close())
    const context = await browser.newContext()
    const page = await context.newPage()
    page.setDefaultTimeout(5000)
    await page.goto(url)
    assert.equal(await page.locator('meta[name=theme-color]').count(), 1)
    await page.waitForFunction(() => navigator.serviceWorker.controller)
    await context.setOffline(true)
    const sprite = [...files.keys()].find((path) => path.includes('sprite@2x'))
    assert.ok(sprite)
    assert.equal(await page.evaluate(async (path) => (await fetch(path + '#frame')).status, sprite), 200)
    assert.equal(
      await page.evaluate(async (path) => (await fetch(path.replace('@', '%40'))).status, sprite),
      200,
    )
    for (const path of ['index.html', '', 'index.html?from=home', '#beacon', 'index.html#start']) {
      const response = await page.goto(url + path)
      assert.equal(response.fromServiceWorker(), true)
      await page.locator('.hm-place').filter({ hasText: 'Wren Island' }).waitFor()
    }
  },
)

test(
  'A bad update preserves the previous complete cache on integrity or scope failure',
  { timeout: 20000 },
  async (t) => {
    const { host, files, root, build, url } = await fixture(t)
    await build()
    const browser = await chromium.launch()
    t.after(() => browser.close())
    const context = await browser.newContext()
    const page = await context.newPage()
    page.setDefaultTimeout(5000)
    await page.goto(url)
    await page.waitForFunction(() => navigator.serviceWorker.controller)
    const initial = await page.evaluate(() => caches.keys())
    const entry = join(root, 'index.html')
    const original = await readFile(entry, 'utf8')
    for (const issue of ['corrupted', 'outside']) {
      await writeFile(entry, original.replace('First Light', 'Failed update ' + issue))
      await build()
      if (issue === 'corrupted') files.set('/games/coast/icon-192.png', Buffer.from('Unexpected bytes'))
      host.outside = issue === 'outside'
      await page.evaluate(async () => {
        const registration = await navigator.serviceWorker.ready
        await registration.update()
        const worker = registration.installing
        if (!worker || worker.state === 'redundant') return
        await new Promise((resolve, reject) => {
          worker.onstatechange = () => {
            if (worker.state === 'redundant') resolve()
            if (worker.state === 'installed') reject(Error('Bad install accepted'))
          }
        })
      })
      assert.deepEqual(await page.evaluate(() => caches.keys()), initial)
    }
    await context.setOffline(true)
    await page.reload()
    assert.equal(await page.title(), 'First Light')
    await page.locator('.hm-place').filter({ hasText: 'Wren Island' }).waitFor()
  },
)
