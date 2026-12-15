import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { cp, mkdir, mkdtemp, readdir, rm, symlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { chromium, firefox, webkit } from 'playwright-core'
import { exportWeb } from '@hermretro/hermatic-engine/export/web'

const engine = process.env.BROWSER || 'chromium'

async function starter(t, target) {
  const scratch = await mkdtemp(join(tmpdir(), 'hermatic-player-'))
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
    'junction',
  )
  const manifest = await exportWeb({ id: 'first-light', target, root, logLevel: 'silent' })
  return { dist: join(root, 'dist'), manifest }
}

test(`exported starter supports keyboard travel and touch offline (${engine})`, async (t) => {
  const browsers = { chromium, firefox, webkit }
  assert.ok(Object.hasOwn(browsers, engine), 'Set BROWSER to chromium, firefox or webkit')
  const { dist, manifest } = await starter(t)
  const browser = await browsers[engine].launch({ executablePath: process.env.BROWSER_EXECUTABLE_PATH })
  t.after(() => browser.close())
  const page = await browser.newPage({
    viewport: { width: 1280, height: 720 },
    hasTouch: true,
    serviceWorkers: 'block',
  })
  page.setDefaultTimeout(5000)
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (['error', 'warning'].includes(message.type())) errors.push(message.text())
  })

  // Only the exported files are available, even from a nested page URL.
  const url = 'https://game.test/deep/path/'
  await page.route('**/*', (route) => {
    const request = new URL(route.request().url())
    const name = request.href === url ? manifest.entry : request.pathname.slice(1)
    if (request.origin !== new URL(url).origin || !Object.hasOwn(manifest.files, name)) {
      errors.push('Unexpected request ' + request.href)
      return route.abort()
    }
    return route.fulfill({ path: join(dist, name) })
  })

  // Advancing animation frames explicitly keeps short interaction windows reliable on slow hosts.
  await page.clock.install({ time: new Date('2025-01-01T00:00:00Z') })
  await page.clock.pauseAt(new Date('2025-01-01T00:01:00Z'))
  await page.goto(url)
  await page.clock.runFor(32)
  assert.equal(page.url(), url)
  assert.equal(await page.title(), 'First Light')
  assert.equal(await page.locator('vite-error-overlay').count(), 0)
  const canvas = page.locator('canvas')
  const place = page.locator('#place')
  const action = page.locator('#action')
  assert.equal(await place.textContent(), 'Wren Island')
  assert.equal(await canvas.getAttribute('width'), '480')
  assert.ok(
    await canvas.evaluate((view) => {
      const pixels = view.getContext('2d').getImageData(0, 0, view.width, view.height)
      return new Set(new Uint32Array(pixels.data.buffer)).size > 20
    }),
  )

  async function walk(rightMs, prompt) {
    await page.keyboard.down('ArrowRight')
    await page.clock.runFor(rightMs)
    await page.keyboard.up('ArrowRight')
    await page.clock.runFor(64)
    assert.equal(await action.isVisible(), true)
    assert.equal(await action.textContent(), 'E · ' + prompt)
    await page.keyboard.press('KeyE')
    await page.clock.runFor(32)
  }
  await walk(416, 'Take lens')
  assert.equal(await action.isVisible(), false)
  await walk(784, 'Enter')
  assert.equal(await place.textContent(), 'Keeper’s Loft')
  assert.equal(await action.textContent(), 'E · Leave')

  await page.setViewportSize({ width: 390, height: 844 })
  await page.locator('canvas[width="280"]').waitFor()
  await page.clock.runFor(32)
  assert.equal(await page.evaluate(() => document.body.scrollWidth), 390)
  await page.getByRole('button', { name: 'Jump' }).tap()
  await page.clock.runFor(96)
  assert.equal(await action.isVisible(), false)
  await page.clock.runFor(512)
  await page.getByRole('button', { name: /Leave/ }).tap()
  await page.clock.runFor(32)
  assert.equal(await place.textContent(), 'Wren Island')
  assert.equal(await action.textContent(), 'E · Enter')
  assert.deepEqual(errors, [])
})

test(
  'Portable HTML launches directly from disk and webview assets are relative (' + engine + ')',
  async (t) => {
    const { dist, manifest } = await starter(t, 'portable')
    assert.deepEqual(Object.keys(manifest.files), ['index.html'])
    const browser = await { chromium, firefox, webkit }[engine].launch({
      executablePath: process.env.BROWSER_EXECUTABLE_PATH,
    })
    t.after(() => browser.close())
    const page = await browser.newPage()
    await page.route(/^https?:/, (route) => route.abort())
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('request', (r) => {
      if (!r.isNavigationRequest()) errors.push(r.url().slice(0, 50))
    })
    await page.goto(pathToFileURL(join(dist, manifest.entry)).href)
    await page.locator('#place').filter({ hasText: 'Wren Island' }).waitFor({ timeout: 5000 })
    assert.deepEqual(errors, [])
    const webview = await starter(t, 'webview')
    const { readFile } = await import('node:fs/promises')
    const html = await readFile(join(webview.dist, 'index.html'), 'utf8')
    assert.ok(html.includes('src="./assets/first-light/'))
    for (const build of [{ dist, manifest }, webview]) {
      for (const [name, hash] of Object.entries(build.manifest.files)) {
        const bytes = await readFile(join(build.dist, name))
        assert.equal(createHash('sha256').update(bytes).digest('hex'), hash)
      }
    }
    const shell = await browser.newPage()
    const origin = 'https://game.test/shell/app/'
    await shell.route('**/*', (route) => {
      const url = route.request().url()
      const name = url.slice(origin.length)
      if (!url.startsWith(origin) || !Object.hasOwn(webview.manifest.files, name)) return route.abort()
      return route.fulfill({ path: join(webview.dist, name) })
    })
    await shell.goto(origin + 'index.html')
    await shell.locator('#place').filter({ hasText: 'Wren Island' }).waitFor({ timeout: 5000 })
  },
)
