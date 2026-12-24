import { doorsFrom } from '../../lib/world/flights.js'
import { ProjectError } from '../problem.mjs'
import { answer, runScenario, snapshot } from './scenario.mjs'
import { cast, whereabouts } from './whereabouts.mjs'

// Search interaction choices, then prove the selected route with ordinary
// player inputs. This is intentionally bounded even for cyclic door graphs.
export function explore(map, target, options) {
  if (!map.entities.has(target)) throw new ProjectError('Expected an entity ID')
  const queue = [[]]
  const seen = new Set()
  const people = new Set(cast(options?.story).map(({ actor }) => actor))
  const blocked = new Map()
  const budget = { ticks: 180000 }
  let attempts = 0
  while (queue.length && attempts < 256 && budget.ticks > 0) {
    const prefix = queue.shift()
    let sim
    try {
      sim = runScenario(
        map,
        prefix.length ? prefix : [{ at: map.entities.get(map.world.spawn).region }],
        options,
        budget,
      ).sim
    } catch (error) {
      if (budget.ticks <= 0) break
      throw error
    }
    const { player, flags, inventory } = sim
    const key = JSON.stringify([
      player.region,
      player.ground,
      Math.round(player.x),
      [...flags].sort(),
      [...inventory].sort(),
    ])
    if (seen.has(key)) continue
    seen.add(key)
    const available = [...map.entities.values()].filter(
      (e) =>
        (people.has(e.id) ? whereabouts(sim, e.id)?.region : e.region) === player.region &&
        (e.id === target ||
          e.grants?.length ||
          e.kind === 'pickup' ||
          doorsFrom(map, e.id).length ||
          e.data?.hermatic?.dialogue ||
          Object.hasOwn(options?.behaviors ?? {}, e.kind) ||
          Object.hasOwn(options?.entityBehaviors ?? {}, e.id)),
    )
    available.sort(
      (a, b) =>
        Number(b.id === target) - Number(a.id === target) ||
        Math.abs(player.x - a.x) - Math.abs(player.x - b.x),
    )
    for (const entity of available) {
      if (attempts >= 256 || budget.ticks <= 0) break
      attempts++
      const steps = [...prefix, { walk: entity.id }]
      try {
        const result = runScenario(map, steps, options, budget)
        const action = result.sim.action()
        if (action?.id === entity.id && action.locked) {
          blocked.set(entity.id, action.reason)
          continue
        }
        if (action?.id === entity.id) {
          steps.push({ use: entity.id })
          if (action.story?.type === 'talk')
            steps.push(...answer(runScenario(map, steps, options, budget).sim))
        } else if (entity.id !== target) continue
        if (entity.id === target) {
          const end = runScenario(map, steps, options, budget)
          return { found: true, steps, attempts, ...snapshot(end.sim) }
        }
        if (prefix.length < 48) queue.push(steps)
      } catch (error) {
        if (!error.details) throw error
        if (budget.ticks > 0) blocked.set(entity.id, error.message)
      }
    }
  }
  return {
    found: false,
    attempts,
    blocked: Object.fromEntries(blocked),
    hint: 'No walking route found within budget. Try explicit jump, wait or hour steps in game_playtest.',
  }
}
