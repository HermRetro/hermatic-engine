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
  assert.equal(get('unsupported-footprint').id, 'hall')
  assert.equal(get('unsupported-footprint').unsupported, 4)
  assert.equal(get('steep-footprint').id, 'tower')
  assert.equal(get('steep-footprint').cut, 30)
  assert.equal(get('steep-footprint').fill, 90)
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
  assert.deepEqual(footprint('door', true), [-13, 12])
  assert.deepEqual(footprint('door', false), [-34, 34])
  assert.equal(inspectSupport(map, map.entities.get('bird')), undefined)
  assert.deepEqual(inspectSupport(map, arch), { unsupported: 1, cut: 0, fill: 0, padding: 1 })
  assert.equal(analyze(map).counts['sprite-padding'], 1)
})
