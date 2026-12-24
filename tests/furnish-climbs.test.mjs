import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ascent } from '../tools/cli/ascent.mjs'
import { explore } from '../tools/cli/explore.mjs'
import { analyze, journey } from '../tools/cli/expedition.mjs'
import { runScenario } from '../tools/cli/scenario.mjs'
import { compileWorld } from '../tools/project.mjs'
import { hall } from './support/hall.mjs'

const heads = { stairs: 350, steps: 350, ladder: 270, rope: 270, vine: 270, lift: 270 }

// The hall with something to find upstairs.
function house(via = 'stairs', edit = () => {}) {
  const world = hall()
  world.links[1].via = via
  world.entities.find(({ id }) => id === 'head').x = heads[via]
  world.entities.push({
    id: 'locket',
    surface: 'loft',
    x: 120,
    kind: 'pickup',
    label: 'Take locket',
    grants: ['locket'],
  })
  edit(world)
  return compileWorld(world)
}

for (const via of Object.keys(heads))
  test(`Playtests, the explorer and journeys climb a flight by ${via}`, () => {
    const map = house(via)
    const { sim } = runScenario(map, [
      { walk: 'house' },
      { use: 'house' },
      { walk: 'locket' },
      { use: 'locket' },
      { reload: true },
      { climb: 'foot' },
      { walk: 'door' },
      { use: 'door' },
      { has: 'locket' },
      { at: 'street' },
    ])
    assert.equal(sim.player.region, 'street')
    const found = explore(map, 'locket')
    assert.ok(found.found, JSON.stringify(found))
    const { stop, routes } = journey(map, {}, { target: 'locket' })
    assert.equal(stop, 'target-reached')
    const [{ steps }] = routes.items
    assert.ok(steps.some(({ input }) => input?.includes('up')))
    assert.ok(runScenario(map, steps).sim.player.ground === 'loft')
  })

test('A flight can be left half way up, saved there and climbed on', () => {
  const map = house()
  const { sim } = runScenario(map, [
    { walk: 'house' },
    { use: 'house' },
    { walk: 'foot' },
    { input: ['up'], ticks: 40 },
    { reload: true },
    { climb: 'head' },
  ])
  assert.equal(sim.player.ground, 'loft')
})

test('A walk from half way up a flight goes on or turns back', () => {
  for (const via of ['stairs', 'ladder'])
    for (const [id, ground] of [
      ['locket', 'loft'],
      ['door', 'floor'],
    ]) {
      const { sim } = runScenario(house(via), [
        { walk: 'house' },
        { use: 'house' },
        { walk: 'foot' },
        { input: ['up'], ticks: 60 },
        { reload: true },
        { rest: 3 },
        { walk: id },
      ])
      assert.equal(sim.player.ground, ground, via)
    }
})

test('A climb step names what is in its way', () => {
  const climb = (map, id) => () => runScenario(map, [{ walk: 'house' }, { use: 'house' }, { climb: id }])
  assert.throws(climb(house(), 'locket'), /locket/)
  const down = house('stairs', (world) => {
    Object.assign(world.links[1], { from: 'head', to: 'foot', bidirectional: false })
  })
  assert.throws(climb(down, 'head'), /head/)
  assert.equal(explore(down, 'locket').found, false)
  assert.equal(ascent(down, 'floor', 'loft'), null)
  assert.equal(ascent(down, 'loft', 'floor').length, 1)
})

test('A floor reached only by stairs is reachable, and its flight needs no prompt', () => {
  const { counts } = analyze(house())
  for (const code of [
    'unreachable-surface',
    'unreachable-entity',
    'nondefault-link',
    'crowded-doorways',
  ])
    assert.equal(counts[code], undefined, code)
})
