import test from 'node:test'
import assert from 'node:assert/strict'
import { action, advance, newGame, respawn, step } from '../games/world-404/game.js'
import { floorAt, nearest, regionAt, spawnX } from '../games/world-404/atlas.js'
import { east, hollow } from '../games/world-404/regions/lantern-hollow.js'
import { setTime, advanceWorld, forecastAt } from '../games/world-404/nature/simulation.js'
import { dayLength, sunsetHour, climate, phenomena } from '../games/world-404/nature/climate.js'
import { thresholds, revealed } from '../games/world-404/nature/secrets.js'
import { loadProgress, saveProgress } from '../games/world-404/progress.js'
import { weather } from '../games/world-404/nature/weather.js'
import { Batch, stride } from '../engine/rendering/batch.js'

test('The clock starts when play does, cycles in 30 minutes, and stops on victory', () => {
  const g = newGame()
  advance(g, {})
  assert.equal(g.world.ticks, 0)
  assert.equal(g.world.zones[1].hour, 17.5)
  assert.equal(dayLength, 1800)
  g.started = true
  for (let i = 0; i < 120; i++) advance(g, {})
  assert.equal(g.world.seconds, 1)
  g.world.ticks = dayLength / step - 1
  advance(g, {})
  assert.equal(g.world.zones[1].hour, sunsetHour)
  assert.equal(g.world.zones[1].day, 1)
  g.phase = 'won'
  advance(g, {})
  assert.equal(g.world.ticks, 216000)
  respawn(g)
  assert.equal(g.world.ticks, 216000)
})

test('Fronts cross zones, accumulate snow and wet ground and reveal every phenomenon naturally', () => {
  const observed = new Set()
  for (let seconds = 0; seconds < dayLength * 3; seconds += 4) {
    for (let i = 0; i < 6; i++) {
      const c = climate(seconds, i)
      if (c.event) observed.add(c.event)
      assert.ok(c.night >= 0 && c.night <= 1 && Number.isFinite(c.wind))
    }
  }
  assert.deepEqual(observed, new Set(phenomena))
  assert.ok(climate(61, 1).rain)
  assert.equal(climate(61, 1).rain, climate(85, 2).rain)
  assert.ok(climate(110, 1).wet > 0 && !climate(110, 1).rain)
  assert.ok(climate(133, 4).snow)
  assert.ok(climate(156, 4).cover > climate(133, 4).cover)
  assert.equal(climate(61, 1, { weather: 'fog' }).weather, 'fog')
  assert.equal(climate(61, 1, { weather: 'fog' }, { weather: 'storm' }).weather, 'storm')
})

test('Rain and snow stay above ground and out of interiors, including on ultrawide displays', () => {
  const g = newGame()
  const b = new Batch()
  const scene = { g, W: 1560, H: 320, ox: -2100, oy: 0, t: 3 }
  for (const type of ['rain', 'snow', 'storm', 'wind', 'fog']) {
    setTime(g.world, { hour: 10, weather: type })
    b.reset(scene.W, scene.H)
    weather(b, scene)
    assert.ok(b.count > 20 && b.count < 3000)
    assert.ok(b.data.subarray(0, b.count * stride).every(Number.isFinite))
    b.reset(scene.W, scene.H)
    weather(b, { ...scene, room: 'cabin' })
    assert.equal(b.count, 0)
    weather(b, { ...scene, oy: 670, underground: true })
    assert.equal(b.count, 0)
  }
})

test('Animals react locally, return to their habitat and keep distant routines', () => {
  const g = newGame()
  const deer = g.world.animals[0].find((a) => a.kind === 'stag')
  const owl = g.world.animals[0].find((a) => a.kind === 'owl')
  const frog = g.world.animals[1].find((a) => a.kind === 'frog')
  Object.assign(g.hero, { x: deer.home - 20, y: deer.y })
  const run = (n) => {
    for (let i = 0; i < n; i++) advanceWorld(g)
  }
  run(4)
  assert.equal(deer.mode, 'watch')
  run(88)
  assert.equal(deer.mode, 'flee')
  assert.ok(deer.x > deer.home)
  assert.equal(owl.mode, 'sleep')
  g.hero.x = 9300
  setTime(g.world, { hour: 22, weather: 'rain' })
  run(2400)
  assert.ok(Math.abs(deer.home - deer.x) < 70)
  assert.notEqual(owl.mode, 'sleep')
  assert.notEqual(frog.mode, 'sleep')
  assert.ok(owl.age > 0)
})

function walk(g, x) {
  const keys = x > g.hero.x ? { right: true } : { left: true }
  for (let i = 0; i < 600 && Math.abs(g.hero.x - x) > 4; i++) advance(g, keys)
  for (let i = 0; i < 10; i++) advance(g, {})
  assert.ok(Math.abs(g.hero.x - x) < 5, 'Target ' + x + ', actual ' + g.hero.x)
}
function use(g, label) {
  assert.equal(action(g), label)
  const event = advance(g, { use: true })
  if (event === 'climb') for (let i = 0; i < 130; i++) advance(g, {})
  return event
}

for (const gate of thresholds)
  test('Environmental discovery · ' + gate.place.name, () => {
    const g = newGame(),
      { place, outside, altitude } = gate
    const options = {
      tide: { hour: 22 },
      spring: { weather: 'rain' },
      glade: { hour: 21 },
      dial: { hour: 18 },
      prism: { hour: 0 },
      den: { weather: 'snow' },
      orbit: { hour: 23.5 },
    }
    Object.assign(g.hero, {
      x: outside,
      y: altitude,
      lastFloor: altitude,
      ground: place.trail ? east : nearest(outside),
    })
    g.region = regionAt(outside)
    g.trail = place.trail
    const clear = { hour: 13, weather: 'clear' }
    setTime(g.world, clear)
    assert.ok(!revealed(g, place))
    assert.equal(action(g), null)
    setTime(g.world, { ...clear, ...options[place.kind] })
    assert.equal(use(g, 'Enter'), place.id)
    setTime(g.world, clear)
    const link = place.links[0],
      device = place.devices[0]
    walk(g, link.x + link.run)
    use(g, 'Climb')
    assert.equal(g.room.floor, link.top)
    walk(g, device.x)
    assert.equal(use(g, 'Awaken'), 'unlock')
    walk(g, link.x)
    use(g, 'Down')
    walk(g, gate.x)
    assert.equal(use(g, 'Leave'), 'leave')
    assert.equal(g.hero.x, outside)
    assert.equal(g.hero.y, place.trail === hollow ? east.surface(outside) : floorAt(outside))
    assert.equal(g.trail, place.trail)
    assert.equal(action(g), 'Enter')
    assert.equal(g.coins.size, 0)
    assert.equal(g.fires.size, 1)
    let data
    const store = {
      getItem: () => data,
      setItem: (_, s) => {
        data = s
      },
    }
    assert.ok(!loadProgress(store).discoveries.has(place.id))
    saveProgress(g, store)
    const loaded = loadProgress(store)
    assert.equal(loaded.hero.x, spawnX)
    assert.equal(loaded.world.seconds, 0)
    assert.ok(loaded.discoveries.has(device.unlock))
    setTime(loaded.world, clear)
    assert.ok(revealed(loaded, place))
  })

test('The leading edge moves within a district while sky time stays synchronized', () => {
  const { world } = newGame()
  world.seconds = 36
  const west = forecastAt(world, -345),
    east = forecastAt(world, 1600)
  assert.equal(west.hour, east.hour)
  assert.ok(west.rain > 0.8)
  assert.equal(east.rain, 0)
  world.seconds += 24
  assert.ok(forecastAt(world, 1600).rain > 0.8)
})
