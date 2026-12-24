import { ProjectError } from '../problem.mjs'
import { createSimulation, HZ } from '../../lib/simulation/index.js'
import { defaultRadius } from '../../lib/world/index.js'
import { cast, whereabouts } from './whereabouts.mjs'

const buttons = ['left', 'right', 'use', 'jump', 'held', 'down']
const commands = [
  'walk',
  'use',
  'locked',
  'choose',
  'leave',
  'at',
  'has',
  'hour',
  'input',
  'wait',
  'rest',
  'reload',
]

export function snapshot(sim) {
  return {
    tick: sim.tick,
    player: { ...sim.player },
    environment: { ...sim.environment },
    action: sim.action(),
    flags: [...sim.flags],
    inventory: [...sim.inventory],
    ...(sim.story && { story: sim.story.inspect(sim.environment) }),
  }
}

/** Answer an open conversation with the first reply the story allows until it ends. Returns the steps taken. */
export function answer(sim) {
  const steps = []
  for (let line; steps.length < 32 && (line = sim.story?.line(sim.environment));) {
    const reply = steps.length < 31 && line.choices.find((choice) => !choice.blocked)
    const choice = reply && reply.command.choice
    steps.push(choice ? { choose: choice } : { leave: true })
    sim.step(choice ? { choose: choice } : { leave: true })
  }
  return steps
}

/** Drive the production simulation using real inputs. No teleport or state injection. */
export function runScenario(map, steps, options, budget) {
  if (!Array.isArray(steps) || !steps.length || steps.length > 4096)
    throw new ProjectError('Expected a scenario array with 1–4096 steps')
  let sim = createSimulation(map, options)
  const events = []
  let remaining = HZ * 3600
  const people = new Set(cast(options?.story).map(({ actor }) => actor))
  function advance(input) {
    if (budget && --budget.ticks < 0) throw new ProjectError('Search tick limit')
    if (--remaining < 0) throw new ProjectError('Scenario exceeds one simulated hour')
    const result = sim.step(input)
    if (result) events.push({ tick: sim.tick, ...result })
    return result
  }
  function repeat(ticks, input = {}) {
    if (!Number.isInteger(ticks) || ticks < 1) throw new ProjectError('Expected a positive tick count')
    for (let i = 0; i < ticks; i++) {
      advance(input)
      if (i === 0 && (input.jump || input.use)) input = { ...input, jump: false, use: false }
    }
  }
  // Go up to a person wherever their day has them. Coming near makes them stop and turn.
  function meet(id) {
    const timeout = sim.tick + 120 * HZ
    while (sim.tick < timeout) {
      const here = whereabouts(sim, id)
      const { player } = sim
      if (here?.region !== player.region)
        throw new ProjectError(
          here
            ? id +
                ' is in ' +
                here.region +
                (here.activity ? ' to ' + here.activity : '') +
                ' at this hour'
            : id + ' is on the way through a door',
        )
      const dx = here.x - player.x
      if (Math.abs(dx) > 8) repeat(4, { left: dx < 0, right: dx > 0 })
      else {
        repeat(12)
        const near = Math.abs(whereabouts(sim, id)?.x - player.x) <= (here.radius ?? defaultRadius)
        if (near && player.ground === here.surface) return
      }
    }
    throw new ProjectError('Could not walk to ' + id)
  }
  function walk(id) {
    const dest = map.entities.get(id)
    if (!dest) throw new ProjectError('Unknown entity ' + id)
    if (people.has(id)) return meet(id)
    if (dest.region !== sim.player.region)
      throw new ProjectError('Use a link to reach ' + dest.region + ' first')
    const direction = Math.sign(dest.x - sim.player.x)
    const input = { left: direction < 0, right: direction > 0 }
    // Leave room for ground braking. Check the result after the player settles.
    const timeout = sim.tick + 120 * HZ
    while ((dest.x - sim.player.x) * direction > 4 && sim.tick < timeout) advance(input)
    repeat(12)
    if (Math.abs(sim.player.x - dest.x) > 6 || sim.player.ground !== dest.surface)
      throw new ProjectError('Could not walk to ' + id + ' on ' + dest.surface)
  }

  function run(step) {
    const command = commands.find((key) => Object.hasOwn(step, key))
    if (
      !command ||
      Object.keys(step).some((key) => key !== command && !(command === 'input' && key === 'ticks'))
    )
      throw new ProjectError('Expected one of ' + commands.join(', '))
    const value = step[command]
    switch (command) {
      case 'walk':
        return walk(value)
      case 'use':
      case 'locked': {
        const action = sim.action()
        if (action?.id !== value || !!action.locked !== (command === 'locked'))
          throw new ProjectError('Expected ' + command + ' at ' + value)
        const result = advance({ use: true })
        if (result?.id !== value || result.locked !== action.locked)
          throw new ProjectError('Prompt and action disagree at ' + value)
        break
      }
      case 'choose':
      case 'leave': {
        const line = sim.story?.line(sim.environment)
        if (!line) throw new ProjectError('No conversation is open')
        if (command === 'leave') {
          if (value !== true) throw new ProjectError('Expected leave to be true')
          advance({ leave: true })
          break
        }
        const reply = line.choices.find((choice) => choice.command.choice === value)
        if (!reply) throw new ProjectError('No reply ' + value + ' at ' + line.id + ' ' + line.node)
        if (reply.blocked)
          throw new ProjectError('Reply ' + value + ' is blocked by ' + reply.blocked.code)
        advance({ choose: value })
        break
      }
      case 'at':
        if (sim.player.region !== value) throw new ProjectError('Expected region ' + value)
        break
      case 'has':
        if (!sim.flags.has(value)) throw new ProjectError('Missing discovery ' + value)
        break
      case 'hour':
        if (!Number.isFinite(value) || value < 0 || value >= 24)
          throw new ProjectError('Expected hour in [0, 24)')
        sim.setHour(value)
        break
      case 'rest':
        return advance({ waitHours: value })
      case 'wait':
        return repeat(value)
      case 'input':
        if (!Array.isArray(value) || value.some((key) => !buttons.includes(key)))
          throw new ProjectError('Invalid input')
        return repeat(step.ticks ?? 1, Object.fromEntries(value.map((key) => [key, true])))
      case 'reload': {
        if (value !== true) throw new ProjectError('Expected reload to be true')
        const saved = JSON.parse(JSON.stringify(sim.save()))
        sim = createSimulation(map, options)
        sim.load(saved)
        break
      }
    }
  }
  for (const [index, step] of steps.entries()) {
    try {
      run(step)
    } catch (error) {
      const failure = new ProjectError(
        'Step ' +
          (index + 1) +
          ' • ' +
          (error instanceof ProjectError ? error.message : 'Invalid simulation state or game hook'),
      )
      failure.details = { index, step, ...snapshot(sim) }
      throw failure
    }
  }
  return { sim, events }
}
