import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { natures } from '../lib/world/species.js'
import { createSimulation, HZ } from '../lib/simulation/index.js'
import { compileWorld, heightAt } from '../lib/world/index.js'
import { wilds } from './support/wilds.mjs'

const everywhere = { left: -200, top: -400, right: 2000, bottom: 400 }
const day = 240 * HZ
const template = (name) => {
  const file = new URL(`../tools/library/templates/${name}.json`, import.meta.url)
  return { id: name, ...JSON.parse(readFileSync(file)).world }
}

/** Look at a world at many times without playing the hours between them. */
function visits(world) {
  const map = compileWorld(world)
  const sim = createSimulation(map)
  const start = sim.save()
  const at = (hours, region = map.world.regions[0].id) => {
    sim.load({ ...start, clock: Math.round((hours / 24) * day) })
    return sim.ecology.sample(everywhere, region).fauna
  }
  return { map, sim, at }
}
const only = (id, more) => (world) => {
  world.ecology.fauna = world.ecology.fauna.filter((animal) => animal.id === id)
  more?.(world, world.ecology.fauna[0])
}

test('no two animals on foot stand inside each other on any day of the year', () => {
  for (const world of [template('grove'), template('shore'), template('summit'), wilds()]) {
    const { at } = visits(world)
    const year = 4 * (world.ecology.seasonDays ?? 7)
    for (let hours = 0.1; hours < year * 24; hours += 0.75) {
      const standing = at(hours).filter(
        ({ body, activity }) => !natures[body].flies && !['walk', 'swim'].includes(activity),
      )
      for (const [i, one] of standing.entries())
        for (const other of standing.slice(0, i))
          assert.ok(
            Math.hypot(one.x - other.x, one.y - other.y) >= 14,
            `${one.id} and ${other.id} at hour ${hours.toFixed(1)} of ${world.id}`,
          )
    }
  }
})

test('an animal is up for exactly the hours of its species, whichever they are', () => {
  for (const hours of [
    [6, 20],
    [7, 12],
    [22, 5],
    [3, 4],
    [0, 23],
  ]) {
    const { at } = visits(
      wilds(
        only('ash', (world) => {
          world.species['silver-fox'].hours = hours
        }),
      ),
    )
    const [start, end] = hours
    const length = (end - start + 24) % 24
    for (let hour = 0.05; hour < 48; hour += 0.1) {
      const up = (hour - start + 48) % 24 < length
      const [fox] = at(24 + hour)
      if (!up) assert.equal(fox.activity, 'rest', `${hours} is up at ${hour.toFixed(2)}`)
    }
    const awake = Array.from({ length: 24 * 4 }, (_, i) => at(24 + i / 4)[0].activity !== 'rest')
    assert.ok(awake.includes(true), `${hours} never gets up`)
  }
})

test('a frog swims on top of its pond and sleeps on dry ground', () => {
  const { map, at } = visits(wilds(only('croak')))
  const path = map.surfaces.get('path')
  const pool = map.volumes.get('pool').bounds
  let [swam, slept] = [0, 0]
  for (let hours = 0; hours < 5 * 24; hours += 0.05) {
    const [frog] = at(hours)
    if (!frog) continue
    const ground = heightAt(path, frog.x)
    if (frog.activity === 'swim') {
      swam++
      assert.ok(Math.abs(frog.y - pool.top) <= 2, `Under water at hour ${hours}`)
      assert.ok(ground > pool.top, `Swims on land at hour ${hours}`)
    } else assert.ok(frog.y <= pool.top + 6, `${frog.activity} under water at hour ${hours}`)
    if (frog.activity === 'rest') {
      slept++
      assert.ok(ground <= pool.top, `Asleep in the water at hour ${hours}`)
    }
  }
  assert.ok(swam && slept)
})

test('a cat with no house lives in the open like other animals', () => {
  const { sim, at } = visits(
    wilds(
      only('tabby', (_, cat) => {
        cat.home = 'green'
        cat.migration = { summer: 'meadow' }
      }),
    ),
  )
  const seen = new Set()
  for (let hours = 0; hours < 8 * 24; hours += 0.5) {
    const [cat] = at(hours)
    assert.ok(cat, `Gone at hour ${hours}`)
    seen.add(cat.activity)
    if (hours >= 4 * 24) assert.ok(cat.x > 600, 'It has moved to the meadow for the summer')
  }
  assert.ok(seen.has('rest') && seen.has('walk'))
  for (let i = 0; i < 60; i++) sim.step({ right: true })
})

test('an owl with a burrow is out of sight there all day, and nobody meets it inside', () => {
  const { map, at } = visits(wilds(only('hoot')))
  const oak = map.entities.get('oak')
  let [gone, out] = [0, 0]
  for (let hours = 0; hours < 6 * 24; hours += 0.1) {
    const [owl] = at(hours)
    const hour = hours % 24
    if (!owl) gone++
    else {
      out++
      assert.ok(hour >= 17.9 || hour < 7.6, `Out at hour ${hour}`)
      const inside = Math.abs(owl.x - oak.x) < 6 && owl.y > oak.y - 60 && owl.y < oak.y - 20
      assert.ok(!inside || owl.activity === 'fly', `Sits inside the trunk at hour ${hour}`)
    }
  }
  assert.ok(gone > 6 * 100 && out > 6 * 60)
})

test('a gull lands on open water and keeps out from under a pier', () => {
  const pier = {
    id: 'pier',
    region: 'shore',
    style: 'deck',
    points: [
      [1090, 180],
      [1280, 180],
    ],
  }
  const swims = (change) => {
    const { at } = visits(
      wilds((world) => {
        only('gull-2')(world)
        change(world)
      }),
    )
    const xs = []
    for (let hours = 0; hours < 16 * 24; hours += 0.5)
      for (const { activity, x } of at(hours)) if (activity === 'swim') xs.push(x)
    return xs
  }
  assert.ok(swims(() => {}).length)
  for (const x of swims(({ surfaces }) => surfaces.push(pier)))
    assert.ok(x < 1090 || x > 1280, `Under the pier at ${x}`)
})
