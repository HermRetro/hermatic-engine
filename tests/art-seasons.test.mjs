import assert from 'node:assert/strict'
import test from 'node:test'
import { landmark, palettes, Pixels } from '../lib/art/index.js'
import { foliage } from '../lib/art/ambient.js'
import { percher } from '../lib/ecology/perches.js'
import { compileWorld } from '../lib/world/index.js'
import { host } from './support/raster.mjs'
import { height, width } from './support/stage.mjs'
import { glade, outing } from './support/wildlife.mjs'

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
