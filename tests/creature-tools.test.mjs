import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { test } from 'node:test'
import { projectOptions } from '../lib/authoring/index.js'
import { createSimulation } from '../lib/simulation/index.js'
import { runScenario } from '../tools/cli/scenario.mjs'
import { stripOf } from '../tools/cli/capture.mjs'
import { analyze } from '../tools/cli/expedition.mjs'
import { journey } from '../tools/cli/expedition/journey.mjs'
import { forecast, skyOf } from '../tools/cli/forecast.mjs'
import { furnishWorld } from '../tools/cli/furnish.mjs'
import { inspect, nearby } from '../tools/cli/report.mjs'
import { startle } from '../tools/cli/startle.mjs'
import { whereabouts } from '../tools/cli/whereabouts.mjs'
import { wildlife } from '../tools/cli/wildlife.mjs'
import { passes, validateProject } from '../tools/cli/validate.mjs'
import { compileWorld } from '../tools/project.mjs'
import { hall } from './support/hall.mjs'
import { wilds } from './support/wilds.mjs'

const read = (path) => JSON.parse(readFileSync(new URL('../tools/' + path, import.meta.url)))
const starter = { world: read('starter/world.json'), story: read('starter/story.json') }
const template = (name) => {
  const { world, story, route } = read(`library/templates/${name}.json`)
  return { world: { id: name, ...world }, story, route }
}
const [shore, grove, summit] = ['shore', 'grove', 'summit'].map(template)
const games = { starter, shore, grove, summit }

const codes = ['habitat-without-cover', 'perch-out-of-reach', 'silent-region', 'crowded-habitat']
const hints = (world) =>
  analyze(compileWorld(world)).findings.items.filter(({ code }) => codes.includes(code))
const changed = ({ world }, edit) => {
  const next = structuredClone(world)
  edit(next, (id) => next.entities.find((entity) => entity.id === id))
  return next
}
// The one hint a change earns.
function hint(game, code, edit) {
  const found = hints(changed(game, edit))
  assert.deepEqual(
    found.map((f) => f.code),
    [code],
    JSON.stringify(found),
  )
  return found[0]
}
const animal = (world, id) => world.ecology.fauna.find((one) => one.id === id)

test('The starter and every template are strictly valid, earn no hint about wildlife and keep their route', () => {
  for (const [name, { world, story, route }] of Object.entries(games)) {
    const diagnostics = validateProject(world, { story })
    assert.ok(passes(diagnostics, { strict: true, hooked: true }), name + JSON.stringify(diagnostics))
    assert.deepEqual(hints(world), [], name)
    if (route) runScenario(compileWorld(world), route, projectOptions(world, { story }).simulation)
  }
})

test('Every outdoor region of the starter and the templates has life by day and by night all year', () => {
  for (const [name, { world }] of Object.entries(games)) {
    const animals = wildlife(compileWorld(world), {})
    assert.ok(animals.length >= 4, name)
    for (const { id } of world.regions.filter(({ kind }) => kind === 'outdoor'))
      for (const season of [0, 1, 2, 3]) {
        const here = animals
          .map(({ year }) => year[season])
          .filter(({ regions }) => regions.includes(id))
        const seenAt = (hour) =>
          here.some(({ seen }) =>
            seen.some(([a, b]) => (a < b ? hour >= a && hour < b : hour >= a || hour < b)),
          )
        for (const hour of [7, 12, 23]) assert.ok(seenAt(hour), `${name} ${id} ${season} at ${hour}`)
      }
    for (const { id, home, year } of animals)
      assert.ok(
        year.every(({ seen, up }) => seen.length && up.length),
        `${name}: ${id} of ${home} is never about`,
      )
  }
})

test('Inspecting and querying a place name its animals with their seasons and hours', () => {
  const map = compileWorld(grove.world)
  const whole = inspect(map).wildlife
  assert.deepEqual(
    whole.map(({ id }) => id).sort(),
    grove.world.ecology.fauna.map(({ id }) => id).sort(),
  )
  const hind = inspect(map, 'hind').animal
  assert.equal(hind.body, 'deer')
  assert.equal(hind.year.find(({ season }) => season === 'winter').habitat, 'fern-bank')
  assert.equal(hind.year.find(({ season }) => season === 'summer').habitat, 'oak-glade')
  const owl = inspect(map, 'hush').animal
  assert.deepEqual(
    owl.year[1].up.map(([from]) => from),
    [18],
  )
  // A habitat lists only the seasons an animal spends there.
  const fern = inspect(map, 'fern-bank').wildlife.find(({ id }) => id === 'hind')
  assert.deepEqual(
    fern.year.map(({ season }) => season),
    ['winter'],
  )
  assert.deepEqual(
    nearby(map, 'grove', { x: 500, y: map.entities.get('brookside').y, radius: 30 }).wildlife.map(
      ({ id }) => id,
    ),
    ['croak'],
  )
  assert.equal(nearby(map, 'grove', { x: 60, y: 200, radius: 5 }).wildlife, undefined)
  assert.throws(() => inspect(map, 'griffin'), /entity or animal griffin/)
  // A world without animals reads as it always has.
  const { ecology: _, ...empty } = grove.world
  assert.ok(!('wildlife' in inspect(compileWorld(empty))))
})

test('A cat is followed through its house and a hare is out of sight in its burrow', () => {
  const sim = createSimulation(compileWorld(shore.world))
  const regions = new Set()
  for (let hour = 0; hour < 24; hour++) {
    sim.setHour(hour + 0.6)
    const cat = whereabouts(sim, 'biscuit')
    if (cat) regions.add(cat.region)
  }
  assert.ok(regions.has('parlor'))
  sim.setHour(2)
  assert.equal(whereabouts(sim, 'thrift'), null)
  assert.equal(whereabouts(sim, 'grey-gull').region, 'spit')
  assert.equal(whereabouts(sim, 'nobody'), null)
})

test('Startling an animal plans a calm frame, a burst as it leaves and its return', () => {
  const sim = createSimulation(compileWorld(shore.world))
  for (let hour = 7; whereabouts(sim, 'thrift')?.activity !== 'walk'; hour += 0.25) sim.setHour(hour)
  const { save, stage, steps } = startle(sim, 'thrift', { frames: 8, every: 10 })
  assert.equal(steps.length, 8)
  assert.equal(steps[0].label, 'calm')
  assert.match(steps[1].label, /flees$/)
  assert.match(steps.at(-1).label, /back$/)

  // The plan plays out the same for whoever draws it.
  const scene = createSimulation(compileWorld(shore.world))
  scene.load(save)
  const seen = steps.map(({ moves }) => {
    for (const { input, ticks } of moves) for (let i = 0; i < ticks; i++) scene.step(input)
    return whereabouts(scene, 'thrift')
  })
  assert.equal(seen[0].x, stage.x)
  assert.equal(seen[1].activity, 'flee')
  assert.ok(Math.abs(seen[5].x - stage.x) > 40)
  assert.ok(seen.at(-1) && !['flee', 'alert'].includes(seen.at(-1).activity))
  assert.deepEqual(scene.save(), sim.save())

  // Asleep in its burrow, it is found as soon as it comes out.
  sim.setHour(2)
  assert.equal(whereabouts(sim, 'thrift'), null)
  const { clock } = sim.save()
  const later = startle(sim, 'thrift', { frames: 8, every: 10 })
  assert.ok(later.save.clock > clock)
  // Whoever runs below a bird is in the picture with it.
  let perched
  let y
  for (let i = 0; i < 48 && !perched?.stage.on; i++) {
    sim.step({ waitHours: 0.5 })
    ;({ y } = whereabouts(sim, 'grey-gull'))
    const before = sim.save()
    if (whereabouts(sim, 'grey-gull').on) perched = startle(sim, 'grey-gull', { frames: 5, every: 10 })
    sim.load(before)
  }
  assert.ok(perched.stage.on)
  assert.ok(perched.stage.y - y > 5, `${perched.stage.y} below ${y}`)
  assert.throws(() => startle(sim, 'nobody', { frames: 8, every: 10 }), /no fright in a whole day/)
  assert.deepEqual(stripOf({ startle: 'thrift' }), { frames: 12, every: 12, startle: 'thrift' })
  assert.throws(() => stripOf({ startle: 'thrift', frames: 3 }), /5–24/)
  assert.throws(() => stripOf({ startle: 'thrift', hours: [3] }), /one hour/)
})

test('Open ground is no home for a deer, and the advice given makes it one', () => {
  const open = (world) => {
    world.entities.push({ id: 'heath', surface: 'east', x: 905, kind: 'habitat', radius: 20 })
    world.ecology.habitats.push({ id: 'heath' })
    world.ecology.fauna.push({ id: 'stag', species: 'deer', home: 'heath' })
  }
  const { id, animals, message } = hint(summit, 'habitat-without-cover', open)
  assert.equal(id, 'heath')
  assert.deepEqual(animals, ['stag'])
  assert.match(message, /beside "[^"]+" at x \d+/)
  const x = Number(message.match(/tree or a rock near x (\d+)/)[1])
  const planted = changed(summit, (world) => {
    open(world)
    world.entities.push({ id: 'boulder', surface: 'east', x, kind: 'rock' })
  })
  assert.deepEqual(hints(planted), [])
})

test('A perch in another region or across the map is out of reach, and so is a bare field', () => {
  const indoors = hint(shore, 'perch-out-of-reach', (world) => {
    animal(world, 'pipit').perches = [
      world.entities.find((e) => e.surface === 'boards' && e.kind === 'chest').id,
    ]
  })
  assert.match(indoors.message, /stands in "parlor", and "pipit" lives in "spit"/)
  const far = hint(shore, 'perch-out-of-reach', (world) => {
    animal(world, 'pipit').perches = ['bollard', 'pine']
  })
  assert.match(far.message, /too far for "pipit"\. Name "/)
  const suggested = far.message.match(/Name "([^"]+)"/)[1]
  assert.deepEqual(hints(changed(shore, (world) => (animal(world, 'pipit').perches = [suggested]))), [])

  const bare = hint(starter, 'perch-out-of-reach', (world) => {
    delete animal(world, 'linnet').perches
    world.ecology.fauna = world.ecology.fauna.filter(({ id }) => id !== 'gull')
    world.entities = world.entities.filter(
      ({ kind }) =>
        !['tree', 'rock', 'house', 'tower', 'bench', 'boat', 'lantern', 'crystal', 'lamp'].includes(
          kind,
        ) || kind === 'crystal',
    )
    world.links = []
    delete animal(world, 'rabbit').burrow
    world.entities.push({ id: 'heather', surface: 'shore', x: 318, kind: 'flower' })
  })
  assert.match(bare.message, /"linnet" finds nothing to land on/)
})

test('Too many animals on too little ground stand inside each other', () => {
  const { id, animals, message } = hint(grove, 'crowded-habitat', (world, entity) => {
    entity('oak-glade').radius = 40
  })
  assert.equal(id, 'oak-glade')
  assert.deepEqual(animals, ['hare', 'hind'])
  const radius = Number(message.match(/radius to (\d+)/)[1])
  assert.deepEqual(hints(changed(grove, (_, entity) => (entity('oak-glade').radius = radius))), [])
})

test('An outdoor region where nothing ever lives is silent, unless it has old wildlife', () => {
  const silence = (world) => {
    delete world.ecology
    delete world.species
  }
  const { id, message } = hint(grove, 'silent-region', silence)
  assert.equal(id, 'grove')
  assert.match(message, /a songbird or an owl with its home beside "[^"]+" at x \d+/)
  const old = changed(grove, (world) => {
    silence(world)
    world.entities.push({ id: 'bunny', surface: 'bank', x: 700, kind: 'wildlife' })
  })
  assert.deepEqual(hints(old), [])
})

test('The forecast agrees with the weather the game goes on to have', () => {
  const map = compileWorld(shore.world)
  const { days, next } = forecast(map, {}, { days: 6, hours: [12] })
  assert.equal(days.length, 6)
  assert.equal(days[0].season, 'spring')
  assert.ok(days.some(({ spells }) => spells.length))
  const sim = createSimulation(map)
  const wet = (day, hour) =>
    days[day].spells.some(({ weather, from, to }) => weather === 'rain' && hour > from && hour < to)
  const { clock: _, ...save } = sim.save()
  let checked = 0
  for (let day = 0; day < 6; day++)
    for (let hour = 0.6; hour < 24; hour++) {
      sim.load({ ...save, clock: Math.round((day + hour / 24) * 240 * 120) })
      const near = days[day].spells.some(
        ({ from, to }) => Math.abs(hour - from) < 0.3 || Math.abs(hour - to) < 0.3,
      )
      if (near) continue
      checked++
      assert.equal(sim.environment.weather === 'rain', wet(day, hour), `day ${day} at ${hour}`)
    }
  assert.ok(checked > 100)
  assert.equal(skyOf(map, {})(next.rain.day, next.rain.hour + 0.5).weather, 'rain')
  assert.throws(() => forecast(map, {}, { days: 90 }), /days from 1 to 60/)
  assert.throws(() => forecast(map, {}, { hours: [24] }), /\[0, 24\)/)
})

test('Furnishing a room again keeps what its animals live around', () => {
  const home = { surface: 'floor', purpose: 'home', seed: 1, density: 'full' }
  const furnish = (world, more) => furnishWorld(world, 'hall', { ...home, ...more }).world
  const { world } = furnishWorld(hall(), 'hall', home)
  const [fire, seat] = ['hearth', 'cupboard'].map((kind) =>
    world.entities.find((entity) => entity.kind === kind && entity.surface === 'floor'),
  )
  const ecology = {
    habitats: [{ id: fire.id }],
    fauna: [{ id: 'tabby', species: 'cat', home: fire.id, perches: [seat.id] }],
  }
  const kept = (furnished) => furnished.entities.filter(({ id }) => [fire.id, seat.id].includes(id))
  const other = { seed: 2, purpose: 'bedroom' }
  assert.deepEqual(kept(furnish({ ...world, ecology }, other)), [fire, seat])
  assert.deepEqual(kept(furnish(world, { ...other, ecology })), [fire, seat])
})

test('An ecology from code with the wrong shape is reported field by field', () => {
  const { world, story } = grove
  const check = (ecology) =>
    validateProject(world, { story, ecology }).map(({ path, code }) => path + ' ' + code)
  const { fauna, habitats } = world.ecology
  for (const [ecology, path] of [
    [{ fauna: [{ ...fauna[0], perches: 'snag' }] }, 'ecology:$.fauna[0].perches'],
    [{ fauna: [null] }, 'ecology:$.fauna[0]'],
    [{ habitats: [{ ...habitats[0], flora: {} }] }, 'ecology:$.habitats[0].flora'],
  ]) {
    const found = check(ecology)
    assert.ok(found.length, path)
    assert.equal(new Set(found).size, found.length)
    for (const issue of found) assert.ok(issue.startsWith(path), issue)
  }
  // A game may keep notes of its own on an animal it describes in code.
  assert.deepEqual(check({ fauna: fauna.map((animal) => ({ ...animal, rarity: 3 })) }), [])
})

test('A journey reloads cleanly where animals wait to be fed', () => {
  for (let seed = 1; seed <= 6; seed++) {
    const world = wilds((world) => {
      world.seed = seed
      for (const x of [440, 700, 760, 900, 1500])
        world.entities.push({ id: 'coin' + x, surface: 'path', x, kind: 'pickup' })
    })
    const result = journey(compileWorld(world))
    assert.notEqual(result.stop, 'reload-changed', `seed ${seed}`)
  }
})

test('A flower bed hides a hare and not a deer', () => {
  const grown = (species) => {
    const world = changed(summit, (world) => {
      world.entities.push(
        { id: 'heath', surface: 'east', x: 905, kind: 'habitat', radius: 20 },
        { id: 'gorse', surface: 'east', x: 905, kind: 'flower' },
      )
      world.ecology.habitats.push({ id: 'heath' })
      world.ecology.fauna.push({ id: 'guest', species, home: 'heath' })
    })
    return hints(world).map(({ code }) => code)
  }
  assert.deepEqual(grown('hare'), [])
  assert.deepEqual(grown('deer'), ['habitat-without-cover'])
})

test('Furnishing one floor says nothing about the dark one above it', () => {
  const dark = (world) =>
    analyze(compileWorld(world))
      .findings.items.filter(({ code }) => code === 'room-without-light')
      .map(({ surface }) => surface)
  assert.deepEqual(dark(hall()), ['floor', 'loft'])
  const { report, world } = furnishWorld(hall(), 'hall', { surface: 'floor', purpose: 'home', seed: 1 })
  assert.deepEqual(report.findings, [])
  // The other floor is still dark. A look at the whole world says so.
  assert.deepEqual(dark(world), ['loft'])
})

test('The CLI forecasts, inspects an animal and turns down one that is not there', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'hermatic-creatures-'))
  t.after(() => rmSync(root, { recursive: true }))
  writeFileSync(join(root, 'world.json'), JSON.stringify(grove.world))
  writeFileSync(join(root, 'story.json'), JSON.stringify(grove.story))
  const run = (...args) => {
    const { status, stdout, stderr } = spawnSync(
      process.execPath,
      [resolve('tools/cli/main.mjs'), ...args],
      { cwd: root, encoding: 'utf8' },
    )
    return { status, ...JSON.parse(status ? stderr : stdout) }
  }
  const { days, next } = run('forecast', '--day', '2', '--days', '2', '--hours', '6,18')
  assert.deepEqual(
    days.map(({ day }) => day),
    [2, 3],
  )
  assert.deepEqual(
    days[0].at.map(({ hour }) => hour),
    [6, 18],
  )
  assert.ok(next.rain.day >= 2)
  assert.equal(run('inspect', 'croak').animal.body, 'frog')
  assert.match(
    run('capture', 'x.png', '--startle', 'griffin').error,
    /No animal "griffin". Name one of wren, croak/,
  )
  assert.match(run('capture', 'x.png', '--follow', 'griffin').error, /Unknown entity or animal griffin/)
})
