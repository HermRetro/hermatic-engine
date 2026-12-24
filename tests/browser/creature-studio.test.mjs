import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { chromium } from 'playwright-core'
import { startEditor } from '../../tools/cli/edit.mjs'

const template = JSON.parse(
  await readFile(new URL('../../tools/library/templates/shore.json', import.meta.url)),
)

test('Studio lists the animals of a habitat, edits their world fields and keeps both', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'hermatic-animals-'))
  t.after(() => rm(root, { recursive: true }))
  const file = join(root, 'world.json')
  const world = { id: 'shore', ...template.world }
  await writeFile(file, JSON.stringify(world))
  await writeFile(join(root, 'story.json'), JSON.stringify(template.story))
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

  await button('dune-grass').click()
  const home = page.locator('.day')
  assert.equal(await home.locator('summary').textContent(), 'Animals here')
  assert.deepEqual(await home.locator('li').allTextContents(), [
    'pipit · pipit, a songbird · up 05:00–19:00',
    'thrift · sand-hare, a hare · up 06:00–18:00',
  ])

  // An animal still lives here, so it cannot go. A new name goes with everything that uses the old one.
  await button('Remove').click()
  assert.match(await page.locator('#status').textContent(), /dune-grass/)
  await fill('ID', 'marram')
  await button('marram').waitFor()
  await button('bollard').click()
  await fill('ID', 'post')
  await button('post').waitFor()

  await page.locator('#project').click()
  const ecology = JSON.parse(await field('Ecology').inputValue())
  assert.deepEqual(
    ecology.fauna.filter(({ home }) => home === 'marram').map(({ id }) => id),
    ['pipit', 'thrift'],
  )
  assert.deepEqual(ecology.fauna.find(({ id }) => id === 'white-gull').perches, ['post', 'tower'])

  // An animal with no home there is turned down with the reason beside the field.
  const lost = structuredClone(ecology)
  lost.fauna[0].home = 'nowhere'
  await fill('Ecology', JSON.stringify(lost))
  assert.match(await page.locator('#error-ecology').textContent(), /nowhere/)
  await field('Ecology').focus()
  await page.keyboard.press('Escape')
  const species = { 'sand-hare': { body: 'hare', size: 1.2, temperament: 'curious' } }
  await fill('Species', JSON.stringify(species))

  await page.locator('#save').click()
  await page.getByText('Saved world.json').waitFor()
  const saved = JSON.parse(await readFile(file, 'utf8'))
  assert.deepEqual(saved.ecology, ecology)
  assert.deepEqual(saved.species, species)
  assert.deepEqual(errors, [])
})
