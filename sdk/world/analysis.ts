import { checkFlights, type Rise } from './building.ts'
import { report } from './diagnostics.ts'
import { potentialRewards, stateNeeds, statesOf } from './traits.ts'
import { defaultRadius } from './spatial.ts'
import type { Diagnostic, Entity, World } from './types.ts'
import { Visibility } from './visibility.ts'

function append<T>(map: Map<string, T[]>, key: string, value: T) {
  if (!map.has(key)) map.set(key, [])
  map.get(key)!.push(value)
}

// A seam joins opposite endpoints in the same region. A star on each side
// gives the same connected component as every pair, even at busy junctions.
function seams(world: World) {
  const starts = new Map<string, string[]>()
  const ends = new Map<string, string[]>()
  for (const { id, region, points } of world.surfaces) {
    append(starts, JSON.stringify([region, points[0]]), id)
    append(ends, JSON.stringify([region, points.at(-1)]), id)
  }
  const neighbors = new Map<string, string[]>()
  function join(a: string, b: string) {
    append(neighbors, a, b)
    append(neighbors, b, a)
  }
  for (const [key, left] of ends) {
    const right = starts.get(key)
    if (!right) continue
    for (const id of left) join(id, right[0])
    for (let i = 1; i < right.length; i++) join(left[0], right[i])
  }
  return neighbors
}

type Warn = (path: string, code: string, message: string) => void

function checkPrompts(
  actions: Entity[],
  indices: Map<Entity, number>,
  visibility: Visibility,
  warn: Warn,
) {
  const start = (e: Entity) => e.x - (e.radius ?? defaultRadius)
  const end = (e: Entity) => e.x + (e.radius ?? defaultRadius)
  // Only the furthest extent of each condition can affect later intervals.
  const last = new Map<Entity['when'], Entity>()
  // One that a state can hide may leave another free to respond, so compare each of those.
  let changing: Entity[] = []
  for (const action of actions.sort((a, b) => start(a) - start(b))) {
    changing = changing.filter((other) => start(action) <= end(other))
    for (const other of [...last.values(), ...changing]) {
      const { when } = other
      if ((when === 'day' && action.when === 'night') || (when === 'night' && action.when === 'day'))
        continue
      if (start(action) <= end(other) && visibility.together(action, other)) {
        warn(
          `$.entities[${indices.get(action)}].x`,
          'overlapping-actions',
          `"${action.id}" and "${other.id}" can both respond here. Separate them or reduce their radii.`,
        )
        break
      }
    }
    if (visibility.changes(action)) {
      changing.push(action)
      continue
    }
    const previous = last.get(action.when)
    if (!previous || end(action) > end(previous)) last.set(action.when, action)
  }
}

export function analyze(
  world: World,
  entities: Map<string, Entity>,
  exits: Map<string, string[]>,
  rises: Rise[],
  diagnostics: Diagnostic[],
) {
  const warn: Warn = (path, code, message) =>
    report(diagnostics, { path, code, message, severity: 'warning' })
  for (const [i, { from, to }] of world.links.entries()) {
    if (from === to)
      warn(`$.links[${i}].to`, 'self-link', 'Choose a different destination or remove the link.')
  }
  checkFlights(world, rises, warn)
  // A climb is entered with up and down, so it takes no part in the prompts.
  const climbed = new Set(rises.map(({ link }) => link))
  const doors = new Set(
    world.links
      .filter((link) => !climbed.has(link))
      .flatMap(({ from, to, bidirectional }) => (bidirectional ? [from, to] : [from])),
  )
  const stairs = new Set(rises.flatMap(({ link }) => [link.from, link.to]))
  const neighbors = seams(world)
  const occupants = new Map<string, Entity[]>()
  const indices = new Map<Entity, number>()
  const provided = new Set<string>()
  const grants = new Map<Entity, string[]>()
  const visibility = new Visibility(entities)
  for (const [i, e] of world.entities.entries()) {
    indices.set(e, i)
    append(occupants, e.surface, e)
    const possible = potentialRewards(e)
    if (possible) {
      grants.set(e, possible)
      for (const flag of possible) provided.add(flag)
    }
  }
  const offers = (e: Entity) =>
    (e.label && !stairs.has(e.id)) ||
    doors.has(e.id) ||
    grants.has(e) ||
    e.kind === 'checkpoint' ||
    (!stairs.has(e.id) && statesOf(e)?.some(({ set }) => set.label))
  for (const here of occupants.values()) {
    checkPrompts(here.filter(offers), indices, visibility, warn)
  }

  // What still keeps an entity from use: its own gate, and the flags without which it stays hidden.
  const showing = new Map<Entity, string[][] | null>()
  for (const e of world.entities) if (visibility.changes(e)) showing.set(e, visibility.needs(e))
  function blockers(e: Entity, flags: Set<string>) {
    const missing = (ids: string[]) => ids.filter((id) => provided.has(id) && !flags.has(id))
    const gate = missing(e.requires ?? [])
    const needs = showing.get(e)
    if (needs === undefined) return gate
    if (!needs) return null
    const veils = needs.map(missing)
    return veils.some((ids) => !ids.length) ? gate : [...gate, ...veils.flat()]
  }

  // Each surface and grant is discovered once. Blocked actions are tried again
  // when a prerequisite arrives, independent of source order.
  function explore(initial: string[]) {
    const reachable = new Set(initial)
    const flags = new Set<string>()
    const waiting = new Map<string, Entity[]>()
    const used = new Set<Entity>()
    for (const id of reachable) {
      for (const next of neighbors.get(id) ?? []) reachable.add(next)
      const ready: Entity[] = []
      for (const e of occupants.get(id) ?? []) {
        const missing = blockers(e, flags)
        if (!missing) continue
        for (const flag of new Set(missing)) append(waiting, flag, e)
        if (!missing.length) ready.push(e)
      }
      for (const e of ready) {
        if (used.has(e)) continue
        used.add(e)
        for (const next of exits.get(e.id) ?? []) reachable.add(entities.get(next)!.surface)
        for (const flag of grants.get(e) ?? []) {
          if (flags.has(flag)) continue
          flags.add(flag)
          for (const blocked of waiting.get(flag) ?? [])
            if (!used.has(blocked) && !blockers(blocked, flags)!.length) ready.push(blocked)
        }
      }
    }
    return { reachable, flags }
  }

  const { reachable, flags } = explore([entities.get(world.spawn)!.surface])
  // Assume even remote grants are available to isolate circular requirements
  // from otherwise valid keys locked behind their own doors.
  const possible = flags.size === provided.size ? flags : explore(world.surfaces.map((s) => s.id)).flags
  for (const [i, entity] of world.entities.entries()) {
    for (const [j, flag] of (entity.requires ?? []).entries()) {
      const path = `$.entities[${i}].requires[${j}]`
      if (!provided.has(flag))
        warn(path, 'missing-grant', `Grant "${flag}" on an entity or in a custom behavior.`)
      else if (!possible.has(flag))
        warn(path, 'requirement-cycle', `"${flag}" depends on a cycle. Add an independent grant.`)
      else if (!flags.has(flag) && reachable.has(entity.surface))
        warn(path, 'unreachable-grant', `Place a grant for "${flag}" before this gate.`)
    }
  }
  for (const [i, entity] of world.entities.entries()) {
    const path = `$.entities[${i}].data.hermatic.states`
    for (const { name, at, absent } of stateNeeds(entity))
      if (!provided.has(name))
        warn(
          path + at,
          'missing-grant',
          `Grant "${name}" on an entity or in a custom behavior, or ` +
            (absent ? 'nothing ever ends this state.' : 'this state never holds.'),
        )
    if (showing.get(entity) === null && offers(entity))
      warn(
        statesOf(entity) ? path : `$.entities[${i}]`,
        'never-shown',
        `"${entity.id}" is hidden whatever happens, so nobody can use it. Add a condition to the state that hides it or to what holds it up.`,
      )
  }
  const visited = new Set(world.surfaces.filter((s) => reachable.has(s.id)).map((s) => s.region))
  for (const [i, region] of world.regions.entries()) {
    if (!visited.has(region.id))
      warn(
        `$.regions[${i}]`,
        'unreachable-region',
        `No route from spawn to "${region.id}". Check entry links and gates.`,
      )
  }
  for (const [i, s] of world.surfaces.entries()) {
    if (!reachable.has(s.id) && visited.has(s.region))
      warn(
        `$.surfaces[${i}]`,
        'unreachable-surface',
        `No seam or usable link from spawn reaches "${s.id}". Check jumps manually.`,
      )
  }
}
