import { isFloor, planOf } from '../../../lib/art/plans.js'
import { doorsFrom, flightsOf } from '../../../lib/world/flights.js'
import { defaultRadius } from '../../../lib/world/index.js'
import { holderOf, potentialRewards, rewards } from '../../../lib/world/traits.js'
import { terrainStamp } from '../../../lib/simulation/save.js'
import { validateProject } from '../validate.mjs'
import { checkDesign } from './checks.mjs'
import { checkDoorways } from './doorways.mjs'
import { checkPeople } from './people.mjs'
import { checkRooms } from './rooms.mjs'
import { interactive, limit, sample } from './shared.mjs'
import { checkSupports, reach } from './supports.mjs'
import { checkWildlife } from './wildlife.mjs'

function checkPlatforms(map, seams, report) {
  // A pier ends over water on purpose.
  const pier = (region, [x, y]) =>
    map
      .volumesIn(region, { left: x, right: x, top: y, bottom: y + reach })
      .some(({ kind }) => kind === 'water')
  // The upper floors of a building end at its walls.
  const walled = (surface) => {
    const plan = planOf(map, map.regions.get(surface.region))
    return !!plan && isFloor(plan, surface)
  }
  // Only inspect bearings. Space below a deck is deliberately playable.
  for (const surface of map.surfaces.values()) {
    const { id, region, points, style } = surface
    if ((style !== 'deck' && style !== 'stone') || walled(surface)) continue
    const bounds = map.regions.get(region).bounds
    const left = points[0]
    const right = points.at(-1)
    const ends = []
    const open = (end, side) =>
      !seams.get(JSON.stringify([region, end]))[side].length && !pier(region, end)
    if (left[0] > bounds.left && open(left, 1)) ends.push('left')
    if (right[0] < bounds.right && open(right, 0)) ends.push('right')
    if (ends.length) report('open-platform-end', { id, region, ends })
  }
}

// Strong components of the directed travel graph. Connect opposite ends
// through a shared seam without forming a quadratic clique at a busy fork.
function components(map, report) {
  const forward = new Map(),
    reverse = new Map(),
    seams = new Map()
  function connect(a, b) {
    forward.get(a).push(b)
    reverse.get(b).push(a)
  }
  for (const { id, region, points } of map.surfaces.values()) {
    forward.set(id, [])
    reverse.set(id, [])
    for (const side of [0, 1]) {
      const key = JSON.stringify([region, side === 0 ? points[0] : points.at(-1)])
      if (!seams.has(key)) seams.set(key, [[], []])
      seams.get(key)[side].push(id)
    }
  }
  checkPlatforms(map, seams, report)
  for (const [starts, ends] of seams.values()) {
    if (!starts.length || !ends.length) continue
    for (const id of [...starts, ...ends]) {
      connect(starts[0], id)
      connect(id, starts[0])
    }
  }
  for (const e of map.entities.values())
    for (const to of map.connections(e.id)) connect(e.surface, map.entities.get(to).surface)

  // Iterative Kosaraju traversal, including disconnected islands.
  const seen = new Set(),
    order = []
  for (const id of forward.keys()) {
    if (seen.has(id)) continue
    const stack = [id]
    seen.add(id)
    while (stack.length) {
      const next = forward.get(stack.at(-1)).pop()
      if (next === undefined) order.push(stack.pop())
      else if (!seen.has(next)) {
        seen.add(next)
        stack.push(next)
      }
    }
  }
  const group = new Map()
  for (const id of order.reverse()) {
    if (group.has(id)) continue
    const queue = [id]
    group.set(id, id)
    for (const current of queue) {
      for (const next of reverse.get(current)) {
        if (group.has(next)) continue
        group.set(next, id)
        queue.push(next)
      }
    }
  }
  return group
}

function checkLinks(map, report) {
  const groups = components(map, report)
  const pairs = new Map()
  function check(id, from, to) {
    const key = JSON.stringify([from, to])
    const first = pairs.get(key)
    if (first) {
      if (first !== id) report('duplicate-link', { id, from, to, first }, 'authored')
      return
    }
    pairs.set(key, id)
    const [preferred] = doorsFrom(map, from)
    if (!flightsOf(map).has(id) && preferred !== to)
      report('nondefault-link', { id, from, to, preferred }, 'authored')
    if (groups.get(map.entities.get(from).surface) !== groups.get(map.entities.get(to).surface))
      report('one-way-trap', { id, from, to })
  }
  for (const { id, from, to, bidirectional } of map.world.links) {
    check(id, from, to)
    if (bidirectional) check(id, to, from)
  }
}

function checkSaves(map, baseline, report) {
  for (const key of ['id', 'seed']) {
    if (baseline.world[key] !== map.world[key])
      report(
        'save-family-changed',
        { key, before: baseline.world[key], after: map.world[key] },
        'authored',
      )
  }
  if (terrainStamp(baseline) !== terrainStamp(map)) report('save-terrain-changed', {}, 'authored')
  const checkpoints = new Set([baseline.world.spawn])
  const grants = new Set()
  for (const e of map.entities.values()) for (const flag of potentialRewards(e) ?? []) grants.add(flag)
  for (const e of baseline.entities.values()) {
    if (e.kind === 'checkpoint') checkpoints.add(e.id)
    for (const id of doorsFrom(baseline, e.id)) checkpoints.add(id)
    for (const flag of potentialRewards(e) ?? [])
      if (!grants.has(flag)) report('save-grant-removed', { id: e.id, flag })
  }
  for (const id of checkpoints) {
    const before = baseline.entities.get(id),
      after = map.entities.get(id)
    if (!after) report('save-checkpoint-removed', { id }, 'authored')
    else if (
      before.surface !== after.surface ||
      before.region !== after.region ||
      before.x !== after.x ||
      before.y !== after.y
    )
      report('save-checkpoint-moved', { id }, 'authored')
  }
}

function checkDialogue(map, report) {
  const items = new Set(),
    flags = new Map(),
    shared = new Set()
  for (const e of map.entities.values()) {
    for (const key of new Set(potentialRewards(e))) {
      if (!flags.has(key)) flags.set(key, e.id)
      else if (!shared.has(key)) {
        shared.add(key)
        report('shared-grant', { id: e.id, first: flags.get(key), flag: key }, 'authored')
      }
    }
    if (e.kind === 'pickup') {
      for (const key of rewards(e)) items.add(key)
    }
    for (const line of e.data?.hermatic?.dialogue ?? []) {
      if (!line.reason) for (const key of line.gives ?? []) items.add(key)
    }
  }
  for (const e of map.entities.values()) {
    const lines = e.data?.hermatic?.dialogue ?? []
    for (const [index, line] of lines.entries()) {
      for (const flag of line.flags ?? [])
        if (!flags.has(flag)) report('missing-dialogue-flag', { id: e.id, index, flag })
      for (const item of line.items ?? [])
        if (!items.has(item)) report('missing-dialogue-item', { id: e.id, index, item })
    }
  }
}

function checkContent(map, options, gap, report) {
  const actions = new Map(),
    scenery = new Map(),
    gaps = []
  const endpoints = new Set(map.world.links.map((link) => link.to))
  let interactions = 0
  for (const e of map.entities.values()) {
    if (interactive(map, options, e)) {
      interactions++
      if (!actions.has(e.surface)) actions.set(e.surface, [])
      const radius = e.radius ?? defaultRadius
      actions.get(e.surface).push([e.x - radius, e.x + radius])
      continue
    }
    if (e.requires?.length || e.when) report('gate-without-action', { id: e.id })
    // A crate may stand on another crate.
    if (e.id === map.world.spawn || endpoints.has(e.id) || holderOf(e)) continue
    if (!scenery.has(e.region)) scenery.set(e.region, new Map())
    const local = scenery.get(e.region)
    const key = JSON.stringify([e.kind, e.x, e.y])
    if (local.has(key)) report('duplicate-scenery', { id: e.id, first: local.get(key) })
    else local.set(key, e.id)
  }
  for (const { id, region, points } of map.surfaces.values()) {
    // Without a slope limit the player walks up any incline as if it were a step.
    if (options.movement?.maxSlope === undefined)
      for (let i = 1; i < points.length; i++) {
        const [from, to] = [points[i - 1], points[i]]
        const rise = Math.abs(to[1] - from[1])
        const slope = rise / (to[0] - from[0])
        if (rise > 16 && slope > 2) report('steep-segment', { surface: id, region, from, to, slope })
      }
    let x = points[0][0]
    const ranges = actions.get(id) ?? []
    ranges.sort((a, b) => a[0] - b[0])
    ranges.push([points.at(-1)[0], points.at(-1)[0]])
    for (const [left, right] of ranges) {
      if (left - x >= gap) gaps.push({ surface: id, region, from: x, to: left, width: left - x })
      x = Math.max(x, right)
    }
  }
  gaps.sort((a, b) => b.width - a.width)
  return { interactions, gaps: sample(gaps, 12, 8192) }
}

export function analyze(map, options = {}, { baseline, gap = 480, checks, art } = {}) {
  gap = limit(gap, 'gap', 2_000_000_000)
  const findings = [],
    counts = {}
  function report(code, details, evidence = 'heuristic') {
    counts[code] = (counts[code] ?? 0) + 1
    findings.push({ code, evidence, ...details })
  }
  if (baseline) checkSaves(map, baseline, report)
  const { story, ecology } = options
  const hooks = { art, story, ecology, ...(options.climate && { simulation: options }) }
  const shut = new Set()
  let told = !!story
  for (const { code, path, message, severity } of validateProject(map.world, hooks)) {
    const match = /^\$\.(entities|surfaces|regions|links)\[(\d+)\]/.exec(path)
    const id = match && map.world[match[1]][match[2]].id
    report(code, { id, path, message }, 'validator')
    if (code === 'unreachable-region' || code === 'unreachable-surface') shut.add(id)
    if (severity === 'error') told = false
  }
  const density = checkDesign(map, checks, report)
  checkLinks(map, report)
  checkDoorways(map, report)
  checkSupports(map, report)
  checkRooms(map, report)
  const { interactions, gaps } = checkContent(map, options, gap, report)
  checkDialogue(map, report)
  checkWildlife(map, ecology, report)
  if (told) checkPeople(map, story, shut, report)
  return {
    model: 'Static estimates. Verify jumps, drops, time, choices and hooks in simulation.',
    links: map.world.links.length,
    interactions,
    comparedSaves: !!baseline,
    density,
    counts,
    findings: sample(findings, 64, 32768),
    gap,
    gaps,
  }
}
