import test from 'node:test'
import assert from 'node:assert/strict'
import { createRenderer, palettes, Pixels } from '../lib/art/index.js'
import { snowcap } from '../lib/art/ecology.js'
import { Silhouette } from '../lib/art/mounts.js'
import { drawSupports, Undercroft } from '../lib/art/pillars.js'
import { Setting } from '../lib/art/setting.js'
import { projectOptions } from '../lib/authoring/index.js'
import { createSimulation } from '../lib/simulation/index.js'
import { compileWorld, heightAt } from '../lib/world/index.js'
import { host } from './support/raster.mjs'

const ground = (
  id = 'ground',
  points = [
    [0, 200],
    [1200, 200],
  ],
  style,
) => ({
  id,
  region: 'r',
  points,
  ...(style && { style }),
})
const mounted = (as, lift, more = {}) => ({ hermatic: { mount: { as, lift, ...more } } })

function world({ entities = [], surfaces = [ground()], region = {}, ...rest } = {}) {
  return {
    version: 1,
    id: 'mounts',
    seed: 5,
    spawn: 'start',
    regions: [
      {
        id: 'r',
        name: 'R',
        kind: 'outdoor',
        bounds: { left: 0, top: 0, right: 1200, bottom: 270 },
        ...region,
      },
    ],
    surfaces,
    entities: [{ id: 'start', kind: 'spawn', surface: surfaces[0].id, x: 20 }, ...entities],
    links: [],
    ...rest,
  }
}

function settle(source, id) {
  const map = compileWorld(source)
  const setting = new Setting(map, palettes.coast, 5, () => undefined)
  const entity = map.entities.get(id)
  return { map, setting, entity, plan: setting.place(entity) }
}

const lantern = (x, data) => ({ id: 'lantern', kind: 'lantern', surface: 'ground', x, data })

test('a chain runs from the lantern to the branch, beam, deck or gallows above it', () => {
  // A branch of the tree it hangs from.
  const oak = { id: 'oak', kind: 'tree', surface: 'ground', x: 300 }
  const bough = settle(
    world({ entities: [oak, lantern(322, mounted('hang', 30, { on: 'oak' }))] }),
    'lantern',
  )
  const [chain] = bough.plan.mount.chains
  const tree = bough.setting.shape(bough.map.entities.get('oak'))
  assert.ok(tree.at(chain.x - 300, 200 - chain.top), 'the hook is in the tree')
  assert.equal(chain.bottom, bough.plan.level - bough.setting.shape(bough.entity).top(0))
  assert.equal(bough.plan.level, 170)

  // The beam of a cabin.
  const room = settle(
    world({ region: { kind: 'interior' }, entities: [lantern(300, mounted('hang', 60))] }),
    'lantern',
  )
  assert.equal(room.plan.mount.chains[0].top, 270 - 70 - 136)
  assert.equal(room.plan.mount.posts.length, 0)

  // The underside of a deck.
  const loft = ground(
    'loft',
    [
      [200, 120],
      [400, 120],
    ],
    'deck',
  )
  const under = settle(
    world({ surfaces: [ground(), loft], entities: [lantern(300, mounted('hang', 40))] }),
    'lantern',
  )
  assert.equal(under.plan.mount.chains[0].top, 129)

  // Nothing overhead, so a post in the ground carries an arm over it.
  const open = settle(world({ entities: [lantern(300, mounted('hang', 30))] }), 'lantern')
  const { posts, beams, chains } = open.plan.mount
  assert.ok(posts[0].bottom > 200 && posts[0].top < chains[0].top)
  assert.ok(beams[0].x <= chains[0].x && beams[0].x + beams[0].width > chains[0].x)
  assert.ok(beams[0].x <= posts[0].x && beams[0].x + beams[0].width >= posts[0].x)
  assert.ok(Math.abs(beams[0].y + 4 - chains[0].top) <= 1, 'the chain starts at the arm')
})

test('a wall lantern is fixed to the wall, tucked under a low eave or given its own post', () => {
  const house = (kind) => ({ id: 'house', kind, surface: 'ground', x: 300 })
  const on = (kind, lift) =>
    settle(
      world({ entities: [house(kind), lantern(330, mounted('wall', lift, { on: 'house' }))] }),
      'lantern',
    ).plan
  const tavern = on('tavern', 30)
  assert.equal(tavern.level, 170)
  assert.equal(tavern.mount.beams.length, 1)
  assert.equal(tavern.mount.posts.length, 0)
  // A cottage wall ends below this height. The lantern hangs from its eave, not from the tiles.
  const cottage = on('house', 40)
  assert.ok(cottage.level > 160)
  assert.equal(cottage.mount.beams.length, 0)
  assert.ok(cottage.mount.chains[0].top >= 200 - 46)
  const alone = settle(world({ entities: [lantern(330, mounted('wall', 30))] }), 'lantern').plan
  assert.equal(alone.mount.posts.length, 1)
  assert.ok(alone.mount.posts[0].bottom > 200)
})

test('stacked art rests on what holds it and lifted art stands on legs that reach the slope', () => {
  const barrel = { id: 'barrel', kind: 'barrel', surface: 'ground', x: 300 }
  const stacked = settle(
    world({ entities: [barrel, lantern(300, mounted('stand', 0, { on: 'barrel' }))] }),
    'lantern',
  )
  const top = 200 - stacked.setting.shape(stacked.map.entities.get('barrel')).top(0)
  assert.ok(Math.abs(stacked.plan.level - top) <= 2, stacked.plan.level + ' rests at ' + top)
  const hill = ground('ground', [
    [0, 100],
    [1200, 250],
  ])
  const { map, plan } = settle(
    world({ surfaces: [hill], entities: [lantern(600, mounted('stand', 24))] }),
    'lantern',
  )
  assert.equal(plan.mount.posts.length, 2)
  for (const { x, bottom } of plan.mount.posts)
    assert.ok(bottom >= heightAt(map.surfaces.get('ground'), x))
})

test('a lantern on a floating boat stands on its deck and not at the height of a beached one', () => {
  const boat = { id: 'boat', kind: 'boat', surface: 'ground', x: 300 }
  const pool = (top) => ({
    id: 'pool',
    region: 'r',
    kind: 'water',
    bounds: { left: 100, top, right: 600, bottom: 200 },
  })
  const entities = [boat, lantern(282, mounted('stand', 0, { on: 'boat' }))]
  const { map, setting, plan } = settle(world({ entities, volumes: [pool(150)] }), 'lantern')
  // The gunwale is ten rows above the level a hull floats at.
  assert.equal(setting.place(map.entities.get('boat')).level, 155)
  assert.equal(plan.level, 145)
})

test('the width of an outline is found once and not on every frame', () => {
  const shape = new Silhouette(0, 0, (p) => p.rect('#fff', -7, -20, 19, 20))
  const [left, right] = shape.span
  assert.deepEqual([left, right], [-7, 11])
  shape.top = () => assert.fail('the outline was searched again')
  assert.deepEqual(shape.span, [left, right])
  assert.deepEqual(new Silhouette(0, 0, () => {}).span, [0, 0])
})

test('settled snow stays off the bed of a pool and lies on the banks', () => {
  const volume = {
    id: 'pool',
    region: 'r',
    kind: 'water',
    bounds: { left: 100, top: 150, right: 300, bottom: 200 },
  }
  const map = compileWorld(world({ volumes: [volume] }))
  const white = new Set()
  const view = { left: 0, top: 0, right: 480, bottom: 270 }
  snowcap({ rect: (_, x) => white.add(x) }, map, 'r', view, 1, 5)
  assert.ok(white.has(98) && white.has(300))
  assert.deepEqual(
    [...white].filter((x) => x >= 100 && x < 300),
    [],
  )
})

function frame(source, { x = 0, y = 0, hour = 12, steps = 0 } = {}) {
  const canvas = document.createElement('canvas')
  canvas.width = 480
  canvas.height = 270
  const { simulation, art } = projectOptions(source)
  const sim = createSimulation(compileWorld(source), simulation)
  sim.setHour(hour)
  for (let i = 0; i < steps; i++) sim.step({})
  const renderer = createRenderer(canvas, { markers: false, ...art })
  renderer.setView({ region: 'r', x, y })
  renderer.draw(sim)
  return Buffer.from(canvas.getContext('2d').getImageData(0, 0, 480, 270).data)
}

test('a mounted lantern lights the air at its lifted height', (t) => {
  host(t)
  const brightest = (lift) => {
    const [on, off] = [true, false].map((lit) =>
      frame(
        world({
          entities: [
            lantern(300, {
              hermatic: { mount: { as: 'wall', lift }, states: [{ when: {}, set: { lit } }] },
            }),
          ],
        }),
        { hour: 23 },
      ),
    )
    const rows = []
    for (let y = 20; y < 200; y++) {
      // Clear of the lantern and its post.
      const i = 4 * (y * 480 + 314)
      rows.push(on[i] + on[i + 1] + on[i + 2] - off[i] - off[i + 1] - off[i + 2])
    }
    const most = Math.max(...rows)
    assert.ok(most > 0)
    const near = rows.flatMap((gain, i) => (gain === most ? [i + 20] : []))
    return near.reduce((sum, y) => sum + y, 0) / near.length
  }
  const [low, high] = [brightest(20), brightest(80)]
  assert.ok(low - high > 40, low + ' is lower than ' + high)
})

test('scenery in the middle distance stands on its own ground at every scroll position', (t) => {
  host(t)
  const far = (depth, lift) => ({
    id: 'far',
    kind: 'tower',
    surface: 'ground',
    x: 500,
    data: mounted('stand', lift, { depth }),
  })
  for (const [depth, lift] of [
    [0.3, 20],
    [0.4, 0],
    [0.7, 0],
  ]) {
    const place = (entities) => world({ region: { backdrop: 'ocean' }, entities })
    const at = 240 * (1 - depth) + 500 * depth
    let seen = 0
    for (let x = 0; x <= 700; x += 100) {
      const column = Math.round(at) - Math.round(x * depth)
      if (column < 40 || column > 440) continue
      seen++
      const [a, b] = [frame(place([far(depth, lift)]), { x }), frame(place([]), { x })]
      const differs = (u, v) => {
        const i = 4 * (v * 480 + u)
        return a.compare(b, i, i + 4, i, i + 4) !== 0
      }
      const rows = []
      // The grass of the near ground starts below 190.
      for (let v = 0; v < 190; v++) if (differs(column, v)) rows.push(v)
      assert.ok(rows.length > 20, 'the tower is drawn at ' + x)
      // One unbroken run from its roof through its foot into the islet below.
      const [top, bottom] = [rows[0], rows.at(-1)]
      assert.ok(rows.length >= (bottom - top + 1) * 0.97, 'no water shows under the tower at ' + x)
      const widest = Math.max(
        ...[4, 6, 8].map((up) => {
          let width = 0
          for (let u = 0; u < 480; u++) if (differs(u, bottom - up)) width++
          return width
        }),
      )
      assert.ok(widest > 54 * depth, 'the islet is wider than the tower at ' + x)
    }
    assert.ok(seen >= 3)
  }
})

const bed = (points) => ground('ground', points)
const supports = (source) => {
  const map = compileWorld(source)
  const under = new Undercroft(map, map.regions.get('r'))
  return { map, ...under.within(0, 1200, 270) }
}

test('a deck over water stands on posts that reach the bed, spaced by its length', () => {
  const pier = (right) =>
    ground(
      'pier',
      [
        [300, 120],
        [right, 120],
      ],
      'deck',
    )
  const water = {
    id: 'lake',
    region: 'r',
    kind: 'water',
    bounds: { left: 300, top: 140, right: 1200, bottom: 260 },
  }
  const shore = bed([
    [0, 120],
    [300, 120],
    [360, 230],
    [1200, 236],
  ])
  const { map, pillars, braces } = supports(world({ surfaces: [shore, pier(700)], volumes: [water] }))
  assert.ok(pillars.length >= 6)
  assert.equal(braces.length, 1, 'the landward end is braced into the bank')
  for (const { x, top, bottom, made } of pillars) {
    assert.equal(made, 'timber')
    assert.equal(top, 128)
    assert.equal(bottom, Math.round(heightAt(map.surfaces.get('ground'), x)))
  }
  const gaps = pillars.slice(1).map(({ x }, i) => x - pillars[i].x)
  assert.ok(Math.max(...gaps) <= 80)
  assert.ok(pillars.at(-1).x > 690 - 8, 'the open end is held')
  const short = supports(world({ surfaces: [shore, pier(520)], volumes: [water] }))
  assert.ok(short.pillars.length < pillars.length)

  // Every row of every post is painted, from the boards to the bed.
  const painted = new Set()
  const pixels = new Pixels({
    fillRect(x, y, w, h) {
      for (let u = x; u < x + w; u++) for (let v = y; v < y + h; v++) painted.add(u + ',' + v)
    },
  })
  drawSupports(pixels, palettes.coast, { pillars, braces })
  for (const { x, top, bottom } of pillars)
    for (let y = top; y <= bottom; y++) assert.ok(painted.has(x + ',' + y), x + ',' + y)
  assert.ok(painted.has('321,128') || painted.has('320,128'), 'the brace meets the boards')
})

test('the posts of a deck reach the water bed in the finished picture', (t) => {
  host(t)
  const pier = ground(
    'pier',
    [
      [0, 120],
      [480, 120],
    ],
    'deck',
  )
  const water = {
    id: 'lake',
    region: 'r',
    kind: 'water',
    bounds: { left: 0, top: 150, right: 1200, bottom: 260 },
  }
  const source = world({
    surfaces: [
      bed([
        [0, 230],
        [1200, 230],
      ]),
      pier,
    ],
    volumes: [water],
  })
  source.entities[0].surface = 'pier'
  const { pillars } = supports(source)
  const data = frame(source)
  const luma = (x, y) => data[4 * (y * 480 + x)] + data[4 * (y * 480 + x) + 1]
  for (const { x } of pillars.filter(({ x }) => x > 60 && x < 420))
    for (const y of [140, 180, 226])
      assert.notEqual(luma(x, y), luma(x + 24, y), 'the post at ' + x + ' shows at ' + y)
})

test('a block with air under it hangs from the roof or stands on pillars, and land needs neither', () => {
  const solid = (left, top, right, bottom) => ({
    id: 'block',
    region: 'r',
    kind: 'solid',
    bounds: { left, top, right, bottom },
  })
  const held = (volume, region) => supports(world({ volumes: [volume], region })).pillars
  const loose = held(solid(300, 100, 400, 120))
  assert.ok(loose.length >= 2)
  for (const { made, top, bottom } of loose) assert.deepEqual([made, top, bottom], ['stone', 120, 200])
  const hung = held(solid(300, 90, 400, 110), { kind: 'interior' })
  assert.ok(hung.length >= 2)
  for (const { made, top, bottom } of hung) assert.deepEqual([made, top, bottom], ['chain', 64, 90])
  assert.deepEqual(held(solid(300, 150, 400, 200)), [])
})

test('a cave plants its pillars, crystals and mounds on whatever the ground does', (t) => {
  host(t)
  const cave = (y) => {
    const points = [
      [0, y],
      [1200, y],
    ]
    const region = { kind: 'interior', backdrop: 'cave' }
    return frame(world({ region, surfaces: [ground('ground', points)] }))
  }
  const row = (data, y) => data.subarray(4 * 480 * y, 4 * 480 * (y + 1))
  // The band just above the floor holds the same feet at any depth.
  const [painted, lower] = [cave(200), cave(236)]
  const bare = (data, y) => {
    const colors = new Set()
    for (let x = 0; x < 480; x++)
      colors.add(
        row(data, y)
          .subarray(4 * x, 4 * x + 3)
          .toString('hex'),
      )
    return colors.size
  }
  assert.ok(bare(painted, 199) > 6)
  assert.ok(bare(lower, 235) > 6, 'something stands on the lowered floor')
})

test('a block hangs from a deck as it does from a roof', () => {
  const deck = ground(
    'deck',
    [
      [200, 60],
      [500, 60],
    ],
    'deck',
  )
  const volume = {
    id: 'block',
    region: 'r',
    kind: 'solid',
    bounds: { left: 300, top: 90, right: 400, bottom: 110 },
  }
  const { pillars } = supports(world({ surfaces: [ground(), deck], volumes: [volume] }))
  const chains = pillars.filter(({ made }) => made === 'chain')
  assert.ok(chains.length >= 2)
  for (const { top, bottom } of chains) assert.deepEqual([top, bottom], [69, 90])
})

const same = (a, b, [left, top, right, bottom]) => {
  for (let y = top; y < bottom; y++) {
    const [from, to] = [4 * (y * 480 + left), 4 * (y * 480 + right)]
    if (a.compare(b, from, to, from, to)) return false
  }
  return true
}

test('a pool has a bed of silt and stones with no turf or flowers', (t) => {
  host(t)
  const points = [
    [0, 200],
    [100, 200],
    [130, 240],
    [350, 240],
    [380, 200],
    [1200, 200],
  ]
  const water = {
    id: 'pool',
    region: 'r',
    kind: 'water',
    bounds: { left: 100, top: 205, right: 380, bottom: 250 },
  }
  const [dry, wet] = [[], [water]].map((volumes) =>
    frame(world({ surfaces: [ground('ground', points)], volumes })),
  )
  const greens = (data, left, right, y) => {
    let n = 0
    for (let v = y - 8; v < y + 4; v++)
      for (let x = left; x < right; x++) {
        const [r, g, b] = data.subarray(4 * (v * 480 + x))
        if (g > r * 1.25 && g > b * 1.25) n++
      }
    return n
  }
  assert.ok(greens(dry, 140, 340, 240) > 300, 'turf grows on a dry floor')
  assert.equal(greens(wet, 140, 340, 240), 0)
  assert.ok(greens(wet, 10, 90, 200) > 100, 'the bank keeps its turf')
})

test('a pool below the shoreline has one surface, not the water of the shore on top', (t) => {
  host(t)
  const points = [
    [0, 180],
    [100, 180],
    [130, 262],
    [350, 262],
    [380, 180],
    [1200, 180],
  ]
  const water = {
    id: 'pool',
    region: 'r',
    kind: 'water',
    bounds: { left: 100, top: 196, right: 380, bottom: 268 },
  }
  const place = (bottom) =>
    frame(
      world({
        region: { bounds: { left: 0, top: 0, right: 1200, bottom } },
        surfaces: [ground('ground', points)],
        volumes: [water],
      }),
    )
  // A deeper region puts the shoreline out of sight below the pool.
  assert.ok(same(place(270), place(700), [150, 205, 330, 238]))
})

test('raised art stays in view after the ground below it has left', (t) => {
  host(t)
  const tower = { id: 'tower', kind: 'tower', surface: 'ground', x: 300, data: mounted('stand', 160) }
  const region = { bounds: { left: 0, top: -600, right: 1200, bottom: 270 } }
  const [drawn, bare] = [[tower], []].map((entities) => frame(world({ region, entities }), { y: -330 }))
  // Its top reaches 260 pixels over the ground, which lies as far below this view.
  assert.ok(!same(drawn, bare, [270, 200, 330, 270]))
})

test('smoke in the distance rises while time passes', (t) => {
  host(t)
  const far = {
    id: 'far',
    kind: 'house',
    surface: 'ground',
    x: 300,
    data: mounted('stand', 0, { depth: 0.6 }),
  }
  // What the cottage changes in the sky above the ridge at a moment.
  const puffs = (steps) => {
    const [drawn, bare] = [[far], []].map((entities) => frame(world({ entities }), { steps }))
    const cells = []
    for (let y = 60; y < 130; y++)
      for (let x = 240; x < 310; x++) if (!same(drawn, bare, [x, y, x + 1, y + 1])) cells.push([x, y])
    return cells
  }
  const [now, later] = [puffs(0), puffs(90)]
  assert.ok(now.length > 10 && later.length > 10)
  assert.notDeepEqual(now, later)
})

test('a stone walk cut into steps is one piece of masonry', (t) => {
  host(t)
  const flight = ground(
    'flight',
    [
      [100, 150],
      [160, 150],
      [161, 134],
      [200, 134],
      [201, 118],
      [340, 118],
    ],
    'stone',
  )
  const land = ground('ground', [
    [0, 230],
    [1200, 230],
  ])
  const [built, bare] = [[land, flight], [land]].map((surfaces) => frame(world({ surfaces })))
  assert.ok(same(built, bare, [101, 140, 158, 149]), 'no arch shows over the lower tread')
  // The face of each riser reaches down to the tread below it.
  for (const [x, from, to] of [
    [163, 134, 158],
    [203, 118, 142],
  ])
    for (let y = from; y < to; y++)
      assert.ok(!same(built, bare, [x, y, x + 1, y + 1]), 'a gap under the step at ' + [x, y])
})
