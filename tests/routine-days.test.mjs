import assert from 'node:assert/strict'
import { test } from 'node:test'
import { projectOptions } from '../lib/authoring/index.js'
import { createSimulation } from '../lib/simulation/index.js'
import { compileWorld } from '../lib/world/index.js'
import { town, townsfolk } from './support/town.mjs'

const clear = () => ({ weather: 'clear' })
const hour = 1200

function start({ world = town(), story = townsfolk(), ...options } = {}) {
  const { simulation } = projectOptions(world, { story })
  return createSimulation(compileWorld(world), { ...simulation, climate: clear, hour: 0, ...options })
}

function find(sim, id) {
  for (const { id: region, bounds } of sim.map.regions.values()) {
    const seen = sim.actors(bounds, region).find((e) => e.id === id)
    if (seen) return seen
  }
  return null
}

function run(sim, ticks, input = {}) {
  for (let i = 0; i < ticks; i++) sim.step(input)
}

/** Step until the player stands at x. */
function walkTo(sim, x) {
  while (Math.abs(sim.player.x - x) > 3) sim.step(sim.player.x < x ? { right: true } : { left: true })
  run(sim, 20)
}

const lit = (sim, id) => find(sim, id).state?.lit

test('a day takes a person through two doors and up a stair without a jump', () => {
  const sim = start()
  const places = []
  let last = null
  let gone = 0
  for (let i = 0; i < 24 * hour; i++) {
    const mara = find(sim, 'mara')
    if (!mara) gone++
    else {
      if (gone) {
        // A link is out of sight for a third of a second of walking.
        assert.equal(gone, 40)
        assert.notEqual(mara.surface, last.surface)
        const ends = [last, mara].map(({ surface, x }) => [surface, Math.round(x)])
        places.push(ends)
      } else if (last) assert.ok(Math.abs(mara.x - last.x) <= 0.41, `jumped at tick ${i}`)
      gone = 0
      last = mara
    }
    sim.step({})
  }
  const way = [
    [
      ['room', 40],
      ['west', 200],
    ],
    [
      ['east', 900],
      ['taproom', 40],
    ],
    [
      ['taproom', 300],
      ['loft', 300],
    ],
  ]
  const back = way.map(([a, b]) => [b, a]).reverse()
  assert.deepEqual(places, [...way, ...back])
})

test('a person is where the hour has them, in whichever region that is', () => {
  const sim = start({ hour: 3 })
  const at = (h) => {
    sim.setHour(h)
    const { region, surface, x, activity, walking } = find(sim, 'mara')
    return [region, surface, Math.round(x), activity, !!walking]
  }
  assert.deepEqual(at(3), ['cottage', 'room', 200, 'sleep', false])
  assert.deepEqual(at(7), ['cottage', 'room', 200, undefined, false])
  assert.deepEqual(at(9), ['street', 'west', 504, 'mend', true])
  assert.deepEqual(at(12), ['inn', 'loft', 100, 'mend', false])
  assert.deepEqual(at(22), ['cottage', 'room', 200, 'sleep', false])
  // Only the region they are in shows them.
  assert.ok(!sim.actors(sim.map.regions.get('street').bounds, 'street').some((e) => e.id === 'mara'))
})

test('a person too far away for a short appointment sets off early', () => {
  const sim = start({ hour: 18 })
  run(sim, 0.5 * hour + 60)
  assert.equal(find(sim, 'tom').x, 760)
  assert.equal(find(sim, 'tom').activity, 'tend')
})

test('lamps light in walking order, stay lit until the round that puts them out', () => {
  const sim = start({ hour: 12 })
  const lamps = ['lamp-a', 'lamp-b', 'lamp-c']
  const seen = []
  for (let i = 0; i < 8 * hour; i++) {
    for (const id of lamps)
      if (lit(sim, id) && !seen.includes(id)) {
        seen.push(id)
        const tom = find(sim, 'tom')
        assert.ok(Math.abs(tom.x - sim.map.entities.get(id).x) < 1)
      }
    sim.step({})
  }
  assert.deepEqual(seen, lamps)
  assert.equal(lit(sim, 'lamp-far'), undefined)
  sim.setHour(3)
  assert.deepEqual(
    lamps.map((id) => lit(sim, id)),
    [true, true, true],
  )
  // The first night follows an evening like any other.
  assert.equal(lit(start({ hour: 3 }), 'lamp-a'), true)
  sim.setHour(9)
  assert.deepEqual(
    lamps.map((id) => lit(sim, id)),
    [false, false, false],
  )
  const [a, b] = [find(sim, 'lamp-a'), find(sim, 'lamp-a')]
  assert.equal(a, b, 'a renderer can cache by the object')
})

test('nobody starts on what comes next before they get there', () => {
  const story = townsfolk()
  // Tom puts the lamps out on his way to bed.
  story.locations.push({ id: 'bed', spot: { surface: 'east', x: 1000 } })
  story.characters[1].schedule = [
    { when: { hours: [8, 20] }, location: 'square', activity: 'sit' },
    {
      location: 'bed',
      activity: 'sleep',
      affects: { entities: ['lamp-b', 'lamp-c'], set: { lit: false } },
    },
  ]
  const sim = start({ story, hour: 19.9 })
  walkTo(sim, 480)
  sim.setHour(20)
  const met = find(sim, 'tom')
  assert.ok(met.greeting)
  assert.equal(met.activity, undefined, 'he does not lie down to say good night')
  let stops = 0
  for (let i = 0; i < 2 * hour && find(sim, 'tom').x < 1000; i++) {
    const { walking, activity, working } = find(sim, 'tom')
    if (working) stops++
    assert.equal(activity, walking ? 'sleep' : undefined)
    sim.step({})
  }
  assert.ok(stops > 0)
  run(sim, 2)
  assert.equal(find(sim, 'tom').activity, 'sleep')
})

test('a job goes over an authored state', () => {
  const world = town()
  world.entities.find(({ id }) => id === 'lamp-a').data = {
    hermatic: { states: [{ when: {}, set: { lit: false, variant: 'tall' } }] },
  }
  const sim = start({ world, hour: 22 })
  assert.deepEqual(find(sim, 'lamp-a').state, { lit: true, variant: 'tall' })
})

test('a reload in the middle of a walk matches an unbroken run', () => {
  const sim = start({ hour: 8 })
  run(sim, 900)
  // Stand in the way, so there is a wait to remember.
  walkTo(sim, 400)
  while (!find(sim, 'mara')?.greeting) sim.step({})
  run(sim, 40)
  assert.ok(sim.save().actors.strays.mara)
  const resumed = start({ hour: 8 })
  resumed.load(JSON.parse(JSON.stringify(sim.save())))
  assert.deepEqual(resumed.save(), sim.save())
  for (let i = 0; i < 3 * hour; i++) {
    const input = i % 700 < 200 ? { right: true } : i % 700 < 350 ? { left: true } : {}
    sim.step(input)
    resumed.step(input)
    if (i % 20 === 0)
      for (const id of ['mara', 'tom']) assert.deepEqual(find(resumed, id), find(sim, id), `tick ${i}`)
  }
  assert.deepEqual(resumed.save(), sim.save())
})

test('nobody who kept to their plan is in the save, and older saves still load', () => {
  const sim = start({ hour: 9 })
  run(sim, 100)
  const save = sim.save()
  assert.equal(save.actors, undefined)
  const resumed = start()
  resumed.load(save)
  assert.deepEqual(find(resumed, 'mara'), find(sim, 'mara'))
  const stray = { surface: 'west', x: 10, dir: 1, clock: 5 }
  const broken = (stray) => ({ ...save, actors: { paused: {}, strays: { mara: stray } } })
  for (const change of [{ x: 'far' }, { dir: 2 }, { clock: save.clock + 1 }, { deeds: [{}] }])
    assert.throws(() => resumed.load(broken({ ...stray, ...change })), /actors.strays/)
  resumed.load(broken({ ...stray, surface: 'washed-away' }))
  assert.deepEqual(find(resumed, 'mara'), find(sim, 'mara'))
})

test('a passer-by greets the player for a while and walks on without a jump', () => {
  const sim = start({ hour: 8 })
  walkTo(sim, 300)
  let held = 0
  let last = find(sim, 'mara')
  while (!last?.greeting) {
    sim.step({})
    last = find(sim, 'mara')
  }
  assert.ok(Math.abs(last.x - sim.player.x) <= 40)
  assert.equal(last.dir, sim.player.x > last.x ? 1 : -1)
  assert.equal(last.walking, undefined)
  for (let i = 0; i < 1200; i++) {
    sim.step({})
    const mara = find(sim, 'mara')
    assert.ok(Math.abs(mara.x - last.x) <= 0.41)
    if (mara.greeting) held++
    last = mara
  }
  assert.ok(held > 400 && held < 600, `stood ${held} ticks`)
  assert.ok(last.x > sim.player.x + 40)
  // Leaving sets them free at once.
  const other = start({ hour: 8 })
  walkTo(other, 300)
  while (!find(other, 'mara')?.greeting) other.step({})
  walkTo(other, 120)
  assert.ok(find(other, 'mara').walking)
})

test('a sleeper does not greet anyone', () => {
  const sim = start({ hour: 2, world: { ...town(), spawn: 'cottage-exit' } })
  walkTo(sim, 190)
  assert.equal(find(sim, 'mara').greeting, undefined)
})

test('a speaker stays put while the conversation is open and then walks on', () => {
  const world = town()
  world.entities.find(({ id }) => id === 'mara').data = {
    hermatic: { story: [{ type: 'talk', id: 'chat' }] },
  }
  const sim = start({ world, hour: 8 })
  walkTo(sim, 260)
  while (sim.action()?.id !== 'mara') sim.step({})
  const { x } = find(sim, 'mara')
  sim.step({ use: true })
  assert.equal(sim.speaker, 'mara')
  for (let i = 0; i < 2000; i++) {
    sim.step({})
    assert.equal(find(sim, 'mara').x, x)
  }
  const resumed = start({ world, hour: 8 })
  resumed.load(sim.save())
  let last = find(sim, 'mara')
  for (let i = 0; i < 600; i++) {
    const input = i ? {} : { leave: true }
    sim.step(input)
    resumed.step(input)
    const mara = find(sim, 'mara')
    assert.ok(Math.abs(mara.x - last.x) <= 0.41)
    assert.deepEqual(find(resumed, 'mara'), mara)
    last = mara
  }
  assert.equal(sim.speaker, null)
  assert.ok(last.x > x + 100)
  // Catching up at the loft leaves nothing to remember.
  sim.step({ waitHours: 3 })
  run(sim, 2)
  assert.equal(sim.save().actors, undefined)
  assert.equal(find(sim, 'mara').surface, 'loft')
})

test('a story that changes the day sends people on from where they are', () => {
  const world = town()
  world.entities.push({
    id: 'bell',
    surface: 'west',
    x: 100,
    kind: 'sign',
    data: { hermatic: { story: [{ type: 'action', id: 'open-fair' }] } },
  })
  const sim = start({ world, hour: 9.6 })
  walkTo(sim, 100)
  const before = find(sim, 'mara')
  assert.ok(before.x > 700)
  sim.step({ use: true })
  assert.ok(sim.flags.has('fair'))
  let last = before
  for (let i = 0; i < hour; i++) {
    const mara = find(sim, 'mara')
    assert.ok(Math.abs(mara.x - last.x) <= 0.41, `jumped at tick ${i}`)
    assert.equal(mara.region, 'street')
    last = mara
    sim.step({})
  }
  assert.deepEqual([last.x, last.activity], [500, 'serve'])
  // She came from the right, so she faces left and is remembered until the next walk.
  assert.equal(last.dir, -1)
  sim.step({ waitHours: 12 })
  run(sim, 2)
  assert.equal(sim.save().actors, undefined)
})

/** Tom, stopped by the player after setting off early for his lamps, with a reply that changes his day. */
function held(entry) {
  const world = town()
  const story = townsfolk()
  world.entities.find(({ id }) => id === 'tom').data = {
    hermatic: { story: [{ type: 'talk', id: 'plan' }] },
  }
  const stay = { id: 'stay', label: 'Take the night off.', set: ['fair'] }
  const nodes = [{ id: 'off', speaker: 'tom', text: 'Off to the lamps.', choices: [stay] }]
  story.dialogues.push({ id: 'plan', label: 'Talk', nodes })
  story.characters[1].schedule.unshift({ location: 'square', activity: 'sit', ...entry })
  const sim = start({ world, story, hour: 17 })
  walkTo(sim, 300)
  while (sim.action()?.id !== 'tom') sim.step({})
  assert.ok(sim.environment.hour < 18)
  sim.step({ use: true })
  run(sim, 30)
  assert.ok(sim.save().actors.strays.tom.toward)
  return { sim, world, story }
}

test('a reply can change the day of someone who had set off early', () => {
  for (const when of [{ flags: ['fair'] }, { flags: ['fair'], hours: [12, 22] }]) {
    const { sim } = held({ when })
    const { x } = find(sim, 'tom')
    sim.step({ choose: 'stay' })
    assert.ok(Math.abs(find(sim, 'tom').x - x) <= 0.41)
    walkTo(sim, 100)
    run(sim, 2 * hour)
    const { x: seat, activity } = find(sim, 'tom')
    // Mara has the middle of the square on days like this.
    assert.deepEqual([seat, activity], [520, 'sit'])
  }
})

test('a save made on the way to an appointment loads into a story without it', () => {
  const { sim, world, story } = held({ when: { flags: ['fair'] } })
  const save = JSON.parse(JSON.stringify(sim.save()))
  story.characters[1].schedule = [{ location: 'square', activity: 'sit' }]
  const resumed = start({ world, story })
  resumed.load(save)
  resumed.step({ leave: true })
  walkTo(resumed, 100)
  run(resumed, 2 * hour)
  assert.equal(find(resumed, 'tom').x, 520)
})

test('nobody walks along the bed of a pool, but anyone wades through the shallows', () => {
  const pond = (bed) => {
    const world = town()
    world.surfaces[0].points = [
      [0, 200],
      [350, 200],
      [390, bed],
      [460, bed],
      [500, 200],
      [600, 200],
    ]
    world.regions[0].bounds.bottom = 400
    const bounds = { left: 350, top: 200, right: 500, bottom: 320 }
    world.volumes = [{ id: 'pond', region: 'street', kind: 'water', bounds }]
    return start({ world, hour: 12 })
  }
  assert.equal(find(pond(204), 'mara').surface, 'loft')
  assert.equal(find(pond(300), 'mara').x, 300)
})

test('work holds for as long as the entry behind it, however many days that is', () => {
  const story = townsfolk()
  const lamps = ['lamp-a', 'lamp-b', 'lamp-c']
  story.characters[1].schedule = [
    { when: { flags: ['fair'] }, location: 'lamps', affects: { entities: lamps, set: { lit: true } } },
  ]
  const world = town()
  const bell = { hermatic: { story: [{ type: 'action', id: 'open-fair' }] } }
  world.entities.push({ id: 'bell', surface: 'west', x: 100, kind: 'sign', data: bell })
  const sim = start({ world, story, hour: 9.6 })
  walkTo(sim, 100)
  sim.step({ use: true })
  sim.step({ waitHours: 6 })
  for (let day = 0; day < 4; day++) {
    assert.deepEqual(
      lamps.map((id) => lit(sim, id)),
      [true, true, true],
      'day ' + day,
    )
    sim.step({ waitHours: 24 })
  }
  // The same goes for someone who has been there since the season changed.
  story.characters[1].schedule[0].when = { weather: 'fog' }
  const foggy = ({ day, hour }) => ({ weather: day > 0 || hour >= 6 ? 'fog' : 'clear' })
  const other = start({ story, climate: foggy, hour: 12 })
  for (let day = 0; day < 4; day++, other.step({ waitHours: 24 }))
    assert.equal(lit(other, 'lamp-a'), true, 'day ' + day)
})

test('setting the clock in a conversation keeps the work of the evening', () => {
  const world = town()
  world.entities.find(({ id }) => id === 'tom').data = {
    hermatic: { story: [{ type: 'talk', id: 'chat' }] },
  }
  const sim = start({ world, hour: 18.6 })
  walkTo(sim, 760)
  while (sim.action()?.id !== 'tom') sim.step({})
  sim.step({ use: true })
  assert.equal(lit(sim, 'lamp-b'), true)
  sim.setHour(21.5)
  assert.equal(lit(sim, 'lamp-b'), true)
})

test('nobody on a deck greets a jump on the street below', () => {
  const world = town()
  const points = [
    [420, 130],
    [560, 130],
  ]
  world.surfaces.push({ id: 'deck', region: 'street', style: 'deck', points })
  world.entities.find(({ id }) => id === 'tom').surface = 'deck'
  world.entities.find(({ id }) => id === 'tom').x = 480
  const story = townsfolk()
  Object.assign(story.characters[1], { home: undefined, schedule: [] })
  delete story.characters[1].home
  const sim = start({ world, story, hour: 12 })
  walkTo(sim, 480)
  let airborne = 0
  for (let i = 0; i < 240; i++) {
    sim.step({ jump: i % 80 === 0, held: true })
    if (!sim.player.ground) airborne++
    assert.equal(find(sim, 'tom').greeting, undefined)
  }
  assert.ok(airborne > 60)
})

test('a line of speech is never cut off by someone who walks into view', () => {
  const story = townsfolk()
  story.characters[1].barks = [{ text: 'Lamps, lamps, lamps.' }]
  story.characters[1].schedule = [{ location: 'square' }]
  story.characters[0].barks = [{ text: 'Mind the step.' }]
  const view = { left: 360, right: 840, top: 0, bottom: 270 }
  let heard = 0
  for (let seed = 1; seed <= 24; seed++) {
    const sim = start({ world: { ...town(), seed }, story, hour: 8 })
    let last = null
    for (let i = 0; i < 2 * hour; i++) {
      const said = sim.bark(view, 'street')
      if (said && last) assert.deepEqual(said, last, `seed ${seed}, tick ${i}`)
      if (said && !last) heard++
      last = said
      sim.step({})
    }
  }
  assert.ok(heard > 40)
})

test('two people at one spot stand side by side and face each other', () => {
  const story = townsfolk()
  for (const person of story.characters) person.schedule = [{ location: 'square' }]
  const sim = start({ story, hour: 12 })
  const [mara, tom] = [find(sim, 'mara'), find(sim, 'tom')]
  assert.equal(mara.x, 500)
  assert.equal(tom.x, 520)
  assert.deepEqual([mara.dir, tom.dir], [1, -1])
  // Someone who never comes at the same time takes the middle too.
  story.characters[0].schedule = [{ location: 'square', when: { hours: [8, 12] } }]
  story.characters[1].schedule = [{ location: 'square', when: { hours: [12, 16] } }]
  assert.equal(find(start({ story, hour: 15.9 }), 'tom').x, 500)
})

test('a wall closes a path to people on foot', () => {
  const world = town()
  world.volumes = [
    {
      id: 'wall',
      region: 'street',
      kind: 'solid',
      bounds: { left: 640, top: 100, right: 660, bottom: 200 },
    },
  ]
  const sim = start({ world, hour: 12 })
  // With no way to the inn Mara stays by her own entity.
  assert.deepEqual([find(sim, 'mara').surface, find(sim, 'mara').x], ['west', 300])
})

test('people hurry in the rain', () => {
  const far = (weather) => {
    const sim = start({ hour: 8, climate: () => ({ weather }) })
    run(sim, 600)
    const { surface, x } = find(sim, 'mara')
    assert.equal(surface, 'west')
    return x
  }
  // Both walked the room and the door first, 176 pixels in all.
  assert.ok(Math.abs(far('clear') - 264) < 1)
  assert.ok(Math.abs(far('rain') - 384) < 1)
})

test('without a home a person returns to their own entity, and roam is ignored', () => {
  const world = town()
  world.entities.find(({ id }) => id === 'mara').data = { roam: 100 }
  const story = townsfolk()
  delete story.characters[0].home
  const sim = start({ world, story, hour: 2 })
  assert.equal(find(sim, 'mara').x, 300)
  run(sim, 500)
  assert.equal(find(sim, 'mara').x, 300)
})

test('at most one person speaks in passing, and only beside the right company', () => {
  const story = townsfolk()
  for (const person of story.characters) person.schedule = [{ location: 'square' }]
  const sim = start({ story, hour: 10 })
  const view = { left: 0, right: 1200, top: 0, bottom: 270 }
  const heard = new Set()
  let quiet = 0
  for (let i = 0; i < 1440; i++) {
    const said = sim.bark(view, 'street')
    if (said) heard.add(said.id + ': ' + said.text)
    else quiet++
    sim.step({})
  }
  assert.deepEqual([...heard], ['mara: Mind the step.'])
  assert.equal(quiet, 720)
  assert.equal(sim.bark({ ...view, right: 100 }, 'street'), null)
  sim.setHour(21)
  const texts = new Set()
  for (let i = 0; i < 1440; i++) {
    texts.add(sim.bark(view, 'street')?.text)
    sim.step({})
  }
  assert.ok(texts.has('Evening, Tom.'))
  assert.equal(start({ hour: 10 }).speaker, null)
})

test('an unknown actor or spot stops the game with its name', () => {
  const story = townsfolk()
  story.characters[0].actor = 'nobody'
  assert.throws(() => start({ story }), /"mara" is bound to the unknown entity "nobody"/)
  const other = townsfolk()
  other.locations[1].spot = { entity: 'cellar' }
  assert.throws(() => start({ story: other }), /"loft" has a spot that is not on the map/)
})

test('a person who stays in one place costs no more after years than on the first day', () => {
  const lights = { entities: ['lamp-a'], set: { lit: true } }
  const schedules = [
    [{ when: {}, location: 'lamps' }],
    [{ when: {}, location: 'lamps', affects: lights }],
    [{ when: { weather: 'gale' }, location: 'square' }, { location: 'lamps' }],
  ]
  for (const schedule of schedules) {
    const story = townsfolk()
    story.characters[1].schedule = schedule
    let forecasts = 0
    const climate = () => {
      forecasts++
      return clear()
    }
    const sim = start({ story, climate, hour: 12 })
    const later = sim.save()
    later.clock = Math.round((3000 + 23.99 / 24) * 24 * hour)
    forecasts = 0
    sim.load(later)
    find(sim, story.characters[1].actor)
    run(sim, 600)
    assert.equal(find(sim, story.characters[1].actor).x, 760)
    assert.equal(sim.environment.day, 3001)
    // Reading back through all those days takes about a hundred for each of them.
    assert.ok(forecasts < 24 * 100, forecasts + ' forecasts')
  }
})
