import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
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
import { analysisOptions, drawnKinds, validateProject } from '../tools/cli/validate.mjs'
import { landmarkKinds } from '../lib/art/index.js'
import { furniture } from '../lib/world/furniture.js'
import { pieceOf } from '../tools/cli/rooms.mjs'
import starter from '../tools/starter/world.json' with { type: 'json' }
import starterStory from '../tools/starter/story.json' with { type: 'json' }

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
    findings.items.find((f) => f.id === id && f.code === 'floating-object').contacts
  assert.deepEqual(contacts('arch'), [{ part: 'doorway', columns: [-7, -6, -5, -4, -3, -2, -1] }])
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

const harbour = {
  version: 1,
  id: 'harbour',
  seed: 3,
  spawn: 'start',
  regions: [
    {
      id: 'quay',
      name: 'Quay',
      kind: 'outdoor',
      bounds: { left: 0, top: -60, right: 960, bottom: 270 },
    },
  ],
  surfaces: [
    {
      id: 'street',
      region: 'quay',
      points: [
        [0, 200],
        [960, 200],
      ],
    },
  ],
  entities: [
    { id: 'start', surface: 'street', x: 40, kind: 'spawn' },
    { id: 'gate', surface: 'street', x: 300, kind: 'door', requires: ['told'], label: 'Open' },
    {
      id: 'teague',
      surface: 'street',
      x: 500,
      kind: 'npc',
      data: {
        hermatic: {
          story: [
            { type: 'talk', id: 'chat' },
            { type: 'action', id: 'missing' },
          ],
        },
      },
    },
    { id: 'cart', surface: 'street', x: 700, kind: 'lantern-cart' },
    { id: 'stall', surface: 'street', x: 760, kind: 'market', data: { roam: 30 } },
    { id: 'hare', surface: 'street', x: 820, kind: 'wildlife', data: { roam: 300 } },
    { id: 'nest', surface: 'street', x: 900, kind: 'habitat' },
  ],
  links: [],
}
const tale = {
  id: 'harbour',
  flags: ['told'],
  characters: [
    { id: 'teague', schedule: [{ location: 'quay' }, { location: 'bakery' }] },
    { id: 'odile', schedule: [{ location: 'quay' }] },
    { id: 'bram' },
  ],
  locations: [{ id: 'quay' }, { id: 'bakery' }],
  dialogues: [{ id: 'chat', label: 'Talk', nodes: [{ id: 'start', text: 'Hello.' }] }],
}
const codes = (diagnostics) => diagnostics.map((d) => d.code + ' ' + d.path)

test('One validation pass checks the world, story, ecology and art hooks together', () => {
  const alone = validateProject(harbour)
  assert.deepEqual(codes(alone), [
    'missing-grant $.entities[1].requires[0]',
    'unknown-kind $.entities[3].kind',
    'unknown-kind $.entities[4].kind',
    'ignored-roam $.entities[4].data.roam',
    'capped-roam $.entities[5].data.roam',
  ])
  assert.match(
    alone[1].message,
    /"cart" has kind "lantern-cart", which draws as a gem in a ring of stones/,
  )
  assert.match(alone[1].message, /such as "lantern".*docs\/art\.md/)
  assert.match(alone[3].message, /"stall" is a market\. Only npc and wildlife/)
  assert.match(alone[4].message, /at most 128 pixels each way, not 300/)

  // A door that needs a story flag is satisfied by the story.
  const art = { artists: { market: () => {} }, entityArtists: { cart: () => {} } }
  const full = validateProject(harbour, { story: tale, art, ecology: { habitats: [{ id: 'nest' }] } })
  assert.deepEqual(codes(full), [
    'ignored-roam $.entities[4].data.roam',
    'capped-roam $.entities[5].data.roam',
    'unknown-story-command $.entities[2].data.hermatic.story[1]',
    'unshown-schedule story:$.characters[1].schedule',
  ])
  assert.match(
    full[2].message,
    /"teague" offers action "missing", which story "harbour" does not define/,
  )
  // The game refuses to start on it. A bakery off the map is a place a character can be.
  assert.equal(full[2].severity, 'error')
  assert.match(full[3].message, /"odile" has a schedule, but nobody on the map to walk it/)
  const still = structuredClone(harbour)
  for (const roam of [0, 30]) {
    still.entities[5].data.roam = roam
    assert.ok(!codes(validateProject(still)).some((code) => code.includes('entities[5]')))
  }
  still.entities[5].data.roam = -1
  assert.ok(codes(validateProject(still)).includes('ignored-roam $.entities[5].data.roam'))
  const sprite = { colors: { a: '#ffffff' }, frames: [['a']] }
  const painted = structuredClone(harbour)
  painted.entities[3].data = { hermatic: { sprite } }
  assert.ok(!codes(validateProject(painted)).includes('unknown-kind $.entities[3].kind'))

  assert.deepEqual(
    validateProject(harbour, { story: { ...tale, flags: 'told' } }).filter(
      (d) => d.severity === 'error',
    ),
    [
      {
        severity: 'error',
        code: 'story-data',
        path: 'story:$.flags',
        message: '$.flags: Expected an array',
      },
    ],
  )
  const ecology = validateProject(harbour, { ecology: { habitats: [{ id: 'absent' }] } })
  assert.deepEqual(codes(ecology.filter((d) => d.severity === 'error')), [
    'unknown-habitat ecology:$.habitats[0].id',
  ])
})

test('Every built-in landmark kind counts as drawn', () => {
  const source = readFileSync('sdk/art/landmarks.ts', 'utf8')
  const body = source.slice(
    source.indexOf('export function landmark('),
    source.indexOf('export function marker('),
  )
  const cases = [...body.matchAll(/case '([a-z-]+)'/g)].map((m) => m[1])
  // The furniture table and the windows bring painters of their own.
  assert.deepEqual(
    landmarkKinds.filter((kind) => !cases.includes(kind) && !pieceOf(kind)),
    [],
  )
  for (const kind of [...cases, ...Object.keys(furniture), 'pickup', 'crystal'])
    assert.ok(drawnKinds.has(kind), kind)
})

test('A kind drawn by the world’s own art is no unknown kind', () => {
  const world = structuredClone(starter)
  world.entities.find((e) => e.id === 'oil').kind = 'mast'
  const codes = () => validateProject(world).map((d) => d.code)
  assert.deepEqual(codes(), ['unknown-kind'])
  world.art = { ...world.art, mast: { sprite: { colors: { k: '#29233e' }, frames: [['kk', 'kk']] } } }
  assert.deepEqual(codes(), [])
})

const doorways = ['unreturning-link', 'same-side-link', 'crowded-doorways']
const doorFindings = (world) =>
  analyze(compileWorld(world)).findings.items.filter((f) => doorways.includes(f.code))

test('Doorway checks name both ends of an implausible link', () => {
  const region = (id, kind = 'outdoor') => ({
    id,
    name: id,
    kind,
    bounds: { left: 0, top: -60, right: 960, bottom: 270 },
  })
  const ground = (id, region) => ({
    id,
    region,
    points: [
      [0, 200],
      [960, 200],
    ],
  })
  const world = {
    version: 1,
    id: 'muddle',
    seed: 1,
    spawn: 'start',
    regions: [region('town'), region('cliffs'), region('inn', 'interior'), region('sky')],
    surfaces: [
      ground('street', 'town'),
      ground('ledge', 'cliffs'),
      ground('hall', 'inn'),
      {
        id: 'plank',
        region: 'sky',
        style: 'deck',
        points: [
          [400, 120],
          [520, 120],
        ],
      },
      ground('floor', 'sky'),
    ],
    entities: [
      { id: 'start', surface: 'street', x: 480, kind: 'spawn' },
      { id: 'east-path', surface: 'street', x: 930, kind: 'sign' },
      { id: 'cliff-path', surface: 'ledge', x: 900, kind: 'sign' },
      { id: 'front', surface: 'street', x: 400, kind: 'house' },
      { id: 'back', surface: 'street', x: 440, kind: 'house' },
      { id: 'inn-door', surface: 'hall', x: 80, kind: 'door' },
      { id: 'attic', surface: 'plank', x: 460, kind: 'house' },
      { id: 'sky-exit', surface: 'floor', x: 40, kind: 'portal' },
    ],
    links: [
      { id: 'coast', from: 'east-path', to: 'cliff-path', bidirectional: true },
      { id: 'entry', from: 'front', to: 'inn-door', bidirectional: true },
      { id: 'rear', from: 'back', to: 'inn-door' },
      { id: 'loft', from: 'attic', to: 'sky-exit', bidirectional: true },
    ],
  }
  const found = doorFindings(world)
  assert.deepEqual(
    found.map((f) => f.code + ' ' + f.id),
    ['same-side-link coast', 'unreturning-link rear', 'crowded-doorways front'],
  )
  const [sides, back, crowded] = found.map((f) => f.message)
  assert.equal(
    sides,
    '"east-path" in "town" and "cliff-path" in "cliffs" both stand at the right edge. A player who walks right to leave arrives at the right again. Move one end to the other side.',
  )
  assert.equal(
    back,
    '"back" in "town" leads to "inn-door" in "inn", but "inn-door" leads back to "front" in "town" instead of "back".',
  )
  assert.match(
    crowded,
    /"front" \(to "inn-door"\) and "back" \(to "inn-door"\) stand 40 px apart in "town"/,
  )

  // A door well inside a wide region is no edge.
  const inland = structuredClone(world)
  for (const id of ['east-path', 'cliff-path']) inland.entities.find((e) => e.id === id).x = 650
  assert.ok(!doorFindings(inland).some((f) => f.code === 'same-side-link'))

  // Opposite edges, one door per building and room to stand.
  const tidy = structuredClone(world)
  tidy.entities.find((e) => e.id === 'cliff-path').x = 40
  tidy.entities.find((e) => e.id === 'back').x = 600
  tidy.links = tidy.links.filter((l) => l.id !== 'rear')
  assert.deepEqual(doorFindings(tidy), [])

  // The attic's plank is another matter. It has the floor below it, but in deeper air it floats.
  assert.equal(analyze(compileWorld(world)).counts['floating-deck'], undefined)
})

test('Ladders between most places earn a hint, never a strict failure', () => {
  const world = structuredClone(starter)
  const climb = (n, kind, name = 'ladder') => {
    for (const [side, x] of [
      ['foot', 20 + n * 60],
      ['top', 48 + n * 60],
    ])
      world.entities.push({ id: `${name}-${n}-${side}`, surface: 'floor', x, kind, radius: 4 })
    world.links.push({ id: `way-${n}`, from: `${name}-${n}-foot`, to: `${name}-${n}-top` })
  }
  const hint = () => analyze(compileWorld(world)).findings.items.find((f) => f.code === 'ladder-first')
  climb(1, 'sign')
  assert.equal(hint(), undefined)
  climb(2, 'ladder', 'way')
  climb(3, 'ladder', 'way')
  assert.deepEqual(hint().links, ['way-1', 'way-2', 'way-3'])
  assert.match(hint().message, /3 of 5 links are ladders.*stairs, a door, steps or a slope/)
  assert.ok(!validateProject(world).some((d) => d.code === 'ladder-first'))

  // These are where a ladder belongs.
  for (const name of ['Old Oak Treehouse', 'Hayloft', 'Barn 2', 'Flooded Mineshaft', 'Boats']) {
    world.regions.find((r) => r.id === 'loft').name = name
    assert.equal(hint(), undefined, name)
  }
  world.regions.find((r) => r.id === 'loft').name = 'Barnaby’s Study'
  assert.ok(hint())
})

function clean(world, story) {
  assert.deepEqual(validateProject(world, { story }), [], world.id)
  const found = analyze(compileWorld(world), analysisOptions(world, { story }))
  assert.deepEqual(found.findings.items, [], world.id)
}

test('Starter projects and templates stay clean under strict validation and every analyzer check', () => {
  for (const name of ['grove', 'shore', 'summit']) {
    const { world, story } = JSON.parse(readFileSync(`tools/library/templates/${name}.json`, 'utf8'))
    clean({ ...world, id: name }, story)
  }
  clean(starter, starterStory)
})

test('CLI and MCP validation see a game’s story through its config', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'hermatic-validate-'))
  t.after(() => rmSync(root, { recursive: true }))
  writeFileSync(join(root, 'world.json'), JSON.stringify(harbour))
  writeFileSync(
    join(root, 'game.mjs'),
    `export const story = ${JSON.stringify(tale)}\nexport const art = { artists: { market() {}, 'lantern-cart'() {} } }\n`,
  )
  const cli = (args) =>
    spawnSync(process.execPath, [resolve('tools/cli/main.mjs'), 'validate', ...args], {
      cwd: root,
      encoding: 'utf8',
    })
  const without = cli(['--strict'])
  assert.equal(without.status, 1)
  assert.equal(JSON.parse(without.stderr).diagnostics[0].code, 'missing-grant')
  const withStory = cli(['--config', 'game.mjs'])
  assert.equal(withStory.status, 1, 'the game would refuse to start')
  const { diagnostics } = JSON.parse(withStory.stderr)
  assert.ok(!diagnostics.some((d) => d.code === 'missing-grant' || d.code === 'unknown-kind'))
  assert.ok(diagnostics.some((d) => d.code === 'unknown-story-command'))

  const { story, art } = await import(pathToFileURL(join(root, 'game.mjs')))
  let run
  registerExpedition(
    (id, _, fields, handler) => {
      if (id === 'world_validate') run = (args) => handler(z.strictObject(fields).parse(args))
    },
    { read: async () => ({ world: harbour }) },
    { readOnly: true, story, art },
  )
  assert.deepEqual(await run({}), { valid: false, diagnostics })
})

test('A story binding that names nothing is reported by analysis and stops a simulation', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'hermatic-binding-'))
  t.after(() => rmSync(root, { recursive: true }))
  const write = (name, value) => writeFileSync(join(root, name), value)
  const config = (art = '') => write('game.mjs', `export const story = ${JSON.stringify(tale)}\n${art}`)
  write('world.json', JSON.stringify(harbour))
  config()
  const cli = (...args) =>
    spawnSync(process.execPath, [resolve('tools/cli/main.mjs'), ...args, '--config', 'game.mjs'], {
      cwd: root,
      encoding: 'utf8',
    })
  const analyzed = JSON.parse(cli('analyze').stdout)
  assert.ok(analyzed.findings.items.some((f) => f.code === 'unknown-story-command'))
  const simulated = cli('simulate', '--ticks', '1')
  assert.equal(simulated.status, 1)
  assert.equal(JSON.parse(simulated.stderr).diagnostics[0].code, 'unknown-story-command')
})

test('Strict validation counts an unknown kind only when the game’s art is there to check', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'hermatic-strict-'))
  t.after(() => rmSync(root, { recursive: true }))
  const world = structuredClone(starter)
  world.entities.push({ id: 'cart', surface: 'shore', x: 620, kind: 'lantern-cart' })
  writeFileSync(join(root, 'world.json'), JSON.stringify(world))
  writeFileSync(join(root, 'bare.mjs'), 'export const art = { artists: {} }\n')
  writeFileSync(join(root, 'game.mjs'), "export const art = { artists: { 'lantern-cart'() {} } }\n")
  const strict = (...args) =>
    spawnSync(process.execPath, [resolve('tools/cli/main.mjs'), 'validate', '--strict', ...args], {
      cwd: root,
      encoding: 'utf8',
    })
  const alone = strict()
  assert.equal(alone.status, 0)
  assert.match(JSON.parse(alone.stdout).diagnostics[0].message, /validate with --config/)
  assert.equal(strict('--config', 'bare.mjs').status, 1)
  assert.equal(strict('--config', 'game.mjs').status, 0)
})

test('Strict validation leaves repairs, seasons and weather to the game’s own hooks', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'hermatic-strict-'))
  t.after(() => rmSync(root, { recursive: true }))
  const world = structuredClone(starter)
  // Nell's talks belong to the starter's story, and this game brings its own. Its seasons too.
  delete world.ecology
  world.entities = world.entities.filter((e) => e.id !== 'nell')
  const state = (when) => ({ when, set: { lit: false } })
  world.entities.find((e) => e.id === 'cottage').data = {
    hermatic: {
      states: [
        state({ restored: ['tower'] }),
        state({ season: ['winter'] }),
        state({ weather: ['fog'] }),
        { when: {}, set: { variant: 'barn' } },
      ],
    },
  }
  writeFileSync(join(root, 'world.json'), JSON.stringify(world))
  writeFileSync(join(root, 'bare.mjs'), 'export const art = {}\n')
  writeFileSync(
    join(root, 'foggy.mjs'),
    `export const simulation = { climate: () => ({ weather: 'fog' }) }
export const story = { id: 'tale', locations: [{ id: 'tower', restore: { label: 'Mend' } }] }
export const ecology = { habitats: [] }
`,
  )
  const strict = (...args) => {
    const { status, stdout, stderr } = spawnSync(
      process.execPath,
      [resolve('tools/cli/main.mjs'), 'validate', '--strict', ...args],
      { cwd: root, encoding: 'utf8' },
    )
    return { status, ...JSON.parse(status ? stderr : stdout) }
  }
  const alone = strict()
  const missing = ['missing-repair', 'missing-season', 'unknown-weather']
  assert.deepEqual([alone.status, alone.diagnostics.map((d) => d.code)], [0, missing])
  for (const { message } of alone.diagnostics) assert.match(message, /validate with --config/)
  const bare = strict('--config', 'bare.mjs')
  assert.deepEqual([bare.status, bare.diagnostics.map((d) => d.code)], [1, missing])
  assert.deepEqual(strict('--config', 'foggy.mjs').diagnostics, [])
})
