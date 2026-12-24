import assert from 'node:assert/strict'
import { mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { chromium } from 'playwright-core'
import { projects } from '../../tools/mcp/projects.mjs'
import { createSession } from '../../editor/session.js'
import { withLock, projectLimit } from '../../tools/world-file.mjs'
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
}, onEvent(event) {
  if(event.type==='jump') throw Error('Bad game hook')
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
  assert.equal((await save({ ...world, id: 'a'.repeat(projectLimit + 1) })).status, 400)
  await withLock(file, async () => assert.equal((await save(world)).status, 423))
  assert.deepEqual(JSON.parse(await readFile(file, 'utf8')), world)
  const large = structuredClone(world)
  large.entities[0].data = { payload: 'a'.repeat(300000) }
  assert.equal((await save(large)).status, 200)
  assert.equal((await save(world)).status, 409)
  assert.deepEqual(JSON.parse(await readFile(file, 'utf8')), large)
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
  const { root, url, file, world } = await project(t)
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
  const store = projects({ project: root })
  const { revision } = store.read()
  store.apply(undefined, { revision, operations: [{ op: 'set', value: { seed: external.seed } }] })
  await button('Save').click()
  await page.getByText(/Map changed on disk/).waitFor()
  assert.deepEqual(JSON.parse(await readFile(file, 'utf8')), external)
  assert.equal(await button('Save').isDisabled(), true)
  await button('tower').click()
  await page.getByText(/Map changed on disk/).waitFor()
  await page.reload()
  await page.getByText(/Map changed on disk/).waitFor()
  assert.equal(await button('Save').isDisabled(), true)
  await button('Undo').click()
  assert.equal(await field('X').inputValue(), '155')
  assert.equal(await button('Redo').isDisabled(), true)
  await page.keyboard.press('Control+Shift+z')
  await edit('X', '157')
  await button('Save').click()
  await page.getByText('Saved world.json').waitFor()
  assert.equal(JSON.parse(await readFile(file, 'utf8')).seed, external.seed)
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
  await page.getByRole('combobox', { name: 'Destination' }).selectOption('lamp-room')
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
  assert.equal(saved.entities.find((e) => e.id === 'exit1').surface, 'lamp-room')
  assert.deepEqual(errors, [])
})

test('A full destination leaves both ends of a passage unplaced and the form ready for correction', async (t) => {
  const { url, file, world } = await project(t)
  world.entities.find((e) => e.id === 'stairs').radius = 1000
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
  await page.getByText(/No free space on floor/).waitFor()
  assert.equal(await page.getByRole('dialog').isVisible(), true)
  await button('Cancel').click()
  assert.equal(await button('passage1').count(), 0)
  assert.equal(await button('Undo').isDisabled(), true)
  assert.equal(await button('Save').isDisabled(), true)
  assert.deepEqual(JSON.parse(await readFile(file, 'utf8')), world)
})

test('Invalid JSON remains editable, keyboard focus follows changes and point tools work without dragging', async (t) => {
  const { url, file, world } = await project(t)
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage()
  page.setDefaultTimeout(4000)
  const button = (name) => page.getByRole('button', { name, exact: true })
  const field = (name) => page.getByLabel(name, { exact: true })
  const focus = (locator) => locator.evaluate((el) => el === document.activeElement)
  await page.goto(url)
  await button('shore').focus()
  await page.keyboard.press('Enter')
  assert.ok(await focus(button('shore')))
  const terrain = field('Points [x, y]')
  const original = await terrain.inputValue()
  const malformed = original + '?'
  await terrain.fill(malformed)
  await terrain.blur()
  assert.equal(await terrain.inputValue(), malformed)
  assert.equal(await terrain.getAttribute('aria-invalid'), 'true')
  assert.ok((await page.locator('#error-points').textContent()).length > 0)
  await button('Playtest').click()
  assert.ok(await focus(terrain))
  await page.locator('#project').focus()
  await page.keyboard.press('Control+z')
  assert.ok(await focus(terrain))
  assert.equal(await terrain.inputValue(), malformed)
  assert.equal(await page.getByRole('dialog').count(), 0)
  await page.keyboard.press('Escape')
  assert.equal(await terrain.inputValue(), original)
  await button('Insert after').focus()
  await page.keyboard.press('Enter')
  assert.ok(await focus(button('Insert after')))
  assert.equal(JSON.parse(await terrain.inputValue()).length, JSON.parse(original).length + 1)
  await field('Point').selectOption({ index: 1 })
  await button('Remove point').focus()
  await page.keyboard.press('Enter')
  assert.ok(await focus(button('Remove point')))
  assert.equal(await terrain.inputValue(), original)
  await button('pine').click()
  await field('ID').fill('pine-tree')
  await page.keyboard.press('Tab')
  assert.ok(await focus(field('Kind')))
  await field('X').fill('44')
  // Run the click without moving focus, as on browsers that keep the input active.
  await page.locator('#save').evaluate((node) => node.click())
  await page.getByText('Saved world.json').waitFor()
  assert.equal(JSON.parse(await readFile(file, 'utf8')).entities.find((e) => e.id === 'pine-tree').x, 44)
  await button('Playtest').click()
  await page.keyboard.press('Space')
  await page.getByText('Bad game hook').waitFor()
  assert.equal(await page.getByRole('dialog').count(), 0)
  assert.equal(JSON.parse(await readFile(file, 'utf8')).spawn, world.spawn)
})

test('Studio adds a block, floods it, saves it and removes it', async (t) => {
  const { url, file, world } = await project(t)
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage()
  page.setDefaultTimeout(4000)
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  const button = (name) => page.getByRole('button', { name, exact: true })
  const field = (name) => page.getByLabel(name, { exact: true })
  const saved = async () => JSON.parse(await readFile(file, 'utf8')).volumes
  await page.goto(url)
  await button('Add volume').click()
  assert.equal(await button('volume1').getAttribute('aria-pressed'), 'true')
  const kind = page.getByRole('combobox', { name: 'Kind' })
  assert.equal(await kind.inputValue(), 'solid')
  await kind.selectOption('water')
  const bounds = JSON.parse(await field('Bounds').inputValue())
  assert.deepEqual([bounds.right - bounds.left, bounds.bottom - bounds.top], [48, 32])
  await field('Bounds').fill(JSON.stringify({ ...bounds, right: bounds.left }))
  await field('Bounds').blur()
  assert.equal(await field('Bounds').getAttribute('aria-invalid'), 'true')
  assert.equal(await page.locator('#save').isDisabled(), true)
  await field('Bounds').focus()
  await page.keyboard.press('Escape')
  assert.deepEqual(JSON.parse(await field('Bounds').inputValue()), bounds)
  await page.locator('#save').click()
  await page.getByText('Saved world.json').waitFor()
  assert.deepEqual(await saved(), [
    ...world.volumes,
    { id: 'volume1', region: 'island', kind: 'water', bounds },
  ])
  await button('Remove').click()
  assert.equal(await button('volume1').count(), 0)
  await page.locator('#save').click()
  await page.getByText('Saved world.json').waitFor()
  assert.deepEqual(await saved(), world.volumes)
  assert.deepEqual(errors, [])
})

test('Studio keeps corrupt draft bytes recoverable and never restores another project session', async (t) => {
  const { url, world } = await project(t)
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage()
  page.setDefaultTimeout(4000)
  await page.goto(url)
  const field = page.getByLabel('X', { exact: true })
  await field.fill('155')
  await field.blur()
  const key = await page.evaluate(() => {
    const [key] = Object.keys(localStorage)
    localStorage.setItem('hermatic:foreign', localStorage.getItem(key))
    localStorage.setItem(key, '{broken')
    return key
  })
  await page.reload()
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download original' }).click()
  assert.equal(await readFile(await (await download).path(), 'utf8'), '{broken')
  await page.getByRole('button', { name: 'Discard and open disk version' }).click()
  assert.equal(await page.evaluate((key) => localStorage.getItem(key), key), null)
  await page.reload()
  assert.equal(await field.inputValue(), String(world.entities.find((e) => e.id === world.spawn).x))
  assert.ok(await page.evaluate(() => localStorage.getItem('hermatic:foreign')))
})

test('Large histories keep recent changes and always retain the conflicting disk revision', () => {
  const Session = createSession({ n: 0 }, (doc) => doc, 'test', { historyCharacters: 24 })
  const session = new Session()
  session.markConflict({ n: 20 })
  for (let i = 1; i <= 150; i++) session.replace({ n: i })
  assert.ok(session.previous.length <= 4)
  session.history(true)
  assert.equal(session.doc.n, 149)
  while (session.previous.length) session.history(true)
  assert.equal(session.doc.n, 20)
  assert.equal(session.conflict, false)
  assert.equal(session.dirty, false)
  assert.deepEqual(session.future, [])
})

test('A storage quota error removes the obsolete draft and keeps the warning visible', async (t) => {
  const { url } = await project(t)
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage()
  page.setDefaultTimeout(4000)
  await page.goto(url)
  const button = (name) => page.getByRole('button', { name, exact: true })
  await button('pine').click()
  const x = page.getByLabel('X', { exact: true })
  await x.fill('67')
  await x.blur()
  assert.equal(await page.evaluate(() => localStorage.length), 1)
  await page.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw Error('quota')
    }
  })
  await x.fill('68')
  await x.blur()
  assert.equal(await page.evaluate(() => localStorage.length), 0)
  await button('tower').click()
  assert.match(await page.locator('#status').textContent(), /storage unavailable/)
})

test('Studio reports a partial overhang on an otherwise valid anchor and clears it after undo', async (t) => {
  const { url } = await project(t)
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage()
  page.setDefaultTimeout(5000)
  await page.goto(url)
  await page.getByRole('button', { name: 'tower', exact: true }).click()
  const x = page.getByLabel('X', { exact: true })
  await x.fill('5')
  await x.blur()
  const issues = page.locator('#issues')
  assert.match(await issues.textContent(), /tower.*hangs \d+ px past the end of/)
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  assert.doesNotMatch(await issues.textContent(), /past the end of/)
})

test('Studio edits states, mounts, the hero and kind art, and saves every one it did not touch', async (t) => {
  const { url, file, world } = await project(t)
  const pole = { sprite: { colors: { k: '#29233e' }, frames: [['kk', 'kk', 'kk']] } }
  const hero = {
    sprites: { idle: { colors: { k: '#29233e' }, frames: [['kk', 'kk']] } },
    outline: false,
  }
  world.art = { pole }
  world.entities.find((e) => e.id === 'arrival').data = { hermatic: { hero } }
  await writeFile(file, JSON.stringify(world))
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage()
  page.setDefaultTimeout(5000)
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  const button = (name) => page.getByRole('button', { name, exact: true })
  const field = (name) => page.getByLabel(name, { exact: true })
  const save = async () => {
    await page.locator('#save').click()
    await page.getByText('Saved world.json').waitFor()
    return JSON.parse(await readFile(file, 'utf8'))
  }
  const fill = async (name, value) => {
    await field(name).fill(value === '' ? '' : JSON.stringify(value))
    await field(name).blur()
  }
  await page.goto(url)
  // The hero belongs to the spawn, which is selected first.
  assert.deepEqual(JSON.parse(await field('Hero').inputValue()), hero)
  await button('daisies').click()
  assert.equal(await field('Hero').count(), 0)
  await field('X').fill('117')
  await field('X').blur()
  let next = await save()
  const expected = structuredClone(world)
  expected.entities.find((e) => e.id === 'daisies').x = 117
  assert.deepEqual(next, expected)

  // The holder of a mount can be renamed without dropping what it holds.
  await button('porch').click()
  const { mount } = world.entities.find((e) => e.id === 'porch').data.hermatic
  assert.deepEqual(JSON.parse(await field('Mount').inputValue()), mount)
  await fill('Mount', { ...mount, on: 'nobody' })
  assert.match(await page.locator('#error-mount').textContent(), /nobody/)
  await field('Mount').focus()
  await page.keyboard.press('Escape')
  const states = [{ when: { night: false }, set: { lit: false } }]
  await fill('States', states)
  await page.getByText('Custom data').click()
  assert.deepEqual(JSON.parse(await field('JSON').inputValue()), { hermatic: { mount, states } })
  await button('cottage').click()
  await field('ID').fill('home')
  await field('ID').blur()
  await button('porch').click()
  assert.equal(JSON.parse(await field('Mount').inputValue()).on, 'home')

  // Clearing a field removes it, and the rest of the entity stays.
  await fill('States', '')
  await page.locator('#project').click()
  assert.deepEqual(JSON.parse(await field('Art by kind').inputValue()), { pole })
  await fill('Art by kind', { pole, mast: pole })
  next = await save()
  assert.deepEqual(next.art, { pole, mast: pole })
  const porch = next.entities.find((e) => e.id === 'porch')
  assert.deepEqual(porch.data, { hermatic: { mount: { ...mount, on: 'home' } } })
  assert.deepEqual(next.entities[0].data, { hermatic: { hero } })
  await button('porch').click()
  assert.ok((await page.locator('#kind-options option').allTextContents()).includes('mast'))
  assert.deepEqual(errors, [])
})
