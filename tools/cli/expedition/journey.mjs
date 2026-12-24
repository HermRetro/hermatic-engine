import { isDeepStrictEqual } from 'node:util'
import { createSimulation, HZ } from '../../../lib/simulation/index.js'
import { doorsFrom } from '../../../lib/world/flights.js'
import { holdersOf, statesOf } from '../../../lib/world/traits.js'
import { ProjectError } from '../../problem.mjs'
import { ascent } from '../ascent.mjs'
import { answer, runScenario } from '../scenario.mjs'
import { cast, whereabouts } from '../whereabouts.mjs'
import { interactive, limit, sample } from './shared.mjs'

const tickLimit = Symbol('tick-limit')
const stepLimit = Symbol('step-limit')

function position(sim) {
  const { region, ground, x, y } = sim.player
  return { tick: sim.tick, region, ground, x, y, hour: sim.environment.hour }
}

function roundTrip(map, options, sim) {
  const saved = sim.save()
  const copy = createSimulation(map, options)
  copy.load(JSON.parse(JSON.stringify(saved)))
  const after = copy.save()
  const changed = Object.keys(saved).filter((key) => !isDeepStrictEqual(saved[key], after[key]))
  if (!isDeepStrictEqual(sim.environment, copy.environment)) changed.push('environment')
  // A reload puts every animal back where the hour has it, so who is there to be fed can differ.
  const prompts = [sim.action(), copy.action()]
  if (!prompts.some((prompt) => prompt?.ecology === 'feed') && !isDeepStrictEqual(...prompts))
    changed.push('action')
  return changed
}

// Steer toward an anchor, jump at ledges and brake before attempting use.
// Keep the trace in playtest's input language, including the final partial
// stride when a search runs out of ticks.
// A person may be on the move, so look for them again on the way.
function approach(sim, entity, drive, person) {
  const { player, map } = sim
  if (person) entity = whereabouts(sim, entity.id)
  if (entity?.region !== player.region) return false
  for (const { near, far } of ascent(map, player.ground, entity.surface) ?? [])
    if (!approach(sim, near, drive) || !climb(sim, far, drive)) return false
  const start = sim.tick
  let jumped = false
  while (sim.tick - start < HZ * 30) {
    if (person && (sim.tick - start) % 12 === 0) entity = whereabouts(sim, entity.id)
    if (entity?.region !== player.region) return false
    const dx = entity.x - player.x
    const input = []
    if (Math.abs(dx) > 4) input.push(dx > 0 ? 'right' : 'left')
    if (player.ground) {
      if (player.ground === entity.surface && !input.length && !player.vx) return true
      const points = map.surfaces.get(player.ground).points
      const edge = dx > 0 ? points.at(-1)[0] : points[0][0]
      const ledge = Math.abs(edge - player.x) <= 6 && Math.abs(dx) > Math.abs(edge - player.x)
      const higher = entity.y < player.y && Math.abs(dx) < 90
      if (!jumped && player.ground !== entity.surface && (ledge || higher)) {
        input.push('jump')
        jumped = true
      } else if (!input.length && !player.vx) return false
    }
    if (jumped && (!player.ground || input.includes('jump'))) input.push('held')
    const x = player.x
    drive(input)
    if (player.ground && !player.vx && player.x === x && Math.abs(dx) > 4) return false
  }
  return false
}

// The stairs, ladders and lifts of a region, held to until the far end is underfoot.
function climb(sim, far, drive) {
  const start = sim.tick
  for (let input; (input = sim.climbTo(far.id)) && sim.tick - start < HZ * 30;) drive(Object.keys(input))
  return sim.player.ground === far.surface
}

// Whether the hour or the weather can bring up a prompt that is not there yet.
function timed(map, entity) {
  return (
    entity.when ||
    entity.data?.hermatic?.dialogue?.some((line) => line.hours) ||
    [entity, ...holdersOf(map.entities, entity)].some((e) =>
      statesOf(e)?.some(({ when }) => when.hours || when.night !== undefined || when.weather),
    )
  )
}

function attempt(map, options, state, entity, budget, person) {
  const steps = [...state.steps]
  let sim
  function trace(status, details = {}) {
    return { status, id: entity.id, steps, ...(sim && position(sim)), ...details }
  }
  function record(step) {
    if (steps.length >= 512) throw stepLimit
    steps.push(step)
  }
  function advance(step, input) {
    if (!budget.ticks) throw tickLimit
    const last = steps.at(-1)
    if (step.input && last.input?.join() === step.input.join() && !input.jump) last.ticks++
    else record(step)
    budget.ticks--
    return sim.step(input)
  }
  function drive(buttons) {
    advance({ input: buttons, ticks: 1 }, Object.fromEntries(buttons.map((key) => [key, true])))
  }
  let phase = 'replay'
  try {
    sim = runScenario(map, steps, options, budget).sim
    phase = 'simulation'
    if (!approach(sim, entity, drive, person)) return { trace: trace('missed') }
    const use = interactive(map, options, entity)
    let action = sim.action()
    if (use) {
      // Rest advances the production clock without setting an hour or granting flags.
      if (timed(map, entity) && !entity.requires?.some((flag) => !sim.flags.has(flag))) {
        for (let i = 0; i < 24 && (action?.id !== entity.id || action.locked); i++) {
          advance({ rest: 1 }, { waitHours: 1 })
          action = sim.action()
        }
      }
      if (action?.id !== entity.id) return { trace: trace('no-prompt', { prompt: action?.id ?? null }) }
      const key = action.locked ? 'locked' : 'use'
      const result = advance({ [key]: entity.id }, { use: true })
      if (!isDeepStrictEqual(result, action)) return { trace: trace('prompt-changed') }
      if (action.locked) return { trace: trace('locked', { reason: action.reason }) }
      if (action.story?.type === 'talk') for (const step of answer(sim)) record(step)
    }
    phase = 'reload'
    record({ reload: true })
    const changed = roundTrip(map, options, sim)
    if (changed.length) return { trace: trace('reload-changed', { changed }) }
    return {
      trace: use
        ? trace('used', { to: action.to, grants: action.grants, items: action.items })
        : trace('visited'),
      sim,
      progress: use && (action.to || action.grants?.length || action.items?.length || action.story),
    }
  } catch (error) {
    if (error === tickLimit || error === stepLimit) return { trace: trace(error.description) }
    return {
      trace: trace(phase + '-error', error instanceof ProjectError ? { message: error.message } : {}),
    }
  }
}

function stateKey(sim) {
  return JSON.stringify([
    sim.player.region,
    sim.player.ground,
    Math.round(sim.player.x),
    [...sim.flags].sort(),
    [...sim.inventory].sort(),
    sim.save().checkpoint,
    sim.story?.save(),
  ])
}

export function journey(map, options = {}, { target, ticks = 60_000, attempts = 96 } = {}) {
  if (target !== undefined && !map.entities.has(target)) throw new ProjectError('Expected an entity ID')
  const maxTicks = limit(ticks, 'ticks', 180_000)
  const maxAttempts = limit(attempts, 'attempts', 256)
  const budget = { ticks: maxTicks }
  const byRegion = new Map()
  // A person's day can take them anywhere, so look for them in every region.
  const people = new Set(cast(options.story).map(({ actor }) => actor))
  let candidates = 0
  for (const e of map.entities.values()) {
    if (target !== e.id && !interactive(map, options, e)) continue
    candidates++
    for (const region of people.has(e.id) ? map.regions.keys() : [e.region]) {
      if (!byRegion.has(region)) byRegion.set(region, [])
      byRegion.get(region).push(e)
    }
  }
  const spawn = map.entities.get(map.world.spawn)
  const queue = [{ steps: [{ at: spawn.region }], tick: 0, region: spawn.region, x: spawn.x }]
  const seen = new Set(),
    reached = new Set(),
    failures = [],
    routes = []
  const regions = new Set([spawn.region])
  let stop = 'frontier-empty',
    tried = 0,
    reloads = 0
  search: for (const state of queue) {
    const choices = [...(byRegion.get(state.region) ?? [])]
    // A pickup tested in a sibling branch is still needed on this route.
    const used = new Set(state.steps.map((step) => step.use))
    function priority(e) {
      if (e.id === target) return 0
      if (used.has(e.id)) return 3
      return e.kind === 'pickup' ||
        e.grants?.length ||
        doorsFrom(map, e.id).length ||
        e.data?.hermatic?.dialogue
        ? 1
        : 2
    }
    choices.sort(
      (a, b) => priority(a) - priority(b) || Math.abs(a.x - state.x) - Math.abs(b.x - state.x),
    )
    for (const entity of choices) {
      if (
        used.has(entity.id) &&
        !doorsFrom(map, entity.id).length &&
        !Object.hasOwn(options.behaviors ?? {}, entity.kind) &&
        !Object.hasOwn(options.entityBehaviors ?? {}, entity.id)
      )
        continue
      if (tried >= maxAttempts || state.tick >= budget.ticks) {
        stop = tried >= maxAttempts ? 'attempt-limit' : 'tick-limit'
        break search
      }
      tried++
      const { trace, sim, progress } = attempt(
        map,
        options,
        state,
        entity,
        budget,
        people.has(entity.id),
      )
      if (!sim) {
        failures.push(trace)
        if (
          trace.status.endsWith('-limit') ||
          trace.status.endsWith('-error') ||
          trace.status === 'reload-changed' ||
          trace.status === 'prompt-changed'
        ) {
          stop = trace.status
          break search
        }
        continue
      }
      reloads++
      regions.add(trace.region)
      if (!reached.has(entity.id)) routes.push(trace)
      reached.add(entity.id)
      if (entity.id === target) {
        stop = 'target-reached'
        break search
      }
      if (!progress) continue
      const key = stateKey(sim)
      if (seen.has(key)) continue
      seen.add(key)
      queue.push(trace)
    }
  }
  return {
    stop,
    found: target === undefined ? undefined : reached.has(target),
    budget: { attempts: tried, maxAttempts, ticks: maxTicks - budget.ticks, maxTicks },
    coverage: {
      regions: regions.size,
      totalRegions: map.regions.size,
      reached: reached.size,
      candidates,
      reloads,
    },
    routes: sample(routes.reverse(), 16, 32768),
    failures: sample(failures.reverse(), 16, 24576),
    scope: 'Replayed inputs only. Missed or untried routes remain inconclusive.',
  }
}
