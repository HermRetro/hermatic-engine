import assert from 'node:assert/strict'
import { test } from 'node:test'
import { analyze } from '../tools/cli/expedition.mjs'
import { analysisOptions, passes, validateProject } from '../tools/cli/validate.mjs'
import { compileWorld } from '../tools/project.mjs'
import { village } from './support/village.mjs'

const codes = ['empty-hour', 'crowd', 'never-met', 'quest-hours', 'spot-in-furniture']

/** Findings about the people after a change to the village. */
function findings(change = () => {}) {
  const { world, story } = village()
  change({ world, story, ida: story.characters[0], joss: story.characters[1] })
  assert.ok(passes(validateProject(world, { story })), 'the change must leave a game that starts')
  const { items } = analyze(compileWorld(world), analysisOptions(world, { story })).findings
  return items.filter(({ code }) => codes.includes(code))
}

test('A village with somebody about all day has nothing to report', () => {
  assert.deepEqual(findings(), [])
})

test('empty-hour finds a village street that is empty for most of the day', () => {
  const [found, ...rest] = findings(({ ida, joss }) => {
    ida.schedule = [
      { when: { hours: [9, 12] }, location: 'stoop' },
      { when: { hours: [6, 21] }, location: 'bed', activity: 'read' },
    ]
    joss.schedule = [{ when: { hours: [11, 14] }, location: 'yard' }]
    joss.home = 'cot'
  })
  assert.deepEqual([found.code, found.id, rest], ['empty-hour', 'street', []])
  assert.equal(found.hours[0], 7)
  assert.ok(!found.hours.includes(10) && found.hours.includes(15))
  assert.match(found.message, /Nobody can be met in "street" for 9 of the 14 hours/)

  // Two people who take turns, a neighbour with no schedule or a lone house are no empty village.
  const quiet = ({ ida, joss }) => {
    ida.schedule = joss.schedule = [{ when: { hours: [9, 12] }, location: 'stoop' }]
  }
  assert.ok(findings(quiet).some(({ code }) => code === 'empty-hour'))
  for (const spare of [
    ({ world }) => world.entities.push({ id: 'tam', surface: 'cobbles', x: 800, kind: 'npc' }),
    ({ world }) => (world.entities = world.entities.filter(({ id }) => id !== 'inn')),
    ({ ida }) => (ida.schedule = [{ when: { hours: [12, 21] }, location: 'corner' }]),
  ]) {
    const left = findings((parts) => {
      quiet(parts)
      spare(parts)
    })
    assert.ok(!left.some(({ code }) => code === 'empty-hour'), String(spare))
  }
})

test('spot-in-furniture finds someone standing in a table and names the nearest free place', () => {
  const at =
    (kind, x, activity = 'read') =>
    (parts) => {
      parts.world.entities.push({ id: 'piece', surface: 'cobbles', x, kind })
      parts.story.locations.find(({ id }) => id === 'corner').spot = { surface: 'cobbles', x: 500 }
      parts.ida.schedule = [
        { when: { hours: [6, 21] }, location: 'corner', activity },
        { location: 'bed', activity: 'sleep' },
      ]
    }
  const [found, ...rest] = findings(at('table', 512))
  assert.deepEqual(
    [found.code, found.id, found.location, rest],
    ['spot-in-furniture', 'ida', 'corner', []],
  )
  const [, x] = /Move the spot to x (\d+)/.exec(found.message)
  assert.deepEqual(
    findings((parts) => {
      at('table', 512)(parts)
      parts.story.locations.find(({ id }) => id === 'corner').spot.x = Number(x)
    }),
    [],
  )
  // A cupboard stands behind whoever is before it, and a workbench is there to be worked at.
  assert.deepEqual(findings(at('cupboard', 512)), [])
  assert.deepEqual(findings(at('workbench', 512, 'work')), [])
  assert.equal(findings(at('workbench', 512)).length, 1)
})

test('crowd names the people with no room beside the others', () => {
  // A ledge with room for one, reached by its own door.
  const narrow = (hours) => (parts) => {
    const { world, story, ida, joss } = parts
    world.surfaces.push({
      id: 'loft',
      region: 'cottage',
      style: 'deck',
      points: [
        [300, 120],
        [312, 120],
      ],
    })
    world.entities.push(
      { id: 'steps', surface: 'boards', x: 420, kind: 'entrance' },
      { id: 'landing', surface: 'loft', x: 306, kind: 'entrance' },
    )
    world.links.push({ id: 'stairs', from: 'steps', to: 'landing', bidirectional: true })
    story.locations.push({ id: 'perch', spot: { surface: 'loft', x: 306 } })
    ida.schedule.unshift({ when: { hours: [14, 16] }, location: 'perch' })
    joss.schedule.unshift({ when: { hours }, location: 'perch' })
  }
  const [found, ...rest] = findings(narrow([15, 17]))
  assert.deepEqual([found.code, found.id, found.people, rest], ['crowd', 'perch', ['ida', 'joss'], []])
  assert.match(found.message, /no room for "joss"/)
  assert.deepEqual(findings(narrow([16, 18])), [])
})

test('never-met finds a person who is asleep or shut away at every hour', () => {
  const [asleep] = findings(({ joss }) => {
    joss.schedule = [{ location: 'cot', activity: 'sleep' }]
  })
  assert.deepEqual([asleep.code, asleep.id, asleep.character], ['never-met', 'joss', 'joss'])

  // A cellar that no door leads to.
  const [away] = findings(({ world, story, joss }) => {
    world.regions.push({ ...world.regions[1], id: 'cellar', name: 'cellar' })
    world.surfaces.push({ ...world.surfaces[1], id: 'flags', region: 'cellar' })
    world.entities.find(({ id }) => id === 'joss').surface = 'flags'
    world.entities.find(({ id }) => id === 'joss').x = 200
    story.locations.push({ id: 'cask', spot: { surface: 'flags', x: 240 } })
    joss.schedule = [{ location: 'cask', activity: 'mend' }]
    joss.home = 'cask'
  })
  assert.deepEqual([away.code, away.id], ['never-met', 'joss'])
})

test('quest-hours finds a step that waits for somebody who is asleep', () => {
  const step =
    (hours) =>
    ({ story }) => {
      story.dialogues[1].when = { hours }
    }
  const [found, ...rest] = findings(step([22, 4]))
  assert.deepEqual([found.code, found.id, found.quest, rest], ['quest-hours', 'joss', 'letter', []])
  assert.match(found.message, /needs "joss" from 22:00 to 04:00/)
  assert.deepEqual(findings(step([18, 23])), [])
})

test('Validation reports people, spots and walks that cannot work', () => {
  const problems = (change) => {
    const { world, story } = village()
    change({ world, story, ida: story.characters[0] })
    return validateProject(world, { story }).map(({ code, path }) => code + ' ' + path)
  }
  assert.deepEqual(
    problems(({ ida }) => (ida.actor = 'nobody')),
    ['unknown-actor story:$.characters[0].actor'],
  )
  assert.deepEqual(
    problems(({ story }) => (story.locations[0].spot = { surface: 'cobbles', x: 9000 })),
    ['unknown-spot story:$.locations[0].spot'],
  )
  assert.deepEqual(
    problems(({ ida }) => (ida.schedule[0].activity = 'juggle')),
    ['unknown-activity story:$.characters[0].schedule[0].activity'],
  )
  assert.deepEqual(
    problems(({ story, ida }) => {
      delete ida.actor
      ida.id = 'aunt'
      story.dialogues[0].nodes[0].speaker = 'aunt'
    }),
    ['unshown-schedule story:$.characters[0].schedule'],
  )
})
