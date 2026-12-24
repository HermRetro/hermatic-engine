import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { test } from 'node:test'
import { z } from 'zod'
import { runScenario } from '../tools/cli/scenario.mjs'
import { dayView } from '../tools/cli/day.mjs'
import { renderFrame } from '../tools/cli/capture.mjs'
import { startOptions, validateProject } from '../tools/cli/validate.mjs'
import { journey } from '../tools/cli/expedition.mjs'
import { compileWorld } from '../tools/project.mjs'
import { createSimulation } from '../lib/simulation/index.js'
import { registerLiving } from '../tools/mcp/living.mjs'
import { registerRuntime } from '../tools/mcp/runtime.mjs'
import { projects } from '../tools/mcp/projects.mjs'
import { decodePng } from './support/png.mjs'
import { story, village, world } from './support/village.mjs'

const map = compileWorld(world)
const options = startOptions(world, { story })

function project(t, files) {
  const root = mkdtempSync(join(tmpdir(), 'hermatic-day-'))
  t.after(() => rmSync(root, { recursive: true }))
  for (const [name, value] of Object.entries(files))
    writeFileSync(join(root, name), typeof value === 'string' ? value : JSON.stringify(value))
  const cli = (...args) => {
    const { stdout, stderr, status } = spawnSync(
      process.execPath,
      [resolve('tools/cli/main.mjs'), ...args],
      { cwd: root, encoding: 'utf8' },
    )
    return { status, ...JSON.parse(status ? stderr : stdout) }
  }
  return { root, cli }
}

function tools(register, store, settings = {}) {
  const methods = {}
  register(
    (id, _, fields, run) => {
      methods[id] = async (args = {}) => run(z.strictObject(fields).parse(args))
    },
    store,
    settings,
  )
  return methods
}

test('A day view says where each person is, what they do and which way they walk', () => {
  const { people } = dayView(map, options, { hours: [8, 12.5, 15, 21.5, 23] })
  assert.deepEqual(
    people.map(({ id, name, actor }) => [id, name, actor]),
    [
      ['ida', 'Ida', 'ida'],
      ['joss', undefined, 'joss'],
    ],
  )
  const [morning, noon, afternoon, evening, night] = people[0].at
  assert.deepEqual(morning, {
    hour: 8,
    place: 'stoop',
    doing: 'sweep',
    region: 'street',
    surface: 'cobbles',
    x: 420,
  })
  assert.deepEqual(noon.walking, { from: 'stoop', to: 'corner', via: ['cobbles'] })
  assert.ok(noon.x > 420 && noon.x < 900)
  assert.deepEqual([afternoon.place, afternoon.doing, afternoon.x], ['corner', 'read', 900])
  assert.deepEqual(evening.walking, { from: 'corner', to: 'bed', via: ['cobbles', 'boards'] })
  assert.deepEqual([night.place, night.doing, night.region], ['bed', 'sleep', 'cottage'])

  // The whole day has no holes, and every walk ends where the next stay begins.
  for (const { day } of people) {
    assert.equal(day[0].from, 0)
    assert.equal(day.at(-1).to, 24)
    for (const [i, span] of day.entries()) {
      if (i) assert.equal(span.from, day[i - 1].to)
      if (span.walking) assert.equal(span.walking.to, day[i + 1].place)
    }
  }
  assert.deepEqual(
    people[0].day.map((span) => span.place ?? 'walk'),
    ['bed', 'walk', 'stoop', 'walk', 'corner', 'walk', 'bed'],
  )
  const alone = dayView(map, options, { who: 'joss' }).people
  assert.deepEqual([alone.length, alone[0].at.length], [1, 6])
})

test('A day view refuses an unknown person, a bad hour and a story with nobody on the map', () => {
  assert.throws(() => dayView(map, options, { who: 'bram' }), /No person "bram".*ida, joss/)
  for (const hours of [[], [24], [NaN]]) assert.throws(() => dayView(map, options, { hours }), /hours/)
  const { story } = village()
  for (const person of story.characters) delete person.actor
  assert.throws(() => dayView(map, startOptions(world, { story }), {}), /actor/)
})

test('The CLI reads story.json beside the world and follows the people in it', (t) => {
  const { root, cli } = project(t, { 'world.json': world, 'story.json': story })
  assert.deepEqual(cli('validate', '--strict'), { status: 0, ok: true, diagnostics: [] })
  const day = cli('day', 'ida', '--hours', '8,23')
  assert.deepEqual(
    day.people[0].at.map(({ hour, place }) => [hour, place]),
    [
      [8, 'stoop'],
      [23, 'bed'],
    ],
  )

  // Another file wins over the one beside the world, and a config's story over both.
  const late = village().story
  late.characters[0].schedule[0].location = 'yard'
  writeFileSync(join(root, 'late.json'), JSON.stringify(late))
  assert.equal(cli('day', 'ida', '--hours', '8', '--story', 'late.json').people[0].at[0].place, 'yard')
  writeFileSync(join(root, 'game.mjs'), `export const story = ${JSON.stringify(late)}\n`)
  assert.equal(cli('day', 'ida', '--hours', '8', '--config', 'game.mjs').people[0].at[0].place, 'yard')

  writeFileSync(join(root, 'story.json'), '{ "id": ')
  const broken = cli('validate')
  assert.equal(broken.status, 1)
  assert.match(broken.error, /story\.json/)
})

test('A strip of hours follows one person through doors and labels where they are', (t) => {
  const { root, cli } = project(t, { 'world.json': world, 'story.json': story })
  const report = cli('capture', 'day.png', '--hours', '8,15,23', '--follow', 'ida')
  assert.deepEqual(
    report.cells.map((c) => c.label),
    ['08:00 · ida · street', '15:00 · ida · street', '23:00 · ida · cottage'],
  )
  const image = decodePng(readFileSync(join(root, 'day.png')))
  assert.deepEqual([image.width, image.height], [report.width, report.height])
  assert.match(cli('capture', 'no.png', '--follow', 'bram').error, /Unknown entity bram/)
  assert.match(cli('capture', 'no.png', '--follow', 'ida', '--x', '0', '--y', '0').error, /not both/)
})

test('story_rehearse visits the hours of a saved game or a draft', async (t) => {
  const { root } = project(t, { 'world.json': world, 'story.json': story })
  const methods = tools(registerLiving, projects({ project: root }))
  const { ok, people } = await methods.story_rehearse({ hours: [8, 15], who: 'ida' })
  assert.ok(ok)
  assert.deepEqual(
    people.map(({ id, at }) => [id, at.map(({ place }) => place)]),
    [['ida', ['stoop', 'corner']]],
  )
  assert.equal((await methods.story_rehearse()).people, undefined)

  // Steps taken in the rehearsal decide the day that follows.
  const draft = village().story
  draft.characters[1].schedule.unshift({
    when: { quests: { letter: 'carry' } },
    location: 'stoop',
    activity: 'read',
  })
  const steps = [
    { command: { type: 'talk', id: 'errand' } },
    { command: { type: 'choose', id: 'errand', node: 'hi', choice: 'give' } },
  ]
  const at = async (steps) =>
    (await methods.story_rehearse({ story: draft, steps, hours: [15], who: 'joss' })).people[0].at[0]
  assert.equal((await at([])).place, 'yard')
  assert.equal((await at(steps)).place, 'stoop')
  await assert.rejects(methods.story_rehearse({ who: 'ida' }), /hours/)
  await assert.rejects(methods.story_rehearse({ hours: [8], who: 'bram' }), /No person/)
})

test('game_capture follows a person over MCP', async (t) => {
  const { root } = project(t, { 'world.json': world, 'story.json': story })
  const { game_capture } = tools(registerRuntime, projects({ project: root }))
  const shot = async (hours, follow) =>
    decodePng(Buffer.from((await game_capture({ hours, follow })).png, 'base64'))
  const [ida, joss] = [await shot([15, 23], 'ida'), await shot([15, 23], 'joss')]
  assert.deepEqual([ida.width, ida.height], [2 * 482 - 2, 284])
  assert.ok(!ida.data.equals(joss.data), 'each strip keeps its own person in view')
  await assert.rejects(shot([8], 'bram'), /Unknown entity bram/)
})

test('Routes walk up to a person wherever their day has them', () => {
  const at = (hour, ...steps) => runScenario(map, [{ hour }, ...steps], options)
  const { sim } = at(15, { walk: 'ida' }, { use: 'ida' })
  assert.ok(Math.abs(sim.player.x - 900) <= 40, 'she is at the corner, not where the world puts her')
  assert.equal(sim.speaker, 'ida')
  // On the way to the corner she stops for whoever comes near.
  assert.equal(at(12.3, { walk: 'ida' }, { use: 'ida' }).sim.speaker, 'ida')
  assert.throws(() => at(23, { walk: 'ida' }), /ida is in cottage to sleep at this hour/)
})

test('A journey finds a person where they are now', () => {
  const result = journey(map, options, { target: 'ida' })
  assert.equal(result.found, true)
})

test('one place is a stay for each thing done there', () => {
  const { story } = village()
  story.characters[0].schedule.splice(1, 0, {
    when: { hours: [12, 16] },
    location: 'stoop',
    activity: 'mend',
  })
  const { people } = dayView(map, startOptions(world, { story }), { who: 'ida', hours: [11, 13.03] })
  assert.deepEqual(
    people[0].at.map(({ place, doing }) => [place, doing]),
    [
      ['stoop', 'sweep'],
      ['stoop', 'mend'],
    ],
  )
  const stays = people[0].day.filter(({ place }) => place === 'stoop').map(({ doing }) => doing)
  assert.deepEqual(stays, ['sweep', 'mend'])
})

test('--story wins over a story from the config, and a web build refuses it', (t) => {
  const draft = village().story
  draft.characters[0].schedule[0].activity = 'mend'
  const { cli } = project(t, {
    'world.json': world,
    'game.mjs': 'export const story = ' + JSON.stringify(story),
    'draft.json': draft,
    'broken.json': '{',
  })
  const doing = (...args) =>
    cli('day', 'ida', '--config', 'game.mjs', '--hours', '8', ...args).people[0].at[0].doing
  assert.equal(doing(), 'sweep')
  assert.equal(doing('--story', 'draft.json'), 'mend')
  assert.match(cli('validate', '--story', 'broken.json').error, /Invalid JSON in broken\.json/)
  assert.match(cli('export', 'web', '--story', 'draft.json').error, /Save the story as story\.json/)
})

test('a capture shows the story it was given over the one in the config', async (t) => {
  const { root } = project(t, { 'game.mjs': 'export const story = ' + JSON.stringify(story) })
  const draft = village().story
  draft.characters[0].schedule = [{ location: 'corner', activity: 'read' }]
  const at = async (given) => {
    const sim = createSimulation(map, startOptions(world, { story: given }))
    sim.setHour(9)
    return renderFrame(sim, {
      config: join(root, 'game.mjs'),
      story: given,
      region: 'street',
      x: 660,
      y: -60,
    })
  }
  assert.notEqual(await at(draft), await at(story))
})

test('the validator holds people, jobs and weather against what the map can show', () => {
  const { world, story } = village()
  const [ida] = story.characters
  ida.actor = 'inn'
  ida.schedule[0].when.weather = 'hail'
  ida.schedule[0].affects = { entities: ['inn'], set: { variant: 'ruined' } }
  ida.schedule[1].when.season = ['winter']
  ida.schedule[1].affects = { entities: ['back'], set: { lit: true } }
  ida.barks = [{ text: 'Brr.', when: { weather: ['sleet'] } }]
  world.entities.push({ id: 'post', surface: 'cobbles', x: 860, kind: 'sign' })
  ida.schedule[1].affects.entities = ['post']
  const codes = (hooks) =>
    validateProject(world, { story, ...hooks })
      .map(({ code, path }) => code + ' ' + path.replace('story:$.characters[0].', ''))
      .filter((text) => !/idle-job|unreach|mount/.test(text))
      .sort()
  assert.deepEqual(codes(), [
    'missing-season schedule[1].when.season',
    'state-variant schedule[0].affects.set.variant',
    'still-actor actor',
    'unknown-weather barks[0].when.weather[0]',
    'unknown-weather schedule[0].when.weather',
    'unlit-kind schedule[1].affects.set.lit',
  ])
  const artists = { tavern() {}, sign() {} }
  assert.deepEqual(codes({ art: { artists }, ecology: {}, simulation: { climate() {} } }), [])
})

test('two people cannot share a bed', () => {
  const { world, story } = village()
  world.entities.push({ id: 'big-bed', surface: 'boards', x: 220, kind: 'bed' })
  for (const place of story.locations.slice(3)) place.spot = { entity: 'big-bed' }
  const found = validateProject(world, { story }).filter(({ code }) => code === 'shared-bed')
  assert.equal(found.length, 1)
  assert.match(found[0].message, /"big-bed".*bed of their own/)
})
