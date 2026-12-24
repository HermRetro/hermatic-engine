import test from 'node:test'
import assert from 'node:assert/strict'
import { PixelCanvas } from '../tools/native/canvas.mjs'
import { createRenderer, lightLimit, palettes, skyColors } from '../lib/art/index.js'
import { nightfall } from '../lib/art/sky.js'
import { compileWorld } from '../lib/world/index.js'
import { createSimulation } from '../lib/simulation/index.js'
import { authoredOptions, validateAuthored } from '../lib/authoring/index.js'

// A reference for the six host calls behind the native canvas. Pixels are kept
// premultiplied as in the Rust raster, so the art is drawn exactly as the native
// player draws it: rectangles and images only.
function host(t) {
  const surfaces = new Map()
  const put = ({ width, pixels }, x, y, color, mode) => {
    const i = 4 * (y * width + x)
    const sa = color[3]
    const da = pixels[i + 3]
    for (let n = 0; n < 4; n++) {
      const s = color[n]
      const d = pixels[i + n]
      pixels[i + n] =
        mode === 1
          ? s
          : mode === 2
            ? Math.min(1, s + d)
            : mode === 3
              ? s * da + d * (1 - sa)
              : mode === 4
                ? d * (1 - sa)
                : mode === 5
                  ? s * da
                  : mode === 6 && n < 3
                    ? s * d + s * (1 - da) + d * (1 - sa)
                    : s + d * (1 - sa)
    }
  }
  const premultiplied = (r, g, b, a) => [r * a, g * a, b * a, a]
  globalThis.__resize = (id, width, height) =>
    surfaces.set(id, { width, height, pixels: new Float64Array(width * height * 4) })
  globalThis.__remove = (id) => surfaces.delete(id)
  globalThis.__fill = (id, x, y, w, h, rgba, mode) => {
    const surface = surfaces.get(id)
    const channel = (shift) => ((rgba >>> shift) & 255) / 255
    const color = premultiplied(channel(24), channel(16), channel(8), channel(0))
    for (let v = Math.max(0, y); v < Math.min(surface.height, y + h); v++)
      for (let u = Math.max(0, x); u < Math.min(surface.width, x + w); u++)
        put(surface, u, v, color, mode)
  }
  globalThis.__blit = (dst, src, sx, sy, sw, sh, dx, dy, dw, dh, alpha, mode, cx, cy, cw, ch) => {
    const target = surfaces.get(dst)
    const source = surfaces.get(src)
    const [left, right] = [Math.min(dx, dx + dw), Math.max(dx, dx + dw)]
    const [top, bottom] = [Math.min(dy, dy + dh), Math.max(dy, dy + dh)]
    for (let v = Math.max(top, cy, 0); v < Math.min(bottom, cy + ch, target.height); v++)
      for (let u = Math.max(left, cx, 0); u < Math.min(right, cx + cw, target.width); u++) {
        const a = sx + Math.floor(((u + 0.5 - dx) / dw) * sw)
        const b = sy + Math.floor(((v + 0.5 - dy) / dh) * sh)
        if (a < 0 || b < 0 || a >= source.width || b >= source.height) continue
        const i = 4 * (b * source.width + a)
        if (!source.pixels[i + 3] && mode !== 1 && mode !== 5) continue
        const color = [0, 1, 2, 3].map((n) => (source.pixels[i + n] * alpha) / 255)
        put(target, u, v, color, mode)
      }
  }
  globalThis.__read = (id, x, y, w, h) => {
    const { width, pixels } = surfaces.get(id)
    const bytes = new Uint8Array(w * h * 4)
    for (let v = 0; v < h; v++)
      for (let u = 0; u < w; u++) {
        const i = 4 * ((y + v) * width + x + u)
        const a = pixels[i + 3]
        for (let n = 0; n < 3; n++)
          bytes[4 * (v * w + u) + n] = Math.round(a ? (pixels[i + n] / a) * 255 : 0)
        bytes[4 * (v * w + u) + 3] = Math.round(a * 255)
      }
    return bytes
  }
  globalThis.__write = (id, x, y, w, h, bytes) => {
    const surface = surfaces.get(id)
    for (let v = 0; v < h; v++)
      for (let u = 0; u < w; u++) {
        const i = 4 * (v * w + u)
        const color = premultiplied(...[...bytes.subarray(i, i + 4)].map((c) => c / 255))
        if (x + u < surface.width && y + v < surface.height) put(surface, x + u, y + v, color, 1)
      }
  }
  const canvases = []
  globalThis.document = {
    createElement() {
      canvases.push(new PixelCanvas())
      return canvases.at(-1)
    },
  }
  t.after(() => {
    for (const node of canvases) node.dispose()
    for (const name of ['resize', 'remove', 'fill', 'blit', 'read', 'write'])
      delete globalThis['__' + name]
    delete globalThis.document
  })
}

function world({ lamp = 260, kind = 'outdoor', backdrop } = {}) {
  const bounds = { left: 0, top: 0, right: 2400, bottom: 270 }
  return {
    version: 1,
    id: 'lantern',
    seed: 5,
    spawn: 'start',
    regions: [{ id: 'field', name: 'Field', kind, bounds, ...(backdrop && { backdrop }) }],
    surfaces: [
      {
        id: 'ground',
        region: 'field',
        points: [
          [0, 200],
          [2400, 200],
        ],
      },
    ],
    entities: [
      { id: 'start', kind: 'spawn', surface: 'ground', x: 240 },
      { id: 'lamp', kind: 'lamp', surface: 'ground', x: lamp },
    ],
    links: [],
  }
}

function scene(map, options = {}, simulation = {}) {
  const canvas = document.createElement('canvas')
  canvas.width = 480
  canvas.height = 270
  const sim = createSimulation(compileWorld(map), simulation)
  const renderer = createRenderer(canvas, { markers: false, ...options })
  const pixels = () => canvas.getContext('2d').getImageData(0, 0, 480, 270).data
  return { canvas, sim, renderer, pixels }
}

const luminance = (data, i) => 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]

const at = (data, x, y) => [...data.subarray(4 * (y * 480 + x), 4 * (y * 480 + x) + 3)]

/** The pixels of one frame, after the hour is set and the simulation adjusted. */
function shot(map, hour, options, simulation, adjust = (sim) => sim) {
  const { sim, renderer, pixels } = scene(map, options, simulation)
  sim.setHour(hour)
  renderer.draw(adjust(sim))
  return pixels()
}

// Drawing calls only, for tests that count work instead of reading pixels.
function silence() {
  globalThis.__fill = globalThis.__blit = () => {}
}

// The most common color in a row, which skips stars, clouds and the moon.
function band(data, y) {
  const counts = new Map()
  for (let x = 0; x < 480; x++) {
    const [red, green, blue] = at(data, x, y)
    const color = (red << 16) | (green << 8) | blue
    counts.set(color, (counts.get(color) ?? 0) + 1)
  }
  return [...counts].sort((a, b) => b[1] - a[1])[0][0]
}
// Three rows near the middle of the upper bands, 157 rows deep in all.
const upper = [10, 32, 51]

// Compare a frame with and without the hero to find the pixels she covers,
// and how far they stand out from what is behind her.
function heroBrightness(map, hour) {
  const [a, b] = [shot(map, hour), shot(map, hour, { hero() {} })]
  let sum = 0
  let apart = 0
  let count = 0
  for (let i = 0; i < a.length; i += 4)
    if (a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2]) {
      sum += luminance(a, i)
      apart += Math.abs(luminance(a, i) - luminance(b, i))
      count++
    }
  assert.ok(count > 40, 'the hero is drawn')
  return { level: sum / count, contrast: apart / count }
}

test('the hero is darker at night, still stands out and brightens in lamplight', (t) => {
  host(t)
  const beside = world({ lamp: 262 })
  const away = world({ lamp: 2000 })
  const noon = heroBrightness(away, 12)
  const night = heroBrightness(away, 22)
  const lit = heroBrightness(beside, 22)
  assert.ok(night.level < noon.level * 0.85, night.level + ' is darker than ' + noon.level)
  assert.ok(night.contrast > 20, 'the hero stands out by ' + night.contrast)
  assert.ok(lit.level > night.level * 1.1, lit.level + ' is brighter than ' + night.level)
})

test('the night falls on the land to the top of the frame and leaves the sky its own colors', (t) => {
  host(t)
  const map = world({ lamp: 100 })
  const bounds = { left: 380, top: 0, right: 440, bottom: 200 }
  map.volumes = [{ id: 'cliff', region: 'field', kind: 'solid', bounds }]
  const [noon, night] = [shot(map, 12), shot(map, 22)]
  const colors = skyColors(palettes.coast, { hour: 22, night: 1, storm: 0 })
  assert.deepEqual(
    upper.map((y) => band(night, y)),
    colors.slice(0, 3),
  )
  // The same brick near the top and the foot of the cliff.
  for (const y of [6, 24, 186]) {
    assert.deepEqual(at(noon, 400, y), at(noon, 400, 186))
    assert.deepEqual(at(night, 400, y), at(night, 400, 186))
  }
  assert.ok(at(night, 400, 6)[0] < at(noon, 400, 6)[0] * 0.5)
})

test('a climate that holds night or day holds the sky and the land with it', (t) => {
  host(t)
  const held = shot(world(), 12, {}, { climate: () => ({ night: true }) })
  assert.deepEqual(
    upper.map((y) => band(held, y)),
    skyColors(palettes.coast, { hour: 22, night: 1, storm: 0 }).slice(0, 3),
  )
  const day = shot(world(), 23, {}, { climate: () => ({ night: false }) })
  assert.ok(Buffer.from(day.buffer).equals(Buffer.from(shot(world(), 12, {}, {}).buffer)) === false)
  assert.deepEqual(
    upper.map((y) => band(day, y)),
    skyColors(palettes.coast, { hour: 12, night: 0, storm: 0 }).slice(0, 3),
  )
  assert.deepEqual(at(day, 470, 262), at(shot(world(), 12), 470, 262))
})

test('distant land turns from its own colors through plum to ordered night blues', () => {
  const light = (hex) =>
    luminance(
      [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)),
      0,
    )
  for (const [name, palette] of Object.entries(palettes)) {
    const night = nightfall(palette, 1)
    for (const key of ['far', 'ridge', 'shadow', 'shore', 'haze']) {
      const [red, , blue] = [1, 3, 5].map((i) => parseInt(night[key].slice(i, i + 2), 16))
      assert.ok(blue > red * 1.2, name + ' ' + key + ' ' + night[key])
      assert.ok(light(night[key]) < light(palette[key]) * 0.8, name + ' ' + key + ' darkens')
    }
    const order = ['shore', 'shadow', 'ridge', 'far', 'haze'].map((key) => light(night[key]))
    assert.deepEqual(
      order,
      [...order].sort((a, b) => a - b),
      name + ' keeps its layers apart',
    )
  }
})

test('dusk warms the land for an hour and themes tint their own noon', (t) => {
  host(t)
  const warmth = (hour) => {
    const [red, , blue] = at(shot(world(), hour), 470, 262)
    return red / blue
  }
  assert.ok(warmth(18) > warmth(12) * 1.05 && warmth(18) > warmth(22) * 1.05)
  const top = (options, theme) => {
    const map = world()
    if (theme) map.regions[0].theme = theme
    return band(shot(map, 12, options), 10)
  }
  assert.notEqual(top({}, 'coast'), top({}, 'forest'))
  // A sky the game chose itself outweighs the hour, in any form the canvas reads.
  const chosen = top({ palette: { sky: '#ff0000' } })
  assert.ok(chosen >> 16 > 0xb0 && (chosen & 255) < 0x60, chosen.toString(16))
  assert.equal(top({ palette: { sky: 'red' } }), chosen)
  assert.equal(top({ palette: { sky: '#f00' } }), chosen)
  assert.throws(() => top({ palette: { sky: 'reddish' } }), /Palette color sky must be #RRGGBB/)
})

test('rain and falling snow hide the sun behind cloud, and the moon shows through', (t) => {
  host(t)
  // Above the centre of the noon sun and of the midnight moon, clear of their cloud lines.
  const body = (hour, simulation, adjust) =>
    at(shot(world({ backdrop: 'ocean' }), hour, {}, simulation, adjust), 240, 68)
  const wet = { climate: () => ({ weather: 'rain', rainIntensity: 1 }) }
  const snowing = (sim) => {
    const climate = { snow: 0, snowIntensity: 1, wind: 0 }
    const life = { climate, habitats: [], flora: [], fauna: [], tracks: [] }
    return Object.create(sim, { ecology: { value: { sample: () => life } } })
  }
  assert.deepEqual(body(12), [0xff, 0xdb, 0x91])
  for (const cloud of [body(12, wet), body(12, {}, snowing)])
    assert.ok(cloud[0] < 0xd0, 'an overcast sky ' + cloud)
  const moon = body(0, wet)
  assert.ok(luminance(moon, 0) > 80, 'a dimmed moon ' + moon)
})

test('a cabin window shows the sky of the hour', (t) => {
  host(t)
  const pane = (hour) => {
    const { sim, renderer, pixels } = scene(world({ kind: 'interior' }))
    renderer.setView({ x: 0, y: 0 })
    sim.setHour(hour)
    renderer.draw(sim)
    const data = pixels()
    // The upper pane of the window at x = 32, below the floor 200 - 112.
    const rows = []
    for (let y = 90; y < 118; y += 4)
      rows.push([...data.subarray(4 * (y * 480 + 40), 4 * (y * 480 + 40) + 3)])
    return rows
  }
  const [noon, dusk, night] = [pane(12), pane(18), pane(22)]
  assert.notDeepEqual(noon, night)
  assert.notDeepEqual(noon, dusk)
  assert.notDeepEqual(dusk, night)
  const level = (rows) => rows.reduce((sum, [r, g, b]) => sum + r + g + b, 0)
  assert.ok(level(night) < level(noon) * 0.6)
})

// Camera motion needs no pixels.
function blank() {
  const ctx = new Proxy(
    { globalAlpha: 1, createLinearGradient: () => ({ addColorStop() {} }) },
    { get: (target, key) => (key in target ? target[key] : () => {}) },
  )
  return (ctx.canvas = { width: 480, height: 270, getContext: () => ctx })
}

test('the camera eases toward the hero, settles on its target and snaps when easing would mislead', () => {
  const sim = createSimulation(compileWorld(world()))
  const renderer = createRenderer(blank(), { markers: false })
  const target = () =>
    Math.round(Math.max(0, Math.min(2400 - 480, sim.player.x - 240 + sim.player.vx * 0.15)))
  renderer.draw(sim)
  assert.equal(renderer.camera.x, target(), 'the first frame snaps')
  let lagged = false
  for (let i = 0; i < 40; i++) {
    sim.step({ right: true })
    sim.step({ right: true })
    renderer.draw(sim)
    lagged ||= renderer.camera.x < target() - 4
  }
  assert.ok(lagged, 'the camera trails a running hero')
  for (let i = 0; i < 200; i++) {
    sim.step({})
    sim.step({})
    renderer.draw(sim)
  }
  assert.equal(renderer.camera.x, target(), 'the camera settles')
  for (let i = 0; i < 60; i++) sim.step({ right: true })
  renderer.draw(sim)
  assert.equal(renderer.camera.x, target(), 'a jump in time snaps')
  renderer.setReducedMotion(true)
  sim.step({ right: true })
  renderer.draw(sim)
  assert.equal(
    renderer.camera.x,
    Math.round(sim.player.x - 240),
    'reduced motion snaps without looking ahead',
  )
  renderer.setView({ x: 33, y: 0 })
  renderer.draw(sim)
  assert.equal(renderer.camera.x, 33, 'an explicit view keeps priority')
})

test('a door, a respawn or a load within one region snaps the camera', () => {
  const map = world()
  map.entities.push(
    { id: 'west', kind: 'door', surface: 'ground', x: 300 },
    { id: 'east', kind: 'door', surface: 'ground', x: 1900 },
  )
  map.links = [{ id: 'shortcut', from: 'west', to: 'east', bidirectional: true }]
  const sim = createSimulation(compileWorld(map))
  const renderer = createRenderer(blank(), { markers: false })
  renderer.draw(sim)
  const start = sim.save()
  while (sim.action()?.id !== 'west') {
    sim.step({ right: true })
    renderer.draw(sim)
  }
  sim.step({ use: true })
  renderer.draw(sim)
  assert.equal(sim.player.x, 1900)
  assert.equal(renderer.camera.x, 1660, 'the far door is centered at once')
  sim.load({ ...start, tick: sim.tick })
  renderer.draw(sim)
  assert.equal(renderer.camera.x, 0, 'a load snaps')
})

test('the camera moves with the pose at any display rate', () => {
  for (const rate of [60, 75, 144, 165, 240]) {
    const sim = createSimulation(compileWorld(world()))
    const renderer = createRenderer(blank(), { markers: false })
    const pose = { ...sim.player }
    const presented = Object.create(sim, { player: { value: pose } })
    const seen = new Set()
    let previous = sim.player.x
    for (let i = 1; i < rate * 5; i++) {
      while (sim.tick < Math.floor((i * 120) / rate)) {
        previous = sim.player.x
        sim.step({ right: true })
      }
      const alpha = ((i * 120) / rate) % 1
      Object.assign(pose, sim.player, { x: previous + (sim.player.x - previous) * alpha })
      renderer.draw(presented, alpha)
      if (i > rate * 3) seen.add(Math.round(pose.x) - renderer.camera.x)
    }
    // Hero and camera round to whole pixels apart from each other, so one pixel can remain.
    assert.ok(Math.max(...seen) - Math.min(...seen) <= 1, rate + ' Hz: ' + [...seen])
  }
})

test('two runs of a lit night draw identical pixels', (t) => {
  host(t)
  const map = {
    ...world(),
    entities: [
      ...world().entities,
      { id: 'fire', kind: 'campfire', surface: 'ground', x: 330 },
      { id: 'cottage', kind: 'house', surface: 'ground', x: 120 },
    ],
  }
  const run = () => {
    const { sim, renderer, pixels } = scene(map)
    sim.setHour(21.5)
    for (let i = 0; i < 6; i++) {
      for (let j = 0; j < 7; j++) sim.step({ right: i < 3 })
      renderer.draw(sim)
    }
    return pixels()
  }
  const [first, second] = [run(), run()]
  assert.ok(Buffer.from(first.buffer).equals(Buffer.from(second.buffer)))
})

test('an authored bonfire flickers and throws embers, and its fields are validated', (t) => {
  host(t)
  const bonfire = { color: '#ff9a51', radius: 110, height: 10, flicker: 2.5, embers: 10 }
  const lit = (light) => {
    const map = world({ lamp: 300 })
    map.entities[1].data = { hermatic: { light } }
    return map
  }
  assert.deepEqual(validateAuthored(lit(bonfire)), [])
  for (const [field, code] of [
    [{ radius: 129 }, 'light-radius'],
    [{ flicker: 4 }, 'light-flicker'],
    [{ flicker: '2' }, 'light-flicker'],
    [{ embers: 17 }, 'light-embers'],
  ])
    assert.equal(validateAuthored(lit({ ...bonfire, ...field }))[0]?.code, code)
  const map = lit(bonfire)
  const { sim, renderer, pixels } = scene(map, authoredOptions(map).art)
  sim.setHour(22)
  renderer.draw(sim)
  const data = pixels()
  let sparks = 0
  for (let y = 100; y < 190; y++)
    for (let x = 280; x < 320; x++) {
      const i = 4 * (y * 480 + x)
      if (data[i] === 0xff && data[i + 1] === 0xdd && data[i + 2] === 0x87) sparks++
    }
  assert.ok(sparks >= 3, sparks + ' embers above the fire')
})

const fires = (count, light) => {
  const map = world({ lamp: 2300 })
  for (let i = 0; i < count; i++)
    map.entities.push({
      id: 'fire-' + i,
      kind: 'habitat',
      surface: 'ground',
      x: 60 + i * 45,
      data: { hermatic: { light: { color: '#ff9a5' + i, radius: 70, flicker: 3, ...light } } },
    })
  return map
}

test('breathing fires settle on a few light tiles', (t) => {
  host(t)
  silence()
  const tiles = (quality) => {
    const map = fires(8)
    const { sim, renderer } = scene(map, { ...authoredOptions(map).art, quality })
    sim.setHour(22)
    const counts = []
    for (let i = 0; i < 240; i++) {
      for (let j = 0; j < 9; j++) sim.step({})
      renderer.draw(sim)
      counts.push(renderer.stats().sprites)
    }
    return counts
  }
  const low = tiles('low')
  assert.equal(low.at(-1), low[0], 'low quality holds its tiles')
  // Two pools in the dark, and a glow for each fire.
  assert.equal(low[0], 2 + 8)
  const high = tiles('high')
  assert.equal(high.at(-1), 2 + 8 * 2 * 3, 'high quality breathes through three sizes of two glows')
})

test('lights of any size and number stay within a byte budget and the frame limit', (t) => {
  host(t)
  silence()
  let lights = []
  const { sim, renderer } = scene(world({ lamp: 2300 }), {
    foreground(frame) {
      for (const light of lights) frame.light({ x: 240, y: 120, ...light })
    },
  })
  sim.setHour(22)
  renderer.draw(sim)
  const still = renderer.stats()
  lights = [{ radius: NaN }, { radius: 0 }, { radius: 40, x: NaN }, { radius: -3 }]
  renderer.draw(sim)
  assert.equal(renderer.stats().sprites, still.sprites, 'a light without a size or place is ignored')
  lights = Array.from({ length: 200 }, (_, i) => ({ radius: 4, color: '#0000' + (i + 16).toString(16) }))
  renderer.setQuality('low')
  renderer.draw(sim)
  // The hero carries one light. Each other light has a color of its own and shares a pool.
  assert.equal(renderer.stats().sprites, still.sprites + 1 + lightLimit - 1)
  renderer.setQuality('high')
  for (let i = 0; i < 300; i++) {
    lights = [{ radius: 20 + i * 5, color: '#00' + (4096 + i).toString(16) }]
    renderer.draw(sim)
  }
  assert.ok(renderer.stats().bytes < still.bytes + 14 * 1024 * 1024, renderer.stats().bytes + ' bytes')
})

test('a light reaches into view before its source does', (t) => {
  host(t)
  const light = { color: '#ff9a51', radius: 128, height: 10, flicker: 0 }
  for (const [edge, reached] of [
    [420, true],
    [460, true],
    [500, false],
  ]) {
    const map = world({ lamp: 2300 })
    map.entities.push({ id: 'glow', kind: 'habitat', surface: 'ground', x: 300 })
    const lit = structuredClone(map)
    lit.entities.at(-1).data = { hermatic: { light } }
    const [dark, entity, hook] = [
      [map],
      [lit, authoredOptions(lit).art],
      [map, { foreground: (frame) => frame.light({ ...light, x: 300, y: 190 }) }],
    ].map(([map, options]) => {
      const { sim, renderer, pixels } = scene(map, options)
      sim.setHour(22)
      renderer.setView({ x: edge, y: 0 })
      renderer.draw(sim)
      return Buffer.from(pixels().buffer)
    })
    assert.ok(entity.equals(hook), 'no pop with the view at ' + edge)
    assert.equal(entity.equals(dark), !reached)
  }
})

test('low quality keeps four embers and one glow, and a house lights its own windows', (t) => {
  host(t)
  const map = {
    ...world({ lamp: 2300 }),
    entities: [
      ...world({ lamp: 2300 }).entities,
      { id: 'fire', kind: 'campfire', surface: 'ground', x: 330 },
      { id: 'cottage', kind: 'house', surface: 'ground', x: 120 },
    ],
  }
  const dark = Object.fromEntries(['fire', 'cottage'].map((id) => [id, () => {}]))
  const changed = (quality) => {
    const [lit, unlit] = [shot(map, 22, { quality }), shot(map, 22, { quality, entityLights: dark })]
    let sparks = 0
    for (let y = 120; y < 185; y++)
      for (let x = 290; x < 370; x++) {
        const color = at(lit, x, y).join()
        if (['255,221,135', '255,154,81', '201,83,63'].includes(color)) sparks++
      }
    return { sparks, window: [at(lit, 98, 180), at(unlit, 98, 180)].map((c) => luminance(c, 0)) }
  }
  const [low, high] = [changed('low'), changed('high')]
  assert.ok(low.sparks >= 1 && low.sparks <= 4, low.sparks + ' embers')
  assert.ok(high.sparks > low.sparks, high.sparks + ' embers')
  for (const { window } of [low, high]) assert.ok(window[0] > window[1] * 1.4, window.join(' over '))
})

test('a running dusk repaints the sky a few times a second and one layer of land at a time', (t) => {
  host(t)
  silence()
  let skies = 0
  globalThis.__write = (id, x, y, width) => void (skies += width === 480)
  const { sim, renderer } = scene(world({ lamp: 2300, backdrop: 'peaks' }))
  sim.setHour(17)
  renderer.draw(sim)
  let { misses } = renderer.stats()
  // Two hours of dusk last 20 seconds, drawn here at 60 frames a second.
  for (let i = 0; i < 1200; i++) {
    sim.step({})
    sim.step({})
    renderer.draw(sim)
    const { misses: now } = renderer.stats()
    // Four strips span the view. The hero's own light is painted once.
    assert.ok(now - misses <= 5, now - misses + ' tiles in one frame')
    misses = now
  }
  assert.ok(skies > 40 && skies < 90, skies + ' skies')
})
