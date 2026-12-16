import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { z } from 'zod'
import {
  inspectDensity,
  inspectPuzzle,
  inspectSupports,
  inspectWater,
} from '@hermretro/hermatic-engine/core/diagnostics'
import { analyze } from '../tools/cli/expedition.mjs'
import { registerExpedition } from '../tools/mcp/expedition.mjs'
import { compileWorld } from '../tools/project.mjs'
import starter from '../tools/starter/world.json' with { type: 'json' }

const stream = {
  id: 'brook',
  source: [
    [-5, 0],
    [0, 1],
  ],
  fall: [
    [0, 1],
    [1, 20],
  ],
  pool: [
    [5, 20],
    [-5, 20],
  ],
  drain: [
    [-5, 20],
    [-20, 22],
  ],
}

test('Water needs a continuous downhill route to a level pool and an outlet', () => {
  assert.deepEqual(inspectWater(stream), [])
  assert.deepEqual(inspectWater({ ...stream, source: undefined, drain: undefined }), [
    { code: 'missing-water-part', id: 'brook', part: 'source' },
    { code: 'missing-water-part', id: 'brook', part: 'drain' },
  ])
  const issues = inspectWater({
    ...stream,
    source: [
      [0, 0],
      [1, 0],
    ],
    fall: [
      [0, 1],
      [10, 20],
    ],
    drain: [
      [-4, 20],
      [-6, 19],
      [-10, 24],
    ],
  })
  assert.deepEqual(issues.map((i) => i.code).sort(), [
    'disconnected-drain',
    'disconnected-source',
    'missed-pool',
    'uphill-water',
  ])
  assert.deepEqual(issues.find((i) => i.code === 'uphill-water').to, [-6, 19])
  assert.equal(
    inspectWater({
      ...stream,
      pool: [
        [0, 10],
        [1, 11],
      ],
    })[0].code,
    'invalid-pool',
  )
  assert.equal(
    inspectWater({
      ...stream,
      fall: [
        [0, 1],
        [1, 1],
      ],
    })[0].code,
    'no-water-drop',
  )
  assert.throws(
    () =>
      inspectWater({
        ...stream,
        source: [
          [0, 0],
          [1, NaN],
        ],
      }),
    /source/,
  )
})

test('Only declared supports must touch the measured terrain', () => {
  const ground = (x) => (x < 2 || x > 9 ? 15 : undefined)
  const feet = {
    id: 'span',
    points: [
      [0, 14],
      [10, 16],
    ],
    tolerance: 1,
  }
  assert.deepEqual(inspectSupports(feet, ground), [])
  assert.deepEqual(
    inspectSupports(
      {
        ...feet,
        points: [
          [0, 13],
          [5, 15],
          [10, 17],
        ],
      },
      ground,
    ),
    [
      { code: 'floating-support', id: 'span', x: 0, y: 13, ground: 15 },
      { code: 'missing-support', id: 'span', x: 5, y: 15 },
      { code: 'buried-support', id: 'span', x: 10, y: 17, ground: 15 },
    ],
  )
})

test('Default analysis identifies missing bridge posts and distinguishes doorway from eaves', () => {
  const world = structuredClone(starter)
  world.entities.push(
    { id: 'arch', kind: 'door', x: 10, surface: 'shore' },
    { id: 'wall', kind: 'house', x: 30, surface: 'shore' },
    { id: 'rail', kind: 'bridge', x: 799, surface: 'shore' },
    { id: 'spare', kind: 'pickup', x: 640, surface: 'shore', grants: ['lens'] },
  )
  const { findings, density } = analyze(compileWorld(world))
  const contacts = (id) =>
    findings.items.find((f) => f.id === id && f.code === 'unsupported-footprint').contacts
  assert.deepEqual(contacts('arch'), [{ part: 'doorway', columns: [-3, -2, -1] }])
  assert.equal(contacts('wall'), undefined)
  assert.deepEqual(contacts('rail'), [{ part: 'right-post', columns: [840, 841, 842] }])
  assert.equal(findings.items.find((f) => f.code === 'shared-grant').first, 'key')
  assert.equal(density.items[0].count, 3)
})

test('Density measures sliding windows, counts both boundaries and separates stacked surfaces', () => {
  const anchors = [100, 9, 16, 19, 29].map((x, i) => ({ id: String(i), kind: 'npc', surface: 'a', x }))
  anchors.push(
    { id: 'elsewhere', kind: 'npc', surface: 'b', x: 17 },
    { id: 'prop', kind: 'rock', surface: 'a', x: 17 },
  )
  const peaks = inspectDensity(anchors, { kinds: ['npc'], width: 10 })
  assert.deepEqual(peaks[0], { surface: 'a', from: 9, to: 19, count: 3, ids: ['1', '2', '3'] })
  assert.equal(peaks[1].count, 1)
  assert.equal(anchors[0].x, 100)
})

const puzzle = {
  id: 'dial',
  start: 'off',
  minMoves: 2,
  states: [
    { id: 'off', moves: [{ to: 'off' }, { to: 'on', reward: true }, { to: 'stuck' }] },
    { id: 'on', success: true, moves: [{ to: 'on', reward: true }] },
    { id: 'stuck', moves: [{ to: 'stuck' }] },
  ],
}

test('Graph witnesses identify the exact early move, losing cycle and second payout', () => {
  const win = { from: 'off', move: 1, to: 'on' }
  assert.deepEqual(inspectPuzzle(puzzle), [
    { code: 'early-success', id: 'dial', minMoves: 2, moves: [win] },
    {
      code: 'puzzle-dead-end',
      id: 'dial',
      state: 'stuck',
      moves: [{ from: 'off', move: 2, to: 'stuck' }],
    },
    { code: 'duplicate-reward', id: 'dial', moves: [win, { from: 'on', move: 0, to: 'on' }] },
  ])
  const stuck = inspectPuzzle({ ...puzzle, start: 'stuck' })
  assert.deepEqual(
    stuck.map((i) => i.code),
    ['unreachable-success', 'puzzle-dead-end'],
  )
  assert.deepEqual(inspectPuzzle({ ...puzzle, start: 'on' })[0].moves, [])
})

test('Reset paths, exclusive rewards, unreachable states and post-win exits are safe', () => {
  const graph = {
    ...puzzle,
    states: [
      { id: 'off', moves: [{ to: 'a' }, { to: 'b' }] },
      { id: 'a', moves: [{ to: 'off' }, { to: 'done', reward: true }] },
      { id: 'b', moves: [{ to: 'done', reward: true }] },
      { id: 'done', success: true, moves: [{ to: 'exit' }] },
      { id: 'exit', moves: [] },
      { id: 'unreachable', moves: [{ to: 'unreachable', reward: true }] },
    ],
  }
  assert.deepEqual(inspectPuzzle(graph), [])
  graph.states[0].moves.push({ to: 'b', reward: true })
  const [duplicate] = inspectPuzzle(graph)
  assert.equal(duplicate.code, 'duplicate-reward')
  assert.deepEqual(
    duplicate.moves.map((m) => m.move),
    [2, 0],
  )
})

test('CLI and read-only MCP apply the same design checks without modifying the world', async (t) => {
  const checks = {
    density: { width: 480, kinds: ['tower'], max: 0 },
    supports: [{ id: 'tower', points: [[390, 162]] }],
    water: [{ ...stream, drain: undefined }],
    puzzles: [puzzle],
  }
  const root = mkdtempSync(join(tmpdir(), 'hermatic-checks-'))
  const path = join(root, 'checks.json')
  writeFileSync(path, JSON.stringify(checks))
  t.after(() => {
    assert.deepEqual(readdirSync(root), ['checks.json'])
    rmSync(root, { recursive: true })
  })
  const cli = JSON.parse(
    execFileSync(process.execPath, [
      'tools/cli/main.mjs',
      'analyze',
      '--world',
      'tools/starter/world.json',
      '--checks',
      path,
    ]),
  )
  let run
  registerExpedition(
    (id, _, fields, handler) => {
      if (id === 'world_analyze') run = (args) => handler(z.strictObject(fields).parse(args))
    },
    {},
    { readOnly: true },
  )
  assert.deepEqual(await run({ world: starter, checks: JSON.parse(JSON.stringify(checks)) }), cli)
  assert.deepEqual(cli.counts, {
    'crowded-surface': 1,
    'missing-water-part': 1,
    'floating-support': 1,
    'duplicate-reward': 1,
    'puzzle-dead-end': 1,
    'early-success': 1,
  })
  for (const [bad, message] of [
    [{ density: { max: -1 } }, /density/],
    [{ water: [{ id: 'brook', fall: [1] }] }, /water\[0\]/],
    [{ supports: [{ id: 'missing' }] }, /Unknown support/],
    [{ puzzles: [{ ...puzzle, states: [puzzle.states[0]] }] }, /move destination/],
    [{ puzzles: [{ ...puzzle, states: [...puzzle.states, puzzle.states[0]] }] }, /unique/],
    [{ puzzles: [{ ...puzzle, minMoves: 1.5 }] }, /minMoves/],
    [{ puzzles: [{ ...puzzle, start: 'absent' }] }, /start state/],
    [{ wrong: true }, /checks/],
  ])
    await assert.rejects(run({ world: starter, checks: bad }), message)
})
