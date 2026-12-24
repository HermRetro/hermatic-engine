import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { test } from 'node:test'
import { compileWorld } from '@hermretro/hermatic-engine/world'
import { runScenario } from '../tools/cli/scenario.mjs'
import world from '../tools/starter/world.json' with { type: 'json' }
import route from '../tools/starter/route.json' with { type: 'json' }

test('A fresh project is navigable and exports no tools, validation code or hidden workspace assets', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'hermatic-agent-'))
  const project = join(root, 'coast')
  t.after(() => {
    assert.deepEqual(readdirSync(root), ['coast'])
    rmSync(root, { recursive: true })
  })
  function run(args, status = 0) {
    const {
      stdout,
      stderr,
      status: actual,
    } = spawnSync(process.execPath, [resolve('tools/cli/main.mjs'), ...args], {
      encoding: 'utf8',
      cwd: args[0] === 'create' ? root : project,
    })
    assert.equal(actual, status, stdout + stderr)
    return JSON.parse(status === 0 ? stdout : stderr)
  }
  run(['create', 'coast'])
  assert.match(run(['create', 'coast'], 1).error, /EEXIST/)
  // The game goes by the name of its directory from the first run.
  assert.match(readFileSync(join(project, 'index.html'), 'utf8'), /<title>Coast<\/title>/)
  assert.match(readFileSync(join(project, 'README.md'), 'utf8'), /^# Coast\n/)
  const modules = join(project, 'node_modules/@hermretro')
  mkdirSync(modules, { recursive: true })
  symlinkSync(resolve('.'), join(modules, 'hermatic-engine'), 'junction')
  assert.deepEqual(run(['validate', '--strict']), { ok: true, diagnostics: [] })
  assert.deepEqual(run(['inspect', 'key']).dependents, ['tower'])
  assert.deepEqual(run(['inspect', 'tower']).destinations, ['stairs'])
  const hit = run(['query', 'island', '--x', '151', '--y', '200', '--radius', '5'])
  assert.deepEqual(
    hit.entities.map((e) => e.id),
    ['arrival', 'meadow'],
  )
  assert.equal(run(['simulate', '--ticks', '230']).tick, 230)
  assert.equal(run(['benchmark', '--seconds', '1']).ticks, 120)
  const first = run(['playtest', 'route.json'])
  assert.deepEqual(first.flags, ['lens', 'lit'])
  assert.equal(first.player.region, 'island')
  assert.deepEqual(first, run(['playtest', 'route.json']))
  writeFileSync(join(project, 'mistake.json'), JSON.stringify([{ use: 'tower' }]))
  const failure = run(['playtest', 'mistake.json'], 1)
  assert.equal(failure.details.index, 0)
  assert.equal(failure.details.player.region, 'island')
  const { files, compressedBytes, stats } = run(['export', 'web', '--streaming'])
  assert.ok(stats.startupBytes > 0)
  assert.equal(stats.deferredBytes, 0)
  assert.ok(compressedBytes < 145000, 'Starter download budget exceeded')
  for (const name of Object.keys(files)) {
    const artifact = readFileSync(join(project, 'dist', name), 'utf8')
    assert.doesNotMatch(
      artifact,
      /__world|hermatic-capture|overlapping-actions|unknown-spawn|playwright|node_modules/,
    )
  }
  writeFileSync(join(project, 'world.json'), JSON.stringify({ ...world, spawn: 'missing' }))
  assert.equal(run(['validate'], 1).diagnostics[0].code, 'unknown-spawn')
  assert.equal(run(['export', 'web'], 1).diagnostics[0].code, 'unknown-spawn')
})

test('Scenarios guard against vacuous passes and drive custom game behaviors', () => {
  const map = compileWorld(world)
  const run = (steps) => runScenario(map, steps)
  for (const steps of [
    [],
    [{}],
    [{ wait: 0 }],
    [{ hour: 24 }],
    [{ walk: 'signal' }],
    [{ at: 'loft' }],
    [{ input: ['fly'] }],
    [{ wait: 1, use: 'key' }],
  ])
    assert.throws(() => run(steps))
  assert.deepEqual(
    run(route).events.map((e) => e.id),
    ['tower', 'key', 'tower', 'signal', 'stairs'],
  )
  const { sim } = runScenario(map, [{ walk: 'key' }, { use: 'key' }, { has: 'found' }], {
    behaviors: { pickup: () => ({ label: 'Discover', grants: ['found'] }) },
  })
  assert.ok(sim.flags.has('lens'))
})

test('Negative coordinates follow their option', () => {
  const { stdout, status, stderr } = spawnSync(
    process.execPath,
    [
      resolve('tools/cli/main.mjs'),
      'query',
      'island',
      '--x',
      '-480.5',
      '--y',
      '-.5',
      '--radius',
      '2',
      '--world',
      'tools/starter/world.json',
    ],
    { encoding: 'utf8' },
  )
  assert.equal(status, 0, stderr)
  assert.deepEqual(JSON.parse(stdout).bounds, { left: -482.5, top: -2.5, right: -478.5, bottom: 1.5 })
})
