import { test } from 'node:test'
import assert from 'node:assert/strict'
import { groundFor, bearings, footprint, inspectSupport } from '../lib/art/support.js'
import { compileWorld } from '../tools/project.mjs'
import { analyze } from '../tools/cli/expedition.mjs'
import { registerExpedition } from '../tools/mcp/expedition.mjs'

function region(id) {
  return { id, name: id, kind: 'outdoor', bounds: { left: -100, right: 500, top: -200, bottom: 500 } }
}
function surface(id, points, style = 'ground', region = 'vale') {
  return { id, region, points, style }
}
function scene(surfaces, props = []) {
  return compileWorld({
    version: 1,
    id: 'arches',
    seed: 1,
    spawn: 'start',
    regions: [region('vale'), region('other')],
    surfaces,
    entities: [
      { id: 'start', kind: 'spawn', surface: surfaces[0].id, x: surfaces[0].points[0][0] },
      ...props,
    ],
    links: [],
  })
}

test('Footings follow both directions across subpixel seams without snapping to nearby floors', () => {
  const map = scene([
    surface('ridge', [
      [0.75, 81],
      [10.25, 89],
    ]),
    surface('left', [
      [-40, 100],
      [0.25, 80],
    ]),
    surface('left-seam', [
      [0.25, 80],
      [0.75, 81],
    ]),
    surface(
      'distant',
      [
        [10.25, 89],
        [300, 90],
      ],
      'ground',
      'other',
    ),
    surface('right-seam', [
      [10.25, 89],
      [10.5, 90],
    ]),
    surface('right', [
      [10.5, 90],
      [12, 95],
      [20, 100],
    ]),
    surface('mismatch', [
      [20, 100.01],
      [140, 100],
    ]),
    surface('lower', [
      [-90, 180],
      [300, 180],
    ]),
  ])
  const sample = groundFor(map, map.entities.get('start'))
  assert.equal(sample(0), 80)
  assert.equal(sample(-40), 100)
  assert.equal(sample(-41), undefined)
  assert.equal(sample(1), 81)
  assert.equal(sample(11), 92)
  assert.equal(sample(19), 99)
  assert.equal(sample(20), undefined)
  assert.equal(sample(21), undefined)
  assert.equal(sample(0), 80)
})

test('A partial overhang and an interior gully are visible to CLI and MCP analysis', async () => {
  const map = scene(
    [
      surface('ridge', [
        [0, 100],
        [70, 100],
        [90, 70],
        [100, 100],
        [109, 190],
        [120, 100],
        [210, 100],
      ]),
    ],
    [
      { id: 'hall', kind: 'house', x: 30, surface: 'ridge', label: 'Enter' },
      { id: 'tower', kind: 'tower', x: 100, surface: 'ridge' },
    ],
  )
  const report = analyze(map)
  const get = (code) => report.findings.items.find((f) => f.code === code)
  assert.equal(get('floating-object').id, 'hall')
  assert.equal(get('floating-object').unsupported, 4)
  assert.equal(get('steep-footing').id, 'tower')
  assert.equal(get('steep-footing').cut, 30)
  assert.equal(get('steep-footing').fill, 90)
  let run
  registerExpedition((id, _, __, handler) => {
    if (id === 'world_analyze') run = handler
  }, {})
  assert.deepEqual(await run({ world: map.world }), report)
})

test('Only the bridge bearings need support and an authored platform can have one open end', () => {
  const map = scene(
    [
      surface('left', [
        [0, 100],
        [100, 100],
      ]),
      surface(
        'span',
        [
          [100, 100],
          [105, 100],
          [141, 180],
          [145, 100],
          [185, 100],
        ],
        'deck',
      ),
      surface('right', [
        [185, 100],
        [250, 100],
      ]),
      surface(
        'shelf',
        [
          [250, 100],
          [350, 105],
        ],
        'stone',
      ),
      surface(
        'platform',
        [
          [50, 20],
          [150, 20],
        ],
        'deck',
      ),
    ],
    [{ id: 'rail', kind: 'bridge', x: 141, surface: 'span' }],
  )
  assert.deepEqual(inspectSupport(map, map.entities.get('rail')), {
    unsupported: 0,
    cut: 0,
    fill: 0,
    padding: 0,
  })
  assert.deepEqual(
    analyze(map)
      .findings.items.filter((f) => f.code === 'open-platform-end')
      .map((f) => [f.id, f.ends]),
    [
      ['shelf', ['right']],
      ['platform', ['left', 'right']],
    ],
  )
})

test('Authored bases respect disconnected feet, animated frames, live edits and intentional flight', () => {
  const sprite = {
    colors: { x: '#333333' },
    frames: [
      ['xxxxxx', 'x...xx'],
      ['xxxxxx', 'xx...x'],
      ['xxxxxx', '......'],
    ],
  }
  const map = scene(
    [
      surface('road', [
        [0, 100],
        [80, 100],
      ]),
    ],
    [
      { id: 'custom', kind: 'arch', x: 2, surface: 'road', data: { hermatic: { sprite } } },
      { id: 'bird', kind: 'wildlife', x: 0, surface: 'road', data: { hermatic: { sprite } } },
      { id: 'hut', kind: 'house', x: 40, surface: 'road' },
    ],
  )
  const arch = map.entities.get('custom')
  assert.deepEqual(bearings(arch, false), [
    [-3, -2],
    [1, 2],
  ])
  assert.deepEqual(bearings(arch, false, sprite.frames[0]), [
    [-3, -3],
    [1, 2],
  ])
  assert.deepEqual(bearings({ ...arch, dir: -1 }, false, sprite.frames[0]), [
    [-3, -2],
    [2, 2],
  ])
  assert.deepEqual(bearings(map.entities.get('hut'), false, ['...x.']), [[1, 1]])
  assert.deepEqual(footprint('door', true), [-17, 17])
  assert.deepEqual(footprint('door', false), [-34, 34])
  assert.equal(inspectSupport(map, map.entities.get('bird')), undefined)
  assert.deepEqual(inspectSupport(map, arch), { unsupported: 1, cut: 0, fill: 0, padding: 1 })
  assert.equal(analyze(map).counts['sprite-padding'], 1)
})

const block = (id, left, top, right, bottom, region = 'vale', kind = 'solid') => ({
  id,
  region,
  kind,
  bounds: { left, top, right, bottom },
})
const flat = (id, left, right, y, style, region) =>
  surface(
    id,
    [
      [left, y],
      [right, y],
    ],
    style,
    region,
  )
// Deep air, with the floor far from the ledges above it.
function air(surfaces, props = [], volumes = [], art) {
  const { world } = scene([flat('floor', -100, 500, 480), ...surfaces], props)
  return compileWorld({ ...world, volumes, ...(art && { art }) })
}
const codes = [
  'floating-object',
  'floating-deck',
  'steep-footing',
  'buried-object',
  'floating-solid',
  'sprite-padding',
]
const support = (map) => analyze(map).findings.items.filter((f) => codes.includes(f.code))

test('A deck needs a bank, a block, the side of the region or something a post can stand on', () => {
  const plank = flat('plank', 100, 200, 100, 'deck')
  const floats = (surfaces, volumes) =>
    support(air([plank, ...surfaces], [], volumes)).some((f) => f.id === 'plank')
  const [found] = support(air([plank]))
  assert.equal(found.code, 'floating-deck')
  // The floor is 380 px down and a post reaches 160.
  assert.match(found.message, /"plank" in "vale" joins no bank.*Lower it 220 px.*reach "floor"/)
  assert.match(
    support(air([plank, flat('bank', 210, 500, 90)]))[0].message,
    /Run its right end to 210, 90 to meet "bank"/,
  )
  assert.ok(!floats([flat('bank', 200, 500, 100)]))
  assert.ok(!floats([flat('ledge', 120, 140, 250)]))
  assert.ok(floats([flat('ledge', 120, 140, 270)]))
  // Another plank only passes the question on.
  assert.ok(floats([flat('beside', 200, 300, 100, 'deck')]))
  assert.ok(!floats([flat('beside', 200, 500, 100, 'deck')]))
  assert.ok(!floats([], [block('pier', 140, 100, 160, 140)]))
  assert.ok(floats([], [block('low', 140, 300, 160, 340)]))
  // Water holds nothing up, but its bed does.
  assert.ok(!floats([], [block('pool', 90, 120, 210, 240, 'vale', 'water')]))
  assert.ok(floats([], [block('sea', 90, 120, 210, 480, 'vale', 'water')]))
})

test('A solid block is held from below, above or beside, or it floats', () => {
  const floats = (surfaces, volumes) =>
    support(air(surfaces, [], volumes)).filter((f) => f.code === 'floating-solid').length
  const slab = block('slab', 100, 100, 160, 120)
  assert.equal(floats([], [slab]), 1)
  assert.match(support(air([], [], [slab]))[0].message, /"slab" in "vale".*Lower it 200 px/)
  assert.equal(floats([], [slab, block('neighbour', 160, 90, 200, 130)]), 2)
  assert.equal(floats([], [slab, block('wall', 160, 90, 200, 500)]), 0)
  assert.equal(floats([flat('ground', 90, 200, 260)], [slab]), 0)
  assert.equal(floats([flat('ground', 160, 300, 110)], [slab]), 0)
  // A walkway along its top is carried by the block, not the other way round.
  assert.equal(floats([flat('walk', 100, 160, 100, 'stone')], [slab]), 1)
})

test('Objects past an edge, on a cliff or inside the earth name the shortest way out', () => {
  const map = air(
    [
      flat('ledge', 0, 200, 100),
      surface('cliff', [
        [240, 200],
        [300, 200],
        [320, 260],
        [400, 260],
      ]),
      flat('cellar', 0, 200, 330, 'stone'),
      flat('attic', 0, 200, 40, 'deck'),
    ],
    [
      { id: 'inn', kind: 'house', x: 180, surface: 'ledge' },
      { id: 'mill', kind: 'windmill', x: 310, surface: 'cliff' },
      { id: 'cask', kind: 'barrel', x: 100, surface: 'cellar' },
      { id: 'post', kind: 'sign', x: 60, surface: 'ledge' },
      { id: 'pine', kind: 'tree', x: 120, surface: 'ledge' },
    ],
    [block('wall', 50, 60, 70, 100)],
  )
  const messages = Object.fromEntries(support(map).map((f) => [f.id, [f.code, f.message]]))
  assert.deepEqual(Object.keys(messages).sort(), ['cask', 'inn', 'mill', 'post'])
  assert.equal(messages.inn[0], 'floating-object')
  assert.match(messages.inn[1], /hangs 15 px past the end of "ledge"\. Move it 15 px left to x 165/)
  assert.equal(messages.mill[0], 'steep-footing')
  assert.match(messages.mill[1], /Move it \d+ px (left|right) to x \d+/)
  const x = Number(/x (\d+)/.exec(messages.mill[1])[1])
  const moved = structuredClone(map.world)
  moved.entities.find((e) => e.id === 'mill').x = x
  assert.ok(!support(compileWorld(moved)).some((f) => f.id === 'mill'))
  assert.equal(messages.cask[0], 'buried-object')
  assert.match(messages.cask[1], /230 px deep inside "ledge"/)
  assert.match(messages.post[1], /deep inside "wall"\. Move it \d+ px/)
})

test('A lift needs a wall, a beam or something to stand on, and the fix is one the renderer accepts', () => {
  const lamp = (id, x, mount) => ({
    id,
    kind: 'lantern',
    x,
    surface: 'ledge',
    data: { hermatic: { mount } },
  })
  const props = [
    { id: 'inn', kind: 'house', x: 60, surface: 'ledge' },
    { id: 'cask', kind: 'barrel', x: 150, surface: 'ledge' },
    lamp('porch', 60, { as: 'wall', lift: 40, on: 'inn' }),
    lamp('stray', 108, { as: 'wall', lift: 40, on: 'inn' }),
    lamp('bare', 220, { as: 'wall', lift: 40 }),
    lamp('chain', 260, { as: 'hang', lift: 40 }),
    lamp('beam', 330, { as: 'hang', lift: 40 }),
    // The inn is rebuilt with narrower walls, which no longer reach this lamp.
    {
      id: 'rebuilt',
      kind: 'house',
      x: 460,
      surface: 'ledge',
      data: {
        hermatic: {
          states: [
            { when: { flags: ['built'] }, set: { variant: 'gabled' } },
            { when: {}, set: { variant: 'cottage' } },
          ],
        },
      },
    },
    lamp('eave', 429, { as: 'wall', lift: 28, on: 'rebuilt' }),
    lamp('perch', 150, { as: 'stand', lift: 19, on: 'cask' }),
    lamp('hover', 400, { as: 'stand', lift: 30 }),
    // Scenery in the distance stands on the painted ridge.
    { ...lamp('far', 420, { as: 'stand', lift: 0, depth: 0.5 }), kind: 'windmill' },
  ]
  const map = air([flat('ledge', 0, 500, 100), flat('loft', 300, 500, 0, 'deck')], props)
  const found = support(map)
  assert.deepEqual(
    found.map((f) => [f.code, f.id]),
    ['stray', 'bare', 'chain', 'eave', 'hover'].map((id) => ['floating-object', id]),
  )
  assert.match(found[1].message, /no wall behind it.*Name the building in "on"/)
  assert.match(found[2].message, /no beam, branch or roof above it/)
  const x = Number(/left to x (\d+)/.exec(found[0].message)[1])
  props.find((e) => e.id === 'stray').x = x
  assert.ok(!support(air([flat('ledge', 0, 500, 100)], props)).some((f) => f.id === 'stray'))
})

test('Art given to a kind is judged by its own base', () => {
  const art = {
    stall: { sprite: { colors: { k: '#29233e' }, frames: [Array(20).fill('k'.repeat(60))] } },
  }
  const at = (x) =>
    support(
      air([flat('ledge', 0, 200, 100)], [{ id: 'shop', kind: 'stall', x, surface: 'ledge' }], [], art),
    )
  assert.deepEqual(at(100), [])
  assert.match(at(180)[0].message, /"shop" in "vale" hangs 10 px past the end of "ledge"/)
})

test('A way in is judged by the width it is drawn at, indoors and out', () => {
  const entrance = (variant) => ({
    id: 'way',
    kind: 'entrance',
    x: 330,
    state: variant && { variant },
  })
  const half = (variant, interior) => bearings(entrance(variant), interior)[0][1]
  // A cave is left by a cave mouth and a room by a stairwell.
  assert.deepEqual(
    [false, true, 'cabin', 'cave'].map((interior) => half(undefined, interior)),
    [38, 22, 22, 38],
  )
  for (const interior of [false, true])
    assert.deepEqual(
      ['hillside', 'stair', 'cellar', 'stairwell'].map((variant) => half(variant, interior)),
      [38, 24, 22, 22],
    )
})

test('A cave mouth can be set into rising ground, but not on a ledge that falls away', () => {
  const codes = (points) => {
    const map = scene(
      [surface('hill', points)],
      [{ id: 'way', surface: 'hill', kind: 'entrance', x: 200 }],
    )
    return analyze(map)
      .findings.items.filter(({ id }) => id === 'way')
      .map(({ code }) => code)
  }
  const [flat, foot] = [
    [-100, 100],
    [216, 100],
  ]
  assert.deepEqual(codes([flat, foot, [260, 50], [500, 40]]), [])
  assert.deepEqual(codes([flat, foot, [260, 150], [500, 160]]), ['steep-footing'])
  // The opening itself still needs level ground.
  assert.deepEqual(codes([flat, [196, 100], [240, 40], [500, 40]]), ['steep-footing'])
})
