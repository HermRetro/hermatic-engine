import assert from 'node:assert/strict'
import test from 'node:test'
import { hero } from '../lib/art/actors.js'
import { climbsIn, treadsOf } from '../lib/art/flights.js'
import { bearingOf } from '../lib/art/people.js'
import { Pixels } from '../lib/art/pixels.js'
import { createSimulation } from '../lib/simulation/index.js'
import { compileWorld, heightAt } from '../lib/world/index.js'
import { compiled, house, until } from './support/house.mjs'
import { hill, homestead } from './support/interiors.mjs'
import { host } from './support/raster.mjs'
import { at, bright, cut, inside, stage } from './support/stage.mjs'

/** Everything a painter fills, as [color, x, y, width, height] around a point. */
function painted(paint, x, y) {
  const filled = []
  const p = new Pixels({}, x, y)
  p.rect = (color, left, top, wide = 1, high = 1) =>
    filled.push([color, Math.round(left - x), Math.round(top - y), Math.round(wide), Math.round(high)])
  paint(p)
  return filled
}
const heroOn = (sim, tick = 0) => {
  const { x, y } = sim.player
  return painted((p) => hero(p, sim, tick), Math.round(x), Math.round(y))
}
const soles = (sim) => {
  const { y } = sim.player
  return Math.round(y) + Math.max(...heroOn(sim).map(([, , top, , high]) => top + high))
}

test('Steps out of doors go down to the turf wherever it lies, and into a bank', (t) => {
  host(t)
  for (const rise of [-30, 0, 20]) {
    const world = hill(rise)
    const map = compileWorld(world)
    const turf = map.surfaces.get('turf')
    const [steps, bare] = [world, hill(rise, null)].map((w) => stage(w, { reducedMotion: true }).draw())
    for (const { x, y, half } of treadsOf(climbsIn(map, 'hill')[0]))
      for (let column = x - half + 1; column < x + half; column++) {
        const ground = Math.round(heightAt(turf, column))
        for (let row = y; row < ground; row++) {
          // The dark lines of the deck and of the grass look like the joints of the masonry.
          if (bright(at(bare, column, row)) < 50) continue
          assert.notDeepEqual(
            at(steps, column, row),
            at(bare, column, row),
            `The ground rising ${rise} shows a gap under the step at ${column}, ${row}`,
          )
        }
      }
  }
})

test('Stairs stand before a window and a picture on the wall behind them', (t) => {
  host(t)
  const plain = homestead()
  const hung = homestead()
  hung.entities.push(
    { id: 'pane', surface: 'hall', x: 362, kind: 'window' },
    { id: 'portrait', surface: 'hall', x: 398, kind: 'painting' },
  )
  const [before, after] = [plain, hung].map((world) =>
    stage(world, { reducedMotion: true }).draw(inside(0, 0)),
  )
  assert.ok(!cut(after, [342, 120, 382, 170]).equals(cut(before, [342, 120, 382, 170])))
  const [flight] = climbsIn(compileWorld(plain), 'inside').filter(({ id }) => id === 'loft-stairs')
  // The lit edge of each tread, under the rail.
  for (const { x, y } of treadsOf(flight).filter(({ y }) => y > 120 && y < 180))
    // A little daylight falls on it from the window.
    assert.ok(
      at(after, x - 6, y).every((tone, i) => Math.abs(tone - at(before, x - 6, y)[i]) < 24),
      'Something on the wall covers the tread at ' + y,
    )
})

test('The hero takes the stairs a tread at a time', () => {
  const map = compiled('stairs')
  const sim = createSimulation(map)
  const levels = new Set(treadsOf(climbsIn(map, 'house')[0]).map(({ y }) => y))
  let seen = 0
  until(sim, { up: true }, ({ player }) => {
    if (!player.climb || player.climb.at < 0.05 || player.climb.at > 0.95)
      return player.ground === 'landing'
    seen++
    assert.ok(levels.has(soles(sim)), 'The feet are at ' + soles(sim))
  })
  assert.ok(seen > 40)
})

test('The hero goes up a ladder, a rope and a vine hand over hand, and rides a lift standing', () => {
  for (const via of ['ladder', 'rope', 'vine', 'lift']) {
    const sim = createSimulation(compiled(via))
    const poses = new Set()
    until(sim, { up: true }, ({ player }) => {
      if (player.climb?.at > 0.1) poses.add(JSON.stringify(heroOn(sim)))
      return player.climb?.at > 0.6
    })
    assert.equal(poses.size, via === 'lift' ? 1 : 2, via + ' shows ' + poses.size + ' poses')
    // Holding on, nothing moves whatever the clock says.
    if (via !== 'lift') assert.deepEqual(heroOn(sim, 0), heroOn(sim, 200))
  }
  const [standing, climbing] = [false, true].map((up) => {
    const sim = createSimulation(compiled('ladder'))
    until(sim, { up }, ({ player, tick }) => (up ? player.climb?.at > 0.4 : tick > 5))
    return JSON.stringify(heroOn(sim))
  })
  assert.notEqual(climbing, standing)
})

test('People reach from rung to rung on a ladder and step up a flight of stairs', () => {
  const walker = { id: 'anna', kind: 'npc', x: 100, surface: 'hall', region: 'house', walking: true }
  const frames = (around, ticks = 1) =>
    [100, 97, 94, 91, 88, 85, 82, 79].map((y) => {
      const { stance, frame, climbing } = bearingOf(
        { ...walker, y },
        { ground: () => y, ...around },
        ticks,
      )
      return [stance, frame, climbing].join()
    })
  const ladder = frames({ climbing: true })
  assert.ok(ladder.every((pose) => pose.startsWith('reach') && pose.endsWith('true')))
  assert.ok(new Set(ladder).size > 1, 'The hands never move')
  // Reduced motion holds the hands still, but never takes them off the ladder.
  assert.deepEqual(new Set(frames({ climbing: true }, 0)), new Set(['reach,0,true']))
  assert.ok(frames({}).every((pose) => pose.startsWith('walk')))
})

test('The car of a lift is under the feet of whoever rides it', (t) => {
  host(t)
  const { sim, draw } = stage(house('lift'), { reducedMotion: true, hero: () => {} })
  const view = { region: 'house', x: 0, y: 0 }
  for (const share of [0.3, 0.6]) {
    until(sim, { up: true }, ({ player }) => player.climb?.at >= share)
    const image = draw(view)
    const floor = Math.round(sim.player.y)
    const boards = at(image, 120, floor)
    // Lit boards, with the shaft open over and under them.
    assert.ok(boards[0] > at(image, 126, floor - 8)[0] + 40, 'No car at ' + share)
    assert.ok(boards[0] > at(image, 126, floor + 9)[0] + 40)
  }
})

test('A hero drawn by the world climbs with a pose of its own, or stands without one', (t) => {
  host(t)
  const block = (color, ...frames) => ({ colors: { a: color }, frames })
  const shown = (sprites) => {
    const world = house('ladder', ({ entities }) => {
      entities[0].data = { hermatic: { hero: { sprites, outline: false } } }
    })
    const { sim, draw } = stage(world, { reducedMotion: true })
    const seen = new Set()
    until(sim, { up: true }, ({ player }) => {
      if (player.climb?.at > 0.3) {
        const image = draw({ region: 'house', x: 0, y: 0 })
        const { y } = player
        // The head of a tall frame, or whatever is over a short one.
        const [feet, head] = [y - 3, y - 14].map((row) => at(image, 120, Math.round(row)))
        seen.add([feet[2] > 150, head[2] > 150].join())
      }
      return player.climb?.at > 0.6
    })
    return [...seen].sort()
  }
  const tall = Array(18).fill('aaaaaa')
  const idle = block('#c04020', tall)
  assert.deepEqual(shown({ idle, run: block('#2040ff', tall) }), ['false,false'])
  // Two frames, a hand at a time.
  assert.deepEqual(shown({ idle, climb: block('#2040ff', tall, tall.slice(9)) }), [
    'true,false',
    'true,true',
  ])
})
