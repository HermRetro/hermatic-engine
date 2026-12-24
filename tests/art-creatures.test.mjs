import assert from 'node:assert/strict'
import test from 'node:test'
import { creature, creaturePoses, Pixels } from '../lib/art/index.js'
import { critter, shine } from '../lib/art/ecology.js'
import { natures } from '../lib/world/species.js'
import { bodies, birds, posesOf, stands } from './support/bestiary.mjs'
import { host } from './support/raster.mjs'
import { outing } from './support/wildlife.mjs'

/** The cells one creature paints, as rows by column. */
function draw(options, tick = 0, ground) {
  const cells = new Map()
  const ctx = {
    fillRect(x, y, w, h) {
      for (let u = x; u < x + w; u++)
        for (let v = y; v < y + h; v++) cells.set(u + ',' + v, { x: u, y: v, color: ctx.fillStyle })
    },
  }
  const eyes = creature(new Pixels(ctx), { dir: 1, x: 100, y: 200, ...options }, tick, ground)
  return { cells: [...cells.values()], eyes, has: (x, y) => cells.has(x + ',' + y) }
}
const hill = (slope) => (x) => Math.round(200 + (x - 100) * slope)
/** Columns where a body meets the top of the ground, its outline on the row above or in the grass. */
const contacts = (cells, ground, gap = 1) => [
  ...new Set(cells.filter(({ x, y }) => y <= ground(x) && y >= ground(x) - gap).map(({ x }) => x)),
]
const hops = (body, pose) =>
  ['hare', 'frog', 'songbird'].includes(body) && ['walk', 'run'].includes(pose)

test('every body has art for every pose, and only birds fly', () => {
  for (const body of bodies)
    for (const pose of creaturePoses)
      assert.ok(draw({ body, pose }).cells.length > 30, body + ' has no picture to ' + pose)
  assert.deepEqual(Object.keys(natures).sort(), [...bodies].sort())
})

test('the feet of a standing body are on the ground at both ends, on slopes and at every size', () => {
  for (const body of bodies)
    for (const pose of posesOf(body).filter(stands))
      for (const size of [0.75, 1, 1.5])
        for (const slope of [-0.45, -0.2, 0, 0.2, 0.45])
          for (const dir of [1, -1]) {
            if (['walk', 'run'].includes(pose)) continue
            const ground = hill(slope)
            const { cells } = draw({ body, pose, size, dir }, 0, ground)
            const on = contacts(cells, ground)
            const name = [body, pose, size, slope, dir].join(' ')
            assert.ok(on.length >= 2, name + ' does not touch the ground')
            assert.ok(Math.min(...on) < 100 && Math.max(...on) > 100, name + ' stands on one end')
            for (const { x, y } of cells) assert.ok(y <= ground(x) + 2, name + ' sinks into the ground')
          }
})

test('some foot carries a body in every frame of a walk, and stays put while it does', () => {
  for (const body of bodies.filter((name) => !hops(name, 'walk')))
    for (const slope of [-0.4, 0, 0.4]) {
      const ground = hill(slope)
      let before
      for (let x = 60; x < 140; x++) {
        const { cells } = draw({ body, pose: 'walk', x, y: ground(x) }, 0, ground)
        const on = contacts(cells, ground, 0)
        assert.ok(on.length, body + ' walks on air at ' + x)
        if (before)
          assert.ok(
            on.some((at) => before.includes(at)),
            body + ' slides at ' + x,
          )
        before = on
      }
    }
})

test('a hop leaves the ground and comes back to it', () => {
  for (const body of bodies.filter((name) => hops(name, 'run'))) {
    const landed = []
    for (let x = 60; x < 140; x++)
      landed.push(contacts(draw({ body, pose: 'run', x }).cells, () => 200).length > 0)
    assert.ok(landed.includes(true) && landed.includes(false), body + ' never hops')
  }
})

test('claws close on a perch no wider than themselves', () => {
  for (const body of birds) {
    const { cells } = draw({ body, pose: 'perch' }, 0, (x) => (Math.abs(x - 100) < 5 ? 200 : undefined))
    assert.ok(contacts(cells, () => 200).length >= 2, body + ' floats over its perch')
  }
})

test('a swimmer shows nothing below the water', () => {
  for (const body of bodies)
    for (const tick of [0, 90, 150])
      for (const { y } of draw({ body, pose: 'swim' }, tick).cells)
        assert.ok(y <= 201, body + ' hangs under the surface')
})

test('size is held in whole pixels, a palette changes color alone, and facing mirrors', () => {
  const colors = (cells) => new Set(cells.map(({ color }) => color))
  const height = ({ cells }) => 201 - Math.min(...cells.map(({ y }) => y))
  const [small, plain, large] = [0.75, 1, 1.5].map((size) => draw({ body: 'fox', pose: 'sit', size }))
  assert.ok(height(small) < height(plain) && height(plain) < height(large))
  const arctic = draw({ body: 'fox', pose: 'sit', palette: { coat: '#ddeeff' } })
  assert.ok(colors(arctic.cells).has('#ddeeff') && !colors(plain.cells).has('#ddeeff'))
  assert.equal(arctic.cells.length, plain.cells.length)
  const back = draw({ body: 'fox', pose: 'sit', dir: -1 })
  for (const { x, y } of plain.cells) assert.ok(back.has(200 - x, y))
})

test('eyes shine in the reach of a lamp, and closed ones never do', () => {
  const lit = (pose, away) => {
    const { eyes } = draw({ body: 'cat', pose })
    const found = []
    const p = { rect: (...cell) => found.push(cell) }
    shine(p, 'cat', eyes, [{ x: 100 + away, y: 190, radius: 40 }])
    return found.length
  }
  assert.ok(lit('sit', 20))
  assert.equal(lit('sit', 120), 0)
  assert.equal(lit('sleep', 20), 0)
})

test('an animal is drawn where the simulation has it, with its feet on what it is on', () => {
  const kin = { body: 'owl', size: 1, palette: {} }
  const paint = (animal, ground) => {
    const cells = []
    const ctx = {
      fillRect(x, y, w, h) {
        for (let u = x; u < x + w; u++) for (let v = y; v < y + h; v++) cells.push({ x: u, y: v })
      },
    }
    critter(
      new Pixels(ctx),
      { tile: () => null },
      { id: 'o', species: 'owl', x: 100, y: 150, dir: 1, ...animal },
      kin,
      0,
      ground,
    )
    return Math.max(...cells.map(({ y }) => y))
  }
  assert.equal(
    paint({ activity: 'perch' }, () => 150),
    150,
  )
  // In the air it keeps to its path over any ground, and flies as well in fright.
  for (const ground of [200, 100, 60])
    assert.equal(
      paint({ activity: 'fly', flown: 0.5, y: 90 }, () => ground),
      paint({ activity: 'fly', flown: 0.5, y: 90 }, () => 300),
    )
  assert.ok(paint({ activity: 'fly', flown: 0.5, y: 90 }, () => 200) < 120)
  // One that runs from somebody keeps its feet on the ground.
  assert.ok(paint({ activity: 'flee', y: 140 }, () => 150) >= 150)
})

test('a bird leaves its perch, beats its wings and puts its feet down in turn', () => {
  const kin = { body: 'songbird', size: 1, palette: {} }
  const poses = [0.02, 0.5, 0.95].map((flown) => {
    const ids = []
    const cache = { tile: (p, id) => (ids.push(id), { width: 1 }) }
    const animal = { id: 'b', species: 'wren', x: 100, y: 150, dir: 1, activity: 'fly', flown }
    critter({ ctx: { drawImage() {} }, originX: 0, originY: 0 }, cache, animal, kin, 0, () => 150)
    return ids[0].split('/')[2]
  })
  assert.deepEqual(poses, ['takeoff', 'flap', 'land'])
})

test('a long walk takes a few tiles, each no larger than the body in it', () => {
  for (const body of bodies)
    for (const pose of ['walk', 'run'])
      for (const [slope, most] of [
        [0, 1],
        [0.3, 4],
      ]) {
        const [ids, sizes] = [new Set(), []]
        const cache = { tile: (p, id, width, height) => (ids.add(id), sizes.push(width, height), {}) }
        const p = { ctx: { drawImage() {} }, originX: 0, originY: 0 }
        const ground = hill(slope)
        for (let x = 0; x < 400; x++)
          creature(p, { body, pose, x, y: ground(x), size: 1.25 }, 0, ground, cache)
        assert.ok(
          ids.size <= 60 * most,
          `${body} needs ${ids.size} tiles to ${pose} on a slope of ${slope}`,
        )
        assert.ok(Math.max(...sizes) < 100, `${body} has a tile of ${Math.max(...sizes)} pixels`)
      }
})

test('two runs of a wood at night draw identical pixels', (t) => {
  host(t)
  const run = () => {
    const { sim, draw } = outing({ hour: 21.5 })
    for (let i = 0; i < 90; i++) sim.step({ right: true })
    return draw(60)
  }
  assert.ok(run().equals(run()))
})

test('a body that lies or sits keeps its shape on a steep bank', () => {
  const tall = (cells) => Math.max(...cells.map(({ y }) => y)) - Math.min(...cells.map(({ y }) => y))
  for (const body of ['frog', 'cat', 'hare'])
    for (const slope of [-1.6, 1.6]) {
      const flat = draw({ body, pose: 'rest' }).cells
      const steep = draw({ body, pose: 'rest' }, 0, hill(slope)).cells
      const across = Math.max(...flat.map(({ x }) => x)) - Math.min(...flat.map(({ x }) => x))
      assert.ok(tall(steep) <= tall(flat) + across / 2 + 1, `${body} is ${tall(steep)} tall on ${slope}`)
      assert.ok(contacts(steep, hill(slope), 2).length > 0, body + ' touches the bank')
    }
})
