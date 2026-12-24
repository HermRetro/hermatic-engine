import assert from 'node:assert/strict'
import { test } from 'node:test'
import { authoredOptions, buildAuthoredOptions, validateAuthored } from '../lib/authoring/index.js'
import { createRenderer } from '../lib/art/index.js'
import { createSimulation } from '../lib/simulation/index.js'
import { compileWorld } from '../lib/world/index.js'

function scene(hermatic) {
  return {
    version: 1,
    id: 'fixture',
    seed: 5,
    spawn: 'start',
    regions: [
      {
        id: 'hill',
        kind: 'outdoor',
        name: 'Hill',
        bounds: { left: 0, top: 0, right: 600, bottom: 270 },
      },
    ],
    surfaces: [
      {
        id: 'path',
        region: 'hill',
        points: [
          [0, 200],
          [600, 200],
        ],
      },
    ],
    entities: [
      { id: 'start', surface: 'path', x: 300, kind: 'spawn' },
      { id: 'keeper', surface: 'path', x: 300, kind: 'lamp', data: { hermatic } },
      { id: 'other', surface: 'path', x: 380, kind: 'lamp', label: 'Ordinary lamp' },
    ],
    links: [],
  }
}

test('unrelated game data remains opaque', () => {
  const world = scene()
  world.entities[1].data = { sprite: 'custom', dialogue: 42, roam: 20 }
  assert.deepEqual(authoredOptions(world), { art: {}, simulation: {} })
})

test('dialogue respects inventory, flags, overnight hours, locks and save state', () => {
  const world = scene({
    dialogue: [
      { flags: ['lit'], label: 'The light is on.' },
      { items: ['oil'], hours: [18, 6], label: 'Light the lamp', grants: ['lit'] },
      { items: ['oil'], label: 'Wait', reason: 'Return at dusk' },
      { label: 'Take oil', gives: ['oil'] },
    ],
  })
  const map = compileWorld(world)
  const sim = createSimulation(map, authoredOptions(world).simulation)
  sim.flags.add('oil')
  assert.equal(sim.step({ use: true }).label, 'Take oil')
  assert.ok(sim.inventory.has('oil'))
  sim.setHour(6)
  assert.equal(sim.step({ use: true }).reason, 'Return at dusk')
  assert.equal(sim.flags.has('lit'), false)
  sim.setHour(18)
  assert.equal(sim.action().label, 'Light the lamp')
  sim.setHour(1)
  assert.deepEqual(sim.step({ use: true }).grants, ['lit'])
  const restored = createSimulation(map, buildAuthoredOptions(world).simulation)
  restored.load(sim.save())
  assert.equal(restored.action().label, 'The light is on.')
  for (let i = 0; i < 50; i++) restored.step({ right: true })
  assert.equal(restored.action().label, 'Ordinary lamp')
})

test('unmatched dialogue hides the interaction and a match still honors base gates', () => {
  const world = scene({ dialogue: [{ hours: [9, 12], label: 'Enter' }] })
  world.entities[1].requires = ['ticket']
  const sim = createSimulation(compileWorld(world), authoredOptions(world).simulation)
  assert.equal(sim.action(), null)
  sim.setHour(9)
  assert.equal(sim.action().reason, 'Requires ticket')
  sim.flags.add('ticket')
  assert.equal(sim.action().label, 'Enter')
  sim.setHour(12)
  assert.equal(sim.action(), null)
})

const sprite = { colors: { a: 'grass', b: '#aabbcc' }, frames: [['a.'], ['.b']], ticks: 1 }
const light = { color: '#ffbb22', radius: 18, height: 8 }

test('animated pixels use the active palette, camera and reduced motion while preserving sibling lights', () => {
  const world = scene({ sprite, light })
  world.entities[0].data = { hermatic: { palette: { grass: '#bbccaa' } } }
  const sim = createSimulation(compileWorld(world))
  const draws = []
  const gradient = () => ({ addColorStop() {} })
  const ctx = {
    fillRect(...args) {
      draws.push([this.fillStyle, ...args])
    },
    createLinearGradient: gradient,
    createRadialGradient: gradient,
    save() {},
    restore() {},
  }
  ctx.canvas = { width: 480, height: 270, getContext: () => ctx }
  const renderer = createRenderer(ctx.canvas, authoredOptions(world).art)
  function draw() {
    draws.length = 0
    renderer.draw(sim)
  }
  draw()
  assert.ok(draws.some(([color, x, y]) => color === '#bbccaa' && x === 239 && y === 199))
  // The left and top edge of a glow and its width, or nothing.
  const glow = (color) => {
    const rows = draws.filter(([fill]) => fill === color)
    const least = (i) => Math.min(...rows.map((row) => row[i]))
    return rows.length ? [least(1), least(2), Math.max(...rows.map((row) => row[3]))] : undefined
  }
  assert.equal(glow('#ffbb22') ?? glow('#ff9a51'), undefined)
  sim.setHour(22)
  draw()
  assert.deepEqual(glow('#ffbb22'), [224, 176, 33], 'the authored light')
  assert.deepEqual(glow('#ff9a51'), [268, 107, 105], 'the sibling lamp')
  sim.step({})
  draw()
  assert.ok(draws.some(([color, x, y]) => color === '#aabbcc' && x === 240 && y === 199))
  renderer.setReducedMotion(true)
  renderer.setQuality('low')
  draw()
  assert.ok(draws.some(([color, x]) => color === '#bbccaa' && x === 239))
  assert.deepEqual(glow('#ffbb22'), [222, 174, 37])
  assert.deepEqual(glow('#ff9a51'), [268, 107, 105])
})

test('invalid authored fields have stable codes and JSON paths and reject unsafe color inputs', () => {
  for (const [entry, path, code] of [
    [{ script: 'run()' }, 'script', 'authored-field'],
    [{ palette: {} }, 'palette', 'authored-palette'],
    [{ sprite: { ...sprite, src: 'image.png' } }, 'sprite.src', 'authored-field'],
    [
      { sprite: { ...sprite, colors: { a: 'url(file)', b: 'grass' } } },
      'sprite.colors.a',
      'sprite-color',
    ],
    [{ sprite: { ...sprite, frames: [['x']] } }, 'sprite.frames[0][0]', 'sprite-pixel'],
    [{ sprite: { ...sprite, frames: [['a'], ['bb']] } }, 'sprite.frames[1][0]', 'sprite-width'],
    [{ sprite: { ...sprite, frames: Array(9).fill(['a']) } }, 'sprite.frames', 'sprite-frames'],
    [{ light: { ...light, radius: 129 } }, 'light.radius', 'light-radius'],
    [{ light: { ...light, flicker: 4 } }, 'light.flicker', 'light-flicker'],
    [{ light: { ...light, embers: 1.5 } }, 'light.embers', 'light-embers'],
    [{ dialogue: [{ label: 'Hello', hours: [6, 6] }] }, 'dialogue[0].hours', 'dialogue-hours'],
    [{ dialogue: [{ label: 'Hello', grants: [''] }] }, 'dialogue[0].grants', 'dialogue-ids'],
    [{ dialogue: [{ label: 'Hi' }, { label: 'Bye' }] }, 'dialogue[0]', 'dialogue-order'],
  ]) {
    const world = scene(entry)
    const [error] = validateAuthored(world)
    assert.equal(error.path, '$.entities[1].data.hermatic.' + path)
    assert.equal(error.code, code)
    assert.equal(error.severity, 'error')
    assert.throws(() => authoredOptions(world), new RegExp(code))
  }
})

test('world budgets include transparent cells and dialogue across actors', () => {
  const rows = Array(32).fill('.'.repeat(32))
  const long = { label: 'x'.repeat(128), reason: 'y'.repeat(128) }
  for (const [limit, entry] of [
    [64, { light }],
    [32, { sprite: { ...sprite, frames: Array(8).fill(rows) } }],
    [256, { dialogue: [long] }],
    [512, {}],
  ]) {
    const world = scene(entry)
    for (let i = 1; i < limit; i++) world.entities.push({ ...world.entities[1], id: 'lamp' + i })
    assert.deepEqual(validateAuthored(world), [])
    world.entities.push({ ...world.entities[1], id: 'overflow' })
    assert.equal(validateAuthored(world)[0].code, 'authored-limit')
  }
})
