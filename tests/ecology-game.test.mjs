import assert from 'node:assert/strict'
import { test } from 'node:test'
import { projectOptions } from '../lib/authoring/index.js'
import { createSimulation, HZ } from '../lib/simulation/index.js'
import { compileWorld } from '../lib/world/index.js'
import { runScenario } from '../tools/cli/scenario.mjs'
import { ecology, meadow } from './support/meadow.mjs'

const world = meadow()
const view = world.regions[0].bounds

function game(events, extra) {
  const { simulation } = projectOptions(world, { ecology, simulation: extra })
  return createSimulation(compileWorld(world), {
    ...simulation,
    onEvent: (event) => events?.push(event),
  })
}

function walk(sim, x) {
  const input = x < sim.player.x ? { left: true } : { right: true }
  while (Math.abs(sim.player.x - x) > 3) sim.step(input)
  for (let i = 0; i < 30; i++) sim.step({})
}

test('an ecology sets the weather and offers its habitats, fruit and animals as prompts', () => {
  const events = []
  const sim = game(events)
  sim.setHour(13)
  assert.deepEqual(
    [sim.environment.weather, sim.ecology.sample(view).climate.season],
    ['clear', 'spring'],
  )
  assert.equal(sim.action(), null)

  walk(sim, 430)
  assert.deepEqual(sim.action(), { id: 'waste', label: 'Restore', locked: false, ecology: 'restore' })
  const stage = () => sim.ecology.sample(view).flora.find(({ id }) => id === 'husk').stage
  assert.equal(stage(), 'wilted')
  assert.deepEqual(sim.step({ use: true }), {
    id: 'waste',
    label: 'Restore',
    locked: false,
    ecology: 'restore',
  })
  assert.deepEqual([stage(), sim.action()], ['bloom', null])

  // Summer ripens the bramble. Picking it leaves the bush bare until it regrows.
  sim.step({ waitHours: 24 })
  sim.setHour(13)
  walk(sim, 150)
  assert.equal(sim.action().label, 'Pick')
  sim.step({ use: true })
  const bramble = () => sim.ecology.sample(view).flora.find(({ id }) => id === 'bramble').stage
  assert.equal(bramble(), 'picked')

  const pip = () => sim.ecology.sample(view).fauna.find(({ id }) => id === 'pip')
  // Running up to a hare puts it to flight. It comes back to whoever waits for it.
  assert.equal(pip().activity, 'flee')
  walk(sim, pip().x)
  // At the end of the land it can only stand and watch.
  assert.deepEqual([pip().x, pip().activity], [0, 'alert'])
  walk(sim, 170)
  let waited = 0
  while (sim.action()?.id !== 'pip' && waited++ < 60 * HZ) sim.step({})
  assert.deepEqual(sim.action(), { id: 'pip', label: 'Feed', locked: false, ecology: 'feed' })
  sim.step({ use: true })
  assert.equal(pip().friendly, true)
  assert.deepEqual(
    events.filter(({ type }) => type === 'ecology').map(({ kind, id }) => [kind, id]),
    [
      ['restore', 'waste'],
      ['harvest', 'bramble'],
      ['feed', 'pip'],
    ],
  )

  const save = JSON.parse(JSON.stringify(sim.save()))
  assert.deepEqual(
    save.ecology.changes.map(([id]) => id),
    ['waste', 'bramble', 'pip'],
  )
  const copy = game()
  copy.load(save)
  // Whoever the player had drawn from its plan is back on it.
  const kept = ({ ecology }) => {
    const { fauna, ...scene } = ecology.sample(view)
    return { ...scene, friends: fauna.map(({ id, friendly }) => [id, friendly]) }
  }
  assert.deepEqual(kept(copy), kept(sim))
  // A save from before the game had an ecology leaves every habitat as authored.
  const { ecology: _, ...older } = save
  copy.load(older)
  assert.equal(copy.ecology.sample(view).flora.find(({ id }) => id === 'husk').stage, 'wilted')
  const before = JSON.stringify(sim.save())
  assert.throws(
    () => sim.load({ ...save, ecology: { ...save.ecology, seed: 1 } }),
    /Invalid ecology save/,
  )
  assert.equal(JSON.stringify(sim.save()), before)
})

test('winter snows, a custom climate still wins and scripted playtests tend the ecology', () => {
  const sim = game()
  for (let day = 0; day < 3; day++) sim.step({ waitHours: 24 })
  sim.setHour(9)
  const { climate, flora, tracks } = sim.ecology.sample(view)
  assert.deepEqual([sim.environment.weather, climate.season, climate.snow], ['snow', 'winter', 1])
  assert.ok(flora.every(({ stage, id }) => stage === (id === 'husk' ? 'wilted' : 'dormant')))
  assert.ok(tracks.length > 0 && tracks.every(({ material }) => material === 'snow'))

  const dry = game(undefined, { climate: () => ({ weather: 'clear' }) })
  for (let day = 0; day < 3; day++) dry.step({ waitHours: 24 })
  assert.equal(dry.environment.weather, 'clear')

  const { simulation } = projectOptions(world, { ecology })
  const steps = [{ input: ['right'], ticks: 222 }, { wait: 30 }, { use: 'waste' }, { reload: true }]
  const played = runScenario(compileWorld(world), steps, simulation).sim
  assert.equal(played.ecology.sample(view).habitats.find(({ id }) => id === 'waste').degraded, false)
})
