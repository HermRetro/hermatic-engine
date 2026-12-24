import assert from 'node:assert/strict'
import test from 'node:test'
import { landmark, palettes, Pixels } from '../lib/art/index.js'
import { foliage } from '../lib/art/ambient.js'
import { shrub } from '../lib/art/ecology.js'
import { conifers, Horizon } from '../lib/art/scenery.js'
import { snowInks } from '../lib/art/snow.js'
import { percher } from '../lib/ecology/perches.js'
import { compileWorld } from '../lib/world/index.js'
import { host } from './support/raster.mjs'
import { height, stage, width } from './support/stage.mjs'
import { ecology, glade, outing } from './support/wildlife.mjs'

const green = palettes.forest
const [summer, autumn, winter, snow] = [
  ['summer', 0],
  ['autumn', 0],
  ['winter', 0],
  ['winter', 1],
].map(([season, snow]) => foliage(green, { season, snow }))

/** The cells of a tree in a palette, on level ground. */
function grown(tree, palette, variant) {
  const cells = new Map()
  const ctx = {
    fillRect(x, y, w, h) {
      for (let u = x; u < x + w; u++)
        for (let v = y; v < y + h; v++) cells.set(u + ',' + v, ctx.fillStyle)
    },
  }
  landmark(new Pixels(ctx), palette, tree, 0, false, 21, undefined, null, variant)
  return cells
}
const leafy = ['oak', 'orchard', 'poplar', 'hollow']

test('twigs show through a crown in winter, and it has shed its fruit', () => {
  for (const variant of leafy)
    for (const x of [100, 340, 700]) {
      const tree = { id: 't', kind: 'tree', x, y: 200 }
      const [full, bare, white] = [summer, winter, snow].map((c) => grown(tree, c, variant))
      const twigs = (cells) => [...cells.values()].filter((color) => color === '#29233e').length
      const leaves = (cells, c) =>
        [...cells.values()].filter((color) => [c.leaf, c.moss, c.grass, c.sunlit].includes(color)).length
      assert.ok(twigs(bare) > 1.4 * twigs(full), `${variant} shows no twigs`)
      assert.ok(leaves(bare, winter) < leaves(full, summer), `${variant} keeps its leaves`)
      assert.ok(leaves(white, snow) > 40, `${variant} has no snow on it`)
      if (variant === 'orchard')
        assert.deepEqual(
          [full, bare].map((cells) => [...cells.values()].includes('#ffa94f')),
          [true, false],
        )
    }
})

test('a pine stays green all year and carries snow', () => {
  const tree = { id: 't', kind: 'tree', x: 100, y: 200 }
  const [now, later, cold, white] = [summer, autumn, winter, snow].map((c) => grown(tree, c, 'pine'))
  assert.deepEqual(later, now)
  assert.deepEqual(cold, now)
  assert.ok([...white.values()].includes(green.leaf))
  assert.ok([...white.values()].filter((color) => color === '#ffffff').length > 80)
})

test('every place a bird can sit in a tree is there in winter too', () => {
  const world = glade()
  const trees = leafy.flatMap((variant, i) =>
    Array.from({ length: 24 }, (_, k) => ({
      id: variant + k,
      kind: 'tree',
      surface: 'path',
      x: 20 + k * 38 + i * 7,
    })),
  )
  world.entities.push(...trees)
  const map = compileWorld(world)
  const { tops } = percher(map)
  for (const { id } of trees) {
    const variant = id.replace(/\d+/, '')
    const tree = { ...map.entities.get(id), state: { variant } }
    for (const c of [winter, snow]) {
      const cells = grown(tree, c, variant)
      for (const { x, y } of tops(tree)) {
        const held = [-1, 0, 1].some((dx) => [0, 1, 2].some((dy) => cells.has(x + dx + ',' + (y + dy))))
        assert.ok(held, `A bird on ${id} would sit on air at ${x}, ${y}`)
      }
    }
  }
})

test('the ground turns with the season, and no flower opens in winter', (t) => {
  host(t)
  const colors = (days, more) => {
    const { sim, draw } = outing({ hour: 12, fauna: [], ...more })
    for (let i = 0; i < days; i++) sim.step({ waitHours: 24 })
    const pixels = draw(200)
    const found = new Map()
    for (let i = 0; i < width * height * 4; i += 4) {
      const color = '#' + pixels.toString('hex', i, i + 3)
      found.set(color, (found.get(color) ?? 0) + 1)
    }
    return found
  }
  const [now, fall, cold] = [0, 1, 2].map((days) => colors(days))
  assert.ok(now.get(green.grass) > 200)
  assert.ok(fall.get(autumn.grass) > 200 && (fall.get(green.grass) ?? 0) < 20)
  assert.ok((cold.get(green.grass) ?? 0) === 0)
  const flower = '#ff946d'
  assert.ok(now.has(flower) && !cold.has(flower))
})

/** The colors a kind is drawn in, by cell. */
function cells(kind, palette, variant, x = 100) {
  return grown({ id: 'it', kind, x, y: 200 }, palette, variant)
}

test('snow lies on roofs, rocks and lamps, and on nothing in a room', () => {
  const lies = (found) => [...found.values()].filter((color) => color === snowInks.lit).length
  for (const kind of ['house', 'rock', 'lamp', 'barrel', 'bench', 'windmill', 'well', 'fence']) {
    assert.equal(lies(cells(kind, winter)), 0, kind)
    assert.ok(lies(cells(kind, snow)) > 3, kind + ' stays bare in the snow')
  }
  const indoors = new Map()
  const ctx = { fillRect: (x, y) => indoors.set(x + ',' + y, ctx.fillStyle) }
  landmark(new Pixels(ctx), snow, { id: 'it', kind: 'barrel', x: 100, y: 200 }, 0, true, 21)
  assert.equal(lies(indoors), 0)
})

test('deep snow settles on a shrub, whatever its stage', () => {
  for (const stage of ['growing', 'dormant', 'wilted']) {
    const white = (snowed) => {
      const cells = new Map()
      const ctx = { fillRect: (x, y) => cells.set(x + ',' + y, ctx.fillStyle) }
      shrub(new Pixels(ctx), green, { x: 100, y: 200, stage }, snowed)
      return [...cells.values()].filter((color) => color === snowInks.lit).length
    }
    assert.equal(white(false), 0, stage)
    assert.ok(white(true) > 3, stage + ' stays bare in the snow')
  }
})

test('a cave mouth wears the grass of the season and a flower is gone by winter', () => {
  const has = (found, color) => [...found.values()].includes(color)
  assert.ok(has(cells('entrance', summer), summer.grass))
  assert.ok(has(cells('entrance', autumn), autumn.grass))
  assert.ok(!has(cells('entrance', autumn), summer.grass))
  const [bloom, stalk] = [summer, winter].map((c) => new Set(cells('flower', c).values()))
  assert.ok([...bloom].some((color) => !stalk.has(color)))
  assert.ok(cells('flower', winter).size < cells('flower', summer).size)
})

test('a flower is gone by winter in mountains and deserts too, where the ground keeps its colors', (t) => {
  host(t)
  for (const theme of ['alpine', 'desert', 'forest']) {
    const world = { ...glade({ theme, backdrop: 'peaks' }), ecology: { ...ecology, fauna: [] } }
    world.entities.push({ id: 'bloom', kind: 'flower', surface: 'path', x: 350 })
    const blooms = (days) => {
      const { draw } = stage(world, {
        prepare: (sim) => {
          for (let i = 0; i < days; i++) sim.step({ waitHours: 24 })
        },
      })
      return draw({ region: 'vale', x: 20, y: 20 }).includes(Buffer.from([0xff, 0x81, 0x95, 0xff]))
    }
    assert.ok(blooms(0), theme + ' in spring')
    assert.ok(!blooms(3), theme + ' in winter')
  }
})

test('snow lies on the woods behind a wooded shore', () => {
  const horizon = new Horizon()
  const [bare, deep] = [false, true].map((snowed) => horizon.shades(green, 0, snowed))
  for (const layer of ['far', 'near', 'shore']) {
    assert.equal(bare[layer].snow, undefined)
    assert.ok(deep[layer].snow)
    assert.notEqual(bare[layer].tone, deep[layer].tone, 'the strips are cached apart')
  }
  const drawn = (snow) => {
    const cells = new Map()
    const ctx = {
      canvas: { height: 270 },
      fillRect(x, y, w, h) {
        for (let u = x; u < x + w; u++)
          for (let v = y; v < y + h; v++) cells.set(u + ',' + v, ctx.fillStyle)
      },
    }
    conifers(new Pixels(ctx), 0, 200, 21, { color: green.near, spacing: 60, tall: 52, floor: 58, snow })
    return cells
  }
  const white = [...drawn('#ffffff')].filter(([, color]) => color === '#ffffff')
  assert.ok(white.length > 20 && ![...drawn().values()].includes('#ffffff'))
  // It lies inside the outline of the trees, which stay whole against a pale sky.
  const trees = drawn()
  for (const [cell] of white) {
    const [x, y] = cell.split(',').map(Number)
    assert.ok(trees.has(x - 1 + ',' + y) && trees.has(x + 1 + ',' + y), 'an edge is lost at ' + cell)
  }
})
