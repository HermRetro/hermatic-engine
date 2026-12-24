import test from 'node:test'
import assert from 'node:assert/strict'
import {
  createRenderer,
  landmark,
  landmarkVariants,
  palettes,
  Pixels,
  placeArt,
} from '../lib/art/index.js'
import { projectOptions } from '../lib/authoring/index.js'
import { createSimulation } from '../lib/simulation/index.js'
import { compileWorld } from '../lib/world/index.js'
import { Setting } from '../lib/art/setting.js'
import { host } from './support/raster.mjs'
import { village } from './support/waterside.mjs'

/** One entity alone beside a hero far from it, on flat ground. */
function world(kind, hermatic = {}, extra = {}) {
  return {
    version: 1,
    id: 'yard',
    seed: 5,
    spawn: 'start',
    regions: [
      {
        id: 'yard',
        name: 'Yard',
        kind: 'outdoor',
        bounds: { left: 0, top: 0, right: 2400, bottom: 270 },
      },
    ],
    surfaces: [
      {
        id: 'ground',
        region: 'yard',
        points: [
          [0, 200],
          [2400, 200],
        ],
      },
    ],
    entities: [
      { id: 'start', kind: 'spawn', surface: 'ground', x: 1000, data: { hermatic: extra.start ?? {} } },
      { id: 'it', kind, surface: 'ground', x: 240, data: { hermatic } },
    ],
    links: [],
    ...(extra.art && { art: extra.art }),
  }
}

/** The pixels of a view and the lights that fell on it. */
function shot(source, { hour = 12, x = 0, steps = 0, input = {}, ...options } = {}) {
  const canvas = document.createElement('canvas')
  canvas.width = 480
  canvas.height = 270
  const { simulation, art } = projectOptions(source)
  const sim = createSimulation(compileWorld(source), simulation)
  sim.setHour(hour)
  for (let i = 0; i < steps; i++) sim.step(input)
  const renderer = createRenderer(canvas, { markers: false, ...art, ...options })
  renderer.setView({ region: sim.player.region, x, y: 0 })
  renderer.draw(sim)
  const data = Buffer.from(canvas.getContext('2d').getImageData(0, 0, 480, 270).data)
  return { data, stats: renderer.stats(), renderer, sim }
}

const set = (state) => ({ states: [{ when: {}, set: state }] })
const luminance = (data, x, y) => {
  const i = 4 * (y * 480 + x)
  return 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]
}
function changed(a, b, box = [0, 0, 480, 270]) {
  const [left, top, right, bottom] = box
  const cells = []
  for (let y = top; y < bottom; y++)
    for (let x = left; x < right; x++) {
      const i = 4 * (y * 480 + x)
      if (a.compare(b, i, i + 4, i, i + 4)) cells.push([x, y])
    }
  return cells
}

for (const kind of ['tower', 'beacon', 'lamp', 'lantern', 'house', 'tavern', 'campfire'])
  test('a ' + kind + ' put out looks unlit by day and gives no light at night', (t) => {
    host(t)
    const [lit, dark] = [{ lit: true }, { lit: false }].map((state) => world(kind, set(state)))
    assert.ok(changed(shot(lit).data, shot(dark).data).length > 4, 'the art changes')
    const [glow, out, bare] = [lit, dark, world('spawn')].map((map) => shot(map, { hour: 23 }).data)
    // The ground just in front of it is brighter only while it is lit.
    let [near, far, empty] = [0, 0, 0]
    for (let x = 200; x < 280; x++)
      for (let y = 60; y < 215; y++) {
        near += luminance(glow, x, y)
        far += luminance(out, x, y)
        empty += luminance(bare, x, y)
      }
    assert.ok(near > far * 1.02, near + ' is brighter than ' + far)
    assert.ok(empty > 0)
    // Beside the art, nothing at all is lit once it is out.
    assert.deepEqual(changed(out, bare, [0, 205, 480, 270]), [])
  })

test('an entity without a state is lit, so older worlds look the same', (t) => {
  host(t)
  const alike = (kind, state, hour) =>
    shot(world(kind), { hour }).data.equals(shot(world(kind, set(state)), { hour }).data)
  for (const kind of ['tower', 'house']) assert.ok(alike(kind, { lit: true }, 12), kind)
  // A lamp out of doors burns at night, and by day only where the world says so.
  for (const kind of ['lamp', 'lantern']) {
    assert.ok(alike(kind, { lit: true }, 23), kind)
    assert.ok(alike(kind, { lit: false }, 12), kind)
    assert.ok(!alike(kind, { lit: true }, 12), kind)
  }
})

test('every built-in variant has a look of its own and an unknown name keeps the usual one', () => {
  const paint = (kind, variant) => {
    const map = compileWorld(world(kind))
    const calls = []
    const entity = { ...map.entities.get('it'), ...(variant && { state: { variant } }) }
    const pixels = new Pixels({
      fillRect(...args) {
        calls.push([this.fillStyle, ...args])
      },
    })
    landmark(pixels, palettes.coast, entity, 0, false, 5, undefined, placeArt(map, entity))
    return JSON.stringify(calls)
  }
  assert.deepEqual(landmarkVariants.house, ['cottage', 'barn', 'gabled'])
  for (const [kind, variants] of Object.entries(landmarkVariants)) {
    const looks = variants.map((variant) => paint(kind, variant))
    assert.equal(new Set(looks).size, variants.length, kind)
    assert.ok(looks.includes(paint(kind)), kind + ' has a usual look')
    assert.equal(paint(kind, 'unheard-of'), paint(kind))
  }
})

const block = (key, color, width = 12, height = 10) => ({
  colors: { [key]: color },
  frames: [[...Array(height).fill(key.repeat(width)), '.'.repeat(width)]],
})
const color = (data, x, y) => data.readUInt32BE(4 * (y * 480 + x)) >>> 8

test('art for a kind stands on the ground, follows its state and is painted once', (t) => {
  host(t)
  const art = {
    kiosk: {
      sprite: block('a', '#8899aa', 90, 60),
      lit: { sprite: block('b', '#ffcc33', 90, 60) },
      variants: { shut: { sprite: block('c', '#334455', 90, 60) } },
    },
  }
  const looks = [undefined, { lit: true }, { variant: 'shut' }].map((state) =>
    shot(world('kiosk', state ? set(state) : {}, { art })),
  )
  assert.deepEqual(
    looks.map(({ data }) => color(data, 240, 170)),
    [0x8899aa, 0xffcc33, 0x334455],
  )
  // The blank row under the sprite is trimmed, so no gap shows along the base.
  for (let x = 196; x < 284; x++) assert.equal(color(looks[0].data, x, 199), 0x8899aa)
  const { renderer, sim, stats } = looks[0]
  renderer.draw(sim)
  assert.equal(renderer.stats().misses, stats.misses)
})

test('art for a kind can be a recipe, and a sprite on the entity itself wins', (t) => {
  host(t)
  const recipe = {
    width: 96,
    height: 90,
    layers: [{ id: 'a', pieces: [{ kind: 'cabin', x: 48, y: 88, width: 84, height: 64 }] }],
  }
  const art = { lodge: { recipe } }
  const bare = shot(world('spawn')).data
  assert.ok(changed(shot(world('lodge', {}, { art })).data, bare).length > 2000)
  const own = shot(world('lodge', { sprite: block('a', '#123456') }, { art })).data
  assert.equal(color(own, 240, 195), 0x123456)
  assert.ok(changed(own, bare).length < 200)
})

test('only a coin bobs, while a gem and every other pickup rests on the ground', () => {
  const lowest = (hermatic, time) => {
    const map = compileWorld(world('pickup', hermatic))
    const entity = { ...map.entities.get('it'), state: hermatic.states?.[0].set }
    let bottom = 0
    const pixels = new Pixels({
      fillRect(x, y, w, h) {
        bottom = Math.max(bottom, y + h)
      },
    })
    const plan = placeArt(map, entity, undefined, entity.state?.variant)
    landmark(pixels, palettes.coast, entity, time, false, 5, undefined, plan)
    return bottom
  }
  const times = Array.from({ length: 24 }, (_, i) => i / 8)
  assert.deepEqual([...new Set(times.map((time) => lowest({}, time)))], [200])
  const coin = new Set(times.map((time) => lowest(set({ variant: 'coin' }), time)))
  assert.ok(coin.size > 1 && Math.max(...coin) <= 200)
})

test('the hero in world data takes each pose and falls back to idle', (t) => {
  host(t)
  const body = (key, hue) => ({ colors: { [key]: hue }, frames: [Array(20).fill(key.repeat(9))] })
  const hero = {
    sprites: { idle: body('a', '#aa2211'), run: body('b', '#22aa11'), jump: body('c', '#2211aa') },
  }
  const map = world('spawn', {}, { start: { hero } })
  const has = (look, hue) => {
    for (let i = 0; i < look.data.length; i += 4)
      if (look.data.readUInt32BE(i) >>> 8 === hue) return true
    return false
  }
  const from = { x: 760 }
  assert.ok(has(shot(map, from), 0xaa2211))
  assert.ok(has(shot(map, { ...from, steps: 12, input: { right: true } }), 0x22aa11))
  const leap = { ...from, steps: 6, input: { jump: true, jumpHeld: true } }
  assert.ok(has(shot(map, leap), 0x2211aa))
  // Nothing was drawn for a fall, so idle stands in.
  assert.ok(has(shot(map, { ...leap, steps: 38 }), 0xaa2211))
})

test('the hero wears one pixel of light that no night darkens', (t) => {
  host(t)
  const body = { colors: { a: '#aa2211' }, frames: [Array(20).fill('a'.repeat(9))] }
  const draw = (hero) => shot(world('spawn', {}, { start: { hero } }), { hour: 23, x: 760 }).data
  const plain = draw({ sprites: { idle: body }, outline: false })
  const usual = draw({ sprites: { idle: body } })
  const rim = changed(plain, usual)
  // Both sides and the top, but not under the feet.
  assert.equal(rim.length, 2 * 20 + 9 + 0)
  for (const [x, y] of rim) assert.equal(color(usual, x, y), 0xfff3ce)
  const blue = draw({ sprites: { idle: body }, outline: '#3366ff' })
  assert.deepEqual(changed(plain, blue), rim)
  assert.equal(color(blue, ...rim[0]), 0x3366ff)
})

test('the whole village draws the same pixels twice, by day, at night and at low quality', (t) => {
  host(t)
  for (const options of [{ hour: 13 }, { hour: 22 }, { hour: 22, quality: 'low', reducedMotion: true }])
    assert.ok(
      shot(village(), { ...options, x: 60 }).data.equals(shot(village(), { ...options, x: 60 }).data),
    )
})

test('a sign points out of the region it stands at the edge of, unless it says otherwise', () => {
  const variant = (x, state) => {
    const source = world('sign', state && set(state))
    source.entities.find(({ id }) => id === 'it').x = x
    const map = compileWorld(source)
    const entity = map.entities.get('it')
    const setting = new Setting(map, palettes.coast, 5, () => undefined)
    return setting.variant(state ? { ...entity, state } : entity)
  }
  assert.deepEqual(
    [80, 1200, 2320].map((x) => variant(x)),
    ['left', 'right', 'right'],
  )
  assert.equal(variant(80, { variant: 'right' }), 'right')
})

test('a way to another region passes behind a door, a cave mouth or a fall by itself', () => {
  const source = world('house')
  const place = { ...source.regions[0], id: 'far', name: 'Far' }
  source.regions.push(place)
  source.surfaces.push({ ...source.surfaces[0], id: 'far-ground', region: 'far' })
  const [{ surface }] = source.entities
  source.entities.push(
    { id: 'mouth', kind: 'entrance', surface, x: 500 },
    { id: 'fall', kind: 'falls', surface, x: 700 },
    { id: 'near', kind: 'door', surface, x: 900 },
    ...['a', 'b', 'c'].map((id, i) => ({ id, kind: 'door', surface: 'far-ground', x: 100 + i * 100 })),
  )
  const sim = createSimulation(compileWorld(source))
  const { passage } = projectOptions(source).art
  const style = (id, to) => passage({ id, to }, sim)?.style
  assert.deepEqual(
    [style('it', 'a'), style('mouth', 'b'), style('fall', 'c'), style('c', 'fall')],
    ['door', 'cave', 'waterfall', 'waterfall'],
  )
  assert.equal(style('it', 'near'), undefined, 'within a region the camera glides')
  const off = () => undefined
  assert.equal(projectOptions(source, { art: { passage: off } }).art.passage, off)
})
