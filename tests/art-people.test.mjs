import test from 'node:test'
import assert from 'node:assert/strict'
import {
  activities,
  createRenderer,
  lanternLimit,
  lookFrom,
  palettes,
  Pixels,
  props,
} from '../lib/art/index.js'
import { bubbleFor, letter } from '../lib/art/bubble.js'
import { compose, framesIn } from '../lib/art/figure.js'
import { lookOf } from '../lib/art/looks.js'
import { bearingOf, People } from '../lib/art/people.js'
import { variantOf } from '../lib/art/landmarks.js'
import { projectOptions } from '../lib/authoring/index.js'
import { createSimulation } from '../lib/simulation/index.js'
import { compileWorld } from '../lib/world/index.js'
import { market, setOff, wardrobe } from './support/people.mjs'
import { host } from './support/raster.mjs'

const plain = { body: 'slim', hair: 'short', outfit: 'tunic' }
const someone = (look, more = {}) => ({
  id: 'ada',
  kind: 'npc',
  surface: 'road',
  region: 'fair',
  x: 100,
  y: 100,
  dir: 1,
  data: { hermatic: { look } },
  ...more,
})

/** Opaque cells by place, with their colors. Shadows are left out. */
function paint(actor, around, ticks = 1) {
  const cells = new Map()
  const ctx = {
    fillStyle: '',
    fillRect(x, y, w, h) {
      if (ctx.fillStyle.length > 7) return
      for (let i = x; i < x + w; i++)
        for (let j = y; j < y + h; j++) cells.set(i + ',' + j, ctx.fillStyle)
    },
  }
  const bearing = bearingOf(actor, around, ticks)
  new People().draw(new Pixels(ctx), palettes.coast, bearing, around, 0)
  return { cells, bearing }
}
const level = { ground: () => 100 }
const stances = [
  { stance: 'walk', activity: 'stand' },
  { stance: 'walk', activity: 'carry' },
  { stance: 'greet', activity: 'stand' },
  { stance: 'talk', activity: 'stand' },
  { stance: 'reach', activity: 'stand' },
  ...activities.map((activity) => ({ stance: 'activity', activity })),
]

test('the same look draws the same pixels, and every part of it changes the picture', () => {
  const picture = (look) => JSON.stringify([...paint(someone(look), level).cells])
  assert.equal(picture({ ...plain }), picture({ ...plain }))
  assert.equal(picture({ seed: 12 }), picture({ seed: 12 }))
  assert.equal(picture({ seed: 12 }), picture(lookFrom(12)))
  const seen = new Set(wardrobe.map(picture))
  // The plain look heads three of the lists.
  const distinct = new Set(wardrobe.map((look) => JSON.stringify(Object.entries(look).sort())))
  assert.equal(seen.size, distinct.size)
  assert.notEqual(picture(plain), picture({ ...plain, palette: { top: '#c2483f' } }))
})

test('a look read from a careless map still draws a person', () => {
  const look = lookOf(someone({ body: 'giant', hair: 'short', outfit: 'toString', hat: 'crown' }))
  assert.deepEqual([look.body, look.outfit, look.hat], ['slim', 'tunic', undefined])
  assert.ok(paint({ ...someone(plain), activity: 'juggle' }, level).cells.size > 150)
})

test('people with seeds side by side differ in silhouette', () => {
  const shape = (seed) => new Set(paint(someone({ seed }), level).cells.keys())
  for (let seed = 0; seed < 90; seed++) {
    const [a, b] = [shape(seed), shape(seed + 1)]
    const apart = [...a].filter((cell) => !b.has(cell)).length + [...b].filter((c) => !a.has(c)).length
    assert.ok(apart >= 24, `Seeds ${seed} and ${seed + 1} differ by ${apart} pixels`)
    assert.notEqual(lookFrom(seed).outfit, lookFrom(seed + 1).outfit)
  }
})

test('everyone stands on the ground in every frame, on level ground, slopes and stairs', () => {
  const grounds = {
    level: () => 100,
    up: (x) => Math.round(100 - (x - 100) * 0.5),
    down: (x) => Math.round(100 + (x - 100) * 0.7),
    stairs: (x) => 100 - 5 * Math.floor((x - 96) / 11),
  }
  for (const [name, ground] of Object.entries(grounds))
    for (const { stance, activity } of stances)
      for (let i = 0; i < 24; i++) {
        const x = 90 + i
        const actor = someone(wardrobe[(i * 7) % wardrobe.length], {
          x,
          y: ground(x),
          dir: i % 2 ? 1 : -1,
          activity,
          walking: stance === 'walk',
          greeting: stance === 'greet',
          working: stance === 'reach',
        })
        const around = { ground, talking: stance === 'talk' }
        const { cells } = paint(actor, around, 1 + i * 37)
        const at = `${stance} ${activity} on ${name}, frame ${i}`
        const seeds = [...cells.keys()].filter((cell) => {
          const [cx, cy] = cell.split(',').map(Number)
          return cy >= ground(cx) - 1
        })
        assert.ok(new Set(seeds.map((c) => c.split(',')[0])).size >= 3, at + ' leaves the ground')
        // Whatever is drawn is held up by something that reaches the ground.
        const held = new Set(seeds)
        for (const cell of held) {
          const [cx, cy] = cell.split(',').map(Number)
          for (let dx = -1; dx <= 1; dx++)
            for (let dy = -1; dy <= 1; dy++) {
              const next = cx + dx + ',' + (cy + dy)
              if (cells.has(next)) held.add(next)
            }
        }
        const water = '#bfe9ee'
        const loose = [...cells].filter(([cell, color]) => !held.has(cell) && color !== water)
        assert.equal(loose.length, 0, at + ' leaves something in the air')
      }
})

test('a planted foot stays where it is while the body passes over it', () => {
  const tread = (x) => {
    const { cells } = paint(someone(plain, { x, walking: true }), level)
    return [...cells.keys()].filter((c) => c.endsWith(',99')).map((c) => parseInt(c))
  }
  let steps = 0
  for (let x = 100; x < 148; x++) {
    const [before, after] = [tread(x), tread(x + 1)]
    // The sole that carries the weight is there in both frames.
    const still = before.filter((column) => after.includes(column)).length
    assert.ok(still >= 3, 'Slid at ' + x)
    if (after.some((column) => column > Math.max(...before))) steps++
  }
  assert.ok(steps >= 6, 'Only ' + steps + ' steps')
  const frames = new Set(
    Array.from({ length: 16 }, (_, i) =>
      JSON.stringify(
        [...paint(someone(plain, { x: 100 + i, walking: true }), level).cells].map(([cell, color]) => {
          const [x, y] = cell.split(',')
          return [x - i, y, color]
        }),
      ),
    ),
  )
  assert.ok(frames.size >= 6)
})

test('whatever is in use touches a hand', () => {
  const checks = [
    ...props.flatMap((prop) => [
      { look: { ...plain, prop }, stance: 'activity', activity: 'stand' },
      { look: { ...plain, prop, body: 'child' }, stance: 'walk', activity: 'stand' },
    ]),
    ...activities.map((activity) => ({ look: plain, stance: 'activity', activity })),
    ...activities.map((activity) => ({ look: plain, stance: 'walk', activity })),
  ]
  let tools = 0
  for (const { look, stance, activity } of checks) {
    const dressed = lookOf(someone(look))
    for (let frame = 0; frame < framesIn(stance, activity); frame++) {
      const { parts } = compose(dressed, stance, activity, frame)
      if (!parts.tool) continue
      tools++
      const width = 53
      const touches = [0, 1, -1, width, -width].some((step) =>
        parts.hand.some((color, i) => color && parts.tool[i + step]),
      )
      assert.ok(touches, `${look.prop ?? activity}, ${stance} frame ${frame}`)
    }
  }
  assert.ok(tools > 150)
})

test('a line reaches the water, or stays on the rod where there is none', () => {
  const angler = someone(plain, { activity: 'fish' })
  const water = (x) => (x >= 118 ? 130 : undefined)
  const { cells, bearing } = paint(angler, { ...level, water })
  assert.equal(bearing.cast.y, 130)
  assert.ok(cells.has(bearing.cast.x + ',129'))
  assert.equal(bearing.dir, 1)
  // With the water behind, the angler turns to it.
  assert.equal(bearingOf(angler, { ...level, water: (x) => (x < 80 ? 130 : undefined) }, 1).dir, -1)
  // On a bridge the line goes over the side, but only where there is no open water in reach.
  const deck = (near) => (x, above, aside) => (aside || x > near ? 130 : undefined)
  assert.equal(bearingOf(angler, { ...level, water: deck(Infinity) }, 1).cast.y, 130)
  assert.ok(bearingOf(angler, { ...level, water: deck(140) }, 1).cast.x > 140)
  const dry = bearingOf(angler, level, 1)
  assert.deepEqual([dry.cast, dry.activity, dry.look.prop], [undefined, 'stand', 'rod'])
})

test('someone at work keeps their bench, fire or easel on one side when greeted', () => {
  for (const activity of ['cook', 'paint', 'chop', 'tend', 'lean']) {
    const at = (dir, greeting) => bearingOf(someone(plain, { dir, activity, greeting }), level, 1).dir
    assert.equal(at(1, false), at(-1, true), activity)
  }
  // A cook turns to the fire beside them.
  for (const [hearth, dir] of [
    [82, -1],
    [118, 1],
  ])
    assert.equal(bearingOf(someone(plain, { activity: 'cook' }), { ...level, hearth }, 1).dir, dir)
  // Those with free hands wave, and nobody drops what they carry to do it.
  const stance = (activity) => bearingOf(someone(plain, { activity, greeting: true }), level, 1).stance
  assert.equal(stance('stand'), 'greet')
  assert.equal(stance('carry'), 'activity')
})

test('a seat or bed at the spot is used in place of a stool or roll', () => {
  const sitter = someone(plain, { activity: 'sit' })
  const { bearing, cells } = paint(sitter, { ...level, perch: 9 })
  assert.equal(bearing.hip, 91)
  assert.ok(cells.size < paint(sitter, level).cells.size)
})

test('reduced motion holds one still pose', () => {
  for (const { stance, activity } of stances) {
    const actor = someone(
      { seed: 4 },
      {
        activity,
        walking: stance === 'walk',
        greeting: stance === 'greet',
        working: stance === 'reach',
      },
    )
    assert.equal(bearingOf(actor, level, 0).frame, 0)
    const still = bearingOf({ ...actor, x: 100 }, level, 0)
    assert.equal(still.frame, bearingOf({ ...actor, x: 107 }, level, 0).frame)
  }
})

test('speech stays inside the view, ends at the head and keeps off the prompt', () => {
  const view = { width: 480, height: 270 }
  const text = 'The lamplighter is late again, and the ferry will not wait.'
  for (const x of [12, 60, 240, 440, 468]) {
    const bubble = bubbleFor(text, x, 150, view)
    assert.ok(bubble.left >= 0 && bubble.left + bubble.width <= view.width, 'x ' + x)
    assert.ok(bubble.top >= 0 && bubble.top + bubble.height < 150)
    assert.deepEqual(bubble.tip, { x, y: 149 })
  }
  assert.equal(bubbleFor(text, 490, 150, view), undefined)
  assert.equal(bubbleFor(text, 240, 20, view), undefined)
  const prompt = { left: 200, right: 220, top: 100, bottom: 140 }
  const moved = bubbleFor(text, 240, 150, view, prompt)
  assert.ok(moved.top + moved.height < prompt.top)
  assert.equal(bubbleFor(text, 210, 150, view, prompt), undefined)
  // The hero beside the speaker on higher ground keeps her head clear, tail or no tail.
  const hero = { left: 250, right: 268, top: 118, bottom: 150 }
  for (const x of [230, 259]) {
    const raised = bubbleFor(text, x, 150, view, undefined, hero)
    assert.ok(raised.top + raised.height < hero.top, 'x ' + x)
  }
  const both = bubbleFor(text, 240, 150, view, prompt, hero)
  assert.ok(both.top + both.height < prompt.top)
})

test('every printable character has a letter of its own, and accents fall back to the plain one', () => {
  const draw = (text) => {
    const cells = []
    letter(new Pixels({ fillRect: (...rect) => cells.push(rect.join()) }), '#000000', text, 0, 0)
    return cells.join(' ')
  }
  const letters = [...'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.,!?\'"-:;()/&%+']
  assert.equal(new Set(letters.map(draw)).size, letters.length)
  assert.equal(draw('é'), draw('e'))
  assert.equal(draw('’'), draw("'"))
  assert.equal(draw('☃'), draw('?'))
})

function shot(source, { hour = 22, story, prepare, x = 0, ...options } = {}) {
  const canvas = document.createElement('canvas')
  canvas.width = 480
  canvas.height = 270
  const { simulation, art } = projectOptions(source, story && { story })
  const sim = createSimulation(compileWorld(source), simulation)
  sim.setHour(hour)
  prepare?.(sim)
  const renderer = createRenderer(canvas, { markers: false, ...art, ...options })
  renderer.setView({ region: sim.player.region, x, y: 0 })
  renderer.draw(sim)
  const data = Buffer.from(canvas.getContext('2d').getImageData(0, 0, 480, 270).data)
  return { data, renderer, sim, canvas }
}

test('two runs of a busy green draw identical pixels at night', (t) => {
  host(t)
  const { world, story } = market()
  const run = () => shot(world, { story, x: 1430, prepare: (sim) => setOff(sim, 21) })
  const first = run()
  assert.ok(first.data.equals(run().data))
  // Drawing the frame again changes nothing and paints nothing new.
  const { misses } = first.renderer.stats()
  first.renderer.draw(first.sim)
  assert.equal(first.renderer.stats().misses, misses)
})

function row(
  count,
  {
    theme,
    lookAt = () => plain,
    points = [
      [0, 200],
      [1000, 200],
    ],
  } = {},
) {
  return {
    version: 1,
    id: 'row',
    seed: 5,
    spawn: 'start',
    regions: [
      {
        id: 'row',
        name: 'Row',
        kind: 'outdoor',
        ...(theme && { theme }),
        bounds: { left: 0, top: 0, right: 1000, bottom: 270 },
      },
    ],
    surfaces: [{ id: 'row', region: 'row', points }],
    entities: [
      { id: 'start', kind: 'spawn', surface: 'row', x: 980 },
      ...Array.from({ length: count }, (_, i) => ({
        id: 'p' + String(i).padStart(2, '0'),
        kind: 'npc',
        surface: 'row',
        x: 20 + i * 32,
        data: { hermatic: { look: lookAt(i) } },
      })),
    ],
    links: [],
  }
}

test('speech is drawn over the marks of others nearby', (t) => {
  host(t)
  const world = row(2)
  world.entities[2].label = 'A mark behind the speech'
  const speech = {
    id: 'row',
    locations: [{ id: 'here', spot: { entity: 'p00' } }],
    characters: [
      {
        id: 'p',
        actor: 'p00',
        schedule: [{ location: 'here' }],
        barks: [{ text: 'It is a long way.' }],
      },
    ],
  }
  const drawn = (markers) => shot(world, { hour: 12, story: speech, markers }).data
  const [marked, bare] = [drawn(true), drawn(false)]
  // Nothing of the mark over p01 shows in the lines of the bubble over p00.
  let covered = 0
  for (let y = 150; y < 185; y++)
    for (let x = 20; x < 60; x++) {
      const at = 4 * (y * 480 + x)
      if (bare.readUIntBE(at, 3) !== 0xfff5d9) continue
      covered++
      assert.equal(marked.readUIntBE(at, 3), 0xfff5d9, x + ',' + y)
    }
  assert.ok(covered > 100)
})

test('lanterns in the hand light the way, up to a budget of their own', (t) => {
  host(t)
  const lit = lanternLimit + 2
  const { data } = shot(row(lit, { lookAt: () => ({ ...plain, prop: 'lantern' }) }))
  const unlit = shot(row(lit)).data
  const glow = (i) => {
    let sum = 0
    // The ground just past the feet, where only the light can differ.
    for (let y = 203; y < 208; y++)
      for (let k = 0; k < 3; k++) {
        const at = 4 * (y * 480 + 20 + i * 32) + k
        sum += data[at] - unlit[at]
      }
    return sum
  }
  assert.ok(glow(1) > 60)
  assert.ok(glow(lit - 1) < glow(1) / 3, 'The last lantern is over the limit')
})

test('trees that choose for themselves suit the climate, and a chosen shape stays', () => {
  const grown = (theme) => {
    const count = {}
    for (let x = 0; x < 600; x++) {
      const shape = variantOf({ kind: 'tree', x }, false, 9, theme)
      count[shape] = (count[shape] ?? 0) + 1
    }
    return count
  }
  assert.deepEqual(Object.keys(grown('alpine')), ['pine'])
  const forest = grown('forest')
  assert.ok(forest.pine > 300 && !forest.orchard)
  assert.equal(Object.keys(grown('coast')).length, 4)
  const orchard = { kind: 'tree', x: 3, state: { variant: 'orchard' } }
  assert.equal(variantOf(orchard, false, 9, 'alpine'), 'orchard')
})

test('a tree in the snow draws, stands and is outlined as the pine it chose', (t) => {
  host(t)
  const world = row(0, { theme: 'alpine' })
  world.entities.push(
    ...Array.from({ length: 6 }, (_, i) => ({
      id: 't' + i,
      kind: 'tree',
      surface: 'row',
      x: 40 + i * 80,
    })),
  )
  const { data } = shot(world, { hour: 12 })
  for (let i = 0; i < data.length; i += 4)
    assert.ok(
      !(data[i] === 0xff && data[i + 1] === 0xa9 && data[i + 2] === 0x4f),
      'An orange in the snow',
    )
})

test('each climate grows its own plants, and no meadow flowers in snow or sand', (t) => {
  host(t)
  const petals = (theme) => {
    const { data } = shot(row(0, { theme }), { hour: 12 })
    let count = 0
    for (let i = 0; i < data.length; i += 4)
      if ((data[i] << 16) + (data[i + 1] << 8) + data[i + 2] === 0xffbf58) count++
    return count
  }
  assert.ok(petals('coast') > 0)
  assert.equal(petals('alpine'), 0)
  assert.equal(petals('desert'), 0)
})

test('at the end of a ledge nothing hangs over the edge', () => {
  const ground = (x) => (x < 104 ? 100 : undefined)
  for (const activity of activities)
    for (const dir of [1, -1])
      for (const id of ['ada', 'bo', 'cy']) {
        const { cells } = paint(someone(plain, { id, dir, activity }), { ground })
        const over = [...cells.keys()].map((cell) => cell.split(',').map(Number))
        // A hand or a hem may reach past the edge. Anything that stands on the ground may not.
        const past = over.filter(([x, y]) => x >= 108 && y >= 97)
        assert.deepEqual(past, [], `${activity} for ${id}, facing ${dir}`)
      }
  // On a post there is room for nobody's bench, only for them.
  const post = { ground: (x) => (Math.abs(x - 100) < 5 ? 100 : undefined) }
  assert.equal(bearingOf(someone(plain, { activity: 'paint' }), post, 1).activity, 'stand')
  assert.equal(bearingOf(someone(plain, { activity: 'sit' }), post, 1).seated, false)
})

test('work goes to the side that furniture leaves free, and a second kind to the other side', () => {
  const at = (around, activity = 'paint') =>
    bearingOf(someone(plain, { activity }), { ...level, ...around }, 1).dir
  assert.equal(at({ clear: (from, to) => Math.max(from, to) < 100 }), -1)
  assert.equal(at({ clear: (from, to) => Math.min(from, to) > 100 }), 1)
  assert.equal(at({ turned: true }), -at({}))
})

test('a sleeper lies along the bed, with the same look on a roll in a picture of its own', () => {
  const sleeper = someone(plain, { activity: 'sleep', x: 92 })
  const { bearing } = paint(sleeper, { ...level, perch: 11, bed: { x: 100, dir: 1 } })
  assert.deepEqual([bearing.x, bearing.dir, bearing.hip], [100, 1, 89])
  const drawn = []
  const canvas = () => {
    const ctx = { canvas: { width: 0, height: 0 }, fillRect() {}, clearRect() {} }
    ctx.canvas.getContext = () => ctx
    return ctx.canvas
  }
  const cache = {
    tile(_, id) {
      drawn.push(id)
      return canvas()
    },
  }
  const people = new People(cache)
  const p = new Pixels({ fillRect() {}, drawImage() {} })
  for (const around of [level, { ...level, perch: 11 }])
    people.draw(p, palettes.coast, bearingOf(sleeper, around, 1), around, 0)
  assert.equal(new Set(drawn).size, 2)
})

test('whoever serves stands behind the counter, which hides all below its top', () => {
  const server = someone(plain, { activity: 'serve' })
  const { cells, bearing } = paint(server, { ...level, counter: 81 })
  const rows = [...cells.keys()].map((cell) => Number(cell.split(',')[1]))
  assert.ok(Math.max(...rows) < 81)
  assert.ok(Math.min(...rows) < 68, 'The head and shoulders show')
  assert.equal(bearing.hip, 81)
  assert.ok(Math.max(...[...paint(server, level).cells.keys()].map((c) => +c.split(',')[1])) >= 99)
})

test('a fire on a floor burns in a pan, and seedlings grow in a box', () => {
  const drawn = (activity, around) => paint(someone(plain, { activity }), { ...level, ...around }).cells
  for (const activity of ['cook', 'tend'])
    assert.ok(drawn(activity, { floored: true }).size > drawn(activity, {}).size, activity)
  // Over a hearth the pot needs no coals.
  const coals = (cells) => [...cells.values()].includes('#ffc95e')
  assert.ok(coals(drawn('cook', { floored: true })))
  assert.ok(!coals(drawn('cook', { floored: true, hearth: 110 })))
  // A stove has the pot on its hob, so none stands on the floor.
  const iron = (cells) => [...cells.values()].includes('#77749a')
  assert.ok(iron(drawn('cook', { floored: true, hearth: 110 })))
  assert.ok(!iron(drawn('cook', { floored: true, hearth: 110, hob: true })))
})

test('a careless look or seed still draws, and speech keeps still while a head nods', () => {
  for (const look of ['tall', 7, true, { seed: 'x' }, { seed: NaN }, { seed: Infinity }])
    assert.ok(paint(someone(look), level).cells.size > 150, String(look))
  const people = new People()
  for (const { stance, activity } of stances) {
    const actor = someone(plain, { activity, greeting: stance === 'greet', working: stance === 'reach' })
    const tops = Array.from({ length: 40 }, (_, i) => people.crown(bearingOf(actor, level, 1 + i * 9)))
    assert.equal(new Set(tops).size, 1, `${stance} ${activity}`)
  }
})

test('the things people work at stay behind when they go home', (t) => {
  host(t)
  const world = row(1)
  world.entities[1].x = 200
  const story = (hours) => ({
    id: 'row',
    locations: [
      { id: 'here', spot: { surface: 'row', x: 200 } },
      { id: 'far', spot: { surface: 'row', x: 900 } },
    ],
    characters: [
      {
        id: 'p',
        actor: 'p00',
        schedule: [{ ...(hours && { when: { hours } }), location: 'here', activity: 'paint' }].concat(
          hours ? { location: 'far' } : [],
        ),
      },
    ],
  })
  const canvas = (data) => {
    let count = 0
    for (let i = 0; i < data.length; i += 4)
      if ((data[i] << 16) + (data[i + 1] << 8) + data[i + 2] === 0xfff5d9) count++
    return count
  }
  const at = (hour) => canvas(shot(world, { hour, story: story([8, 11]) }).data)
  assert.ok(at(10) > 20)
  assert.equal(at(14), at(10))
  assert.ok(canvas(shot(world, { hour: 14 }).data) < 20)
})

test('lanterns out of sight take no light from those in view', (t) => {
  host(t)
  const world = row(lanternLimit + 14, { lookAt: () => ({ ...plain, prop: 'lantern' }) })
  world.entities.forEach((entity, i) => {
    // Most of the crowd is close enough to look for and too far to light the view.
    if (entity.kind === 'npc') entity.x = i <= lanternLimit + 12 ? 560 + i : 300 + i
  })
  const lit = shot(world)
  const none = shot({ ...world, entities: world.entities.filter(({ x }) => x > 500) })
  assert.ok(!lit.data.equals(none.data))
  const bright = (data) => data[4 * (204 * 480 + 330)]
  assert.ok(bright(lit.data) > bright(none.data) + 20)
})

test('kind art says how high its seat is', (t) => {
  host(t)
  const world = row(1)
  const sprite = { colors: { a: '#7a4740' }, frames: [Array(30).fill('a'.repeat(24))] }
  world.entities[1].x = 200
  world.entities.push({ id: 'throne', kind: 'chair', surface: 'row', x: 200 })
  const story = {
    id: 'row',
    locations: [{ id: 'here', spot: { entity: 'throne' } }],
    characters: [{ id: 'p', actor: 'p00', schedule: [{ location: 'here', activity: 'sit' }] }],
  }
  const drawn = (rest) =>
    shot({ ...world, art: { chair: { sprite, ...(rest && { rest }) } } }, { hour: 12, story }).data
  const top = drawn(undefined)
  assert.ok(!top.equals(drawn(8)))
  assert.ok(top.equals(drawn(30)))
})
