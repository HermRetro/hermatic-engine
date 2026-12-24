import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { chromium } from 'playwright-core'
import { startEditor } from '../../tools/cli/edit.mjs'
import { village } from '../support/village.mjs'

test('Studio dresses a person, lists the day in story.json and keeps both', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'hermatic-people-'))
  t.after(() => rm(root, { recursive: true }))
  const file = join(root, 'world.json')
  const { world, story } = village()
  const look = { body: 'tall', hair: 'bun', outfit: 'apron', palette: { top: '#c2584a' } }
  world.entities.find(({ id }) => id === 'joss').data.hermatic.look = look
  await writeFile(file, JSON.stringify(world))
  await writeFile(join(root, 'story.json'), JSON.stringify(story))
  const { url, server } = await startEditor({}, root)
  t.after(() => server.close())
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage()
  page.setDefaultTimeout(5000)
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  const button = (name) => page.getByRole('button', { name, exact: true })
  const field = (name) => page.getByLabel(name, { exact: true })
  async function fill(name, value) {
    await field(name).fill(value)
    await field(name).blur()
  }
  await page.goto(url)

  await button('joss').click()
  assert.deepEqual(JSON.parse(await field('Look').inputValue()), look)
  await button('ida').click()
  assert.equal(await field('Look').inputValue(), '')
  const day = page.locator('.day')
  assert.equal(await day.locator('summary').textContent(), 'Ida’s day')
  assert.deepEqual(await day.locator('li').allTextContents(), [
    '06:00–12:00 · stoop, sweep',
    '12:00–21:00 · corner, read',
    'Otherwise · bed, sleep',
  ])

  // A bad look stays in the field with its reason. A good one is drawn at once.
  const view = () => page.locator('#view').evaluate((canvas) => canvas.toDataURL())
  const plain = await view()
  await fill('Look', '{"body":"stout","hair":"bob","outfit":"coat","hat":"crown"}')
  assert.match(await page.locator('#error-look').textContent(), /look.hat.*tophat/)
  await field('Look').focus()
  await page.keyboard.press('Escape')
  await fill('Look', '{"body":"stout","hair":"bob","outfit":"coat","hat":"tophat"}')
  assert.notEqual(await view(), plain)

  // Nobody else is a person of the story, and a house has no look.
  await button('inn').click()
  assert.equal(await field('Look').count(), 0)
  assert.equal(await day.count(), 0)

  // The story still names this ID, so neither a rename nor a removal may leave it without a person.
  await button('ida').click()
  await fill('ID', 'aunt')
  assert.match(await page.locator('#error-id').textContent(), /Create the entity "ida"/)
  assert.equal(await field('ID').inputValue(), 'ida')
  await button('Remove').click()
  assert.match(await page.locator('#status').textContent(), /Create the entity "ida"/)
  assert.equal(await field('ID').inputValue(), 'ida')

  await page.locator('#save').click()
  await page.getByText('Saved world.json').waitFor()
  const expected = structuredClone(world)
  expected.entities.find(({ id }) => id === 'ida').data.hermatic.look = {
    body: 'stout',
    hair: 'bob',
    outfit: 'coat',
    hat: 'tophat',
  }
  assert.deepEqual(JSON.parse(await readFile(file, 'utf8')), expected)
  assert.deepEqual(JSON.parse(await readFile(join(root, 'story.json'), 'utf8')), story)

  // Play here starts with the people of the story on their rounds.
  await button('Play here').click()
  const play = page.getByRole('dialog')
  await play.waitFor()
  assert.deepEqual(errors, [])
})

test('Studio opens a map the story has moved ahead of, and mends it an edit at a time', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'hermatic-ahead-'))
  t.after(() => rm(root, { recursive: true }))
  const { world, story } = village()
  story.characters.push({
    id: 'wren',
    name: 'Wren',
    actor: 'wren',
    home: 'corner',
    schedule: [{ when: { weather: 'rain' }, location: 'stoop' }],
  })
  await writeFile(join(root, 'world.json'), JSON.stringify(world))
  await writeFile(join(root, 'story.json'), '{"id":"empty"}')
  await writeFile(join(root, 'draft.json'), JSON.stringify(story))
  // The draft takes the place of the story beside the map.
  const { url, server } = await startEditor({ story: 'draft.json' }, root)
  t.after(() => server.close())
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage()
  page.setDefaultTimeout(5000)
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(url)
  await page.getByText('The story needs things this map does not have').waitFor()
  assert.match(await page.locator('#issues').textContent(), /Create the entity "wren"/)

  // The missing person can be added. Breaking anything else is still refused.
  await page.getByRole('button', { name: 'joss', exact: true }).click()
  const id = page.getByLabel('ID', { exact: true })
  await id.fill('jos')
  await id.blur()
  assert.match(await page.locator('#error-id').textContent(), /Create the entity "joss"/)
  await id.focus()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'inn', exact: true }).click()
  await id.fill('wren')
  await id.blur()
  await page.getByLabel('Kind', { exact: true }).fill('npc')
  await page.getByLabel('Kind', { exact: true }).blur()
  assert.doesNotMatch(await page.locator('#issues').textContent(), /Create the entity "wren"/)
  assert.deepEqual(await page.locator('.day li').allTextContents(), [
    'Any time · stoop · when {"weather":"rain"}',
    'Otherwise · corner',
  ])
  assert.deepEqual(errors, [])
})
