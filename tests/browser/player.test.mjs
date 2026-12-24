import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { cp, mkdir, mkdtemp, readdir, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { chromium, firefox, webkit } from 'playwright-core'
import { exportWeb } from '@hermretro/hermatic-engine/export/web'

const engine = process.env.BROWSER || 'chromium'

async function starter(t, target, main) {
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
  if (main) await writeFile(join(root, 'main.js'), main)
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
  const place = page.locator('.hm-place')
  const action = page.locator('.hm-action')
  const prompt = page.locator('.hm-prompt')
  const stage = page.locator('.hm-stage')
  assert.equal(await place.textContent(), 'Wren Island')
  assert.equal(await canvas.getAttribute('width'), '480')
  // Two whole screen pixels per game pixel fit a 1280 by 720 page.
  assert.deepEqual(await stage.evaluate((node) => [node.clientWidth, node.clientHeight]), [960, 540])
  await page.getByRole('button', { name: 'Play' }).tap()
  await page.clock.runFor(32)
  assert.equal(await page.locator('.hm-start').isVisible(), false)
  assert.ok(
    await canvas.evaluate((view) => {
      const pixels = view.getContext('2d').getImageData(0, 0, view.width, view.height)
      return new Set(new Uint32Array(pixels.data.buffer)).size > 20
    }),
  )

  async function walk(rightMs, label) {
    await page.keyboard.down('ArrowRight')
    await page.clock.runFor(rightMs)
    await page.keyboard.up('ArrowRight')
    await page.clock.runFor(64)
    assert.equal(await action.isVisible(), true)
    assert.equal(await prompt.textContent(), label)
    await page.keyboard.press('KeyE')
    await page.clock.runFor(32)
  }
  await walk(416, 'Take lens')
  assert.equal(await action.isVisible(), false)
  await walk(784, 'Enter')
  assert.equal(await place.textContent(), 'Keeper’s Loft')
  assert.equal(await prompt.textContent(), 'Leave')

  await page.setViewportSize({ width: 390, height: 844 })
  await page.locator('canvas[width="390"]').waitFor()
  await page.clock.runFor(32)
  assert.equal(await page.evaluate(() => document.body.scrollWidth), 390)
  await page.getByRole('button', { name: 'Jump' }).tap()
  await page.clock.runFor(96)
  assert.equal(await action.isVisible(), false)
  await page.clock.runFor(512)
  await page.getByRole('button', { name: /Leave/ }).tap()
  await page.clock.runFor(32)
  assert.equal(await place.textContent(), 'Wren Island')
  assert.equal(await prompt.textContent(), 'Enter')

  const menu = page.getByRole('dialog')
  await page.getByRole('button', { name: 'Pause' }).tap()
  assert.equal(await menu.locator('.hm-status').textContent(), 'Progress saved on this device.')
  await page.clock.runFor(512)
  await menu.getByRole('button', { name: 'Resume' }).tap()
  assert.equal(await menu.isVisible(), false)
  await page.keyboard.down('ArrowLeft')
  await page.clock.runFor(512)
  await page.keyboard.up('ArrowLeft')
  assert.equal(await action.isVisible(), false)

  await page.getByRole('button', { name: 'Pause' }).tap()
  await page.reload()
  await page.clock.runFor(32)
  assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Continue')
  await page.keyboard.press('Enter')
  await page.clock.runFor(32)
  // The rabbit by the stones may be near enough to feed. The tower is out of reach.
  assert.notEqual(await prompt.textContent(), 'Enter')
  await page.keyboard.down('ArrowRight')
  await page.clock.runFor(512)
  await page.keyboard.up('ArrowRight')
  await page.clock.runFor(64)
  assert.equal(await prompt.textContent(), 'Enter')

  await page.keyboard.press('Escape')
  await menu.getByRole('button', { name: 'New game' }).tap()
  assert.equal(await menu.isVisible(), true)
  await menu.getByRole('button', { name: 'Erase progress?' }).tap()
  await page.clock.runFor(32)
  assert.equal(await action.isVisible(), false)
  await walk(416, 'Take lens')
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
    await page.locator('.hm-place').filter({ hasText: 'Wren Island' }).waitFor({ timeout: 5000 })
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
    await shell.locator('.hm-place').filter({ hasText: 'Wren Island' }).waitFor({ timeout: 5000 })
  },
)

test(`shell hooks add game copy and a saveless game starts at once (${engine})`, async (t) => {
  const { dist, manifest } = await starter(
    t,
    undefined,
    `import { mount } from '@hermretro/hermatic-engine/shell'
import world from './world.json'

mount(document.querySelector('main'), world, {
  save: false,
  start: false,
  objective: (sim) => (sim.inventory.has('lens') ? 'Climb the lighthouse' : 'Find the lens'),
  hint: (sim) => 'Tick ' + (sim.tick > 0),
  onAction(action, shell) {
    if (action.id === 'key') shell.say('The glass is still warm.')
  },
})
`,
  )
  const browser = await { chromium, firefox, webkit }[engine].launch({
    executablePath: process.env.BROWSER_EXECUTABLE_PATH,
  })
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, serviceWorkers: 'block' })
  page.setDefaultTimeout(5000)
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  const url = 'https://game.test/'
  await page.route('**/*', (route) => {
    const request = new URL(route.request().url())
    const name = request.href === url ? manifest.entry : request.pathname.slice(1)
    return Object.hasOwn(manifest.files, name)
      ? route.fulfill({ path: join(dist, name) })
      : route.abort()
  })
  await page.clock.install({ time: new Date('2025-01-01T00:00:00Z') })
  await page.clock.pauseAt(new Date('2025-01-01T00:01:00Z'))
  await page.goto(url)
  await page.clock.runFor(32)
  const objective = page.locator('.hm-objective')
  const message = page.locator('.hm-message')
  assert.equal(await page.locator('.hm-start').isVisible(), false)
  assert.equal(await page.locator('.hm-pad').isVisible(), false)
  assert.equal(await objective.textContent(), 'Find the lens')

  async function walk(ms) {
    await page.keyboard.down('ArrowRight')
    await page.clock.runFor(ms)
    await page.keyboard.up('ArrowRight')
    await page.clock.runFor(64)
    await page.keyboard.press('KeyE')
    await page.clock.runFor(32)
  }
  // Walk past the lens to the locked door, then come back for it.
  await walk(1200)
  assert.equal(await page.locator('.hm-action.hm-locked .hm-prompt').textContent(), 'Enter')
  assert.equal(await message.textContent(), 'Requires lens')
  assert.equal(await message.isVisible(), true)
  await page.keyboard.down('ArrowLeft')
  await page.clock.runFor(784)
  await page.keyboard.up('ArrowLeft')
  await page.clock.runFor(64)
  // The door's line ends at the next prompt.
  assert.equal(await page.locator('.hm-prompt').textContent(), 'Take lens')
  assert.equal(await message.isVisible(), false)
  await page.keyboard.press('KeyE')
  await page.clock.runFor(32)
  assert.equal(await message.textContent(), 'The glass is still warm.')
  assert.equal(await objective.textContent(), 'Climb the lighthouse')
  await page.clock.runFor(6100)
  assert.equal(await message.isVisible(), false)

  await page.keyboard.press('Escape')
  const menu = page.getByRole('dialog')
  assert.equal(await menu.locator('.hm-hint').textContent(), 'Tick true')
  assert.equal(await menu.locator('.hm-status').isVisible(), false)
  await page.keyboard.press('Escape')
  await menu.waitFor({ state: 'hidden' })
  assert.equal(await page.evaluate(() => localStorage.length), 0)
  assert.deepEqual(errors, [])
})

test(`the shell soundscape waits for Play, stops on pause and mutes with its switch (${engine})`, async (t) => {
  const { dist, manifest } = await starter(t)
  const browser = await { chromium, firefox, webkit }[engine].launch({
    executablePath: process.env.BROWSER_EXECUTABLE_PATH,
  })
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, serviceWorkers: 'block' })
  page.setDefaultTimeout(5000)
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  // Count every source the game makes. Notes schedule their end and beds run until halted.
  await page.addInitScript(() => {
    const made = (window.__sources = [])
    const Context = window.AudioContext.prototype
    for (const name of ['createOscillator', 'createBufferSource']) {
      const create = Context[name]
      Context[name] = function () {
        const source = create.call(this)
        made.push(source)
        return source
      }
    }
    const resume = Context.resume
    Context.resume = function () {
      window.__context = this
      return resume.call(this)
    }
    const stop = AudioScheduledSourceNode.prototype.stop
    AudioScheduledSourceNode.prototype.stop = function (when) {
      if (when === undefined) this.halted = true
      else this.ends = true
      return stop.call(this, when)
    }
  })
  const url = 'https://game.test/'
  await page.route('**/*', (route) => {
    const request = new URL(route.request().url())
    const name = request.href === url ? manifest.entry : request.pathname.slice(1)
    return Object.hasOwn(manifest.files, name)
      ? route.fulfill({ path: join(dist, name) })
      : route.abort()
  })
  await page.clock.install({ time: new Date('2025-01-01T00:00:00Z') })
  await page.clock.pauseAt(new Date('2025-01-01T00:01:00Z'))
  await page.goto(url)
  await page.clock.runFor(512)
  const sources = () => page.evaluate(() => window.__sources.length)
  // The audio thread reports state changes. Animation frames stay under the test clock.
  const settled = (want) =>
    page.evaluate(
      (want) =>
        new Promise((resolve) => {
          const context = window.__context
          if (context.state === want) resolve()
          context.addEventListener('statechange', () => context.state === want && resolve())
        }),
      want,
    )
  async function walk(ms) {
    await page.keyboard.down('ArrowRight')
    await page.clock.runFor(ms)
    await page.keyboard.up('ArrowRight')
    await page.clock.runFor(64)
  }
  assert.equal(await sources(), 0)

  await page.getByRole('button', { name: 'Play' }).click()
  await settled('running')
  await walk(800)
  const playing = await sources()
  // Beds, the score and a footfall roughly every 44 pixels walked.
  assert.ok(playing > 6, String(playing))

  await page.getByRole('button', { name: 'Pause' }).click()
  assert.ok(
    await page.evaluate(() => window.__sources.filter((s) => !s.ends).every((s) => s.halted)),
    'pausing stops every bed',
  )
  const paused = await sources()
  await page.clock.runFor(512)
  assert.equal(await sources(), paused)
  await page.getByRole('dialog').getByRole('button', { name: 'Resume' }).click()

  const toggle = page.getByRole('button', { name: 'Sound' })
  await toggle.click()
  await settled('suspended')
  assert.equal(await toggle.getAttribute('aria-pressed'), 'false')
  const muted = await sources()
  await walk(400)
  await page.keyboard.press('KeyE')
  await page.clock.runFor(64)
  assert.equal(await sources(), muted, 'the switch mutes footsteps, cues and the score')

  // The switch shows on once the game can play, which may be a moment after the browser's audio runs.
  const on = page.getByRole('button', { name: 'Sound', pressed: true })
  await toggle.click()
  await on.waitFor()
  await walk(400)
  assert.ok((await sources()) > muted)
  assert.equal(await page.evaluate(() => localStorage.getItem('first-light.save.v1.sound')), 'on')

  // Hiding the page silences it, and the beds return with it.
  const beds = () => page.evaluate(() => window.__sources.filter((s) => !s.ends && !s.halted).length)
  const hide = (hidden) =>
    page.evaluate((hidden) => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden })
      document.dispatchEvent(new Event('visibilitychange'))
    }, hidden)
  assert.ok((await beds()) > 0)
  await hide(true)
  assert.equal(await beds(), 0)
  await hide(false)
  await walk(64)
  assert.ok((await beds()) > 0)

  // A browser can hold the sound of a game that started without a click. The first press turns it on.
  await page.addInitScript(() => {
    const { resume } = AudioContext.prototype
    let held = true
    AudioContext.prototype.resume = function () {
      if (!held) return resume.call(this)
      held = false
      return new Promise(() => {})
    }
  })
  await page.reload()
  await page.clock.runFor(32)
  await page.getByRole('button', { name: 'Continue' }).press('Enter')
  await page.clock.runFor(64)
  assert.equal(await toggle.getAttribute('aria-pressed'), 'false')
  assert.equal(await beds(), 0)
  await toggle.click()
  await on.waitFor()
  await page.clock.runFor(64)
  assert.ok((await beds()) > 0)
  assert.equal(await page.evaluate(() => localStorage.getItem('first-light.save.v1.sound')), 'on')
  assert.deepEqual(errors, [])
})

test(`a story plays through the shell by keyboard and controller (${engine})`, async (t) => {
  const { dist, manifest } = await starter(
    t,
    undefined,
    `import { mount } from '@hermretro/hermatic-engine/shell'
import world from './world.json'

world.entities = world.entities.filter((entity) => entity.id !== 'nell')
world.entities.find((entity) => entity.id === 'daisies').data = {
  hermatic: { story: [{ type: 'talk', id: 'greet' }, { type: 'action', id: 'pick' }] },
}
mount(document.querySelector('main'), world, {
  story: {
    id: 'meadow',
    items: ['daisy'],
    flags: ['met'],
    characters: [{ id: 'gardener', name: 'Gardener' }],
    quests: [{ id: 'posy', steps: [{ id: 'pick', label: 'Pick two daisies' }] }],
    dialogues: [
      {
        id: 'greet',
        label: 'Say hello',
        when: { unless: ['met'] },
        nodes: [
          {
            id: 'ask',
            speaker: 'gardener',
            text: 'Would you pick two daisies?',
            choices: [
              { id: 'yes', label: 'Gladly.', set: ['met'], advance: { posy: 'inactive' }, next: 'thanks' },
              { id: 'paid', label: 'For a price.', when: { items: { daisy: 5 } } },
            ],
          },
          { id: 'thanks', speaker: 'gardener', text: 'Thank you.' },
        ],
      },
    ],
    actions: [{ id: 'pick', label: 'Pick a daisy', when: { flags: ['met'] }, give: { daisy: 1 } }],
  },
})
`,
  )
  const browser = await { chromium, firefox, webkit }[engine].launch({
    executablePath: process.env.BROWSER_EXECUTABLE_PATH,
  })
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, serviceWorkers: 'block' })
  page.setDefaultTimeout(5000)
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  const url = 'https://game.test/'
  await page.route('**/*', (route) => {
    const request = new URL(route.request().url())
    const name = request.href === url ? manifest.entry : request.pathname.slice(1)
    return Object.hasOwn(manifest.files, name)
      ? route.fulfill({ path: join(dist, name) })
      : route.abort()
  })
  await page.addInitScript(() => {
    const pad = {
      connected: true,
      mapping: 'standard',
      index: 0,
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
    }
    navigator.getGamepads = () => [pad]
    window.pad = pad
  })
  await page.clock.install({ time: new Date('2025-01-01T00:00:00Z') })
  await page.clock.pauseAt(new Date('2025-01-01T00:01:00Z'))
  await page.goto(url)
  await page.clock.runFor(32)
  async function button(index) {
    await page.evaluate((index) => (window.pad.buttons[index].pressed = true), index)
    await page.clock.runFor(32)
    await page.evaluate((index) => (window.pad.buttons[index].pressed = false), index)
    await page.clock.runFor(32)
  }
  const story = page.locator('.hm-story')
  const replies = story.getByRole('button')
  const focused = () => page.evaluate(() => document.activeElement.textContent)

  // The controller starts the game, opens the pause menu and closes it again.
  assert.equal(await page.locator('.hm-start').isVisible(), true)
  await button(0)
  assert.equal(await page.locator('.hm-start').isVisible(), false)
  await button(9)
  assert.equal(await page.getByRole('dialog').isVisible(), true)
  assert.equal(await focused(), 'Resume')
  await button(13)
  assert.equal(await focused(), 'New game')
  await button(1)
  assert.equal(await page.getByRole('dialog').isVisible(), false)

  await page.keyboard.down('ArrowLeft')
  await page.clock.runFor(176)
  await page.keyboard.up('ArrowLeft')
  await page.clock.runFor(64)
  assert.equal(await page.locator('.hm-prompt').textContent(), 'Say hello')
  assert.equal(await story.isVisible(), false)
  await page.keyboard.press('KeyE')
  await page.clock.runFor(32)
  assert.equal(await story.locator('.hm-speaker').textContent(), 'Gardener')
  assert.equal(await story.locator('.hm-line').textContent(), 'Would you pick two daisies?')
  assert.deepEqual(await replies.allTextContents(), ['Gladly.', 'For a price.'])
  assert.deepEqual([await replies.nth(0).isEnabled(), await replies.nth(1).isEnabled()], [true, false])
  assert.equal(await focused(), 'Gladly.')
  assert.equal(await page.locator('.hm-action').isVisible(), false)

  // The open conversation is part of the save.
  await page.reload()
  await page.clock.runFor(32)
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.clock.runFor(32)
  assert.equal(await story.locator('.hm-line').textContent(), 'Would you pick two daisies?')
  await button(0)
  assert.equal(await story.locator('.hm-line').textContent(), 'Thank you.')
  assert.deepEqual(await replies.allTextContents(), ['Continue'])
  assert.equal(await page.locator('.hm-objective').textContent(), 'Pick two daisies')
  await page.keyboard.press('Escape')
  await page.clock.runFor(32)
  assert.equal(await story.isVisible(), false)
  assert.equal(await page.getByRole('dialog').isVisible(), false)

  assert.equal(await page.locator('.hm-prompt').textContent(), 'Pick a daisy')
  for (let i = 0; i < 2; i++) {
    await page.keyboard.press('KeyE')
    await page.clock.runFor(32)
  }
  assert.equal(await page.locator('.hm-message').textContent(), 'Received daisy')
  await page.keyboard.press('Escape')
  assert.equal(await page.locator('.hm-items').textContent(), 'Carrying 2 × daisy')
  assert.deepEqual(errors, [])
})

test(`the shell offers and saves an ecology's care (${engine})`, async (t) => {
  const { dist, manifest } = await starter(
    t,
    undefined,
    `import { mount } from '@hermretro/hermatic-engine/shell'
import world from './world.json'

// This game lists habitats of its own, with none for the animals of the starter.
delete world.ecology
world.entities.find((entity) => entity.id === 'daisies').kind = 'habitat'
mount(document.querySelector('main'), world, {
  start: false,
  ecology: { habitats: [{ id: 'daisies', degraded: true, flora: [{ id: 'rose', species: 'rose' }] }] },
})
`,
  )
  const browser = await { chromium, firefox, webkit }[engine].launch({
    executablePath: process.env.BROWSER_EXECUTABLE_PATH,
  })
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, serviceWorkers: 'block' })
  page.setDefaultTimeout(5000)
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  const url = 'https://game.test/'
  await page.route('**/*', (route) => {
    const request = new URL(route.request().url())
    const name = request.href === url ? manifest.entry : request.pathname.slice(1)
    return Object.hasOwn(manifest.files, name)
      ? route.fulfill({ path: join(dist, name) })
      : route.abort()
  })
  await page.clock.install({ time: new Date('2025-01-01T00:00:00Z') })
  await page.clock.pauseAt(new Date('2025-01-01T00:01:00Z'))
  await page.goto(url)
  await page.clock.runFor(32)
  const action = page.locator('.hm-action')
  assert.equal(await action.isVisible(), false)
  await page.keyboard.down('ArrowLeft')
  await page.clock.runFor(176)
  await page.keyboard.up('ArrowLeft')
  await page.clock.runFor(64)
  assert.equal(await page.locator('.hm-prompt').textContent(), 'Restore')
  await page.keyboard.press('KeyE')
  await page.clock.runFor(32)
  assert.equal(await action.isVisible(), false)
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('first-light.save.v1')))
  assert.deepEqual(
    saved.simulation.ecology.changes.map(([id]) => id),
    ['daisies'],
  )
  await page.reload()
  await page.clock.runFor(64)
  assert.equal(await action.isVisible(), false)
  assert.deepEqual(errors, [])
})

test(`stairs are climbed by key, touch button and controller (${engine})`, async (t) => {
  const { dist, manifest } = await starter(
    t,
    undefined,
    `import { mount } from '@hermretro/hermatic-engine/shell'

const floor = (id, y) => ({ id, region: 'house', style: 'deck', points: [[0, y], [600, y]] })
const at = (id, surface, x, kind = 'marker') => ({ id, surface, x, kind })
globalThis.shell = mount(document.querySelector('main'), {
  version: 1,
  id: 'house',
  seed: 3,
  spawn: 'mat',
  regions: [
    { id: 'house', name: 'House', kind: 'interior', bounds: { left: 0, top: -80, right: 600, bottom: 260 } },
  ],
  surfaces: [floor('hall', 200), floor('landing', 100)],
  entities: [at('mat', 'hall', 240, 'spawn'), at('foot', 'hall', 240), at('head', 'landing', 340)],
  links: [{ id: 'flight', from: 'foot', to: 'head', bidirectional: true, via: 'stairs' }],
}, { start: false })
`,
  )
  const browser = await { chromium, firefox, webkit }[engine].launch({
    executablePath: process.env.BROWSER_EXECUTABLE_PATH,
  })
  t.after(() => browser.close())
  const page = await browser.newPage({
    viewport: { width: 1280, height: 720 },
    hasTouch: true,
    serviceWorkers: 'block',
  })
  page.setDefaultTimeout(5000)
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  const url = 'https://game.test/'
  await page.route('**/*', (route) => {
    const request = new URL(route.request().url())
    const name = request.href === url ? manifest.entry : request.pathname.slice(1)
    return Object.hasOwn(manifest.files, name)
      ? route.fulfill({ path: join(dist, name) })
      : route.abort()
  })
  await page.addInitScript(() => {
    globalThis.pad = {
      index: 0,
      connected: true,
      mapping: 'standard',
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 16 }, () => ({ pressed: false })),
    }
    globalThis.pads = []
    Object.defineProperty(navigator, 'getGamepads', { value: () => globalThis.pads })
  })
  await page.clock.install({ time: new Date('2025-01-01T00:00:00Z') })
  await page.clock.pauseAt(new Date('2025-01-01T00:01:00Z'))
  await page.goto(url)
  await page.clock.runFor(32)
  const player = () => page.evaluate(() => ({ ...globalThis.shell.simulation.player }))
  const guide = page.locator('.hm-climb')
  assert.equal(await guide.textContent(), 'WGo up')

  await page.keyboard.down('KeyW')
  await page.clock.runFor(400)
  const { climb, ground } = await player()
  assert.deepEqual([climb.link, ground], ['flight', null])
  assert.ok(climb.at > 0.2 && climb.at < 0.8)
  assert.equal(await guide.isVisible(), false)
  await page.keyboard.up('KeyW')
  await page.clock.runFor(32)
  const resting = await player()
  await page.clock.runFor(200)
  assert.deepEqual((await player()).climb, resting.climb)

  // A reload on the stairs resumes there.
  await page.evaluate(() => globalThis.shell.save())
  await page.reload()
  await page.clock.runFor(64)
  assert.deepEqual((await player()).climb, resting.climb)
  await page.keyboard.down('ArrowDown')
  await page.clock.runFor(900)
  await page.keyboard.up('ArrowDown')
  assert.equal((await player()).ground, 'hall')

  // Space jumps at the foot of the stairs, and so does W away from them.
  await page.keyboard.press('Space')
  await page.clock.runFor(64)
  assert.deepEqual([(await player()).climb, (await player()).ground], [null, null])
  await page.keyboard.down('KeyD')
  await page.clock.runFor(800)
  await page.keyboard.up('KeyD')
  await page.clock.runFor(100)
  assert.equal(await guide.isVisible(), false)
  await page.keyboard.press('KeyW')
  await page.clock.runFor(64)
  assert.ok((await player()).y < 200)
  assert.equal((await player()).climb, null)

  await page.evaluate(() => {
    const { simulation } = globalThis.shell
    const save = simulation.save()
    simulation.load({
      ...save,
      player: { ...save.player, x: 240, y: 200, vx: 0, vy: 0, ground: 'hall' },
    })
  })
  await page.clock.runFor(100)
  await page.locator('canvas').tap()
  const up = page.getByRole('button', { name: 'Up' })
  assert.equal(await page.getByRole('button', { name: 'Dive' }).isVisible(), false)
  const { x, y, width, height } = await up.boundingBox()
  await page.mouse.move(x + width / 2, y + height / 2)
  await page.mouse.down()
  await page.clock.runFor(1500)
  await page.mouse.up()
  assert.equal((await player()).ground, 'landing')
  await page.clock.runFor(32)
  assert.equal(await up.isVisible(), false)
  assert.equal(await page.getByRole('button', { name: 'Down' }).isVisible(), true)

  await page.evaluate(() => {
    globalThis.pads.push(globalThis.pad)
    globalThis.dispatchEvent(Object.assign(new Event('gamepadconnected'), { gamepad: globalThis.pad }))
    globalThis.pad.axes[1] = 0.9
  })
  await page.clock.runFor(1500)
  assert.equal((await player()).ground, 'hall')
  await page.evaluate(() => (globalThis.pad.axes[1] = -0.9))
  await page.clock.runFor(1500)
  assert.equal((await player()).ground, 'landing')
  assert.deepEqual(errors, [])
})
