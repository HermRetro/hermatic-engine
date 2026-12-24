import assert from 'node:assert/strict'
import test from 'node:test'
import { ambientBudget, palettes, Pixels } from '../lib/art/index.js'
import { ambient, drift, foliage, grass, litterAt, swayAt } from '../lib/art/ambient.js'
import { ArtCache } from '../lib/art/cache.js'
import { compileWorld } from '../lib/world/index.js'
import { host } from './support/raster.mjs'
import { glade, outing } from './support/wildlife.mjs'

const map = compileWorld(glade())
const region = map.regions.get('vale')
const air = { darkness: 0, rainIntensity: 0, hour: 12, weather: 'clear' }
const night = { ...air, darkness: 1, hour: 23 }
const climate = {
  season: 'summer',
  temperature: 18,
  wind: 0.3,
  snow: 0,
  snowIntensity: 0,
  wetness: 0,
  ice: 0,
}
const pools = [...map.volumes.values()]

/** The air of a wood, with nothing in it but the ground and what a test adds. */
const scene = (more = {}) => ({
  map,
  region,
  view: { left: 200, top: 0, right: 680, bottom: 270 },
  environment: air,
  climate,
  time: 3,
  seed: 21,
  high: true,
  pools: [],
  lamps: [],
  windows: [],
  crowns: [],
  mouths: [],
  disturbances: [],
  ...more,
})
const bare = { ...region, theme: 'desert', backdrop: 'dunes' }
const oak = { x: 410, span: [-34, 34], height: 80, ground: () => 203 }
const pane = { x: 300, y: 100, half: 12, floor: 200 }
const seasonal = (season, more) => ({ climate: { ...climate, season, ...more } })

// What each kind comes from, and the same air without it.
const sources = {
  moths: [
    { lamps: [{ x: 300, y: 150 }], environment: night },
    { 'no lamp': { lamps: [] }, 'by day': { environment: air }, 'in winter': seasonal('winter') },
  ],
  fireflies: [
    { environment: night, time: 5 },
    {
      'by day': { environment: air },
      'in autumn': seasonal('autumn'),
      'over sand': { region: bare },
      'in rain': { environment: { ...night, rainIntensity: 1 } },
      'over no ground': { view: { left: 2000, top: 0, right: 2480, bottom: 270 } },
    },
  ],
  leaves: [
    { crowns: [oak], ...seasonal('autumn') },
    { 'no tree': { crowns: [] }, 'in summer': seasonal('summer') },
  ],
  mist: [
    { environment: { ...air, hour: 6 } },
    { 'at noon': { environment: air }, 'no wood': { region: bare } },
  ],
  dust: [{ windows: [pane] }, { 'no window': { windows: [] }, 'by night': { environment: night } }],
  pollen: [
    {},
    {
      'by night': { environment: night },
      'in winter': seasonal('winter'),
      'over sand': { region: bare },
    },
  ],
  breath: [
    {
      mouths: Array.from({ length: 6 }, (_, i) => ({ x: 300 + i, y: 180 })),
      ...seasonal('winter', { temperature: -4 }),
    },
    { 'no mouth': { mouths: [] }, 'in the warm': seasonal('summer') },
  ],
  snow: [seasonal('winter', { snowIntensity: 1 }), { 'under a clear sky': seasonal('winter') }],
  fish: [{ pools }, { 'no water': { pools: [] }, 'under ice': seasonal('winter', { ice: 1 }) }],
  rings: [{ pools }, { 'no water': { pools: [] }, 'under ice': seasonal('winter', { ice: 1 }) }],
}

/** How many tufts of grass a scene draws, and which. */
function tufts(more) {
  const ids = []
  grass(new Pixels({}), { stamp: (_, id, x) => ids.push(id + '@' + x) }, palettes.forest, scene(more))
  return ids
}

test('everything in the air comes from something, and is gone without it', () => {
  assert.deepEqual([...Object.keys(sources), 'grass'].sort(), Object.keys(ambientBudget.high).sort())
  for (const [kind, [source, without]] of Object.entries(sources)) {
    assert.ok(ambient(scene(source), kind).length, 'No ' + kind)
    for (const [why, change] of Object.entries(without))
      assert.equal(ambient(scene({ ...source, ...change }), kind).length, 0, kind + ' with ' + why)
  }
  assert.ok(tufts().length)
  assert.equal(tufts({ view: { left: 2000, top: 0, right: 2480, bottom: 270 } }).length, 0)
})

test('a splash and rain ring the water, and a splash spreads and fades', () => {
  const splash = { pools, disturbances: [{ kind: 'ripple', x: 680, y: 196, tick: 330 }] }
  const rings = (time) =>
    ambient(scene({ ...splash, time }), 'rings')
      .filter(({ x }) => x === 680)
      .map(({ turn, level }) => [turn, level])
  assert.equal(rings(2).length, 0)
  const [[early, bright]] = rings(2.9)
  const [[late, faint]] = rings(3.5)
  assert.ok(late > early && faint < bright)
  assert.equal(rings(6).length, 0)
  const wet = { pools, environment: { ...air, rainIntensity: 1 } }
  assert.ok(ambient(scene(wet), 'rings').length > ambient(scene({ pools }), 'rings').length)
})

test('each quality keeps to its budget however much there is in view', () => {
  const crowd = (item, count = 60) =>
    Array.from({ length: count }, (_, i) => ({ ...item, x: 220 + i * 7 }))
  const full = {
    moths: { lamps: crowd({ y: 150 }) },
    leaves: { crowns: crowd(oak) },
    dust: { windows: crowd(pane) },
    breath: { mouths: crowd({ y: 180 }) },
    rings: { pools: crowd(pools[0], 20).map(() => pools[0]) },
    fish: { pools: crowd(pools[0], 20).map(() => pools[0]) },
  }
  for (const [kind, [source]] of Object.entries(sources))
    for (const high of [true, false]) {
      const budget = ambientBudget[high ? 'high' : 'low'][kind]
      for (const time of [0, 2.7, 9.1]) {
        const found = ambient(scene({ ...source, ...full[kind], time, high }), kind).length
        assert.ok(found <= budget, [kind, high, found].join(' '))
        if (full[kind] && time) assert.ok(kind === 'breath' || found === budget, kind + ' has room left')
      }
      assert.ok(ambientBudget.low[kind] <= ambientBudget.high[kind] / 3)
    }
  assert.ok(tufts().length <= ambientBudget.high.grass)
  assert.equal(tufts({ high: false }).length, ambientBudget.low.grass)
})

test('mist lies low over ground and water', () => {
  const view = { left: 0, top: 0, right: 960, bottom: 270 }
  const dawn = { environment: { ...air, hour: 6 }, pools, view }
  for (const time of [0, 7, 40]) {
    const wisps = ambient(scene({ ...dawn, time }), 'mist')
    assert.ok(wisps.length >= 12)
    for (const { x, y } of wisps) assert.ok(y > 110 && y < 215, `A wisp at ${x}, ${y}`)
  }
  assert.deepEqual(ambient(scene({ ...dawn, view: { ...view, left: 1300, right: 1780 } }), 'mist'), [])
})

test('a wisp of mist thins out to all sides without an edge', (t) => {
  host(t)
  const canvas = document.createElement('canvas')
  Object.assign(canvas, { width: 480, height: 270 })
  const p = new Pixels(canvas.getContext('2d'))
  const [mote] = ambient(scene({ environment: { ...air, hour: 6 } }), 'mist')
  drift(p, new ArtCache(), palettes.forest, { ...scene({ environment: { ...air, hour: 6 } }) }, 'mist')
  const { data } = canvas.getContext('2d').getImageData(0, 0, 480, 270)
  let most = 0
  for (let y = 1; y < 270; y++)
    for (let x = 0; x < 480; x++) {
      const [here, above] = [y, y - 1].map((row) => data[4 * (row * 480 + x) + 3])
      most = Math.max(most, here)
      assert.ok(Math.abs(here - above) <= 24, `An edge at ${x}, ${y}`)
    }
  assert.ok(mote && most > 40, 'No mist to see')
})

test('a ring on the water ends at the bank', () => {
  const at = (x, time) => {
    const splash = [{ kind: 'ripple', x, y: 196, tick: 0 }]
    return ambient(scene({ pools, disturbances: splash, time }), 'rings').filter((ring) => ring.x === x)
  }
  const [open] = at(680, 1)
  const [near] = at(609, 1)
  assert.ok(open.turn > 12, 'A ring far from land stays small')
  assert.ok(near.turn > 0 && near.turn < 10, 'A ring runs up the bank')
})

test('snow falls as thick over a large view as over a small one', () => {
  const falling = (right, bottom) =>
    ambient(
      scene({ ...seasonal('winter', { snowIntensity: 1 }), view: { left: 0, top: 0, right, bottom } }),
      'snow',
    ).length
  assert.equal(falling(960, 540), 4 * falling(480, 270))
})

test('what flies up from under a foot is what lies there', () => {
  const c = palettes.forest
  const colors = (x, y, more) => litterAt(scene({ pools, ...more }), c, x, y)
  assert.ok(colors(680, 196).includes(c.foam))
  assert.ok(colors(290, 214).includes(c.grass))
  assert.ok(!colors(290, 214, seasonal('winter', { snow: 1 })).includes(c.grass))
  assert.equal(colors(290, 120), undefined, 'Grass flies up from a rooftop')
})

test('leaves fall from their tree to the ground and lie there', () => {
  const autumn = { crowns: [oak], ...seasonal('autumn') }
  let lying = 0
  for (let time = 0; time < 18; time += 0.5)
    for (const { x, y, turn } of ambient(scene({ ...autumn, time }), 'leaves')) {
      assert.ok(y > 203 - oak.height && y <= 202 && Math.abs(x - oak.x) < 60)
      if (turn % 3 === 0) {
        lying++
        assert.equal(y, 202)
      }
    }
  assert.ok(lying)
})

test('one wind leans everything the same way, and whoever walks by parts the grass', () => {
  const lean = (wind) => {
    let sum = 0
    for (let x = 0; x < 2000; x += 40) sum += swayAt(x, 4, wind)
    return Math.sign(sum)
  }
  assert.deepEqual([lean(0.8), lean(-0.8)], [1, -1])
  assert.notDeepEqual(tufts({ passer: { x: 300, y: 212, vx: 90 } }), tufts())
  assert.deepEqual(tufts({ passer: { x: 300, y: 212, vx: 0 } }), tufts())
  assert.deepEqual(tufts({ passer: { x: 300, y: 90, vx: 90 } }), tufts())
})

test('leaves turn with the season, and a land without one keeps its own', () => {
  const green = palettes.forest
  assert.equal(foliage(green), green)
  assert.equal(foliage(green, climate), green)
  const looks = [{ season: 'autumn' }, { season: 'winter' }, { season: 'winter', snow: 1 }]
  const leaves = looks.map((look) => foliage(green, { ...climate, ...look }).leaf)
  assert.equal(new Set([green.leaf, ...leaves]).size, 4)
})

test('reduced motion holds the air still, and full motion moves it', (t) => {
  host(t)
  // A day so long that the light does not change between two frames.
  const frames = (reducedMotion, hour) => {
    const { sim, draw } = outing({ hour, fauna: [], daySeconds: 1e8, reducedMotion })
    const first = draw(420)
    for (let i = 0; i < 100; i++) sim.step({})
    return first.equals(draw(420))
  }
  for (const hour of [5.5, 13, 23]) {
    assert.ok(frames(true, hour), 'Something moves at ' + hour)
    assert.ok(!frames(false, hour), 'Nothing moves at ' + hour)
  }
})
