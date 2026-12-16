// Optional design checks. These work on plain data, without a renderer or simulation.
export class DiagnosticInputError extends Error {}

function expect(ok, message) {
  if (!ok) throw new DiagnosticInputError(message)
}

function name(value) {
  return typeof value === 'string' && value.trim().length > 0
}

function points(list, label, min) {
  expect(
    Array.isArray(list) &&
      list.length >= min &&
      list.every((p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite)),
    'Expected at least ' + min + ' [x, y] points for ' + label,
  )
}

/** Check actual contact points, leaving gaps (for example under a bridge) alone. */
export function inspectSupports({ id, points: feet, tolerance = 0 }, ground) {
  expect(
    name(id) && Number.isFinite(tolerance) && tolerance >= 0,
    'Expected a support id and nonnegative tolerance',
  )
  points(feet, 'supports', 1)
  const issues = []
  for (const [x, y] of feet) {
    const at = ground(x)
    if (at === undefined) issues.push({ code: 'missing-support', id, x, y })
    else {
      expect(Number.isFinite(at), 'Expected a finite ground height or undefined')
      if (Math.abs(y - at) > tolerance)
        issues.push({ code: y < at ? 'floating-support' : 'buried-support', id, x, y, ground: at })
    }
  }
  return issues
}

/** Each path runs downstream in screen coordinates. The pool is a level line segment. */
export function inspectWater({ id, source, fall, pool, drain }) {
  expect(name(id), 'Expected a water id')
  const issues = []
  for (const [part, path] of Object.entries({ source, fall, pool, drain })) {
    if (path === undefined) {
      issues.push({ code: 'missing-water-part', id, part })
      continue
    }
    points(path, part, 2)
    const [x, y] = path[0]
    const [endX, endY] = path.at(-1)
    if (part === 'pool') {
      expect(path.length === 2, 'Expected two endpoints for the pool')
      if (y !== endY || x === endX) issues.push({ code: 'invalid-pool', id, pool })
      continue
    }
    if (part === 'fall' && endY <= y) issues.push({ code: 'no-water-drop', id, fall })
    if (part !== 'fall' && path.every(([u, v]) => x === u && y === v))
      issues.push({ code: 'empty-water-path', id, part })
    for (let i = 1; i < path.length; i++)
      if (path[i][1] < path[i - 1][1])
        issues.push({ code: 'uphill-water', id, part, from: path[i - 1], to: path[i] })
  }
  if (source && fall) {
    const [x, y] = source.at(-1)
    if (x !== fall[0][0] || y !== fall[0][1])
      issues.push({ code: 'disconnected-source', id, from: source.at(-1), to: fall[0] })
  }
  if (pool && pool[0][1] === pool[1][1] && pool[0][0] !== pool[1][0]) {
    const [[a, y], [b]] = pool
    if (fall) {
      const [x, bottom] = fall.at(-1)
      if (bottom !== y || x < Math.min(a, b) || x > Math.max(a, b))
        issues.push({ code: 'missed-pool', id, landing: fall.at(-1), pool })
    }
    if (drain) {
      const [x, top] = drain[0]
      if (top !== y || (x !== a && x !== b))
        issues.push({ code: 'disconnected-drain', id, outlet: drain[0], pool })
    }
  }
  return issues
}

/** Densest closed horizontal window on each surface, earliest first on ties. */
export function inspectDensity(entities, { kinds, width }) {
  expect(Number.isFinite(width) && width > 0, 'Expected a positive density width')
  expect(Array.isArray(kinds) && kinds.length && kinds.every(name), 'Expected density kinds')
  const selected = new Set(kinds)
  const groups = new Map()
  for (const e of entities) {
    if (!selected.has(e.kind)) continue
    expect(name(e.id) && name(e.surface) && Number.isFinite(e.x), 'Expected entity id, surface and x')
    if (!groups.has(e.surface)) groups.set(e.surface, [])
    groups.get(e.surface).push(e)
  }
  const peaks = []
  for (const [surface, group] of groups) {
    group.sort((a, b) => a.x - b.x)
    let left = 0,
      first = 0,
      count = 0
    for (let right = 0; right < group.length; right++) {
      while (group[right].x - group[left].x > width) left++
      if (right - left + 1 > count) {
        count = right - left + 1
        first = left
      }
    }
    const ids = group.slice(first, first + Math.min(count, 8)).map((e) => e.id)
    peaks.push({ surface, from: group[first].x, to: group[first + count - 1].x, count, ids })
  }
  return peaks.sort((a, b) => b.count - a.count)
}

function trace(step) {
  const moves = []
  while (step.previous) {
    moves.push({ from: step.previous.state.id, move: step.move, to: step.state.id })
    step = step.previous
  }
  return moves.reverse()
}

/** Check a finite directed graph for one puzzle with a single one-time reward. */
export function inspectPuzzle({ id, start, states, minMoves = 0 }) {
  expect(name(id) && Array.isArray(states), 'Expected a puzzle id and states')
  expect(Number.isSafeInteger(minMoves) && minMoves >= 0, 'Expected nonnegative integer minMoves')
  const byId = new Map()
  const reverse = new Map()
  for (const state of states) {
    expect(name(state?.id) && !byId.has(state.id), 'Expected unique puzzle state ids')
    expect(state.success === undefined || typeof state.success === 'boolean', 'Expected boolean success')
    expect(Array.isArray(state.moves), 'Expected a moves array for each puzzle state')
    byId.set(state.id, state)
    reverse.set(state.id, [])
  }
  expect(byId.has(start), 'Unknown puzzle start state')
  // Work backwards so a losing cycle is detected even if every state has an exit.
  const solvable = new Set()
  for (const state of states) {
    if (state.success) solvable.add(state.id)
    for (const move of state.moves) {
      expect(byId.has(move?.to), 'Unknown puzzle move destination')
      expect(move.reward === undefined || typeof move.reward === 'boolean', 'Expected boolean reward')
      reverse.get(move.to).push(state.id)
    }
  }
  for (const to of solvable) for (const from of reverse.get(to)) solvable.add(from)

  // Keep distinct visits before and after claiming. Two exclusive solutions
  // that each pay once do not establish a duplicate on a single playthrough.
  const queue = [{ state: byId.get(start), paid: false, solved: false, previous: null, move: -1 }]
  const playing = { unpaid: new Set([start]), paid: new Set() }
  const finished = { unpaid: new Set(), paid: new Set() }
  const issues = []
  let success, deadEnd, duplicate
  for (const step of queue) {
    const { state } = step
    if (!success && state.success) success = step
    // After success, keep testing payouts without treating an exit as a trap.
    const solved = step.solved || !!state.success
    if (!solved && !deadEnd && !solvable.has(state.id)) deadEnd = step
    const visits = solved ? finished : playing
    for (const [index, move] of state.moves.entries()) {
      const next = {
        state: byId.get(move.to),
        paid: step.paid || !!move.reward,
        solved,
        previous: step,
        move: index,
      }
      if (step.paid && move.reward && !duplicate) duplicate = next
      const seen = next.paid ? visits.paid : visits.unpaid
      if (seen.has(move.to)) continue
      seen.add(move.to)
      queue.push(next)
    }
  }
  if (!success) issues.push({ code: 'unreachable-success', id, start })
  else if (minMoves) {
    const moves = trace(success)
    if (moves.length < minMoves) issues.push({ code: 'early-success', id, minMoves, moves })
  }
  if (deadEnd)
    issues.push({ code: 'puzzle-dead-end', id, state: deadEnd.state.id, moves: trace(deadEnd) })
  if (duplicate) issues.push({ code: 'duplicate-reward', id, moves: trace(duplicate) })
  return issues
}
