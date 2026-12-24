import assert from 'node:assert/strict'
import test from 'node:test'
import {
  footprint,
  landmark,
  landmarkKinds,
  landmarkVariants,
  palettes,
  Pixels,
  sampleFooting,
  trimFooting,
} from '../lib/art/index.js'
import { drawBase, placeArt } from '../lib/art/placement.js'
import { groundFor } from '../lib/art/support.js'
import { pool } from '../lib/art/water.js'
import { compileWorld, heightAt } from '../lib/world/index.js'
import { authoredOptions } from '../lib/authoring/index.js'

function slope(rise, style = 'ground') {
  return compileWorld({
    version: 1,
    id: 'slope',
    seed: 1,
    spawn: 'arrival',
    regions: [
      {
        id: 'r',
        kind: 'outdoor',
        name: 'Road',
        bounds: { left: 0, top: -100, right: 510, bottom: 300 },
      },
    ],
    surfaces: [
      {
        id: 'hill',
        region: 'r',
        style,
        points: [
          [0, 100 - rise],
          [100, 100],
          [200, 100 + rise],
        ],
      },
    ],
    entities: [{ id: 'arrival', surface: 'hill', kind: 'spawn', x: 100 }],
    links: [],
  })
}

function layer() {
  const data = new Set()
  const pixels = new Pixels({
    fillRect(x, y, w, h) {
      for (let u = x; u < x + w; u++) for (let v = y; v < y + h; v++) data.add(u + ',' + v)
    },
    clearRect(x, y, w, h) {
      for (let u = x; u < x + w; u++) for (let v = y; v < y + h; v++) data.delete(u + ',' + v)
    },
  })
  return { pixels, has: (x, y) => data.has(x + ',' + y) }
}

test('Static walls, doorways, props and bridge rails meet both slope directions at every column', () => {
  for (const rise of [-35, 35]) {
    const map = slope(rise)
    const hill = map.surfaces.get('hill')
    for (const [kind, left, right] of [
      ['house', -34, 34],
      ['tower', -27, 26],
      ['portal', -19, 19],
      ['tree', -6, 5],
      ['lamp', -1, 1],
      ['chest', -12, 12],
      ['bridge', -40, 43],
    ]) {
      const actor = { ...map.entities.get('arrival'), kind }
      const { pixels, has } = layer()
      const plan = placeArt(map, actor)
      landmark(pixels, palettes.coast, actor, 0, false, 1, undefined, plan)
      for (let x = 100 + left; x <= 100 + right; x++) {
        const ground = Math.round(heightAt(hill, x))
        for (let y = kind === 'bridge' ? ground - 3 : plan.level - 1; y < ground; y++)
          assert.ok(has(x, y), kind + ' gap at ' + x + ',' + y)
        if (kind === 'bridge') assert.ok(!has(x, ground + 9))
      }
      assert.equal(actor.y, 100)
    }
  }
})

test('A two-legged custom sprite gets two separate supports with open space below the arch', () => {
  const map = slope(40)
  const sprite = { colors: { a: '#aaaaff' }, frames: [['aaaaaaaaaaa', 'a.........a']] }
  const actor = { ...map.entities.get('arrival'), kind: 'arch', data: { hermatic: { sprite } } }
  const artist = authoredOptions({ ...map.world, entities: [actor] }).art.entityArtists.arrival
  const { pixels, has } = layer()
  artist({ pixels, sim: { map, tick: 0 }, palette: palettes.coast, time: 0 }, actor)
  assert.ok(has(95, 97))
  for (let y = 97; y < 102; y++) assert.ok(has(105, y))
  assert.ok(!has(100, 99))
})

test('An isolated scenery layer can be trimmed at subpixel ground heights without filling voids', () => {
  const { pixels, has } = layer()
  const foot = sampleFooting(-2, 2, (x) => (x === 0 ? undefined : 11.4 + Math.abs(x) * 0.3))
  assert.equal(foot.unsupported, 1)
  assert.deepEqual(foot.runs, [
    { x: -2, y: 12, width: 2 },
    { x: 1, y: 12, width: 2 },
  ])
  pixels.rect('ink', -2, 10, 5, 5)
  trimFooting(pixels.ctx, foot, 15)
  assert.ok(has(0, 13) && has(-2, 11) && !has(-2, 12) && !has(2, 14))
  assert.throws(() => sampleFooting(0, 999999, () => 0), RangeError)
  assert.throws(() => sampleFooting(0, 1, () => NaN), RangeError)
})

test('Rocks and plants stay rooted at their anchor with plain soil on the downhill side', () => {
  const map = slope(100)
  for (const kind of ['tree', 'flower', 'rock']) {
    const actor = { ...map.entities.get('arrival'), kind }
    const plan = placeArt(map, actor)
    assert.equal(plan.level, 100)
    const colors = []
    const pixels = new Pixels({
      fillRect() {
        colors.push(this.fillStyle)
      },
    })
    drawBase(pixels, palettes.coast, plan)
    assert.ok(colors.length)
    assert.deepEqual([...new Set(colors)], [palettes.coast.soil])
  }
})

test('An animated facade and its light share one level as the bottom row changes', () => {
  const map = slope(60)
  const sprite = {
    colors: { a: '#aaaaff' },
    frames: [
      ['aaaaaaaaaaa', 'a..........'],
      ['aaaaaaaaaaa', '..........a'],
    ],
    ticks: 1,
  }
  const actor = {
    ...map.entities.get('arrival'),
    kind: 'arch',
    data: { hermatic: { sprite, light: { color: '#fda765', radius: 10 } } },
  }
  const { entityArtists, entityLights } = authoredOptions({ ...map.world, entities: [actor] }).art
  const artist = entityArtists.arrival
  const plan = placeArt(map, actor, artist.footingFrames)
  assert.equal(plan.level, 97)
  for (const tick of [0, 1]) {
    const { pixels, has } = layer()
    const lights = []
    const frame = {
      pixels,
      light: (light) => lights.push(light),
      sim: { map, tick },
      palette: palettes.coast,
      time: 1,
      camera: { x: 0, y: 0 },
      quality: 'low',
    }
    artist(frame, actor, plan)
    assert.ok(has(100, 95))
    assert.ok(!has(100, 97))
    entityLights.arrival(frame, actor, plan)
    assert.deepEqual([lights[0].x, lights[0].y], [100, 97])
  }
})

// Open air between two feet: the columns of a ruin, posts of a fence, chocks of a boat and stems.
const open = {
  table: [[-15, 15]],
  ruin: [
    [-11, -7],
    [13, 17],
  ],
  fence: [
    [-19, -4],
    [3, 18],
  ],
  boat: [[-9, 9]],
  mushroom: [[-2, 4]],
  bed: [[-18, 17]],
  bench: [[-16, 16]],
  bridge: [[-36, 39]],
  chair: [[-2, 2]],
  stool: [[-1, 1]],
  bunk: [[-18, 17]],
  cupboard: [[-13, 13]],
  wardrobe: [[-12, 12]],
  stove: [[-10, 10]],
  workbench: [[-21, 20]],
  loom: [[-17, 17]],
  desk: [[-17, 3]],
  piano: [[-19, 18]],
  sacks: [[0, 0]],
}
const free = ['spawn', 'habitat', 'npc', 'wildlife']

test('Every built-in kind and variant meets flat ground, both slopes and a deck along its whole base', () => {
  for (const [rise, style] of [
    [0, 'ground'],
    [15, 'ground'],
    [-15, 'ground'],
    [0, 'deck'],
  ]) {
    const map = slope(rise, style)
    const hill = map.surfaces.get('hill')
    for (const kind of landmarkKinds.filter((kind) => !free.includes(kind) && footprint(kind, false)))
      for (const variant of landmarkVariants[kind] ?? [undefined]) {
        if (variant === 'coin') continue
        const name = [variant, kind, 'on', style, 'rising', rise].filter(Boolean).join(' ')
        const actor = { ...map.entities.get('arrival'), kind, state: { variant } }
        const { pixels, has } = layer()
        const plan = placeArt(map, actor, undefined, variant)
        landmark(pixels, palettes.coast, actor, 0, false, 1, undefined, plan)
        const [left, right] = footprint(kind, false, variant)
        for (let dx = left; dx <= right; dx++) {
          if (open[kind]?.some(([a, b]) => dx >= a && dx <= b)) continue
          const ground = Math.round(heightAt(hill, 100 + dx))
          // The edge of a mound or boulder is buried where the hill rises past it.
          if (plan.rooted && ground < plan.level) continue
          assert.ok(has(100 + dx, ground - 1), name + ' leaves a gap at ' + dx)
        }
      }
  }
})

test('A cave mouth paints no part of its mound over the slope it is set in', () => {
  const map = compileWorld({
    version: 1,
    id: 'hill',
    seed: 1,
    spawn: 'start',
    regions: [
      {
        id: 'vale',
        name: 'Vale',
        kind: 'outdoor',
        bounds: { left: 0, top: 0, right: 500, bottom: 270 },
      },
    ],
    surfaces: [
      {
        id: 'hill',
        region: 'vale',
        points: [
          [0, 200],
          [216, 200],
          [260, 150],
          [500, 150],
        ],
      },
    ],
    entities: [
      { id: 'start', kind: 'spawn', surface: 'hill', x: 20 },
      { id: 'way', kind: 'entrance', surface: 'hill', x: 200 },
    ],
    links: [],
  })
  const way = map.entities.get('way')
  const cells = []
  const ctx = {
    fillRect(x, y, w, h) {
      for (let u = x; u < x + w; u++) for (let v = y; v < y + h; v++) cells.push([u, v])
    },
  }
  const placement = placeArt(map, way, undefined, 'hillside')
  landmark(new Pixels(ctx), palettes.coast, way, 0, false, 1, undefined, placement, 'hillside')
  const ground = groundFor(map, way)
  const uphill = cells.filter(([x]) => x > 218)
  assert.ok(uphill.length > 100, 'the mound still shows over the slope')
  assert.ok(uphill.every(([x, y]) => y < ground(x)))
})

test('Water keeps out of a bank that rises above it', () => {
  const map = compileWorld({
    version: 1,
    id: 'bank',
    seed: 1,
    spawn: 'start',
    regions: [
      {
        id: 'vale',
        name: 'Vale',
        kind: 'outdoor',
        bounds: { left: 0, top: 0, right: 500, bottom: 270 },
      },
    ],
    surfaces: [
      {
        id: 'bank',
        region: 'vale',
        points: [
          [0, 120],
          [200, 120],
        ],
      },
      {
        id: 'bed',
        region: 'vale',
        points: [
          [200, 240],
          [500, 240],
        ],
      },
    ],
    volumes: [
      {
        id: 'pool',
        kind: 'water',
        region: 'vale',
        bounds: { left: 150, top: 180, right: 400, bottom: 260 },
      },
    ],
    entities: [{ id: 'start', kind: 'spawn', surface: 'bank', x: 20 }],
    links: [],
  })
  let left = Infinity
  const ctx = { canvas: { width: 500, height: 270 }, fillRect: (x) => (left = Math.min(left, x)) }
  const view = { left: 0, top: 0, right: 500, bottom: 270 }
  pool(new Pixels(ctx), map, map.volumes.get('pool'), view, 0, palettes.coast)
  assert.equal(left, 200)
})
