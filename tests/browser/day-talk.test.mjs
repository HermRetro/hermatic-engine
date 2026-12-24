import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { chromium, firefox, webkit } from 'playwright-core'
import { exportWeb } from '@hermretro/hermatic-engine/export/web'
import { village } from '../support/village.mjs'

const engine = process.env.BROWSER || 'chromium'
const url = 'https://game.test/'

/** A page with Ida on her way from the stoop to the corner and the player some way behind her. */
async function meeting(t, setup = {}) {
  const { world, story } = village()
  world.entities.find(({ id }) => id === 'arrival').x = 440
  story.dialogues[0].nodes[0].choices = [
    { id: 'where', label: 'Where are you off to?', next: 'there' },
    { id: 'bye', label: 'Goodbye.' },
  ]
  story.dialogues[0].nodes.push({ id: 'there', speaker: 'ida', text: 'The lamp, to read.' })
  const root = await mkdtemp(join(tmpdir(), 'hermatic-talk-'))
  t.after(() => rm(root, { recursive: true }))
  const modules = join(root, 'node_modules/@hermretro')
  await mkdir(modules, { recursive: true })
  await symlink(
    fileURLToPath(new URL('../../', import.meta.url)),
    join(modules, 'hermatic-engine'),
    'junction',
  )
  await writeFile(
    join(root, 'index.html'),
    `<meta name="viewport" content="width=device-width" /><style>body { margin: 0 }</style>
<main></main><script type="module" src="./main.js"></script>`,
  )
  await writeFile(
    join(root, 'main.js'),
    `import { mount } from '@hermretro/hermatic-engine/shell'
const game = mount(document.querySelector('main'), ${JSON.stringify(world)}, {
  start: false,
  story: ${JSON.stringify(story)},
  art: {
    // Keep to where the view would settle, and leave word of it.
    camera({ target }) {
      window.view = { x: Math.round(target.x), y: target.y }
      return window.view
    },
  },
})
game.simulation.setHour(12.2)
window.game = game
`,
  )
  const { files, entry } = await exportWeb({ id: 'lane', root, logLevel: 'silent' })
  const browser = await { chromium, firefox, webkit }[engine].launch({
    executablePath: process.env.BROWSER_EXECUTABLE_PATH,
  })
  t.after(() => browser.close())
  const page = await browser.newPage({ serviceWorkers: 'block', ...setup })
  page.setDefaultTimeout(5000)
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.route('**/*', (route) => {
    const request = new URL(route.request().url())
    const name = request.href === url ? entry : request.pathname.slice(1)
    return Object.hasOwn(files, name) ? route.fulfill({ path: join(root, 'dist', name) }) : route.abort()
  })
  await page.addInitScript(() => {
    window.pad = {
      connected: true,
      mapping: 'standard',
      index: 0,
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
    }
    navigator.getGamepads = () => [window.pad]
  })
  await page.clock.install({ time: new Date('2025-01-01T00:00:00Z') })
  await page.clock.pauseAt(new Date('2025-01-01T00:01:00Z'))
  await page.goto(url)
  await page.clock.runFor(32)

  const action = page.locator('.hm-action')
  const ida = () =>
    page.evaluate(() => {
      const { simulation } = window.game
      const { x, walking } = simulation
        .actors({ left: 0, right: 1200, top: 0, bottom: 270 })
        .find(({ id }) => id === 'ida')
      return { x, walking: !!walking, player: simulation.player.x }
    })
  // How far the tail of a box is from the person it is about, in screen pixels.
  const astray = (box) =>
    page.evaluate((box) => {
      const node = document.querySelector(box)
      const canvas = document.querySelector('canvas')
      const { simulation } = window.game
      const { x } = simulation
        .actors({ left: 0, right: 1200, top: 0, bottom: 270 })
        .find(({ id }) => id === 'ida')
      const seen = canvas.getBoundingClientRect()
      const scale = seen.width / canvas.width
      const tail = getComputedStyle(node, '::before')
      const at = node.getBoundingClientRect().left + parseFloat(tail.left) + node.clientLeft
      return {
        pixels: Math.abs(at - (seen.left + (x - window.view.x) * scale)) / scale,
        content: tail.content,
      }
    }, box)
  // Whether the conversation hides the person it is with.
  const covers = () =>
    page.evaluate(() => {
      const panel = document.querySelector('.hm-story').getBoundingClientRect()
      const canvas = document.querySelector('canvas')
      const seen = canvas.getBoundingClientRect()
      const { y } = window.game.simulation
        .actors({ left: 0, right: 1200, top: 0, bottom: 270 })
        .find(({ id }) => id === 'ida')
      const feet = seen.top + ((y - window.view.y) * seen.height) / canvas.height
      return panel.top < feet && panel.bottom > feet - (24 * seen.height) / canvas.height
    })
  return { page, action, ida, astray, covers, errors, story: page.locator('.hm-story') }
}

/** Hold a control until the prompt comes up. */
async function catchUp({ page, action }, hold, release) {
  await hold()
  for (let i = 0; i < 80 && !(await action.isVisible()); i++) await page.clock.runFor(50)
  await release()
  await page.clock.runFor(200)
  assert.equal(await page.locator('.hm-prompt').textContent(), 'Talk to Ida')
}

test(`the prompt and the conversation follow a person who is out walking (${engine})`, async (t) => {
  const scene = await meeting(t, { viewport: { width: 1280, height: 720 } })
  const { page, ida, astray, covers, errors, story } = scene
  const before = await ida()
  await page.clock.runFor(500)
  const after = await ida()
  assert.ok(after.walking && after.x > before.x + 15, 'she is on her way')

  await catchUp(
    scene,
    () => page.keyboard.down('ArrowRight'),
    () => page.keyboard.up('ArrowRight'),
  )
  assert.notEqual((await astray('.hm-action')).content, 'none')
  assert.ok((await astray('.hm-action')).pixels <= 4, JSON.stringify(await astray('.hm-action')))

  await page.keyboard.press('KeyE')
  await page.clock.runFor(32)
  assert.equal(await story.locator('.hm-speaker').textContent(), 'Ida')
  const stopped = await ida()
  assert.equal(await covers(), false)
  assert.ok((await astray('.hm-story')).pixels <= 4)
  await page.clock.runFor(4000)
  assert.equal((await ida()).x, stopped.x, 'she waits while they talk')

  // The tail keeps to her while the player walks past.
  await page.evaluate(() => (window.game.simulation.player.x += 24))
  await page.clock.runFor(32)
  assert.ok((await astray('.hm-story')).pixels <= 4)

  await page.keyboard.press('1')
  await page.clock.runFor(32)
  assert.equal(await story.locator('.hm-line').textContent(), 'The lamp, to read.')
  await page.keyboard.press('Enter')
  await page.clock.runFor(32)
  assert.equal(await story.isVisible(), false)

  // Left alone, she goes on her way.
  await page.keyboard.down('ArrowLeft')
  await page.clock.runFor(2500)
  await page.keyboard.up('ArrowLeft')
  assert.ok((await ida()).x > stopped.x + 20)
  assert.deepEqual(errors, [])
})

test(`a finger can talk to a person who is out walking (${engine})`, async (t) => {
  const scene = await meeting(t, {
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    ...(engine !== 'firefox' && { isMobile: true }),
  })
  const { page, action, astray, covers, errors, story } = scene
  await catchUp(
    scene,
    () => page.keyboard.down('ArrowRight'),
    () => page.keyboard.up('ArrowRight'),
  )
  assert.ok((await astray('.hm-action')).pixels <= 4)
  await action.tap()
  await page.clock.runFor(64)
  assert.equal(await story.locator('.hm-line').textContent(), 'Morning.')
  assert.equal(await covers(), false)
  const pad = page.locator('.hm-pad')
  assert.equal(await pad.isVisible(), false, 'the pad makes room for the replies')
  const replies = story.getByRole('button')
  assert.ok((await replies.first().boundingBox()).height >= 40, 'a reply is as large as a fingertip')
  await replies.nth(1).tap()
  await page.clock.runFor(64)
  assert.equal(await pad.isVisible(), true)
  assert.equal(await story.isVisible(), false)
  assert.deepEqual(errors, [])
})

test(`a controller can talk to a person who is out walking (${engine})`, async (t) => {
  const scene = await meeting(t, { viewport: { width: 1280, height: 720 } })
  const { page, errors, story } = scene
  const hold = (button, pressed) =>
    page.evaluate(
      ([button, pressed]) => (window.pad.buttons[button].pressed = pressed),
      [button, pressed],
    )
  async function press(button) {
    await hold(button, true)
    await page.clock.runFor(32)
    await hold(button, false)
    await page.clock.runFor(32)
  }
  await catchUp(
    scene,
    () => hold(15, true),
    () => hold(15, false),
  )
  await press(2)
  assert.equal(await story.locator('.hm-line').textContent(), 'Morning.')
  await press(0)
  assert.equal(await story.locator('.hm-line').textContent(), 'The lamp, to read.')
  await press(1)
  assert.equal(await story.isVisible(), false)
  assert.deepEqual(errors, [])
})
