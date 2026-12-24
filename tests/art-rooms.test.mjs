import test from 'node:test'
import assert from 'node:assert/strict'
import { Cavern } from '../lib/art/caverns.js'
import { createRenderer, palettes, Pixels } from '../lib/art/index.js'
import { projectOptions } from '../lib/authoring/index.js'
import { createSimulation } from '../lib/simulation/index.js'
import { compileWorld } from '../lib/world/index.js'
import { host } from './support/raster.mjs'

const bounds = { left: 0, top: 0, right: 960, bottom: 270 }
const floor = (region) => ({
  id: region + '-floor',
  region,
  points: [
    [0, 200],
    [960, 200],
  ],
})

/** A room two doors away from the land outside, by way of a hall. */
function world({ entities = [], room = {}, land = {}, id = 'room' } = {}) {
  const inside = { kind: 'interior', bounds }
  return {
    version: 1,
    id: 'rooms',
    seed: 5,
    spawn: 'start',
    regions: [
      { id, name: 'Room', ...inside, ...room },
      { id: 'hall', name: 'Hall', ...inside },
      { id: 'land', name: 'Land', kind: 'outdoor', bounds, ...land },
    ],
    surfaces: [id, 'hall', 'land'].map(floor),
    entities: [
      { id: 'start', kind: 'spawn', surface: id + '-floor', x: 900 },
      { id: 'inner', kind: 'door', surface: id + '-floor', x: 860 },
      { id: 'hall-inner', kind: 'door', surface: 'hall-floor', x: 100 },
      { id: 'hall-outer', kind: 'door', surface: 'hall-floor', x: 300 },
      { id: 'outer', kind: 'door', surface: 'land-floor', x: 300 },
      ...entities.map((e) => ({ ...e, surface: id + '-floor' })),
    ],
    links: [
      { id: 'in', from: 'inner', to: 'hall-inner' },
      { id: 'out', from: 'outer', to: 'hall-outer' },
    ],
  }
}

function frame(source, hour = 12) {
  const canvas = document.createElement('canvas')
  canvas.width = 480
  canvas.height = 270
  const { simulation, art } = projectOptions(source)
  const sim = createSimulation(compileWorld(source), simulation)
  sim.setHour(hour)
  const renderer = createRenderer(canvas, { markers: false, ...art })
  renderer.setView({ region: source.regions[0].id, x: 0, y: 0 })
  renderer.draw(sim)
  return Buffer.from(canvas.getContext('2d').getImageData(0, 0, 480, 270).data)
}

const at = (data, x, y) => data.subarray(4 * (y * 480 + x), 4 * (y * 480 + x) + 3).toString('hex')
function area(data, [left, top, right, bottom]) {
  const cells = []
  for (let y = top; y < bottom; y++) for (let x = left; x < right; x++) cells.push(at(data, x, y))
  return cells.join()
}

test('the windows of a room look out on the land its doors lead to', (t) => {
  host(t)
  // The first window, below its crossbar.
  const pane = [33, 121, 88, 155]
  const views = ['lake', 'ocean', 'woods', 'peaks', 'dunes'].map((backdrop) =>
    area(frame(world({ id: 'loft', land: { backdrop } })), pane),
  )
  assert.equal(new Set(views).size, 5)
  const [day, night] = [12, 22].map((hour) => area(frame(world({ id: 'loft' }), hour), pane))
  assert.notEqual(day, night)
})

test('rooms are furnished each in its own way, and the same way every time', (t) => {
  host(t)
  const rooms = ['loft', 'kitchen', 'study', 'attic'].map((id) =>
    area(frame(world({ id })), [0, 48, 480, 200]),
  )
  assert.equal(new Set(rooms).size, 4)
  assert.equal(area(frame(world({ id: 'loft' })), [0, 48, 480, 200]), rooms[0])
})

test('no post, lamp or shelf stands behind a door, and the lamp goes with its post', (t) => {
  host(t)
  const [bare, door] = [[], [{ id: 'way', kind: 'door', x: 120 }]].map((entities) =>
    frame(world({ entities })),
  )
  // The lamp on the post at 120 and the post between the lamp and the door.
  const lamp = [116, 103, 126, 118]
  const count = (data) =>
    area(data, lamp)
      .split(',')
      .filter((c) => c > 'f0').length
  assert.ok(count(bare) > 40, 'a lamp burns on the post')
  assert.equal(count(door), 0, 'no lamp hangs in the air')
  assert.notEqual(at(bare, 115, 140), at(door, 115, 140))
  assert.equal(at(bare, 115, 140), at(door, 235, 140), 'the next post still stands')
})

test('a cave has depth behind it and leaves its mouths clear', (t) => {
  host(t)
  const cave = (entities) => frame(world({ room: { backdrop: 'cave' }, entities }))
  const empty = cave([])
  // Several masses of rock between the roof and the floor.
  const shades = new Set()
  for (let y = 60; y < 196; y++) for (let x = 0; x < 480; x += 3) shades.add(at(empty, x, y))
  assert.ok(shades.size > 14, shades.size + ' colors')
  // Above any mouth or glow, a pillar or a fall that makes way for one leaves the picture.
  let cleared = 0
  for (const mouth of [100, 140, 180, 220, 260, 300, 340]) {
    const open = cave([{ id: 'way', kind: 'entrance', x: mouth }])
    for (let x = 0; x < 480; x++)
      if (at(open, x, 68) !== at(empty, x, 68)) {
        cleared++
        assert.ok(
          Math.abs(x - mouth) < 90,
          `the mouth at ${mouth} clears only what is behind it, not ${x}`,
        )
      }
  }
  assert.ok(cleared > 0)
  // Mushrooms and crystals light it along the ground, and nothing glows over a hole in the floor.
  const pit = (x) => (x >= 400 && x < 460 ? undefined : 200)
  const glows = new Cavern(200, 5, []).lights(0, 960, pit)
  assert.ok(glows.length > 6, glows.length + ' lights')
  assert.ok(new Set(glows.map(({ color }) => color)).size > 1, 'in more than one color')
  assert.ok(glows.every(({ x }) => x < 400 || x >= 460))
})

test('No crystal grows into a lamp that hangs over it', () => {
  const bed = () => 200
  let tall = 0
  for (let seed = 0; seed < 12; seed++) {
    const { x } = new Cavern(200, seed, []).lights(0, 480, bed).find(({ radius }) => radius === 70)
    const lamp = { left: x - 6, right: x + 6, top: 118, bottom: 140 }
    const highest = (fronts) => {
      let top = 200
      const ctx = {
        canvas: { width: 480, height: 270 },
        fillRect(left, y, width) {
          const glass = ['#d9c8ff', palettes.coast.foam].includes(ctx.fillStyle)
          if (glass && left < x + 9 && left + width > x - 9) top = Math.min(top, y)
        },
      }
      new Cavern(200, seed, fronts).paint(new Pixels(ctx), palettes.coast, 0, 480, 200, bed)
      return top
    }
    tall += highest([]) < lamp.bottom
    assert.ok(highest([lamp]) > lamp.bottom, 'seed ' + seed)
  }
  assert.ok(tall > 0)
})
