import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isDeepStrictEqual } from 'node:util'
import { createStory, validateStory, StoryDataError } from '../lib/story/index.js'

const fixture = {
  id: 'workshop',
  revision: 3,
  items: ['tool', 'board', 'shelf'],
  flags: ['promised', 'opened'],
  characters: [
    {
      id: 'maker',
      schedule: [
        {
          location: 'shop',
          when: { restored: ['shop'], quests: { repair: 'complete' } },
          activity: 'selling',
        },
        { location: 'home', when: { hours: [20, 6] } },
        { location: 'home', when: { weather: 'rain' }, activity: 'reading' },
        { location: 'yard' },
      ],
    },
  ],
  quests: [
    {
      id: 'repair',
      steps: [
        { id: 'build', label: 'Make a shelf' },
        { id: 'install', label: 'Set it up' },
      ],
    },
  ],
  locations: [
    { id: 'home' },
    { id: 'yard' },
    {
      id: 'shop',
      restore: {
        label: 'Install the shelf',
        when: { relationships: { maker: 1 } },
        consume: { shelf: 1 },
        clear: ['promised'],
        set: ['opened'],
        advance: { repair: 'install' },
      },
    },
  ],
  dialogues: [
    {
      id: 'request',
      label: 'Ask about repairs',
      when: { unless: ['opened'] },
      nodes: [
        {
          id: 'offer',
          speaker: 'maker',
          text: 'Can you help?',
          choices: [
            {
              id: 'yes',
              label: 'Yes',
              next: 'thanks',
              relationships: { maker: 1 },
              give: { tool: 1 },
              advance: { repair: 'inactive' },
              set: ['promised'],
            },
            { id: 'no', label: 'No', relationships: { maker: -1 } },
          ],
        },
        {
          id: 'thanks',
          text: 'Take this tool.',
          choices: [{ id: 'done', label: 'Thanks', when: { hours: [6, 18] } }],
        },
      ],
    },
  ],
  actions: [{ id: 'take', label: 'Take a board', give: { board: 1 } }],
  recipes: [
    {
      id: 'shelf',
      label: 'Make a shelf',
      when: { flags: ['promised'], items: { tool: 1 } },
      consume: { board: 2 },
      give: { shelf: 1 },
      advance: { repair: 'build' },
    },
  ],
}
const talk = { type: 'talk', id: 'request' }
const yes = { type: 'choose', id: 'request', node: 'offer', choice: 'yes' }
const done = { type: 'choose', id: 'request', node: 'thanks', choice: 'done' }
const gather = { type: 'action', id: 'take' }
const craft = { type: 'craft', id: 'shelf' }
const restore = { type: 'restore', id: 'shop' }
const noon = { hour: 12, weather: 'clear' }

function roundTrip(value) {
  return JSON.parse(JSON.stringify(value))
}

function denied(story, command, code, context = noon) {
  const before = story.save()
  const check = story.check(command, context)
  assert.equal(check.ok, false)
  assert.equal(check.reason.code, code)
  assert.deepEqual(story.act(command, context), check)
  assert.deepEqual(story.save(), before)
}

test('choices bind to their own dialogue and node, recheck conditions, and can end or cancel', () => {
  const story = createStory(fixture)
  denied(story, yes, 'stale')
  assert.ok(story.act(talk).ok)
  assert.equal(story.line().speaker, 'maker')
  denied(story, gather, 'busy')
  denied(story, { ...yes, id: 'other' }, 'stale')
  denied(story, { ...yes, choice: 'missing' }, 'unknown')
  assert.ok(story.act(story.line().choices[1].command).ok)
  assert.equal(story.line(), null)
  assert.equal(story.relationship('maker'), -1)
  assert.equal(story.quest('repair'), 'inactive')
  story.act(talk)
  story.act(yes)
  assert.equal(story.line().node, 'thanks')
  assert.equal(story.relationship('maker'), 0)
  denied(story, yes, 'stale')
  assert.ok(story.check(done, noon).ok)
  denied(story, done, 'hours', { hour: 18 })
  assert.ok(story.act({ type: 'leave' }).ok)
  story.act(talk)
  denied(story, yes, 'quest')
  assert.equal(story.count('tool'), 1)
})

test('crafting and restoration advance the expected quest step once and preserve required tools', () => {
  const story = createStory(fixture)
  denied(story, craft, 'flag')
  denied(story, restore, 'relationship')
  for (const command of [talk, yes, done, gather]) assert.ok(story.act(command, noon).ok)
  assert.equal(story.hasFlag('promised'), true)
  assert.deepEqual(story.inspect().quests, [{ id: 'repair', stage: 'build', label: 'Make a shelf' }])
  assert.deepEqual(story.check(craft).reason, { code: 'item', id: 'board', required: 2, actual: 1 })
  denied(story, craft, 'item')
  story.act(gather)
  assert.ok(story.act(craft).ok)
  assert.equal(story.count('board'), 0)
  assert.equal(story.count('tool'), 1)
  assert.equal(story.quest('repair'), 'install')
  for (const command of [gather, gather]) story.act(command)
  denied(story, craft, 'quest')
  assert.ok(story.act(restore).ok)
  assert.equal(story.count('shelf'), 0)
  assert.equal(story.quest('repair'), 'complete')
  assert.equal(story.isRestored('shop'), true)
  assert.equal(story.hasFlag('promised'), false)
  assert.equal(story.hasFlag('opened'), true)
  denied(story, restore, 'restored')
  denied(story, talk, 'excluded')
  assert.deepEqual(story.schedule('maker', noon), { location: 'shop', activity: 'selling' })
})

test('schedules use first match, wrap at midnight and treat missing or invalid time as unavailable', () => {
  const story = createStory(fixture)
  for (const hour of [20, 23.9, 0, 5.99])
    assert.deepEqual(story.schedule('maker', { hour, weather: 'rain' }), { location: 'home' })
  for (const hour of [undefined, 6, 19.99, 24, -1, NaN])
    assert.deepEqual(story.schedule('maker', { hour, weather: 'rain' }), {
      location: 'home',
      activity: 'reading',
    })
  assert.deepEqual(story.schedule('maker'), { location: 'yard' })
  assert.equal(story.schedule('unknown'), null)
})

test('an agent can replay inspection commands from every save point, including inside dialogue', () => {
  const path = [talk, yes, done, gather, gather, craft, restore]
  let story = createStory(fixture)
  const saves = []
  for (const command of path) {
    const before = story.save()
    saves.push(before)
    const inspection = roundTrip(story.inspect(noon))
    for (const option of inspection.options) {
      const result = story.check(option.command, noon)
      assert.deepEqual(option.blocked, result.reason ?? null)
    }
    assert.deepEqual(story.save(), before)
    const selected = inspection.options.find((option) => isDeepStrictEqual(option.command, command))
    assert.ok(selected)
    assert.equal(selected.blocked, null)
    assert.ok(story.act(selected.command, noon).ok)
  }
  const final = story.inspect(noon)
  saves.push(story.save())
  for (const [index, save] of saves.entries()) {
    story = createStory(fixture)
    story.load(roundTrip(save))
    assert.deepEqual(story.save(), save)
    for (const command of path.slice(index)) assert.ok(story.act(command, noon).ok)
    assert.deepEqual(story.inspect(noon), final)
  }
})

test('malformed or incompatible saves cannot change a running story', () => {
  const story = createStory(fixture)
  story.act(talk)
  story.act(yes)
  const before = story.save()
  for (const patch of [
    { version: 2 },
    { story: 'other' },
    { revision: 2 },
    { flags: ['missing'] },
    { flags: ['opened', 'opened'] },
    { restored: ['home'] },
    { items: { board: 0 } },
    { items: { tool: 1.5 } },
    { items: { tool: Infinity } },
    { items: JSON.parse('{"__proto__":5}') },
    { relationships: { maker: Number.MAX_SAFE_INTEGER + 1 } },
    { relationships: { stranger: 1 } },
    { quests: { repair: 'invalid' } },
    { quests: { repair: 'inactive' } },
    { conversation: { id: 'request', node: 'gone' } },
    { conversation: { id: 'gone', node: 'thanks' } },
    { conversation: undefined },
    { newField: 1 },
  ]) {
    assert.throws(() => story.load({ ...before, ...patch }), StoryDataError)
    assert.deepEqual(story.save(), before)
  }
})

test('definitions, incoming saves, inspections and exported snapshots do not alias live state', () => {
  const source = structuredClone(fixture)
  const story = createStory(source)
  source.dialogues[0].nodes[0].choices[0].give.tool = 99
  story.act(talk)
  story.act(yes)
  const save = story.save()
  story.load(save)
  save.conversation.node = 'offer'
  save.flags.length = 0
  save.items.tool = 22
  const report = story.inspect(noon)
  report.state.quests.repair = 'complete'
  report.line.choices[0].command.choice = 'other'
  report.characters[0].appointment.location = 'home'
  assert.equal(story.line().node, 'thanks')
  assert.equal(story.line().choices[0].command.choice, 'done')
  assert.equal(story.hasFlag('promised'), true)
  assert.equal(story.count('tool'), 1)
  assert.equal(story.quest('repair'), 'build')
  assert.equal(story.schedule('maker', noon).location, 'yard')
})

test('safe integer limits prevent partial rewards and allow replacing a consumed item', () => {
  const story = createStory({
    ...fixture,
    actions: [
      ...fixture.actions,
      {
        id: 'trade',
        label: 'Trade',
        consume: { board: 1 },
        give: { board: 1 },
        relationships: { maker: -1 },
        set: ['opened'],
      },
    ],
  })
  const full = { ...story.save(), items: { board: Number.MAX_SAFE_INTEGER } }
  story.load({ ...full, relationships: { maker: Number.MIN_SAFE_INTEGER } })
  const trade = { type: 'action', id: 'trade' }
  denied(story, gather, 'overflow')
  denied(story, trade, 'overflow')
  story.load(full)
  assert.ok(story.act(trade).ok)
  assert.equal(story.count('board'), Number.MAX_SAFE_INTEGER)
  assert.equal(story.relationship('maker'), -1)
})

test('validation reports the offending field without executing authored code', () => {
  assert.deepEqual(validateStory(fixture), [])
  for (const [patch, field] of [
    [{ items: ['x', 'x'] }, 'items[1]'],
    [{ flags: Array(1) }, 'flags[0]'],
    [{ quests: [{ id: 'q', steps: [] }] }, 'quests[0].steps'],
    [{ quests: [{ id: 'q', steps: [{ id: 'complete', label: 'bad' }] }] }, 'quests[0].steps'],
    [{ characters: [{ id: 'maker', schedule: [{ location: 'missing' }] }] }, 'schedule[0].location'],
    [{ actions: [{ id: 'x', label: 'Go', when: { hours: [6, 6] } }] }, 'when.hours'],
    [
      { actions: [{ id: 'x', label: 'Go', when: { flags: ['promised'], unless: ['promised'] } }] },
      'when.unless',
    ],
    [{ actions: [{ id: 'x', label: 'Go', advance: { repair: 'complete' } }] }, 'advance.repair'],
    [{ actions: [{ id: 'x', label: 'Go', relationships: { other: 1 } }] }, 'relationships.other'],
    [{ actions: [{ id: 'x', label: 'Go', set: ['unknown'] }] }, 'set[0]'],
    [{ actions: [{ id: 'x', label: 'Go', script: () => assert.fail() }] }, 'script'],
    [{ recipes: [{ ...fixture.recipes[0], consume: { board: -1 } }] }, 'consume.board'],
    [{ recipes: [{ ...fixture.recipes[0], give: {} }] }, 'give'],
    [
      { dialogues: [{ ...fixture.dialogues[0], nodes: [fixture.dialogues[0].nodes[0]] }] },
      'choices[0].next',
    ],
  ]) {
    const def = { ...fixture, ...patch }
    const [issue] = validateStory(def)
    assert.ok(issue.path.endsWith(field), issue.message)
    assert.throws(() => createStory(def), StoryDataError)
  }
  assert.throws(
    () =>
      createStory({
        get id() {
          assert.fail()
        },
      }),
    StoryDataError,
  )
})

test('a looping trade checks all costs before spending and advances only on input', () => {
  const story = createStory({
    id: 'trade',
    items: ['a', 'b', 'c'],
    actions: [{ id: 'take', label: 'Take', give: { a: 2, b: 1 } }],
    dialogues: [
      {
        id: 'request',
        label: 'Trade',
        when: { weather: 'clear' },
        nodes: [
          {
            id: 'offer',
            text: 'Another?',
            choices: [
              {
                id: 'yes',
                label: 'Exchange',
                consume: { a: 1, b: 1 },
                give: { c: 1 },
                next: 'offer',
              },
            ],
          },
        ],
      },
    ],
  })
  denied(story, talk, 'weather', {})
  story.act(gather)
  story.act(talk, noon)
  assert.ok(story.act(yes).ok)
  assert.deepEqual(story.save().items, { a: 1, c: 1 })
  assert.equal(story.line().choices[0].blocked.id, 'b')
  denied(story, yes, 'item')
})

test('loading accessors fails without invoking them and IDs cannot change object prototypes', () => {
  const story = createStory({
    id: 'keys',
    items: ['__proto__', 'constructor'],
    actions: [{ id: 'take', label: 'Take', give: { ['__proto__']: 1, constructor: 2 } }],
  })
  assert.ok(story.act(gather).ok)
  const save = roundTrip(story.save())
  story.load(save)
  assert.equal(Object.getPrototypeOf(story.save().items), Object.prototype)
  assert.equal(story.count('__proto__'), 1)
  assert.equal(story.count('constructor'), 2)
  assert.throws(
    () =>
      story.load({
        ...save,
        items: {
          get constructor() {
            assert.fail()
          },
        },
      }),
    StoryDataError,
  )
  assert.deepEqual(story.save(), save)
})

test('story migrations preserve identity, validate the result and fail atomically', () => {
  let calls = 0
  const story = createStory(fixture, {
    migrateSave(data) {
      calls++
      if (data.revision === 1) throw Error('Missing legacy inventory')
      if (data.revision === 2) {
        const { planks, ...rest } = data
        return { ...rest, revision: 3, items: { board: planks } }
      }
      if (data.revision === 4) return { ...data, story: 'elsewhere', revision: 3 }
      return data
    },
  })
  const previous = { ...story.save(), revision: 2, planks: 8 }
  story.load(previous)
  assert.equal(story.count('board'), 8)
  const before = story.save()
  assert.throws(() => story.load({ ...previous, story: 'elsewhere' }), /Different story/)
  assert.equal(calls, 1)
  assert.throws(() => story.load({ ...previous, revision: 1 }), /Missing legacy inventory/)
  assert.throws(() => story.load({ ...before, revision: 4 }), /Different story/)
  assert.throws(() => story.load({ ...previous, planks: -1 }), StoryDataError)
  assert.deepEqual(story.save(), before)
})
