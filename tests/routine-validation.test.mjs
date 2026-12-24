import assert from 'node:assert/strict'
import { test } from 'node:test'
import { validateAuthored, validateRoutines } from '../lib/authoring/index.js'
import { landmarkKinds } from '../lib/art/index.js'
import { windowKinds } from '../lib/art/windows.js'
import { createStory, validateStory } from '../lib/story/index.js'
import { lightsRoom } from '../tools/cli/rooms.mjs'
import { validateProject } from '../tools/cli/validate.mjs'
import { town, townsfolk } from './support/town.mjs'

function check(change, options) {
  const world = town()
  const story = townsfolk()
  change?.({ world, story, mara: story.characters[0], tom: story.characters[1] })
  assert.deepEqual(validateStory(story), [])
  return validateRoutines(world, story, options)
}

function expect(change, code, path, message, severity = 'warning') {
  const [first, ...rest] = check(change)
  assert.deepEqual(rest, [])
  assert.deepEqual([first.code, first.path, first.severity], [code, path, severity])
  assert.match(first.message, message)
}

test('a town that works has nothing to report', () => {
  assert.deepEqual(check(), [])
})

test('a binding must name something on the map', () => {
  expect(
    ({ mara }) => (mara.actor = 'nobody'),
    'unknown-actor',
    'story:$.characters[0].actor',
    /"nobody"/,
    'error',
  )
  for (const spot of [{ entity: 'nowhere' }, { surface: 'west', x: 9999 }])
    expect(
      ({ story }) => (story.locations[1].spot = spot),
      'unknown-spot',
      'story:$.locations[1].spot',
      /on/,
      'error',
    )
  expect(
    ({ tom }) => (tom.schedule[1].affects.entities[2] = 'lamp-z'),
    'unknown-target',
    'story:$.characters[1].schedule[1].affects.entities[2]',
    /"lamp-z"/,
    'error',
  )
  expect(
    ({ story }) => delete story.locations[1].spot,
    'unplaced-location',
    'story:$.characters[0].schedule[1].location',
    /no spot/,
  )
})

test('two characters cannot share an actor', () => {
  const story = townsfolk()
  story.characters[1].actor = 'mara'
  const [problem] = validateStory(story)
  assert.equal(problem.path, '$.characters[1].actor')
  assert.match(problem.message, /mara is already bound to mara/)
})

test('every spot needs a way there and back', () => {
  expect(
    ({ world }) => world.links.splice(2, 1),
    'unreachable-spot',
    'story:$.characters[0].schedule[1].location',
    /No walk leads "mara" to "loft"/,
  )
  expect(
    ({ world }) => delete world.links[2].bidirectional,
    'unreachable-spot',
    'story:$.characters[0].schedule[1].location',
    /and back/,
  )
})

test('a schedule needs hours enough for its walks', () => {
  // An hour in the loft is fine, because Mara sets off early.
  assert.deepEqual(
    check(({ mara }) => (mara.schedule[1].when.hours = [8, 9])),
    [],
  )
  const quick = ({ mara }) => {
    mara.schedule[1].when.hours = [8, 9]
    mara.schedule.push({ location: 'square', when: { hours: [7, 10] } })
  }
  const late = (change) =>
    check(change).map(({ code, path, message }) => [code, path, message.split(' The')[0]])
  const missed = [
    'unwalkable-schedule',
    'story:$.characters[0].schedule[1]',
    '"mara" never gets to "loft" for 8:00.',
  ]
  assert.deepEqual(late(quick).at(-1), missed)
  // A longer day leaves more ticks in each hour.
  assert.deepEqual(check(quick, { daySeconds: 2400 }), [])
  // The step of the story that opens this entry has not been taken yet.
  const later = (town) => {
    quick(town)
    town.mara.schedule[1].when.flags = ['met']
  }
  assert.deepEqual(late(later).at(-1), missed)
})

test('a bound actor neither roams nor holds things up', () => {
  const entity = (world, id) => world.entities.find((e) => e.id === id)
  expect(
    ({ world }) => (entity(world, 'mara').data = { roam: 40 }),
    'ignored-roam',
    '$.entities[1].data.roam',
    /does nothing/,
  )
  expect(
    ({ world }) =>
      (entity(world, 'lamp-far').data = { hermatic: { mount: { as: 'hang', lift: 20, on: 'mara' } } }),
    'mount-roams',
    '$.entities[12].data.hermatic.mount.on',
    /walks about/,
  )
})

test('a job has to pass what it works on', () => {
  expect(
    ({ tom }) => (tom.schedule[0].affects = { kind: 'bonfire', set: { lit: true } }),
    'idle-job',
    'story:$.characters[1].schedule[0].affects',
    /no "bonfire"/,
  )
  expect(
    ({ tom }) => (tom.schedule[0].affects = { entities: ['lamp-far'], set: { lit: true } }),
    'idle-job',
    'story:$.characters[1].schedule[0].affects',
    /passes none/,
  )
  expect(
    ({ tom }) => tom.schedule[1].affects.entities.push('lamp-far'),
    'idle-job',
    'story:$.characters[1].schedule[1].affects.entities[3]',
    /does not pass "lamp-far"/,
  )
})

test('a job is held against the walks the day really makes', () => {
  // Tom reads past the first two lamps until it is time to light them.
  const reads = ({ story, tom }, affects) => {
    story.locations.push({ id: 'bench', spot: { surface: 'east', x: 660 } })
    tom.schedule = [
      { ...tom.schedule[0], affects },
      { when: { hours: [8, 18] }, location: 'bench', activity: 'read' },
    ]
  }
  const lamps = { entities: ['lamp-a', 'lamp-c'], set: { lit: true } }
  const missed = /does not pass "lamp-a".*from where the day has them/
  const at = 'story:$.characters[1].schedule[0].affects'
  expect((town) => reads(town, lamps), 'idle-job', at + '.entities[0]', missed)
  const [first] = check((town) => reads(town, { kind: 'lamp', set: { lit: true } }))
  assert.deepEqual([first.code, first.path], ['idle-job', at])
  assert.match(first.message, missed)
})

test('an unknown activity, a full spot and an unbound speaker are pointed out', () => {
  expect(
    ({ mara }) => (mara.schedule[1].activity = 'juggle'),
    'unknown-activity',
    'story:$.characters[0].schedule[1].activity',
    /Use stand, sit/,
  )
  expect(
    ({ mara }) => delete mara.actor,
    'unbound-character',
    'story:$.characters[0]',
    /nobody on the map/,
  )
  const crowd = check(({ world, story }) => {
    world.surfaces.push({
      id: 'step',
      region: 'street',
      points: [
        [1200 - 10, 150],
        [1200, 150],
      ],
    })
    world.entities.push({ id: 'ledge', surface: 'step', x: 1195, kind: 'door' })
    world.links.push({ id: 'up', from: 'inn-door', to: 'ledge', bidirectional: true })
    story.locations.push({ id: 'step', spot: { entity: 'ledge' } })
    for (const person of story.characters) person.schedule = [{ location: 'step' }]
  })
  assert.deepEqual(
    crowd.map(({ code }) => code),
    ['crowded-spot'],
  )
})

test('stories read spots, homes, jobs and barks strictly', () => {
  const problem = (change) => {
    const story = townsfolk()
    change(story)
    return validateStory(story)[0]?.path
  }
  const [mara, tom] = [0, 1].map((i) => (change) => problem(({ characters }) => change(characters[i])))
  assert.equal(
    mara((c) => (c.home = 'moon')),
    '$.characters[0].home',
  )
  assert.equal(
    mara((c) => (c.barks[0].text = 'x'.repeat(61))),
    '$.characters[0].barks[0].text',
  )
  assert.equal(
    mara((c) => (c.barks[1].with = 'mara')),
    '$.characters[0].barks[1].with',
  )
  assert.equal(
    mara((c) => (c.barks[1].with = 'ghost')),
    '$.characters[0].barks[1].with',
  )
  assert.equal(
    tom((c) => (c.schedule[0].affects.set = {})),
    '$.characters[1].schedule[0].affects.set',
  )
  assert.equal(
    tom((c) => (c.schedule[0].affects.set.lit = 'yes')),
    '$.characters[1].schedule[0].affects.set.lit',
  )
  assert.equal(
    tom((c) => (c.schedule[0].affects.entities = ['lamp-a'])),
    '$.characters[1].schedule[0].affects',
  )
  assert.equal(
    problem((s) => (s.locations[0].spot = { entity: 'a', x: 3 })),
    '$.locations[0].spot',
  )
  assert.equal(
    problem((s) => (s.dialogues[0].when = { season: ['winter'] })),
    '$.dialogues[0].when.season',
  )
})

test('a schedule can wait for the night, the season and any of several kinds of weather', () => {
  const story = createStory({
    id: 'inn',
    characters: [
      {
        id: 'cook',
        home: 'bed',
        schedule: [
          { when: { snow: true, season: ['winter'] }, location: 'hearth' },
          { when: { weather: ['rain', 'fog'] }, location: 'porch' },
          { when: { night: false }, location: 'yard' },
        ],
        barks: [{ text: 'Brr.', when: { season: ['winter'] } }],
      },
    ],
    locations: ['bed', 'hearth', 'porch', 'yard'].map((id) => ({ id })),
  })
  const at = (context) => story.schedule('cook', context).location
  assert.equal(at({ snow: true, season: 'winter' }), 'hearth')
  assert.equal(at({ weather: 'fog' }), 'porch')
  assert.equal(at({ night: false }), 'yard')
  assert.equal(at({ night: true }), 'bed')
  assert.deepEqual(story.barks('cook', { season: 'winter' }), [{ text: 'Brr.' }])
  assert.deepEqual(story.barks('cook'), [])
})

test('a look comes from closed lists', () => {
  const look = (value, kind = 'npc') => {
    const world = town()
    Object.assign(world.entities[1], { kind, data: { hermatic: { look: value } } })
    return validateAuthored(world).map(({ code, path }) => [code, path.split('hermatic.')[1]])
  }
  const plain = { body: 'elder', hair: 'bun', outfit: 'apron' }
  assert.deepEqual(look({ seed: 4 }), [])
  assert.deepEqual(look({ ...plain, hat: 'straw', palette: { top: '#aabbcc' } }), [])
  assert.deepEqual(look({ ...plain, body: 'giant' }), [['look-choice', 'look.body']])
  assert.deepEqual(look({ ...plain, palette: { top: 'red' } }), [['look-color', 'look.palette.top']])
  assert.deepEqual(look({ seed: -1 }), [['look-seed', 'look.seed']])
  assert.deepEqual(look(plain, 'lamp'), [['look-kind', 'look']])
})

test('a job may light exactly what gives light', () => {
  const lights = ['lamp', 'lantern', 'campfire', 'hearth', 'stove', 'tower', 'beacon', 'house', 'door']
  lights.push('tavern', 'tree', 'pickup', ...windowKinds)
  for (const kind of landmarkKinds.concat('pickup')) {
    if (kind === 'npc' || kind === 'spawn') continue
    const [world, story] = [town(), townsfolk()]
    world.entities.find(({ id }) => id === 'lamp-a').kind = kind
    const unlit = validateProject(world, { story }).filter(({ code }) => code === 'unlit-kind')
    assert.equal(unlit.length === 0, lights.includes(kind), kind)
  }
})

test('only what lights a room keeps it from being called dark', () => {
  assert.deepEqual(
    ['lamp', 'lantern', 'hearth', 'stove', 'campfire', 'pickup', 'crystal', 'table', 'house'].filter(
      lightsRoom,
    ),
    ['lamp', 'lantern', 'hearth', 'stove', 'campfire', 'pickup'],
  )
})
