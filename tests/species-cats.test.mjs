import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createSimulation, HZ } from '../lib/simulation/index.js'
import { compileWorld } from '../lib/world/index.js'
import { natures } from '../lib/world/species.js'
import { wilds } from './support/wilds.mjs'

const everywhere = { left: 0, top: -200, right: 1600, bottom: 300 }

/** Look for the cat every quarter of an hour of some days. */
function days(count, change, see) {
  const sim = createSimulation(
    compileWorld(
      wilds((world) => {
        world.ecology.fauna = world.ecology.fauna.filter(({ id }) => id === 'tabby')
        change(world)
      }),
    ),
  )
  for (let day = 0; day < count; day++) {
    for (let hour = 0; hour < 24; hour += 0.25) {
      sim.setHour(hour)
      const places = ['shore', 'room'].flatMap((region) =>
        sim.ecology.sample(everywhere, region).fauna.map((cat) => ({ region, cat })),
      )
      assert.ok(places.length <= 1, 'one cat')
      if (places.length) see(places[0], sim.environment)
    }
    sim.setHour(23)
    sim.step({ waitHours: 1 })
  }
}

test('a cat sleeps by the fire or on something soft at night and is indoors when it rains', () => {
  const chance = { spring: 0.15, summer: 0.15, autumn: 0.15, winter: 0.15 }
  let wet = 0
  let out = 0
  const beds = new Set()
  days(
    12,
    (world) => (world.ecology.precipitation = chance),
    ({ region, cat }, { weather, hour }) => {
      if (weather === 'rain') {
        wet++
        assert.equal(region, 'room', 'out in the rain')
      }
      if (region === 'shore') {
        out++
        assert.ok(Math.abs(cat.x - 260) <= 20, 'on the step')
      }
      if (hour < 5 && cat.activity === 'rest') beds.add(cat.on ?? 'floor at ' + cat.x)
    },
  )
  assert.ok(wet > 20 && out > 20, `${wet} wet, ${out} out`)
  assert.deepEqual(
    [...beds].sort(),
    ['cot', 'floor at 262', 'floor at 338', 'pane'],
    'or beside the fire',
  )
})

test('a cat lies on the mattress and on the sill, not on the floor below them', () => {
  const heights = new Map()
  days(
    6,
    () => {},
    ({ cat }) => cat.on && heights.set(cat.on, cat.y),
  )
  assert.deepEqual(Object.fromEntries([...heights].sort()), { cot: 189, pane: 168 })
})

test('a door that needs a key keeps a cat in, though not the people of the house', () => {
  let out = 0
  days(
    6,
    (world) => {
      world.ecology.precipitation = { spring: 0, summer: 0 }
      world.entities.find(({ id }) => id === 'way-out').requires = ['key']
      world.entities.find(({ id }) => id === 'cottage').requires = ['key']
      world.entities.find(({ id }) => id === 'start').grants = ['key']
    },
    ({ region }) => (out += region === 'shore'),
  )
  assert.equal(out, 0)
})

test('a cat waits for someone in its way and does not mind being passed on the bed', () => {
  const sim = createSimulation(
    compileWorld(
      wilds((world) => {
        world.ecology.fauna = world.ecology.fauna.filter(({ id }) => id === 'tabby')
        world.entities.find(({ id }) => id === 'start').surface = 'floor'
        world.entities.find(({ id }) => id === 'start').x = 220
      }),
    ),
  )
  sim.setHour(6)
  let side = 0
  let last
  for (let i = 0; i < 24 * 1200; i++) {
    sim.step({})
    const cat = sim.ecology.sample(everywhere, 'room').fauna[0]
    if (!cat || cat.y < 190) {
      side = 0
      last = cat
      continue
    }
    if (last) assert.ok(Math.hypot(cat.x - last.x, cat.y - last.y) < 4, `a leap at ${sim.tick}`)
    const now = Math.sign(cat.x - 220)
    assert.ok(!side || now === side, `through the player at ${i / HZ} s`)
    side = now
    last = cat
  }
})

test('a cat leaps past the furniture under a sill, not through it, and is small beside a person', () => {
  assert.ok(natures.cat.size < 0.9)
  const sim = createSimulation(
    compileWorld(
      wilds((world) => {
        world.ecology.fauna = world.ecology.fauna.filter(({ id }) => id === 'tabby')
        world.entities.push({ id: 'basin', surface: 'floor', x: 120, kind: 'sink' })
      }),
    ),
  )
  let leaps = 0
  for (let day = 0; day < 8; day++) {
    sim.setHour(6)
    for (let i = 0; i < 17 * 1200; i++) {
      sim.step({})
      const [cat] = sim.ecology.sample(everywhere, 'room').fauna
      // Anywhere between the sill and the floor, but for the bed further on.
      if (!cat || cat.on || cat.y > 192 || cat.y < 178 || Math.abs(cat.x - 120) > 45) continue
      leaps++
      assert.ok(Math.abs(cat.x - 120) > 14, `through the basin at x ${cat.x}, y ${cat.y}`)
    }
    sim.setHour(23)
    sim.step({ waitHours: 1 })
  }
  assert.ok(leaps > 0, 'it was on the sill')
})
