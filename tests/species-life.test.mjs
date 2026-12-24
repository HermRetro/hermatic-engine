import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createSimulation, HZ } from '../lib/simulation/index.js'
import { limits } from '../lib/simulation/disturbances.js'
import { palettes } from '../lib/art/palette.js'
import { Setting } from '../lib/art/setting.js'
import { percher } from '../lib/ecology/perches.js'
import { compileWorld, heightAt } from '../lib/world/index.js'
import { projectOptions } from '../lib/authoring/index.js'
import { ecology, glade } from './support/wildlife.mjs'
import { wilds } from './support/wilds.mjs'

const everywhere = { left: 0, top: -200, right: 1600, bottom: 300 }

function play(change, hour = 9) {
  const map = compileWorld(wilds(change))
  const sim = createSimulation(map)
  sim.setHour(hour)
  const animal = (id, region) => sim.ecology.sample(everywhere, region).fauna.find((a) => a.id === id)
  const wait = (ticks, input = {}) => {
    for (let i = 0; i < ticks; i++) sim.step(input)
  }
  const reach = (x) => {
    while (Math.abs(sim.player.x - x) > 3) sim.step(sim.player.x < x ? { right: true } : { left: true })
    sim.step({})
  }
  /** Step until something holds, for at most so many seconds. */
  const until = (holds, seconds, input = {}) => {
    for (let i = 0; i < seconds * HZ; i++) {
      if (holds()) return true
      sim.step(input)
    }
    return false
  }
  return { map, sim, animal, wait, reach, until }
}
const only =
  (...ids) =>
  (world) => {
    world.ecology.fauna = world.ecology.fauna.filter(({ id }) => ids.includes(id))
  }

test('the same seed and hour give the same animals, however they are reached', () => {
  const [one, two] = [play(), play()]
  for (const hour of [22, 3, 14, 7.5]) one.sim.setHour(hour)
  two.sim.setHour(7.5)
  assert.deepEqual(one.sim.ecology.sample(everywhere), two.sim.ecology.sample(everywhere))
  const other = play((world) => (world.seed = 20)).sim
  const places = (sim) => {
    const found = []
    for (let hour = 6; hour < 18; hour += 2) {
      sim.setHour(hour)
      found.push(sim.ecology.sample(everywhere).fauna.map(({ id, x }) => [id, x]))
    }
    return found
  }
  assert.deepEqual(places(one.sim), places(two.sim))
  assert.notDeepEqual(places(one.sim), places(other))
})

test('a gull ends every flight on a perch, the water or the ground', () => {
  const { map, sim, animal } = play(only('gil', 'gull-2'))
  const { tops } = percher(map)
  const pool = map.volumes.get('pool').bounds
  const flying = new Set()
  const landed = { perch: 0, water: 0, ground: 0 }
  for (let day = 0; day < 4; day++) {
    for (let minute = 0; minute < 24 * 60; minute += 3) {
      sim.setHour(minute / 60)
      for (const id of ['gil', 'gull-2']) {
        const gull = animal(id)
        if (gull.activity === 'fly') {
          flying.add(id)
          assert.ok(gull.y <= heightAt(map.surfaces.get('path'), gull.x) + 0.5, 'through a hill')
          continue
        }
        const { x, y, on } = gull
        const kind = on
          ? 'perch'
          : x > pool.left && x < pool.right && y === pool.top
            ? 'water'
            : 'ground'
        if (on)
          assert.ok(
            tops(map.entities.get(on)).some((top) => top.x === x && top.y === y),
            on,
          )
        if (kind === 'ground') assert.equal(y, heightAt(map.surfaces.get('path'), x))
        if (flying.delete(id)) landed[kind]++
      }
    }
    sim.setHour(23)
    sim.step({ waitHours: 1 })
  }
  for (const [kind, times] of Object.entries(landed)) assert.ok(times > 0, kind)
})

test('a shy hare runs from a runner, hides in its burrow and comes back', () => {
  const { map, sim, animal, reach, until } = play(only('pip'))
  const before = animal('pip')
  assert.ok(until(() => animal('pip')?.activity === 'flee', 10, { right: true }))
  const [flush] = sim.disturbances.filter(({ kind }) => kind === 'flush')
  assert.equal(flush.id, 'pip')
  assert.ok(Math.abs(flush.x - before.x) < 60)
  let last = animal('pip')
  const warren = map.entities.get('warren')
  while (animal('pip')) {
    const now = animal('pip')
    assert.ok(Math.hypot(now.x - last.x, now.y - last.y) < 3, 'it runs all the way')
    last = now
    sim.step({})
  }
  assert.ok(Math.abs(last.x - warren.x) < 3, 'gone into the burrow')
  reach(420)
  assert.ok(
    until(() => animal('pip'), 60),
    'back again',
  )
  assert.ok(
    until(() => animal('pip')?.activity === 'forage', 60),
    'and about its day',
  )
})

test('a cornered animal takes fright once and then stands there', () => {
  const map = compileWorld(glade())
  const sim = createSimulation(map, { ...projectOptions(map.world, { ecology }).simulation })
  sim.setHour(9)
  const flushes = new Set()
  for (let i = 0; i < 260; i++) {
    sim.step({ right: true })
    for (const { kind, id, tick } of sim.disturbances)
      if (kind === 'flush' && id === 'the-hare') flushes.add(tick)
  }
  assert.ok(flushes.size > 0 && flushes.size <= 2, `${flushes.size} times`)
})

test('a bird put to flight comes down out of reach, and returns', () => {
  const { sim, animal, until } = play(only('finch'))
  const home = animal('finch')
  assert.ok(until(() => animal('finch').activity === 'fly', 10, { right: true }))
  assert.ok(until(() => animal('finch').activity !== 'fly', 10))
  const landed = animal('finch')
  assert.ok(Math.abs(landed.x - sim.player.x) > 60)
  assert.ok(until(() => Math.abs(animal('finch').x - landed.x) > 20, 60))
  assert.equal(landed.habitat, home.habitat)
})

test('both feet of the widest bird are on the leaves, out to the ends of a crown', () => {
  const looks = ['oak', 'orchard', 'pine', 'poplar']
  const map = compileWorld(
    wilds(({ entities }) => {
      for (const [i, variant] of looks.entries())
        for (let j = 0; j < 4; j++)
          entities.push({
            id: variant + j,
            kind: 'tree',
            surface: 'path',
            x: 60 + 110 * i + 23 * j,
            data: { hermatic: { states: [{ when: {}, set: { variant } }] } },
          })
    }),
  )
  const setting = new Setting(map, palettes.coast, map.world.seed, () => undefined)
  const { tops } = percher(map)
  let shoulders = 0
  for (const tree of map.entities.values()) {
    if (tree.kind !== 'tree' || tree.id === 'oak') continue
    const shape = setting.shape(tree)
    const [crest, ...rest] = tops(tree)
    for (const { x, y } of rest.filter((perch) => perch.y !== crest.y)) {
      shoulders++
      const { level } = setting.place(tree)
      for (let foot = -5; foot <= 5; foot++) {
        const under = [0, 1, 2].some((down) => shape.at(x - Math.round(tree.x) + foot, level - y - down))
        assert.ok(under, `${tree.id}: nothing under column ${foot} of a bird at ${x}`)
      }
    }
  }
  assert.ok(shoulders > 10)
})

test('a songbird leaves a treetop when someone runs by below, and an owl stays', () => {
  const visit = (id, hour) => {
    const { map, sim, reach } = play((world) => {
      only(id)(world)
      world.entities.push({ id: 'tall', kind: 'tree', surface: 'path', x: 340 })
      world.ecology.fauna[0].perches = ['tall']
    }, hour)
    const on = () => sim.ecology.sample(everywhere).fauna[0]?.on
    while (on() !== 'tall') sim.setHour((hour += 0.25))
    assert.ok(map.entities.get('tall').y - sim.ecology.sample(everywhere).fauna[0].y > 60)
    reach(340)
    return on()
  }
  assert.equal(visit('finch', 9), undefined)
  assert.equal(visit('hoot', 21), 'tall')
})

test('songbirds in one tree take off together and the whole flock comes back', () => {
  const { sim, reach, until } = play((world) => {
    world.entities.push({ id: 'tall', kind: 'tree', surface: 'path', x: 440 })
    world.entities.find(({ id }) => id === 'green').radius = 160
    world.ecology.habitats[0].flora.push({ id: 'rose', species: 'briar', x: 505 })
    world.ecology.precipitation.spring = 1
    world.ecology.fauna = ['one', 'two', 'three'].map((id) => ({
      id,
      species: 'songbird',
      home: 'green',
      perches: ['tall'],
    }))
  })
  const birds = () => sim.ecology.sample(everywhere).fauna
  const together = () => birds().every(({ on, activity }) => on === 'tall' && activity === 'perch')
  for (let hour = 6; hour < 18 && !together(); hour++) sim.setHour(hour)
  assert.equal(new Set(birds().map(({ x }) => x)).size, 3, 'each has a place of its own')
  assert.ok(until(() => birds().some(({ activity }) => activity === 'fly'), 10, { right: true }))
  assert.ok(until(() => birds().every(({ activity }) => activity === 'fly'), 0.2))
  reach(200)
  assert.ok(until(() => birds().every(({ on }) => on === 'tall'), 60))
})

test('a friend does not run from the player', () => {
  const { sim, animal } = play(only('pip'))
  sim.load({ ...sim.save(), ecology: { ...sim.save().ecology, changes: [['pip', 0]] } })
  for (let i = 0; i < 5 * HZ; i++) {
    sim.step({ right: true })
    assert.notEqual(animal('pip')?.activity, 'flee')
  }
  assert.ok(sim.disturbances.every(({ kind }) => kind !== 'flush'))
})

test('a curious fox comes to whoever stands still, and no closer than arm’s length', () => {
  const { sim, animal, until, wait } = play((world) => {
    only('ash')(world)
    world.entities.find(({ id }) => id === 'start').x = 340
  })
  const away = Math.abs(animal('ash').x - sim.player.x)
  assert.ok(until(() => animal('ash').activity === 'approach', 60))
  assert.ok(until(() => animal('ash').activity === 'sit', 20))
  const near = Math.abs(animal('ash').x - sim.player.x)
  assert.ok(near < away && near >= 15, `${away} to ${near}`)
  assert.equal(animal('ash').dir, sim.player.x < animal('ash').x ? -1 : 1)
  wait(HZ)
  assert.equal(Math.abs(animal('ash').x - sim.player.x), near)
})

test('an animal on foot never passes a wall or a person', () => {
  const { sim, animal } = play((world) => {
    only('ash', 'pip')(world)
    world.volumes.push({
      id: 'wall',
      region: 'shore',
      kind: 'solid',
      bounds: { left: 460, top: 140, right: 476, bottom: 210 },
    })
    // Someone who keeps to one spot, between the fox and its plants.
    world.entities.push(
      { id: 'mira', kind: 'npc', surface: 'path', x: 400 },
      { id: 'cub', kind: 'wildlife', surface: 'path', x: 500, data: { roam: 90, species: 'fox' } },
    )
  })
  let side = 0
  for (let i = 0; i < 90 * HZ; i++) {
    // The player walks up and down on the far side of Mira.
    sim.step(i % 2400 < 200 ? { right: true } : i % 2400 > 1300 && i % 2400 < 1500 ? { left: true } : {})
    const { x } = animal('ash')
    assert.ok(x < 460, 'through the wall')
    const cub = sim.actors(everywhere).find(({ id }) => id === 'cub')
    assert.ok(cub.x > 476, 'the cub went through the wall')
    if (i % 6) continue
    const now = Math.sign(x - 400)
    assert.ok(!side || !now || now === side, `past Mira at ${sim.tick}`)
    side = now || side
  }
})

test('nobody in view jumps from one place to another', () => {
  const { sim } = play()
  const input = (i) => [{ right: true }, {}, { left: true }, {}, {}][Math.floor(i / 300) % 5]
  let last = new Map()
  for (let i = 0; i < 60 * HZ; i++) {
    sim.step(input(i))
    const { x } = sim.player
    const { fauna } = sim.ecology.sample({ ...everywhere, left: x - 240, right: x + 240 })
    for (const { id, x, y } of fauna) {
      const from = last.get(id)
      if (from) assert.ok(Math.hypot(x - from.x, y - from.y) < 4, `${id} at ${sim.tick}`)
    }
    last = new Map(fauna.map((animal) => [animal.id, animal]))
  }
})

test('a bird whose perch changes flies off it, and a reload has it in the same place', () => {
  for (const set of [{ hidden: true }, { variant: 'stump' }]) {
    const { map, sim, animal, until } = play((world) => {
      only('finch')(world)
      const oak = world.entities.find(({ id }) => id === 'oak')
      oak.data = { hermatic: { states: [{ when: { flags: ['felled'] }, set }] } }
      world.entities.find(({ id }) => id === 'start').x = 560
      world.entities.push({ id: 'axe', surface: 'path', x: 560, kind: 'sign', grants: ['felled'] })
      world.ecology.fauna[0].perches = ['oak']
    })
    for (let hour = 7; animal('finch').on !== 'oak'; hour += 0.05) sim.setHour(hour)
    let last = animal('finch')
    sim.step({ use: true })
    assert.ok(sim.flags.has('felled'))
    let flew = false
    assert.ok(
      until(() => {
        const { x, y, on, activity } = animal('finch')
        assert.ok(Math.hypot(x - last.x, y - last.y) < 4, `jumps ${JSON.stringify(set)}`)
        last = { x, y }
        flew ||= activity === 'fly'
        return flew && activity !== 'fly' && on !== 'oak'
      }, 20),
      'stays on a tree that is gone',
    )
    const copy = createSimulation(map)
    copy.load(sim.save())
    const [finch] = copy.ecology.sample(everywhere).fauna
    assert.ok(Math.hypot(finch.x - last.x, finch.y - last.y) < 4)
  }
})

test('a hare that moves for the season while it is away from home walks there', () => {
  const { sim, animal, until } = play((world) => {
    only('pip')(world)
    world.species['night-hare'] = { body: 'hare', hours: [0, 23] }
    world.ecology.seasonDays = 1
    world.ecology.fauna[0] = {
      id: 'pip',
      species: 'night-hare',
      home: 'meadow',
      migration: { summer: 'green' },
    }
    world.entities.find(({ id }) => id === 'start').x = 900
  }, 22.4)
  assert.ok(until(() => animal('pip').activity === 'flee', 20, { left: true }))
  let last = animal('pip')
  let moved = false
  until(() => {
    const pip = animal('pip')
    const seen = (at) => at && Math.abs(at.x - sim.player.x) < 240
    if (seen(pip) && seen(last)) assert.ok(Math.hypot(pip.x - last.x, pip.y - last.y) < 4)
    moved ||= sim.environment.day === 1 && pip?.habitat === 'green'
    last = pip
    return false
  }, 30)
  assert.ok(moved)
})

test('a bird in the air is over the ground, and never in it', () => {
  const { map, sim } = play(only('finch', 'gil', 'gull-2', 'hoot'))
  const path = map.surfaces.get('path')
  let flying = 0
  for (let hour = 0; hour < 72; hour += 0.01) {
    sim.setHour(hour % 24)
    for (const { id, x, y, activity, flown } of sim.ecology.sample(everywhere).fauna) {
      assert.equal(flown !== undefined, activity === 'fly', `${id} is ${activity}`)
      if (activity !== 'fly') continue
      flying++
      assert.ok(flown >= 0 && flown <= 1)
      assert.ok(y <= heightAt(path, x) + 1, `${id} in the ground at hour ${hour}`)
    }
  }
  assert.ok(flying > 50)
})

test('the disturbance table never grows past its bound, fades and stays out of the save', () => {
  const { sim, reach, wait } = play((world) => {
    const { fauna } = world.ecology
    for (let i = 0; i < 30; i++) fauna.push({ id: 'hare-' + i, species: 'hare', home: 'meadow' })
    world.ecology.precipitation = { spring: 1 }
  })
  const quiet = Object.keys(sim.save())
  const most = { flush: 0, print: 0, ripple: 0 }
  for (let i = 0; i < 40 * HZ; i++) {
    sim.step(i % 2400 < 1400 ? { right: true } : { left: true })
    for (const kind of Object.keys(most)) {
      const count = sim.disturbances.filter((event) => event.kind === kind).length
      most[kind] = Math.max(most[kind], count)
      assert.ok(count <= limits[kind].most, kind)
    }
  }
  assert.ok(most.flush > 0 && most.print > 0 && most.ripple > 0, JSON.stringify(most))
  assert.deepEqual(Object.keys(sim.save()), quiet)
  assert.ok(!JSON.stringify(sim.save()).includes('flush'))
  reach(700)
  sim.load(sim.save())
  assert.equal(sim.disturbances.length, 0)
  wait(20 * HZ)
  assert.equal(sim.disturbances.length, 0)
})

test('another region starts undisturbed', () => {
  const { sim, reach } = play((world) => (world.ecology.precipitation = { spring: 1 }))
  reach(260)
  assert.ok(sim.disturbances.length > 0)
  sim.step({ use: true })
  assert.equal(sim.player.region, 'room')
  assert.equal(sim.disturbances.length, 0)
})

test('an animal that fled keeps out of sight before it returns, at the edge of a region too', () => {
  const { sim } = play(only('gil', 'gull-2', 'finch', 'croak'))
  // The camera stops at the edge of a region, so a view there reaches 480 px past the player.
  const input = (i) => [{ right: true }, {}, { left: true }, {}, {}][Math.floor(i / 420) % 5]
  let last = new Map()
  for (let i = 0; i < 240 * HZ; i++) {
    sim.step(input(i))
    const left = Math.max(0, Math.min(1600 - 480, sim.player.x - 240))
    const { fauna } = sim.ecology.sample({ ...everywhere, left, right: left + 480 })
    for (const { id, x, y } of fauna) {
      const from = last.get(id)
      if (from) assert.ok(Math.hypot(x - from.x, y - from.y) < 4, `${id} at ${sim.tick}`)
    }
    last = new Map(fauna.map((animal) => [animal.id, animal]))
  }
})

test('a bird comes down beside whoever works there and not on top of them', () => {
  const story = {
    id: 'wilds',
    characters: [
      { id: 'nell', actor: 'nell', schedule: [{ when: {}, location: 'bank', activity: 'fish' }] },
    ],
    locations: [{ id: 'bank', spot: { surface: 'path', x: 1000 } }],
  }
  const world = wilds((world) => {
    only('gil', 'gull-2')(world)
    world.entities.push({ id: 'nell', surface: 'path', x: 1000, kind: 'npc' })
  })
  const { simulation } = projectOptions(world, { story })
  const sim = createSimulation(compileWorld(world), simulation)
  let grounded = 0
  for (let hour = 0; hour < 24 * 8; hour += 0.25) {
    if (hour && hour % 24 === 0) sim.step({ waitHours: 0.25 })
    sim.setHour(hour % 24)
    const nell = sim.actors(everywhere, 'shore').find(({ id }) => id === 'nell')
    for (const { id, x, y, on } of sim.ecology.sample(everywhere, 'shore').fauna) {
      if (on || Math.abs(y - nell.y) > 6) continue
      grounded++
      assert.ok(Math.abs(x - nell.x) >= 16, `${id} stands in Nell at ${hour}`)
    }
  }
  assert.ok(grounded > 0)
})
