import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildAtlas } from '../games/world-404/build-atlas.js'
import {
  regions,
  ledges,
  byKey,
  start,
  branches,
  nearbyLocations,
  coinX,
  span,
} from '../games/world-404/atlas.js'
import { loadProgress, saveProgress, clearProgress } from '../games/world-404/progress.js'
import { upgradeCamp } from '../games/world-404/legacy.js'
import { sceneryWindow } from '../engine/core/stream.js'

test('A new trail can precede the current trails without moving their discoveries or passage exits', () => {
  const draft = structuredClone(regions)
  draft[0].trails.unshift({
    id: 'test-canopy',
    name: 'Test Canopy',
    style: 'pine-crown',
    from: -13,
    to: -9,
    rise: -280,
    offsets: [-30, -42, -26],
  })
  const next = buildAtlas(draft)
  const route = next.paths.get('Test Canopy')
  assert.equal(route.length, 5)
  const entrances = next.shafts.filter((s) => s.top.trail === 'Test Canopy')
  assert.deepEqual(
    entrances.map((s) => s.top),
    [route[0], route.at(-1)],
  )
  assert.ok(entrances.every((s) => !s.bottom.trail && s.bottom.ladder > 0))
  assert.equal(next.floorAt(route[1].x, 'Test Canopy'), route[1].y)
  assert.notEqual(next.byKey.get('pine-crown:0').id, byKey.get('pine-crown:0').id)
  for (const p of ledges) {
    const migrated = next.byKey.get(p.key)
    assert.deepEqual(
      [migrated.x, migrated.y, migrated.coin, migrated.cart, migrated.camp],
      [p.x, p.y, p.coin, p.cart, p.camp],
    )
    if (p.door !== null) {
      const other = next.ledges[migrated.door]
      assert.equal(other.key, ledges[p.door].key)
      assert.equal(other.door, migrated.id)
    }
  }
})

test('Invalid edits fail with the offending region, trail or passage', () => {
  for (const [edit, error] of [
    [(r) => r[1].start++, /Gap or overlap at sunset-lake/],
    [(r) => r[0].trails[0].offsets.pop(), /geometry for pine-crown/],
    [(r) => (r[0].trails[1].id = 'pine-crown'), /duplicate trail pine-crown/],
    [(r) => (r[0].passages[0].trail = 'missing'), /Invalid passage to missing/],
    [
      (r) => {
        r[0].trails[1].from = -15
        r[0].trails[1].to = -9
      },
      /Blocked ladder at column -15/,
    ],
    [(r) => (r[1].trails[0].cart = 'evergreen'), /repeated cartridge evergreen/],
  ]) {
    const draft = structuredClone(regions)
    edit(draft)
    assert.throws(() => buildAtlas(draft), error)
  }
})

test('Original campfire saves resolve all old location IDs and upgrade only on the next save', () => {
  const all = Array.from({ length: 216 }, (_, id) => id)
  const legacy = {
    coins: [1, 26, 113, 135, 148, 162, 176, 190, 203, 212],
    seen: all,
    fires: [24, 32, 104],
    carts: [0, 1, 2, 3, 4],
    bells: 3,
    restored: true,
    secret: false,
  }
  const keys = upgradeCamp(legacy).seen
  assert.equal(new Set(keys).size, all.length)
  for (const key of keys) assert.ok(byKey.has(key), key)
  const records = new Map([['hermretro.world404.camp.v1', JSON.stringify(legacy)]])
  const storage = {
    getItem: (key) => records.get(key),
    setItem: (key, value) => records.set(key, value),
    removeItem: (key) => records.delete(key),
  }
  const game = loadProgress(storage)
  assert.equal(records.size, 1)
  assert.equal(game.hero.ground, start)
  assert.equal(game.seen.size, 216)
  assert.equal(game.coins.size, legacy.coins.length)
  assert.equal(game.fires.size, 3)
  assert.equal(game.carts.size, 5)
  assert.ok(game.restored)
  assert.equal(saveProgress(game, storage), true)
  const saved = JSON.parse(records.get('hermretro.world404.camp.v2'))
  assert.deepEqual(saved.fires, ['main:0', 'main:8', 'main:80'])
  assert.deepEqual(saved.carts, ['evergreen', 'tide', 'ember', 'amethyst', 'starlight'])
  assert.ok(saved.coins.includes('pine-crown:shaft:0:1'))
  assert.ok(saved.coins.includes('star-rail:7'))
  assert.deepEqual(loadProgress(storage), game)
  clearProgress(storage)
  assert.equal(records.size, 0)
})

test('Camera strips retain relocated pickups, negative coordinates and original draw order', () => {
  for (const p of ledges) {
    for (const x of [p.x, coinX(p)]) {
      const local = nearbyLocations(x - 125, x + 125)
      assert.ok(local.includes(p))
      assert.ok(local.length < ledges.length / 2)
      assert.ok(local.every((item, i) => !i || item.id > local[i - 1].id))
    }
  }
})

test('Side trails build near the camera, stay warm on a turn and rebuild after a distant jump', () => {
  const built = []
  const visible = sceneryWindow(
    branches.map(({ name, left, right }) => ({
      left,
      right,
      build() {
        built.push(name)
        return name
      },
    })),
  )
  assert.deepEqual(built, [])
  assert.deepEqual(visible(0, 390), [])
  assert.deepEqual(built, ['Sunken Wharf'])
  assert.deepEqual(visible(300, 620), ['Sunken Wharf'])
  visible(-span / 2, 0)
  visible(300, 620)
  assert.deepEqual(built, ['Sunken Wharf'])
  assert.deepEqual(visible(7900, 8200), ['Star Rail'])
  assert.deepEqual(visible(300, 620), ['Sunken Wharf'])
  assert.deepEqual(built, ['Sunken Wharf', 'Star Rail', 'Sunken Wharf'])
})
