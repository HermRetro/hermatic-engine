import assert from 'node:assert/strict'
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { chromium } from 'playwright-core'
import { startEditor } from '../../tools/cli/edit.mjs'
import { compileWorld } from '../../tools/project.mjs'

async function studio(t, arrange = () => {}, mobile = false) {
  const root = await mkdtemp(join(tmpdir(), 'hermatic-art-'))
  const file = join(root, 'world.json')
  const world = JSON.parse(await readFile(new URL('../../tools/starter/world.json', import.meta.url)))
  arrange(world)
  await writeFile(file, JSON.stringify(world))
  t.after(async () => {
    assert.deepEqual(await readdir(root), ['world.json'])
    await rm(root, { recursive: true })
  })
  const { url, server } = await startEditor({}, root)
  t.after(() => server.close())
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage({
    viewport: mobile ? { width: 390, height: 844 } : { width: 1280, height: 720 },
    isMobile: mobile,
    hasTouch: true,
  })
  page.setDefaultTimeout(5000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  t.after(() => assert.deepEqual(errors, []))
  await page.goto(url)
  assert.equal(await page.title(), 'Hermatic Studio')
  assert.equal(await page.locator('vite-error-overlay').count(), 0)
  const dialog = page.locator('#author')
  const button = (name) => page.getByRole('button', { name, exact: true })
  const field = (name) => dialog.getByLabel(name, { exact: true })
  const click = (name) => button(name).click()
  const edit = async (name, value) => {
    await field(name).fill(value)
    await field(name).blur()
  }
  const read = async () => JSON.parse(await readFile(file, 'utf8'))
  const save = async () => {
    await click('Save')
    await page.getByText('Saved world.json').waitFor()
    const saved = await read()
    compileWorld(saved)
    return saved
  }
  return { page, dialog, button, click, field, edit, read, save, world }
}

test('Indexed drawing edits existing frames, follows the world palette and saves one reversible edit', async (t) => {
  const sprite = { colors: { W: 'sunlit', 2: '#115577' }, frames: [['....', '.W..', '....']] }
  const { page, click, button, field, edit, save, world, read } = await studio(t, (doc) => {
    doc.entities[0].data = { hermatic: { palette: { sunlit: '#ff1122' } } }
    doc.entities.find((e) => e.id === 'daisies').data = {
      hermatic: { sprite, light: { color: '#ffffcc', radius: 4 } },
    }
  })
  await click('daisies')
  await click('Pixel art')
  await click('Color W · sunlit')
  assert.equal(await field('Paint color').inputValue(), '#ff1122')
  const canvas = field('Pixel canvas')
  const box = await canvas.boundingBox()
  const draw = (x, y) =>
    page.mouse.move(box.x + (box.width * (x + 0.5)) / 4, box.y + (box.height * (y + 0.5)) / 3)
  await draw(0, 0)
  await page.mouse.down()
  await draw(3, 0)
  await page.mouse.up()
  await page.keyboard.press('Control+z')
  assert.equal(await button('Undo edit').isDisabled(), true)
  await page.keyboard.press('Control+Shift+z')
  await click('Duplicate')
  await click('Color 2 · #115577')
  await canvas.focus()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Space')
  await click('Move frame earlier')
  await edit('Ticks per frame', '1201')
  await click('Apply')
  assert.ok(await page.locator('#author-error').isVisible())
  await edit('Ticks per frame', '24')
  await click('Play animation')
  const image = await field('Animation preview').evaluate((node) => node.toDataURL())
  await page.waitForFunction(
    (image) => document.querySelector('#art-preview').toDataURL() !== image,
    image,
  )
  await click('Stop animation')
  await click('Apply')
  assert.deepEqual(await read(), world)
  await click('Undo')
  assert.ok(await button('Save').isDisabled())
  await click('Redo')
  const saved = await save()
  const expected = structuredClone(world)
  const edited = expected.entities.find((e) => e.id === 'daisies').data.hermatic.sprite
  edited.frames = [
    ['WWWW', '.W.2', '....'],
    ['WWWW', '.W..', '....'],
  ]
  edited.ticks = 24
  assert.deepEqual(saved, expected)
  await page.reload()
  await click('daisies')
  await click('Pixel art')
  assert.equal(await field('Ticks per frame').inputValue(), '24')
  await click('Clear')
  await page.keyboard.press('Escape')
  await click('Keep editing')
  assert.ok(await button('Undo edit').isEnabled())
  await page.keyboard.press('Escape')
  await click('Discard changes')
  await page.locator('#author').waitFor({ state: 'hidden' })
  assert.ok(await button('Save').isDisabled())
})

test('Escape protects pending work, Cancel discards directly and unchanged editors close freely', async (t) => {
  const { page, dialog, button, click, field } = await studio(t)
  const escape = () => page.keyboard.press('Escape')
  const closed = () => dialog.waitFor({ state: 'hidden' })
  await click('Dialogue')
  await escape()
  await closed()
  await click('Dialogue')
  await field('Prompt').fill('Still writing')
  await escape()
  await button('Keep editing').waitFor()
  await escape()
  assert.equal(await field('Prompt').inputValue(), 'Still writing')
  await click('Cancel')
  await closed()
  await click('Dialogue')
  assert.equal(await field('Prompt').inputValue(), '')
  await click('Cancel')
  await click('Pixel art')
  await field('Width').fill('7')
  await escape()
  await click('Keep editing')
  assert.equal(await field('Width').inputValue(), '7')
  await click('Undo edit')
  await escape()
  await closed()
  await click('Pixel art')
  await field('RGB hex').fill('#ab')
  await escape()
  await click('Keep editing')
  assert.equal(await field('RGB hex').inputValue(), '#ab')
  await click('Cancel')
  await click('Light')
  await field('Preview time').fill('5')
  await escape()
  await closed()
  assert.ok(await button('Save').isDisabled())
})

test('An empty light height stays blank and invalid across undo and redo', async (t) => {
  const { page, field, click, dialog, button } = await studio(t)
  await click('Light')
  const height = field('Height above feet (0–120 px)')
  await height.fill('')
  await page.keyboard.press('Escape')
  await click('Keep editing')
  await click('Undo edit')
  assert.equal(await height.inputValue(), '12')
  await click('Redo edit')
  assert.equal(await height.inputValue(), '')
  await click('Apply')
  assert.ok(await dialog.isVisible())
  assert.match(await page.locator('#author-error').textContent(), /0–120/)
  await click('Cancel')
  assert.ok(await button('Save').isDisabled())
})

test('Leaving the canvas breaks interpolation and live paint previews make one history entry', async (t) => {
  const { page, field, click, button, save } = await studio(t, (doc) => {
    doc.entities[0].data = {
      hermatic: { sprite: { colors: { k: '#112233' }, frames: [['....', '....']] } },
    }
  })
  await click('Pixel art')
  const canvas = field('Pixel canvas')
  const box = await canvas.boundingBox()
  await page.mouse.move(box.x + box.width / 8, box.y + box.height / 4)
  await page.mouse.down()
  await page.keyboard.press('Escape')
  await page.mouse.move(box.x - 10, box.y)
  await page.mouse.move(box.x + (7 * box.width) / 8, box.y + box.height / 4)
  await page.mouse.up()
  const frame = () =>
    button('Frame 1')
      .locator('canvas')
      .evaluate((el) => el.toDataURL())
  const before = await frame()
  const picker = field('Paint color')
  const preview = (color) =>
    picker.evaluate((input, value) => {
      input.value = value
      input.dispatchEvent(new Event('input', { bubbles: true }))
    }, color)
  await preview('#ff0000')
  assert.notEqual(await frame(), before)
  await preview('#00ff00')
  assert.equal(await field('RGB hex').inputValue(), '#00ff00')
  await picker.dispatchEvent('change')
  await click('Undo edit')
  assert.equal(await frame(), before)
  await click('Undo edit')
  assert.ok(await button('Undo edit').isDisabled())
  await click('Redo edit')
  await click('Redo edit')
  await field('RGB hex').fill('#991122')
  assert.equal(await picker.inputValue(), '#991122')
  await click('Undo edit')
  assert.equal(await picker.inputValue(), '#00ff00')
  await click('Apply')
  const saved = await save()
  assert.deepEqual(saved.entities[0].data.hermatic.sprite, {
    colors: { k: '#00ff00' },
    frames: [['k..k', '....']],
  })
})

test('Touch drawing, flood fill, frame limits, anchored resize and a contextual light round-trip', async (t) => {
  const { page, button, field, edit, dialog, save, click } = await studio(t, undefined, true)
  const tap = (name) => button(name).tap()
  await tap('pine')
  await tap('Pixel art')
  assert.ok(await dialog.locator('#author-body').evaluate((el) => el.scrollWidth <= el.clientWidth))
  await edit('Width', '3')
  await edit('Height', '2')
  await tap('Add color')
  await field('Paint color').fill('#f21d3a')
  await tap('Fill')
  await field('Pixel canvas').tap()
  await tap('Eraser')
  const box = await field('Pixel canvas').boundingBox()
  await field('Pixel canvas').tap({ position: { x: box.width / 6, y: box.height / 4 } })
  await edit('Width', '4')
  await edit('Height', '3')
  for (let i = 0; i < 7; i++) await tap('Duplicate')
  assert.ok(await button('Duplicate').isDisabled())
  await tap('Delete frame')
  await tap('Apply')
  await tap('Light')
  const preview = () => field('Light preview').evaluate((canvas) => canvas.toDataURL())
  const night = await preview()
  await field('Preview time').fill('12')
  assert.notEqual(await preview(), night)
  await field('Light color').fill('#ff44bb')
  await edit('Light radius (1–128 px)', '129')
  await tap('Apply')
  assert.match(await page.locator('#author-error').textContent(), /1–128/)
  await edit('Light radius (1–128 px)', '22')
  await edit('Height above feet (0–120 px)', '14')
  await edit('Flicker (0–3)', '0.25')
  await tap('Apply')
  const saved = await save()
  const data = saved.entities.find((e) => e.id === 'pine').data.hermatic
  assert.equal(data.sprite.colors.h, '#f21d3a')
  assert.deepEqual(data.sprite.frames, Array(7).fill(['....', '..hh', '.hhh']))
  assert.deepEqual(data.light, { color: '#ff44bb', radius: 22, height: 14, flicker: 0.25 })
  await tap('Light')
  await tap('Remove light')
  await click('Undo')
  assert.ok(await button('Save').isDisabled())
})

test('Dialogue edits preview the first matching line and carry over into Play here', async (t) => {
  const { page, field, edit, click, save, button } = await studio(t)
  await click('Place from template')
  await click('Place')
  await click('Dialogue')
  await edit('Prompt', 'You found me again.')
  await edit('Start hour', '18')
  await edit('End hour', '6')
  await field('Test hour').fill('23')
  await field('Flag · met-guide-1').check()
  assert.equal(await page.locator('#line-preview').textContent(), 'E · You found me again.')
  await click('Add line')
  await edit('Prompt', 'Here is a lamp.')
  await click('Apply')
  assert.match(await page.locator('#author-error').textContent(), /unconditional/)
  await edit('Required items', ' oil \noil')
  assert.match(await page.locator('#author-error').textContent(), /unique/)
  await edit('Required items', ' oil \n  ')
  await edit('Required flags', ' \n ')
  await edit('Give items', ' lamp ')
  await edit('Grant flags', ' lit\n  \n has lamp ')
  await click('Down')
  assert.match(await page.locator('#author-error').textContent(), /unconditional/)
  await click('Undo edit')
  await click('3 · Follow the lights along the shore.')
  await edit('Prompt', 'Take some oil.')
  await edit('Give items', 'oil')
  await field('Test hour').fill('12')
  await field('Item · oil').check()
  assert.equal(await page.locator('#line-preview').textContent(), 'E · Here is a lamp.')
  await click('Apply')
  await click('Play here')
  await page.getByText('E · Take some oil.').waitFor()
  await click('Use')
  await page.getByText('E · Here is a lamp.').waitFor()
  await click('Stop')
  const saved = await save()
  assert.deepEqual(saved.entities.at(-1).data.hermatic.dialogue, [
    { flags: ['met-guide-1'], hours: [18, 6], label: 'You found me again.' },
    { items: ['oil'], label: 'Here is a lamp.', grants: ['lit', 'has lamp'], gives: ['lamp'] },
    { label: 'Take some oil.', grants: ['met-guide-1'], gives: ['oil'] },
  ])
  await click('Dialogue')
  await click('Remove dialogue')
  assert.ok(await button('Save').isEnabled())
})

test('World-wide validation keeps the editor open and the document unchanged at the light budget', async (t) => {
  const { page, click, button, read, world } = await studio(t, (doc) => {
    for (let i = 0; i < 64; i++)
      doc.entities.push({
        id: 'lamp-' + i,
        surface: 'shore',
        x: i,
        kind: 'lamp',
        data: { hermatic: { light: { color: '#eeffaa', radius: 10 } } },
      })
  })
  await click('Light')
  await click('Apply')
  assert.match(await page.locator('#author-error').textContent(), /64 lights/)
  await click('Cancel')
  assert.ok(await button('Save').isDisabled())
  assert.deepEqual(await read(), world)
})

test('A cancelled stroke leaves no history and removing a sprite retains other entity settings', async (t) => {
  const { page, button, click, field, edit, save } = await studio(t, (doc) => {
    doc.entities[0].data = {
      score: 7,
      hermatic: {
        palette: { sunlit: '#dabbcc' },
        sprite: { colors: { k: '#100001' }, frames: [['..', '.k']] },
      },
    }
  })
  await page.getByText('Custom data').click()
  const json = page.getByLabel('JSON', { exact: true })
  await json.fill('{')
  await click('Pixel art')
  assert.equal(await json.getAttribute('aria-invalid'), 'true')
  assert.equal(await page.getByRole('dialog').count(), 0)
  await page.keyboard.press('Escape')
  await click('Pixel art')
  const canvas = field('Pixel canvas')
  const box = await canvas.boundingBox()
  const start = await button('Frame 1')
    .locator('canvas')
    .evaluate((el) => el.toDataURL())
  await page.mouse.move(box.x + box.width / 4, box.y + box.height / 4)
  await page.mouse.down()
  await canvas.evaluate((el) => {
    el.addEventListener('pointermove', (event) => el.releasePointerCapture(event.pointerId), {
      once: true,
    })
  })
  await page.mouse.move(box.x + box.width * 0.75, box.y + box.height / 4)
  await page.mouse.up()
  assert.equal(
    await button('Frame 1')
      .locator('canvas')
      .evaluate((el) => el.toDataURL()),
    start,
  )
  assert.ok(await button('Undo edit').isDisabled())
  await edit('RGB hex', '#bad')
  await click('Apply')
  assert.match(await page.locator('#author-error').textContent(), /RRGGBB/)
  await edit('RGB hex', '#ff0033')
  await field('Palette color').selectOption('sunlit')
  assert.equal(await field('RGB hex').inputValue(), '#dabbcc')
  await click('Apply')
  await click('Pixel art')
  assert.equal(await field('Palette color').inputValue(), 'sunlit')
  await click('Remove pixel art')
  const saved = await save()
  assert.deepEqual(saved.entities[0].data, { score: 7, hermatic: { palette: { sunlit: '#dabbcc' } } })
})

test('Inspector JSON and the editing panels share data, focus and pending field changes', async (t) => {
  const { page, button, click, field, save } = await studio(t)
  await page.getByText('Custom data').click()
  const json = page.getByLabel('JSON', { exact: true })
  const data = { score: 9, hermatic: { light: { color: '#cfbb11', radius: 12 } } }
  await json.fill(JSON.stringify(data))
  await json.blur()
  assert.notEqual(await button('Light').getAttribute('data-authored'), null)
  await click('Light')
  await field('Light radius (1–128 px)').fill('30')
  await click('Undo edit')
  assert.equal(await field('Light radius (1–128 px)').inputValue(), '12')
  await click('Redo edit')
  await click('Apply')
  await page.locator('[data-author=light]:focus').waitFor()
  await click('Pixel art')
  await field('Width').fill('5')
  await button('Apply').evaluate((el) => el.click())
  const saved = await save()
  const entity = saved.entities[0]
  assert.equal(entity.data.score, 9)
  assert.deepEqual(entity.data.hermatic.light, { color: '#cfbb11', radius: 30 })
  assert.deepEqual(entity.data.hermatic.sprite.frames, [Array(16).fill('.....')])
})
