import test from 'node:test'
import assert from 'node:assert/strict'
import {
  backdrops,
  createAudio,
  createRenderer,
  frameAt,
  hero,
  interiors,
  noise,
  palettes,
  Pixels,
} from '../lib/art/index.js'
import { compileWorld } from '../lib/world/index.js'
import { createSimulation } from '../lib/simulation/index.js'

function canvas2d(cache = true) {
  const commands = []
  const ctx = {
    fillStyle: '',
    globalAlpha: 1,
    save() {},
    restore() {},
    createLinearGradient() {
      return { addColorStop() {} }
    },
    createRadialGradient() {
      return { addColorStop() {} }
    },
    drawImage(_image, x, y) {
      commands.push(['image', x, y])
    },
    fillRect(...args) {
      commands.push([this.fillStyle, ...args])
    },
    clearRect() {},
    createImageData: (width, height) => ({
      width,
      height,
      data: new Uint8ClampedArray(width * height * 4),
    }),
    putImageData() {
      commands.push(['pixels'])
    },
  }
  ctx.canvas = {
    width: 480,
    height: 270,
    getContext: () => ctx,
    commands,
    ownerDocument: cache ? { createElement: () => canvas2d(false) } : undefined,
  }
  return ctx.canvas
}

function scene(seed = 1, extra = [], bottom = 270) {
  const bounds = { left: 0, top: 0, right: 10000, bottom }
  return createSimulation(
    compileWorld({
      version: 1,
      id: 'bay',
      seed,
      spawn: 'start',
      regions: [
        { id: 'coast', name: 'Bay', kind: 'outdoor', bounds },
        { id: 'inn', name: 'Inn', kind: 'interior', bounds },
      ],
      surfaces: [
        {
          id: 'ground',
          region: 'coast',
          points: [
            [0, 200],
            [500, 180],
            [10000, 202],
          ],
        },
        {
          id: 'stone',
          region: 'coast',
          points: [
            [130, 156],
            [210, 156],
          ],
          style: 'stone',
        },
        {
          id: 'deck',
          region: 'coast',
          points: [
            [240, 140],
            [260, 142],
          ],
          style: 'deck',
        },
        {
          id: 'boards',
          region: 'inn',
          points: [
            [0, 200],
            [10000, 200],
          ],
        },
      ],
      entities: [
        { id: 'start', surface: 'ground', kind: 'spawn', x: 255 },
        { id: 'key', surface: 'ground', kind: 'pickup', x: 255 },
        { id: 'shell', surface: 'ground', kind: 'pickup', x: 1355 },
        { id: 'bell', surface: 'boards', kind: 'bell', x: 55 },
        ...extra,
      ],
      links: [],
    }),
  )
}

test('pixel drawing rounds to the grid, mirrors opaque runs and leaves transparent cells alone', () => {
  const canvas = canvas2d()
  const pixels = new Pixels(canvas.getContext('2d'))
  pixels.sprite(['..xxo'], { x: 'blue', o: 'red' }, 0.6, 1.2, true)
  assert.deepEqual(canvas.commands, [
    ['blue', 2, 1, 2, 1],
    ['red', 1, 1, 1, 1],
  ])
  assert.equal(frameAt(['a', 'b'], 11, 6), 'b')
  assert.equal(frameAt(['a', 'b'], 12, 6), 'a')
  assert.equal(frameAt(['a', 'b'], 12, 6, false), 'b')
  assert.throws(() => frameAt([], 0, 1), RangeError)
  assert.throws(() => frameAt([1], 0, 0), RangeError)
  assert.equal(noise(-7, 14), noise(-7, 14))
  assert.notEqual(noise(-7, 14), noise(-7, 15))
})

test('free camera, projected coordinates and artist hooks follow visible, uncollected actors', () => {
  const sim = scene()
  const seen = []
  const canvas = canvas2d()
  const renderer = createRenderer(canvas, {
    artists: {
      pickup(frame, entity) {
        seen.push([entity.id, frame.region.id])
      },
      bell(frame, entity) {
        seen.push([entity.id, frame.region.id])
      },
    },
    hero() {
      seen.push('player')
    },
  })
  renderer.draw(sim)
  assert.equal(renderer.camera.x, 15)
  assert.deepEqual(seen, [['key', 'coast'], 'player'])
  seen.length = 0
  sim.step({ use: true })
  renderer.draw(sim)
  assert.deepEqual(seen, ['player'])
  renderer.setView({ x: 1200, y: -17 })
  renderer.draw(sim)
  assert.deepEqual(renderer.worldToScreen(1355, 178), { x: 155, y: 195 })
  assert.deepEqual(renderer.screenToWorld(155, 195), { x: 1355, y: 178 })
  assert.deepEqual(seen.at(-2), ['shell', 'coast'])
  seen.length = 0
  renderer.setView({ x: 0, y: 0, region: 'inn' })
  renderer.draw(sim)
  assert.deepEqual(seen, [['bell', 'inn']])
  assert.equal(sim.player.region, 'coast')
  renderer.setView(null)
  canvas.width = 280
  renderer.draw(sim)
  assert.equal(renderer.camera.x, 115)
})

test('large coordinates become local pixels before reaching the browser rasterizer', () => {
  const sim = scene()
  const canvas = canvas2d()
  const renderer = createRenderer(canvas, {
    foreground({ pixels, camera }) {
      pixels.rect('probe', camera.x + 71, camera.y + 29)
      pixels.rect('probe', camera.x + 72, camera.y + 30)
    },
  })
  for (const x of [-900000000, 900000000]) {
    renderer.setView({ x, y: -x })
    renderer.draw(sim)
    assert.deepEqual(
      canvas.commands.filter(([color]) => color === 'probe'),
      [
        ['probe', 71, 29, 1, 1],
        ['probe', 72, 30, 1, 1],
      ],
    )
    canvas.commands.length = 0
  }
  assert.throws(() => renderer.setView({ x: Infinity, y: 0 }), RangeError)
})

test('strip cache reuses stationary scenery, stays bounded on long trips, and releases references', () => {
  const sim = scene()
  const renderer = createRenderer(canvas2d())
  renderer.draw(sim)
  const first = renderer.stats()
  assert.ok(first.bytes > 0 && first.count > 0)
  renderer.draw(sim)
  assert.equal(renderer.stats().misses, first.misses)
  // Every strip and the grass on top of them.
  assert.ok(renderer.stats().hits >= first.count)
  for (let x = 0; x < 9000; x += 750) {
    renderer.setView({ x, y: 0 })
    renderer.draw(sim)
  }
  assert.ok(renderer.stats().count <= 32)
  assert.ok(renderer.stats().bytes <= 32 * 192 * 270 * 4)
  const before = renderer.stats()
  renderer.setQuality('low')
  assert.ok(renderer.stats().count > 0 && renderer.stats().count < before.count)
  assert.equal(renderer.stats().sprites, before.sprites)
  renderer.setView(null)
  renderer.draw(sim)
  assert.ok(renderer.stats().count <= 24)
  renderer.dispose()
  assert.equal(renderer.stats().bytes, 0)
})

test('drawing is deterministic without a DOM cache, does not advance the simulation, and reacts to time', () => {
  const sim = scene()
  const canvas = canvas2d(false)
  const renderer = createRenderer(canvas, { reducedMotion: true })
  const before = sim.save()
  function draw() {
    canvas.commands.length = 0
    renderer.draw(sim)
    return JSON.stringify(canvas.commands)
  }
  const morning = draw()
  assert.ok(morning.includes('#b9654d') && morning.includes('#dcb792'))
  assert.ok(morning === draw())
  assert.deepEqual(sim.save(), before)
  sim.step({})
  assert.ok(morning === draw())
  renderer.setReducedMotion(false)
  assert.ok(morning !== draw())
  renderer.setReducedMotion(true)
  sim.setHour(20)
  assert.ok(morning !== draw())
})

test('spatial cues attenuate, skip inaudible sources, cap polyphony and release nodes', () => {
  let disconnected = 0
  const nodes = {
    connect() {},
    disconnect() {
      disconnected++
    },
  }
  const voices = []
  const levels = []
  const stereo = { ...nodes, pan: { value: 0 } }
  const context = {
    state: 'running',
    currentTime: 5,
    createOscillator() {
      const voice = { ...nodes, frequency: { setValueAtTime() {} }, start() {}, stop() {} }
      voices.push(voice)
      return voice
    },
    createGain() {
      return {
        ...nodes,
        gain: {
          setValueAtTime() {},
          linearRampToValueAtTime(level) {
            levels.push(level)
          },
        },
      }
    },
    createStereoPanner: () => stereo,
  }
  const audio = createAudio(context)
  assert.equal(audio.play('pickup', { offset: 241 }), false)
  assert.equal(audio.play('door', { offset: -120 }), true)
  assert.equal(stereo.pan.value, -0.5)
  assert.equal(levels[0], 0.04)
  voices[0].onended()
  assert.equal(disconnected, 3)
  for (let i = 0; i < 8; i++) assert.equal(audio.play('step'), true)
  assert.equal(audio.play('step'), false)
  assert.equal(audio.play('locked'), true)
  assert.equal(voices[1].onended, null)
  assert.equal(disconnected, 6)
  context.currentTime += 1 // Some older contexts lose onended events.
  assert.equal(audio.play([144, 160, 192]), true)
  assert.equal(audio.play([144, -1]), false)
  assert.equal(disconnected, 30)
  delete context.createStereoPanner
  let ambient
  context.createBufferSource = () => (ambient = { ...nodes, start() {}, stop() {} })
  const stop = audio.loop({}, { volume: 0.3 })
  assert.equal(ambient.loop, true)
  stop()
  stop()
  assert.equal(disconnected, 32)
  audio.dispose()
  audio.dispose()
  assert.equal(disconnected, 35)
  assert.equal(audio.play('jump'), false)
})

test('large canvases hold the full working set and tall rooms reuse their wall tiles', () => {
  const sim = scene(1, [], 800)
  const canvas = canvas2d()
  const renderer = createRenderer(canvas)
  for (const [width, height] of [
    [640, 360],
    [480, 540],
    [1920, 270],
  ]) {
    Object.assign(canvas, { width, height })
    renderer.setView({ x: 183, y: 800 - height })
    renderer.draw(sim)
    const { misses } = renderer.stats()
    renderer.draw(sim)
    assert.equal(renderer.stats().misses, misses)
  }
  renderer.setView({ region: 'inn', x: 0, y: 408 })
  renderer.draw(sim)
  const { misses } = renderer.stats()
  for (let y = 409; y <= 417; y++) {
    renderer.setView({ region: 'inn', x: 0, y })
    renderer.draw(sim)
  }
  assert.equal(renderer.stats().misses, misses)
})

test('forest, cottage and tower reuse sprites and only illuminate the night', () => {
  const kinds = ['house', 'tower', 'lamp', ...Array(36).fill('tree')]
  const actors = kinds.map((kind, i) => ({ id: 'prop-' + i, kind, surface: 'ground', x: 52 + i * 10 }))
  const sim = scene(1, actors)
  const canvas = canvas2d()
  const renderer = createRenderer(canvas, { quality: 'low' })
  sim.setHour(12)
  renderer.draw(sim)
  const noon = renderer.stats()
  assert.ok(noon.sprites > 2 && noon.sprites <= 24, noon.sprites + ' sprites')
  canvas.commands.length = 0
  sim.step({})
  renderer.draw(sim)
  assert.equal(renderer.stats().misses, noon.misses)
  assert.ok(canvas.commands.length < 1500, 'A warm frame should blit trees instead of repainting them')
  sim.setHour(23)
  renderer.draw(sim)
  const night = renderer.stats()
  // Light tiles for each color and size appear only after dark.
  assert.ok(night.sprites > noon.sprites)
  renderer.draw(sim)
  assert.equal(renderer.stats().misses, night.misses)
  renderer.invalidate()
  assert.equal(renderer.stats().sprites, 0)
})

test('every backdrop fits the strip budget and only watered ones draw the tide', () => {
  const tide = (canvas) => canvas.commands.filter(([color]) => color === '#15395893').length
  for (const backdrop of [...backdrops, ...interiors]) {
    const sim = scene()
    const interior = interiors.includes(backdrop)
    const region = sim.map.regions.get(interior ? 'inn' : 'coast')
    region.backdrop = backdrop
    for (const quality of ['high', 'low']) {
      const canvas = canvas2d()
      const renderer = createRenderer(canvas, { quality })
      renderer.setView({ region: region.id, x: 0, y: 0 })
      renderer.draw(sim)
      const cold = renderer.stats()
      renderer.draw(sim)
      assert.equal(renderer.stats().misses, cold.misses, backdrop + ' repainted a cached strip')
      if (!interior)
        assert.equal(tide(canvas) > 0, ['lake', 'ocean', 'woods'].includes(backdrop), backdrop)
    }
  }
})

test('the hero tucks in a rise, reaches in a fall, braces on landing and kicks in water', () => {
  function pose(player) {
    const canvas = canvas2d(false)
    hero(
      new Pixels(canvas.getContext()),
      { player: { x: 40, y: 90, vx: 0, dir: 1, water: null, ...player } },
      0,
    )
    return JSON.stringify(canvas.commands)
  }
  const poses = [
    pose({ ground: 'ground', vy: 0, landing: 0 }),
    pose({ ground: null, vy: -300, landing: 0 }),
    pose({ ground: null, vy: 300, landing: 0 }),
    pose({ ground: 'ground', vy: 0, landing: 0.05 }),
    pose({ ground: null, vy: -300, landing: 0, water: 'pool' }),
  ]
  assert.equal(new Set(poses).size, 5)
})

test('the desert palette defines every color role', () => {
  assert.deepEqual(Object.keys(palettes.desert).sort(), Object.keys(palettes.coast).sort())
})

test('an offscreen canvas caches scenery and lights in a worker without a document', () => {
  const original = globalThis.OffscreenCanvas
  globalThis.OffscreenCanvas = class {
    constructor(width, height) {
      return Object.assign(canvas2d(false), { width, height })
    }
  }
  try {
    const sim = scene()
    sim.setHour(22)
    const renderer = createRenderer(new OffscreenCanvas(480, 270))
    renderer.draw(sim)
    const first = renderer.stats()
    assert.ok(first.count > 0 && first.sprites > 0)
    renderer.draw(sim)
    assert.equal(renderer.stats().misses, first.misses)
  } finally {
    if (original) globalThis.OffscreenCanvas = original
    else delete globalThis.OffscreenCanvas
  }
})

test('camera hooks track elapsed simulation ticks and suspend during explicit views', () => {
  const sim = scene()
  const observed = []
  const renderer = createRenderer(canvas2d(), {
    camera({ target, previous, elapsedTicks }) {
      observed.push([previous?.x, elapsedTicks])
      return { x: target.x + 8, y: target.y }
    },
  })
  renderer.draw(sim)
  assert.equal(renderer.camera.x, 23)
  sim.step({})
  sim.step({})
  renderer.draw(sim)
  renderer.setView({ x: 100, y: 0 })
  renderer.draw(sim)
  assert.equal(renderer.camera.x, 100)
  renderer.setView(null)
  renderer.draw(sim)
  assert.deepEqual(observed, [
    [undefined, 0],
    [23, 2],
    [undefined, 0],
  ])
})

test('doorway covers swap scenes once, ignore locks and respect motion settings', () => {
  const sim = scene()
  const canvas = canvas2d()
  const frames = []
  const renderer = createRenderer(canvas, {
    passage: () => ({
      style: 'door',
      ticks: 10,
      paint({ departing, cover, x }) {
        frames.push([departing, cover, x])
      },
    }),
  })
  const action = { id: 'start', label: 'Enter', to: 'bell', locked: false }
  renderer.draw(sim)
  renderer.travel(sim, { ...action, locked: true })
  renderer.draw(sim)
  assert.deepEqual(frames, [])
  renderer.travel(sim, action)
  for (let i = 0; i <= 10; i++) {
    renderer.draw(sim)
    sim.step({})
  }
  assert.equal(frames.length, 10)
  assert.equal(frames[0][1], 0)
  assert.equal(frames[4][0], true)
  assert.equal(frames[5][0], false)
  assert.equal(frames[5][1], 1)
  renderer.travel(sim, action)
  renderer.setReducedMotion(true)
  renderer.draw(sim)
  assert.equal(frames.length, 10)
  renderer.setReducedMotion(false)
  renderer.travel(sim, action)
  canvas.width = 481
  renderer.draw(sim)
  assert.equal(frames.length, 10)
  renderer.dispose()
})

test('invalid passage durations and cancelled transitions never replay the old scene', () => {
  const sim = scene()
  let ticks = 1
  const renderer = createRenderer(canvas2d(), {
    passage: () => ({ style: 'mist', ticks, paint: () => assert.fail('stale snapshot') }),
  })
  const action = { id: 'start', to: 'bell', locked: false, label: 'Enter' }
  renderer.draw(sim)
  for (ticks of [0, -1, 82.5, Infinity, NaN]) {
    renderer.travel(sim, action)
    renderer.draw(sim)
  }
  ticks = 60
  renderer.travel(sim, action)
  renderer.cancelTravel()
  renderer.draw(sim)
  renderer.dispose()
})

test('all passage styles paint a full cover at the seam without mutating simulation', () => {
  const sim = scene()
  for (const style of ['door', 'cave', 'mist', 'waterfall']) {
    const canvas = canvas2d()
    const renderer = createRenderer(canvas, { passage: () => ({ style, ticks: 2, color: '#abcdef' }) })
    renderer.draw(sim)
    renderer.travel(sim, { id: 'start', to: 'bell', locked: false, label: 'Enter' })
    sim.step({})
    const saved = sim.save()
    renderer.draw(sim)
    const covered = new Uint8Array(canvas.width * canvas.height)
    for (const [color, x, y, w, h] of canvas.commands) {
      if (color !== '#abcdef') continue
      for (let v = Math.max(0, y); v < Math.min(canvas.height, y + h); v++)
        covered.fill(
          1,
          v * canvas.width + Math.max(0, x),
          v * canvas.width + Math.min(canvas.width, x + w),
        )
    }
    assert.ok(covered.every(Boolean), style)
    assert.deepEqual(sim.save(), saved)
    renderer.dispose()
  }
})

test('skipping over the middle of a passage still covers the scene change', () => {
  const sim = scene()
  const frames = []
  const renderer = createRenderer(canvas2d(), {
    passage: () => ({ style: 'cave', ticks: 9, paint: ({ cover }) => frames.push(cover) }),
  })
  renderer.draw(sim)
  renderer.travel(sim, { id: 'start', to: 'bell', locked: false, label: 'Enter' })
  renderer.draw(sim)
  for (let i = 0; i < 6; i++) sim.step({})
  renderer.draw(sim)
  renderer.draw(sim)
  sim.step({})
  renderer.draw(sim)
  assert.deepEqual(frames.slice(0, 3), [0, 1, 1])
  assert.ok(frames[3] < 1)
  renderer.dispose()
})
