import assert from 'node:assert/strict'
import { mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { chromium } from 'playwright-core'
import { startEditor } from '../../tools/cli/edit.mjs'

async function project(t) {
  const root = await mkdtemp(join(tmpdir(), 'hermatic-studio-'))
  const file = join(root, 'world.json')
  const world = JSON.parse(
    await readFile(new URL('../../tools/starter/world.json', import.meta.url), 'utf8'),
  )
  await writeFile(file, JSON.stringify(world))
  await writeFile(
    join(root, 'studio.mjs'),
    `export const simulation = { behaviors: {
  lift: ({entity}) => ({label:entity.data?.verb ?? 'Ride'})
} }
export const art = {}`,
  )
  t.after(async () => {
    assert.deepEqual((await readdir(root)).sort(), ['studio.mjs', 'world.json'])
    await rm(root, { recursive: true })
  })
  const { url, server } = await startEditor({ config: 'studio.mjs' }, root)
  t.after(() => server.close())
  return { root, file, world, url }
}

test('Studio serves only the local editor, checks saves and rejects alternate world files', async (t) => {
  const { root, file, world, url } = await project(t)
  assert.match(url, /^http:\/\/127\.0\.0\.1:\d+$/)
  await assert.rejects(startEditor({ world: 'elsewhere.json' }, root), /project root/)
  for (const path of ['/studio.mjs', '/package.json', '/@vite/client']) {
    assert.equal((await fetch(url + path)).status, 404)
  }
  const save = (doc, origin = url) =>
    fetch(url + '/__world/save', {
      method: 'POST',
      headers: { origin, 'content-type': 'application/json' },
      body: JSON.stringify({ doc, previous: world }),
    })
  assert.equal((await save(world, 'https://example.com')).status, 403)
  assert.equal((await save({ ...world, spawn: 'missing' })).status, 400)
  assert.equal((await save({ ...world, id: 'a'.repeat(530000) })).status, 400)
  assert.deepEqual(JSON.parse(await readFile(file, 'utf8')), world)
  const nested = await mkdtemp(join(tmpdir(), 'hermatic-studio-link-'))
  try {
    await symlink(file, join(nested, 'world.json'))
    await assert.rejects(startEditor({}, nested), /regular world.json/)
  } finally {
    assert.deepEqual(await readdir(nested), ['world.json'])
    await rm(nested, { recursive: true })
  }
})

test('Studio edits the draft, restores history, isolates playtests and detects save conflicts', async (t) => {
  const { url, file, world } = await project(t)
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
  page.setDefaultTimeout(5000)
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') errors.push(message.text())
  })
  const button = (name) => page.getByRole('button', { name, exact: true })
  const field = (name) => page.getByLabel(name, { exact: true })
  async function edit(name, value) {
    await field(name).fill(value)
    await field(name).blur()
  }
  await page.goto(url)
  assert.equal(await page.title(), 'Hermatic Studio')
  assert.equal(await field('ID').inputValue(), world.spawn)
  assert.equal(await page.locator('vite-error-overlay').count(), 0)
  const view = page.locator('#view')
  const image = () => view.evaluate((canvas) => canvas.toDataURL())
  const day = await image()
  assert.ok(day.length > 2000)
  await field('Preview hour').fill('23')
  assert.notEqual(await image(), day)
  await button('Zoom in').click()
  assert.equal(await page.locator('#scale').textContent(), '125%')
  await button('Zoom out').click()

  await edit('X', '155')
  await edit('X', '-999999')
  assert.equal(await field('X').inputValue(), '155')
  assert.match(await page.locator('#status').textContent(), /off-surface/)
  await button('Undo').click()
  assert.equal(await field('X').inputValue(), String(world.entities.find((e) => e.id === world.spawn).x))
  await button('Redo').click()
  assert.equal(await field('X').inputValue(), '155')
  await button('Playtest').click()
  assert.equal(await page.getByRole('dialog').isVisible(), true)
  await page.keyboard.press('ArrowRight')
  await button('Stop').click()
  assert.equal(await field('X').inputValue(), '155')
  assert.deepEqual(JSON.parse(await readFile(file, 'utf8')), world)

  await button('Add region').click()
  await edit('Name', 'Cave')
  await button('Add surface').click()
  await page.getByRole('combobox', { name: 'Style' }).selectOption('stone')
  const box = await view.boundingBox()
  const scale = box.width / 480
  await view.dblclick({ position: { x: 160 * scale, y: 180 * scale } })
  const terrain = field('Points [x, y]')
  assert.equal(JSON.parse(await terrain.inputValue()).length, 3)
  async function drag(x, y, dx, dy) {
    await page.mouse.move(box.x + x * scale, box.y + y * scale)
    await page.mouse.down()
    await page.mouse.move(box.x + (x + dx) * scale, box.y + (y + dy) * scale)
    await page.mouse.up()
  }
  await drag(160, 180, 0, 10)
  assert.ok(JSON.parse(await terrain.inputValue())[1][1] > 185)
  await button('Add entity').click()
  await drag(240, 190, 40, 0)
  assert.equal(await field('X').inputValue(), '280')
  await edit('ID', 'exit')
  await button('Add connection').click()
  await field('Two-way').check()
  await page.reload()
  await button('Save').click()
  await page.getByText('Saved world.json').waitFor()
  const saved = JSON.parse(await readFile(file, 'utf8'))
  assert.equal(saved.entities.find((e) => e.id === world.spawn).x, 155)
  assert.equal(saved.regions.at(-1).name, 'Cave')
  assert.equal(saved.surfaces.at(-1).style, 'stone')
  assert.equal(saved.links.at(-1).from, 'exit')
  assert.ok(saved.links.at(-1).bidirectional)
  await page.setViewportSize({ width: 390, height: 844 })
  assert.equal(await page.evaluate(() => document.body.scrollWidth), 390)
  assert.deepEqual(errors, [])

  await field('X').fill('154')
  const external = { ...saved, seed: saved.seed + 1 }
  await writeFile(file, JSON.stringify(external))
  await button('Save').click()
  await page.getByText(/Map changed on disk/).waitFor()
  assert.deepEqual(JSON.parse(await readFile(file, 'utf8')), external)
  await page.reload()
  await page.getByText(/Map changed on disk/).waitFor()
  assert.equal(await button('Save').isDisabled(), true)
  await button('Undo').click()
  assert.equal(await field('X').inputValue(), '155')
})

test('Touch editing and Play here use custom behaviors without changing spawn', async (t) => {
  const { url, file, world } = await project(t)
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.setDefaultTimeout(5000)
  const tap = (name) => page.getByRole('button', { name, exact: true }).tap()
  async function edit(name, value) {
    const field = page.getByLabel(name, { exact: true })
    await field.fill(value)
    await field.blur()
  }
  await page.goto(url)
  await tap('Edit world')
  await edit('Seed', '88')
  await page.locator('#region').selectOption('loft')
  await tap('stairs')
  await edit('Kind', 'lift')
  await page.getByText('Custom data').tap()
  await edit('JSON', '{"verb":"Ride down"}')
  await tap('Play here')
  const modal = page.getByRole('dialog')
  await modal.getByText('E · Ride down').waitFor()
  await modal.getByText(/\d+ FPS · \d+\.\d ms\/frame/).waitFor()
  assert.equal(
    await modal.locator('#location').textContent(),
    world.regions.find((r) => r.id === 'loft').name,
  )
  await tap('Pause')
  await tap('Resume')
  await tap('Use')
  await modal.getByText(world.regions.find((r) => r.id === 'island').name).waitFor()
  assert.equal(await modal.evaluate((el) => el.scrollWidth <= el.clientWidth), true)
  await page.setViewportSize({ width: 844, height: 390 })
  assert.equal(await modal.evaluate((el) => el.scrollHeight <= el.clientHeight), true)
  await tap('Stop')
  await tap('Save')
  await page.getByText('Saved world.json').waitFor()
  const saved = JSON.parse(await readFile(file, 'utf8'))
  assert.equal(saved.seed, 88)
  assert.equal(saved.spawn, world.spawn)
  const stairs = saved.entities.find((e) => e.id === 'stairs')
  assert.equal(stairs.kind, 'lift')
  assert.equal(stairs.data.verb, 'Ride down')
  assert.deepEqual(errors, [])
})

test('Placement templates author a conversation, reward, gate and wildlife without rewriting existing entities', async (t) => {
  const { url, file, world } = await project(t)
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, hasTouch: true })
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.setDefaultTimeout(5000)
  const button = (name) => page.getByRole('button', { name, exact: true })
  const field = (name) => page.getByLabel(name, { exact: true })
  async function choose(name) {
    await button('Place from template').click()
    await page.getByRole('radio', { name }).check()
  }
  await page.goto(url)
  await button('rabbit').click()
  await choose('Guide')
  await field('First meeting').fill('A spark opens the way.')
  await field('Next meeting').fill('Welcome back!')
  await button('Place').click()
  assert.equal(await field('ID').inputValue(), 'guide1')
  await button('Play here').click()
  await page.getByText('E · A spark opens the way.').waitFor()
  await button('Use').click()
  await page.getByText('E · Welcome back!').waitFor()
  await button('Stop').click()

  await page.setViewportSize({ width: 375, height: 812 })
  await choose('Firefly')
  assert.equal(await page.locator('#placement').evaluate((el) => el.scrollWidth <= el.clientWidth), true)
  await field('Reward name').fill('lens')
  await button('Place').tap()
  await page.getByText(/reward is already in use/).waitFor()
  await field('Reward name').fill('ember')
  await field('Glow color').fill('#ffc700')
  await button('Place').tap()
  assert.equal(await field('ID').inputValue(), 'firefly1')
  await button('Play here').tap()
  await page.getByText('E · Catch firefly').waitFor()
  await button('Use').tap()
  await page.getByText('E · Catch firefly').waitFor({ state: 'hidden' })
  await button('Stop').tap()

  await choose('Passage')
  await page.getByRole('combobox', { name: 'Destination' }).selectOption('floor')
  await page.getByRole('combobox', { name: 'Unlock with' }).selectOption('ember')
  await button('Place').click()
  await button('Play here').click()
  await page.getByText('Requires ember').waitFor()
  await button('Stop').click()
  await button('Undo').click()
  assert.equal(await button('path1').count(), 0)
  assert.equal(await button('passage1').count(), 0)
  await button('Redo').click()
  assert.equal(await button('path1').count(), 1)
  await choose('Wildlife')
  await field('Roaming distance in pixels').fill('72')
  await button('Place').click()
  await choose('Guide')
  await page.keyboard.press('Escape')
  assert.equal(await button('guide2').count(), 0)
  await button('Save').click()
  await page.getByText('Saved world.json').waitFor()
  const saved = JSON.parse(await readFile(file, 'utf8'))
  assert.deepEqual(saved.entities.slice(0, world.entities.length), world.entities)
  assert.equal(saved.entities.length, world.entities.length + 5)
  const firefly = saved.entities.find((e) => e.id === 'firefly1')
  assert.equal(firefly.data.hermatic.sprite.frames.length, 2)
  assert.equal(firefly.data.hermatic.light.color, '#ffc700')
  assert.equal(saved.entities.at(-1).data.roam, 72)
  assert.deepEqual(saved.links.at(-1), {
    id: 'path1',
    from: 'passage1',
    to: 'exit1',
    bidirectional: true,
  })
  assert.equal(saved.entities.find((e) => e.id === 'exit1').surface, 'floor')
  assert.deepEqual(errors, [])
})

test('A full destination leaves both ends of a passage unplaced and the form ready for correction', async (t) => {
  const { url, file, world } = await project(t)
  world.entities.find((e) => e.id === 'signal').radius = 1000
  await writeFile(file, JSON.stringify(world))
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage()
  page.setDefaultTimeout(5000)
  await page.goto(url)
  const button = (name) => page.getByRole('button', { name, exact: true })
  await button('Place from template').click()
  await page.getByRole('radio', { name: 'Passage' }).check()
  await button('Place').click()
  await page
    .getByText(/No free space on floor/)
    .first()
    .waitFor()
  assert.equal(await page.getByRole('dialog').isVisible(), true)
  await button('Cancel').click()
  assert.equal(await button('passage1').count(), 0)
  assert.equal(await button('Undo').isDisabled(), true)
  assert.equal(await button('Save').isDisabled(), true)
  assert.deepEqual(JSON.parse(await readFile(file, 'utf8')), world)
})
