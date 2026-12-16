import assert from 'node:assert/strict'
import { test } from 'node:test'
import { existsSync, mkdtempSync, readdirSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { initLibrary } from '../../tools/library/registry.mjs'
import { seedAssets } from '../../tools/library/assets.mjs'
import { scaffold } from '../../tools/library/templates.mjs'
import { chromium } from 'playwright-core'
import { startLibrary } from '../../tools/library/studio.mjs'

const shore = {
  name: 'shore',
  title: 'Lantern Shore',
  description: 'Light the beacon on Gull Spit.',
  engine: { mode: 'vendored', version: '0.0.7', revision: '12ab'.repeat(10) },
  kind: 'standard',
  status: 'Ready',
  actions: ['play', 'edit', 'test', 'benchmark', 'update', 'context'],
  preview: true,
  lastCheck: { ok: true, ms: 42 },
}
const grove = {
  name: 'grove',
  title: 'Firefly Grove',
  description: 'Find the last firefly.',
  engine: { mode: 'missing', version: null },
  kind: 'custom',
  status: 'Discovered',
  actions: ['context'],
  preview: false,
}
const templates = [shore, grove].map(({ name, title, description }) => ({
  id: name,
  title,
  description,
}))

async function library(t, games, action, mobile = false) {
  // Exercise Studio's real static assets and CSP. Intercept every game request
  // before it can access projects, install packages or launch a dev server.
  const { url, server } = await startLibrary({})
  t.after(() => server.close())
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage({
    viewport: mobile ? { width: 390, height: 844 } : { width: 1280, height: 720 },
    isMobile: mobile,
    hasTouch: mobile,
  })
  page.setDefaultTimeout(4000)
  const errors = []
  const calls = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (
      ['error', 'warning'].includes(message.type()) &&
      !message.text().startsWith('Failed to load resource: the server responded with a status of 409')
    )
      errors.push(message.text())
  })
  t.after(() => assert.deepEqual(errors, []))
  await page.route(url + '/api/**', async (route) => {
    const request = route.request()
    const path = new URL(request.url()).pathname
    if (path === '/api/library') {
      const assets = [{ name: 'sky.palette', bytes: 88 }]
      return route.fulfill({ json: { games, templates, assets } })
    }
    if (path === '/api/preview/shore') {
      const png =
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
      return route.fulfill({ contentType: 'image/png', body: Buffer.from(png, 'base64') })
    }
    assert.equal(path, '/api/action')
    assert.equal(request.method(), 'POST')
    assert.equal(request.headers()['content-type'], 'application/json')
    const body = request.postDataJSON()
    calls.push(body)
    const json = await action(body)
    return route.fulfill({ json, status: json.error && json.ok === undefined ? 409 : 200 })
  })
  await page.goto(url)
  assert.equal(await page.title(), 'Game library · Hermatic Studio')
  await page.locator('#new:enabled').waitFor()
  const button = (name) => page.getByRole('button', { name, exact: true })
  return { page, calls, button }
}

test('Library searches and filters games, respects available actions and isolates delayed notes', async (t) => {
  const pending = Promise.withResolvers()
  const { page, calls, button } = await library(t, [shore, grove], ({ name }) =>
    name === 'shore'
      ? pending.promise
      : { instructions: 'Keep <script> literal.', memory: 'Find a firefly.' },
  )
  const heading = page.locator('#title')
  const search = page.getByRole('searchbox')
  await page.getByRole('img', { name: 'Lantern Shore screenshot' }).waitFor()
  assert.equal(await page.locator('#version').textContent(), '0.0.7')
  assert.equal(await page.locator('#check').textContent(), 'Passed · 42 ms')
  await page.getByText('Instructions & memory').click()
  await page.getByText('Loading instructions and memory…').waitFor()
  await page.keyboard.press('/')
  assert.ok(await search.evaluate((input) => document.activeElement === input))
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  assert.equal(await heading.textContent(), 'Firefly Grove')
  assert.equal(await button('Play').count(), 0)
  assert.equal(await button('Edit').count(), 0)
  assert.equal(await button('Test').count(), 0)
  assert.ok(await page.getByText('No screenshot available').isVisible())
  await page.getByText('Instructions & memory').click()
  await page.getByText('Find a firefly.').waitFor()
  const late = page.waitForResponse('**/api/action')
  pending.resolve({ instructions: 'Shore only', memory: 'Gull Spit' })
  await late
  assert.ok(await page.getByText('Keep <script> literal.').isVisible())
  assert.deepEqual(calls, [
    { action: 'context', name: 'shore' },
    { action: 'context', name: 'grove' },
  ])
  await search.fill('BEACON')
  assert.equal(await heading.textContent(), 'Lantern Shore')
  await page.getByLabel('Game type').selectOption('custom')
  assert.ok(await page.getByText('No games match these filters.').isVisible())
  await button('Clear filters').click()
  assert.equal(await page.locator('#games button').count(), 2)
  await button('Shared assets').click()
  assert.match(await page.getByRole('dialog').innerText(), /sky.palette\s+88 B/)
  await page.keyboard.press('Escape')
  assert.equal(await page.getByRole('dialog').count(), 0)
})

test('Checks refresh status, show reports and only preview engine changes', async (t) => {
  const games = [shore, grove]
  const { page, calls, button } = await library(t, games, ({ action }) => {
    if (action === 'test') {
      games[0] = { ...shore, lastCheck: { ok: false, ms: 99 }, status: 'Check failed' }
      return { ok: false, error: 'npm test failed', ms: 99 }
    }
    if (action === 'benchmark') return { ok: true, ticks: 120, elapsedMs: 2.345, workload: 'simulation' }
    return {
      from: shore.engine,
      to: { version: '0.0.8' },
      changed: true,
      steps: ['Pin the engine archive'],
    }
  })
  await button('Test').click()
  await page.getByText('Failed · 99 ms').waitFor()
  assert.ok(await page.getByText('npm test failed', { exact: true }).isVisible())
  await button('Benchmark').click()
  await page.getByText('120 ticks in 2.35 ms').waitFor()
  await page.getByText('Full report').click()
  assert.match(await page.locator('#result pre').innerText(), /simulation/)
  await button('Preview update').click()
  await page.getByText('Pin the engine archive', { exact: true }).waitFor()
  assert.match(await page.locator('#result').innerText(), /0.0.7 → 0.0.8. No changes applied/)
  assert.deepEqual(
    calls,
    ['test', 'benchmark', 'update'].map((action) => ({ action, name: 'shore' })),
  )
  await page.getByText('Firefly Grove').click()
  assert.equal(await page.locator('#result').innerText(), '')
})

test('New game validates names, uses the selected template and opens the refreshed game on mobile', async (t) => {
  const games = []
  const { page, calls, button } = await library(
    t,
    games,
    ({ name }) => {
      if (name === 'taken') return { error: 'Game already exists' }
      games.push({ ...grove, title: name, name })
      return { ok: true }
    },
    true,
  )
  await button('New game').tap()
  const name = page.getByLabel('Game name')
  await name.fill('../invalid')
  await button('Create game').tap()
  assert.deepEqual(calls, [])
  await name.fill('taken')
  await button('Create game').tap()
  await page.getByText('Game already exists').waitFor()
  await name.fill('orchard')
  await page.getByLabel('Template').selectOption('grove')
  assert.ok(await page.getByRole('dialog').getByText('Find the last firefly.').isVisible())
  await button('Create game').tap()
  await page.getByRole('heading', { name: 'orchard' }).waitFor()
  assert.deepEqual(calls, [
    { action: 'create', name: 'taken', template: 'shore' },
    { action: 'create', name: 'orchard', template: 'grove' },
  ])
  await button('Game library').tap()
  await page.getByText('orchard', { exact: true }).first().tap()
  assert.ok(await page.getByRole('heading', { name: 'orchard' }).isVisible())
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth === innerWidth))
})

test('Large libraries scroll without squeezing previews or hiding the selected game', async (t) => {
  const games = Array.from({ length: 50 }, (_, i) => ({
    ...grove,
    name: 'grove-' + i,
    title: 'Grove ' + i,
  }))
  const { page } = await library(t, games)
  const rows = page.locator('#games button')
  assert.ok(
    await rows.evaluateAll((buttons) =>
      buttons.every((button) => button.scrollHeight <= button.clientHeight),
    ),
  )
  await rows.last().click()
  assert.equal(await page.locator('#title').textContent(), 'Grove 49')
  await page.keyboard.press('ArrowUp')
  assert.equal(await page.locator('#title').textContent(), 'Grove 48')
})

test('Library follows the player and editor URLs returned for the selected game', async (t) => {
  const { page, calls, button } = await library(t, [shore], ({ action }) => ({
    url: 'http://127.0.0.1:4173/' + action,
  }))
  await page.route('http://127.0.0.1:4173/**', (route) => route.fulfill({ body: 'Launched' }))
  for (const action of ['Play', 'Edit']) {
    await button(action).click()
    await page.waitForURL('http://127.0.0.1:4173/' + action.toLowerCase())
    await page.goBack()
  }
  assert.deepEqual(calls, [
    { action: 'play', name: 'shore' },
    { action: 'edit', name: 'shore' },
  ])
})

test('Real Studio copies art and captures a fresh screenshot only for the selected game', async (t) => {
  const base = realpathSync(mkdtempSync(join(tmpdir(), 'studio-games-')))
  const collection = initLibrary(base)
  seedAssets(base)
  t.after(() => {
    assert.deepEqual(readdirSync(collection.games).sort(), ['meadow', 'port'])
    rmSync(base, { recursive: true })
  })
  for (const name of ['meadow', 'port']) {
    const root = join(collection.games, name)
    await scaffold(root, name)
    collection.add(name, root)
  }
  const { url, server } = await startLibrary(collection)
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage()
    await page.goto(url)
    await page.locator('#games button').filter({ hasText: 'port' }).click()
    await page.getByRole('button', { name: 'Shared assets' }).click()
    await page
      .locator('#files li')
      .filter({ hasText: 'firefly.json' })
      .getByRole('button', { name: 'Copy to port' })
      .click()
    await page.getByText('Copied to assets/firefly.json').waitFor()
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: 'Refresh screenshot' }).click()
    await page.waitForFunction(() => document.querySelector('#screen img')?.naturalWidth === 480)
    for (const name of ['meadow', 'port']) {
      assert.equal(existsSync(join(collection.games, name, 'assets/firefly.json')), name === 'port')
      assert.equal(existsSync(join(collection.workspace, 'previews', name + '.png')), name === 'port')
    }
  } finally {
    await browser.close()
    server.close()
  }
})
