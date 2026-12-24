import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { chromium } from 'playwright-core'
import { startEditor } from '../../tools/cli/edit.mjs'
import { hall } from '../support/hall.mjs'

async function open(t, world, size = { width: 1280, height: 720 }) {
  const root = await mkdtemp(join(tmpdir(), 'hermatic-rooms-'))
  const file = join(root, 'world.json')
  await writeFile(file, JSON.stringify(world))
  t.after(() => rm(root, { recursive: true }))
  const { url, server } = await startEditor({}, root)
  t.after(() => server.close())
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport: size, hasTouch: true })
  page.setDefaultTimeout(5000)
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(url)
  return {
    page,
    errors,
    button: (name) => page.getByRole('button', { name, exact: true }),
    choice: (name) => page.getByRole('combobox', { name, exact: true }),
    field: (name) => page.getByLabel(name, { exact: true }),
    async save() {
      await page.locator('#save').click()
      await page.getByText('Saved world.json').waitFor()
      return JSON.parse(await readFile(file, 'utf8'))
    },
  }
}

test('Studio edits the shell of a room and the way up a flight, and keeps what it did not touch', async (t) => {
  const world = hall({ roof: 'gable', chimney: 120 })
  const { page, errors, button, choice, field, save } = await open(t, world)
  await page.getByLabel('Region', { exact: true }).selectOption('hall')
  await page.locator('#settings').click()
  assert.deepEqual(JSON.parse(await field('Room').inputValue()), world.regions[1].room)
  await field('Room').fill('{"material":"glass"}')
  await field('Room').blur()
  assert.match(await page.locator('#error-room').textContent(), /material|glass/)
  await field('Room').focus()
  await page.keyboard.press('Escape')
  const room = { material: 'stone', roof: 'flat', chimney: 130 }
  await field('Room').fill(JSON.stringify(room))
  await field('Room').blur()

  await button('flight').click()
  assert.equal(await choice('By').inputValue(), 'stairs')
  await choice('By').selectOption('steps')
  const next = await save()
  const expected = structuredClone(world)
  expected.regions[1].room = room
  expected.links[1].via = 'steps'
  assert.deepEqual(next, expected)
  await choice('By').selectOption('')
  delete expected.links[1].via
  assert.deepEqual(await save(), expected)

  // The street has no walls to choose.
  await page.getByLabel('Region', { exact: true }).selectOption('street')
  await page.locator('#settings').click()
  assert.equal(await field('Room').count(), 0)
  assert.deepEqual(errors, [])
})

test('The stairs template joins two floors clear of the furniture, and a playtest climbs them', async (t) => {
  const world = hall()
  world.links.pop()
  world.entities = world.entities.filter(({ id }) => id !== 'foot' && id !== 'head')
  world.entities.push(
    { id: 'bed', surface: 'floor', x: 220, kind: 'bed' },
    { id: 'chest', surface: 'loft', x: 200, kind: 'chest' },
  )
  const { page, errors, button, choice, field, save } = await open(t, world)
  await page.getByLabel('Region', { exact: true }).selectOption('hall')
  await button('bed').click()
  await button('Place from template').click()
  await page.getByRole('radio', { name: 'Stairs' }).check()
  await choice('Other floor').selectOption('loft')
  await button('Place').click()
  assert.equal(await field('ID').inputValue(), 'stairs1')
  assert.ok(!(await page.locator('#issues li').allTextContents()).some((text) => /stairs/.test(text)))
  await button('foot1').click()
  await button('Play here').click()
  await page.getByText('W · Go up').waitFor()
  await button('Up').waitFor()
  assert.equal(await button('Down').isVisible(), false)
  await page.keyboard.down('KeyW')
  await page.getByText('S · Go down').waitFor()
  assert.equal(await button('Down').isVisible(), true)
  await page.keyboard.up('KeyW')
  await button('Stop').click()
  const saved = await save()
  assert.deepEqual(saved.links.at(-1), {
    id: 'stairs1',
    from: 'foot1',
    to: 'head1',
    bidirectional: true,
    via: 'stairs',
  })
  const [foot, head] = ['foot1', 'head1'].map((id) => saved.entities.find((e) => e.id === id))
  assert.deepEqual([foot.surface, head.surface], ['floor', 'loft'])
  assert.ok(Math.min(foot.x, head.x) > 243 || Math.max(foot.x, head.x) < 197, 'clear of the bed')
  assert.deepEqual(errors, [])
})

test('Studio warns about a bed across the door and a dark floor', async (t) => {
  const world = hall()
  world.entities.push({ id: 'bed', surface: 'floor', x: 50, kind: 'bed' })
  const { page } = await open(t, world)
  await page.locator('#issues summary').click()
  const text = (await page.locator('#issues li').allTextContents()).join('\n')
  assert.match(text, /"bed" in "hall" stands across the way through "door"\. Move it \d+ px right/)
  assert.match(text, /Nothing lights "loft"/)
})
