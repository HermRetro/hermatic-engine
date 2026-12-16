import test from 'node:test'
import assert from 'node:assert/strict'
import { paintClimate } from '@hermretro/hermatic-engine/rendering/climate'
import { createClimate } from '../lib/ecology/index.js'

function capture(frame, layers, width = 480, height = 270) {
  const calls = []
  const initial = {
    globalAlpha: 0.25,
    globalCompositeOperation: 'copy',
    imageSmoothingEnabled: true,
    fillStyle: 'red',
  }
  const ctx = {
    canvas: { width, height },
    ...initial,
    save() {},
    restore() {
      Object.assign(this, initial)
    },
    fillRect(x, y, w, h) {
      calls.push({ color: this.fillStyle, alpha: this.globalAlpha, x, y, w, h })
    },
    drawImage(source, sx, sy, sw, sh, x, y, w, h) {
      assert.ok(sx >= 0 && sy >= 0 && sx + sw <= source.width && sy + sh <= source.height)
      assert.equal(this.imageSmoothingEnabled, false)
      calls.push({ color: 'image', alpha: this.globalAlpha, sx, sy, x, y, w, h })
    },
  }
  paintClimate(ctx, frame, layers)
  for (const [key, value] of Object.entries(initial)) assert.equal(ctx[key], value)
  for (const { x, y, w, h, alpha } of calls) {
    assert.ok([x, y, w, h].every(Number.isInteger))
    assert.ok(alpha >= 0 && alpha <= 1 && w > 0 && h > 0)
  }
  return calls
}

test('a seasonal forecast and a region forecast render the same seeded snow, wet ledges and dusk', () => {
  const climate = createClimate(81, { seasonDays: 1, precipitation: { winter: 1 } })({
    day: 3,
    hour: 21,
  })
  assert.ok(climate.snowIntensity > 0)
  const zone = {
    night: Number(climate.night),
    wind: climate.wind,
    wet: climate.wetness,
    cover: climate.snow,
    snow: climate.snowIntensity,
  }
  const frame = { climate, seed: 218, time: 18.25 }
  const layers = { weather: true, shade: true, ledges: [{ left: 10, right: 380, y: 128 }] }
  const a = capture(frame, layers)
  assert.deepEqual(capture({ ...frame, climate: zone }, layers), a)
  assert.notDeepEqual(capture({ ...frame, seed: 194 }, layers), a)
  assert.ok(a.some((p) => p.color === '#e4f1ff'))
  assert.ok(a.some((p) => p.color === '#d8edfa'))
  assert.ok(capture({ ...frame, quality: 'low' }, layers).length < a.length / 2)
})

test('reduced motion keeps ambient effects fixed and suppresses transient rings', () => {
  const frame = { time: 0.5, climate: { wind: -1, rainIntensity: 1, night: 0.5 } }
  const layers = {
    rays: [{ x: 40, y: 20, width: 25, height: 100, sway: 19 }],
    lamps: [{ x: 42, y: 12, height: 110, sway: 9 }],
    weather: true,
    pools: [
      {
        left: 0,
        right: 480,
        y: 190,
        depth: 40,
        glintColor: 'ring',
        ripples: [{ x: 12, y: 204, start: 0 }],
      },
    ],
  }
  const moving = capture(frame, layers)
  assert.ok(moving.some((p) => p.color === 'ring'))
  assert.notDeepEqual(moving, capture({ ...frame, time: 99 }, layers))
  const still = capture({ ...frame, reducedMotion: true }, layers)
  assert.deepEqual(still, capture({ ...frame, time: 99, reducedMotion: true }, layers))
  assert.ok(!still.some((p) => p.color === 'ring'))
  assert.ok(still.every((p) => p.color !== 'image' || p.sx === p.x))
})

test('occlusion subtracts overlapping blockers and casts a widening shadow beyond the post', () => {
  const lamp = { x: 50, y: 0, width: 10, height: 80, spread: 40, bands: [[-1, 1]] }
  const blockers = [
    { left: 50, right: 53, top: 10, bottom: 15 },
    { left: 48, right: 51, top: 10, bottom: 15 },
  ]
  const layers = { lamps: [lamp], blockers }
  const frame = { climate: { night: true } }
  const light = capture(frame, layers)
  const lit = (x, y) => light.some((p) => p.x <= x && p.x + p.w > x && p.y === y)
  assert.ok(lit(50, 9))
  assert.ok(!lit(50, 10))
  assert.ok(!lit(52, 14))
  assert.ok(!lit(58, 70))
  assert.ok(lit(68, 70))
  assert.deepEqual(light, capture(frame, { ...layers, blockers: blockers.toReversed() }))
  assert.deepEqual(capture({}, layers), [])
  assert.deepEqual(capture(frame, { rays: [lamp] }), [])
})

test('a split pool clips reflections, ripples, ice and tint to authored world spans', () => {
  const camera = { x: -80, y: 33 }
  const mask = (y) => (y === 52 ? [] : [-100, -60, -49, -36])
  const pool = {
    left: -95,
    right: -35,
    y: 50,
    depth: 10,
    mask,
    tint: 'lake',
    ripples: [{ x: -61, y: 53, start: 0 }],
  }
  for (const frozen of [false, true]) {
    const layer = capture(
      { time: 0.5, camera, climate: { rainIntensity: 1 } },
      { pools: [{ ...pool, frozen }] },
    )
    assert.ok(layer.some((p) => p.color === 'image'))
    assert.ok(layer.some((p) => p.color === (frozen ? '#98d7f5' : 'lake')))
    for (const p of layer) {
      assert.ok(p.x >= 0 && (p.x + p.w <= 20 || (p.x >= 31 && p.x + p.w <= 44)))
      assert.ok(p.y >= 17 && p.y < 27 && p.y !== 19)
      if (p.color === 'image') assert.ok(p.sy < 17)
    }
    assert.equal(
      layer.some((p) => p.color === '#b9eaff'),
      !frozen,
    )
  }
})

test('waves cover every column once at both canvas edges, even for oversized shifts', () => {
  const pool = { left: 0, right: 16, y: 10, depth: 5, scale: 1 }
  for (const amplitude of [3, 50]) {
    for (const time of [Math.PI / 5, (3 * Math.PI) / 5]) {
      const calls = capture({ time }, { pools: [{ ...pool, amplitude }] }, 16, 20)
      for (let row = 10; row < 15; row++) {
        const strips = calls.filter((p) => p.y <= row && row < p.y + p.h)
        let x = 0
        for (const p of strips) {
          assert.equal(p.x, x)
          x += p.w
        }
        assert.equal(x, 16)
      }
      if (amplitude === 3) assert.ok(calls.some((p) => p.y === 10 && Math.abs(p.sx - p.x) === 3))
    }
  }
})

test('partially visible strips stay anchored to the waterline during vertical scrolling', () => {
  const layers = { pools: [{ left: 0, right: 16, y: 5, depth: 17, tint: 'lake' }] }
  for (const quality of ['high', 'low']) {
    const strips = capture({ quality }, layers).filter((p) => p.color === 'lake')
    for (const y of [4, 6, 8, 10, 21]) {
      const visible = strips
        .filter((p) => p.y + p.h > y)
        .map((p) => ({ ...p, y: Math.max(0, p.y - y), h: p.h - Math.max(0, y - p.y) }))
      const scrolled = capture({ quality, camera: { y } }, layers)
      assert.deepEqual(
        scrolled.filter((p) => p.color === 'lake'),
        visible,
      )
    }
  }
})

test('browser pools refresh a shared scratch band and leave explicit sources alone', (t) => {
  const copies = []
  const bands = []
  const original = globalThis.OffscreenCanvas
  const originalContext = globalThis.OffscreenCanvasRenderingContext2D
  t.after(() => {
    if (original) globalThis.OffscreenCanvas = original
    else delete globalThis.OffscreenCanvas
    if (originalContext) globalThis.OffscreenCanvasRenderingContext2D = originalContext
    else delete globalThis.OffscreenCanvasRenderingContext2D
  })
  globalThis.OffscreenCanvasRenderingContext2D = class {}
  globalThis.OffscreenCanvas = class {
    constructor(width, height) {
      this.width = width
      this.height = height
      bands.push(this)
    }
    getContext() {
      return {
        canvas: this,
        drawImage(source, ...args) {
          assert.equal(this.globalCompositeOperation, 'copy')
          copies.push(args)
        },
      }
    }
  }
  const pool = { left: 0, right: 24, y: 20, depth: 6, scale: 1, amplitude: 0 }
  const source = { width: 24, height: 48 }
  const pools = [pool, { ...pool, y: 30, depth: 3 }, { ...pool, y: 40, source }]
  const calls = capture({}, { pools }, 24, 48)
  assert.equal(bands.length, 1)
  assert.deepEqual(copies, [
    [0, 14, 24, 6, 0, 0, 24, 6],
    [0, 27, 24, 3, 0, 0, 24, 3],
  ])
  assert.deepEqual(
    calls.map((p) => p.sy),
    [5, 3, 1, 2, 0, 39, 37, 35],
  )
})

test('terrain deposition stays on the sampled surface and visits each visible column once', () => {
  let samples = 0
  const y = (x) => {
    samples++
    return 23 + (Math.floor(x / 2) % 3)
  }
  const layers = { ledges: [{ left: -1e9, right: 1e9, y }] }
  const wet = capture({ climate: { wetness: 1 } }, layers, 64, 32)
  assert.equal(samples, 64)
  for (const p of wet) for (let x = p.x; x < p.x + p.w; x++) assert.equal(p.y, y(x))
  const snow = capture({ climate: { snow: 1 } }, layers, 64, 32)
  for (const p of snow) for (let x = p.x; x < p.x + p.w; x++) assert.equal(p.y + p.h, y(x))
  assert.deepEqual(capture({}, layers), [])
})

test('wet weather obeys shelter edges, signed wind and viewport budgets', () => {
  const frame = { time: 100, climate: { rainIntensity: 1, wind: 1 } }
  const shelters = [{ left: 0, right: 240, top: 67, bottom: 180 }]
  const rain = capture(frame, { weather: { shelters } })
  assert.ok(rain.length > 0)
  assert.ok(rain.every((p) => p.x >= 240 || p.y >= 180 || p.y + p.h <= 67))
  assert.notDeepEqual(
    rain,
    capture({ ...frame, climate: { rainIntensity: 1, wind: -1 } }, { weather: { shelters } }),
  )
  assert.ok(capture(frame, { weather: true }, 3840, 2160).length <= 496)
  assert.ok(capture({ ...frame, quality: 'low' }, { weather: true }, 3840, 2160).length <= 56)
})

test('offscreen layers are culled before callbacks and camera errors fail early', () => {
  const fail = () => assert.fail('offscreen callback')
  const layers = {
    rays: [{ x: 1000, y: 10, height: 100 }],
    lamps: [{ x: 30, y: -400, height: 30, always: true }],
    ledges: [{ left: 500, right: 1000, y: fail }],
    pools: [{ left: 100, right: 160, y: 280, depth: 10, mask: fail }],
  }
  assert.deepEqual(capture({ climate: { snow: 1 } }, layers), [])
  assert.throws(() => capture({ camera: { x: Infinity } }, layers), RangeError)
  assert.deepEqual(capture({}, layers, 0, 0), [])
})

test('a bad artist callback cannot leak drawing state', () => {
  let restored = false
  const ctx = {
    canvas: { width: 10, height: 20 },
    save() {},
    restore() {
      restored = true
    },
  }
  assert.throws(
    () =>
      paintClimate(
        ctx,
        {},
        {
          pools: [
            {
              left: 0,
              right: 10,
              y: 10,
              depth: 5,
              mask() {
                throw Error('mask')
              },
            },
          ],
        },
      ),
    /mask/,
  )
  assert.equal(restored, true)
})
