import assert from 'node:assert/strict'
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { test } from 'node:test'
import { Client } from '@modelcontextprotocol/client'
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio'
import { libraryCommand } from '../tools/library/cli.mjs'
import { batch, catalog, createGame, operate } from '../tools/library/index.mjs'
import { initLibrary, openLibrary } from '../tools/library/registry.mjs'
import { seedAssets } from '../tools/library/assets.mjs'
import { startLibrary, launchers } from '../tools/library/studio.mjs'

function fixture(t) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'hermatic-shelf-')))
  t.after(() => {
    assert.ok(readdirSync(dir).every((f) => ['collection', 'summit', 'custom'].includes(f)))
    rmSync(dir, { recursive: true })
  })
  const base = join(dir, 'collection')
  const library = initLibrary(base)
  seedAssets(base)
  for (const [name, root, hour] of [
    ['shore', join(library.games, 'shore'), 6],
    ['summit', join(dir, 'summit'), 17],
  ]) {
    mkdirSync(root)
    copyFileSync('tools/starter/world.json', join(root, 'world.json'))
    writeFileSync(join(root, 'game.mjs'), 'export const simulation={hour:' + hour + '}')
    writeFileSync(
      join(root, 'package.json'),
      JSON.stringify({ name, scripts: { test: 'node -e "process.exit(0)"' } }),
    )
  }
  library.add('summit', join(dir, 'summit'), { config: 'game.mjs' })
  const custom = join(dir, 'custom')
  mkdirSync(custom)
  writeFileSync(
    join(custom, 'agent.mjs'),
    `
    export function register(tool,{z}){
      tool('echo','Return a number',{count:z.int()},args=>args)
      tool('change','Make a change',{},()=>({changed:true}),'replace')
    }
  `,
  )
  library.add('custom', custom, { adapter: 'agent.mjs' })
  return openLibrary(base)
}

async function agent(t, library, ...flags) {
  const client = new Client({ name: 'test', version: '1.0.0' })
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [resolve('tools/cli/main.mjs'), 'mcp', '--library', library.base, ...flags],
    }),
  )
  t.after(() => client.close())
  const call = (name, args = {}) => client.callTool({ name, arguments: args })
  const run = async (name, args) => {
    const result = await call(name, args)
    assert.ok(!result.isError, JSON.stringify(result.content))
    return result.structuredContent
  }
  return { run, call, tools: (await client.listTools()).tools.map((tool) => tool.name) }
}

test('Only local registration opts into running game code and aliases cannot bypass scope', async (t) => {
  const library = fixture(t)
  const root = join(library.games, 'shore')
  assert.equal(library.resolveGame('shore').trusted, false)
  assert.throws(() => library.resolveGame('../summit'))
  await assert.rejects(operate(library, 'test', 'shore'), /Register/)
  await assert.rejects(createGame(library, 'shore'), /already exists/)
  await assert.rejects(createGame(library, 'test', { template: 'other' }), /template/)
  symlinkSync(root, join(library.games, 'alias'))
  symlinkSync(join(root, 'game.mjs'), join(root, 'link.mjs'))
  assert.throws(() => library.add('other', join(library.games, 'alias')))
  assert.throws(() => library.add('shore', root, { config: 'link.mjs' }))
  assert.throws(() => library.add('shore', root, { entry: '//example.com' }))
  assert.throws(() => library.add('shore', root, { config: '../game.mjs' }))
  library.add('shore', root)
  assert.throws(() => library.add('second', root))
  assert.equal(library.resolveGame('shore').trusted, true)
  assert.deepEqual(
    catalog(library).games.map((g) => g.name),
    ['custom', 'shore', 'summit'],
  )
  assert.equal(JSON.stringify(catalog(library)).includes(library.base), false)
  library.remove('shore')
  assert.ok(existsSync(join(root, 'world.json')))
  assert.equal(library.resolveGame('shore').trusted, false)
  const { results, ok } = await batch(library, 'test', ['shore', 'summit', 'summit'])
  assert.equal(ok, false)
  assert.deepEqual(
    results.map((r) => r.ok),
    [false, true],
  )
  const { history } = await operate(library, 'history', 'summit')
  assert.equal(history[0].ok, true)
  assert.equal((await operate(library, 'history', 'shore')).history.length, 0)
})

test('CLI validates command scope before opening a library', async (t) => {
  const { base } = fixture(t)
  const cli = (...args) => libraryCommand(['--library', base, ...args])
  assert.equal((await cli()).games.length, 3)
  assert.equal((await cli('assets')).length, 3)
  assert.equal((await cli('path', 'shore')).directory, join(base, 'games', 'shore'))
  await assert.rejects(cli('release', 'shore', '--all'))
  await assert.rejects(cli('upgrade', '--all', 'shore'))
  await assert.rejects(cli('test', 'shore', '--publish'))
  await assert.rejects(cli('unknown'))
  await assert.rejects(cli('remove'))
})

test('Per-request MCP names isolate hooks, snapshots, memory, assets and adapter dispatch', async (t) => {
  const library = fixture(t)
  const { run, call, tools } = await agent(t, library, '--manage')
  assert.ok(tools.includes('project_create') && tools.includes('library_upgrade'))
  assert.ok(!tools.includes('library_release'))
  assert.equal((await run('library_list')).games.length, 3)
  assert.deepEqual((await run('project_list')).projects, ['shore', 'summit'])
  assert.equal((await call('project_open', { name: 'custom' })).isError, true)
  assert.equal((await call('project_snapshot', { name: 'shore' })).isError, true)
  library.add('shore', join(library.games, 'shore'), { config: 'game.mjs' })
  const reports = await Promise.all(['shore', 'summit'].map((name) => run('game_simulate', { name })))
  assert.deepEqual(
    reports.map((r) => r.environment.hour),
    [6, 17],
  )
  writeFileSync(
    join(library.resolveGame('summit').root, 'game.mjs'),
    'export const simulation={hour:20}',
  )
  assert.equal((await run('game_simulate', { name: 'summit' })).environment.hour, 20)
  const ref = { name: 'summit' }
  const { revision } = await run('project_open', ref)
  await run('project_snapshot', ref)
  assert.equal((await run('project_snapshots', { name: 'shore' })).snapshots.length, 0)
  const memory = await run('library_context', ref)
  const update = { ...ref, revision: memory.revision, memory: 'Repair the beacons.' }
  await run('library_memory', update)
  assert.equal(JSON.parse((await call('library_memory', update)).content[0].text).code, 'CONFLICT')
  assert.equal((await run('library_context', { name: 'shore' })).memory, '')
  assert.equal((await run('project_open', ref)).revision, revision)
  assert.equal((await run('library_use', { ...ref, asset: 'firefly.json' })).path, 'assets/firefly.json')
  assert.equal(existsSync(join(library.games, 'shore/assets/firefly.json')), false)
  const op = { name: 'custom', operation: 'echo', input: { count: 5 } }
  assert.equal((await run('library_adapter_call', op)).count, 5)
  assert.equal((await call('library_adapter_call', { ...op, input: { count: '5' } })).isError, true)
  assert.equal(
    (await call('library_adapter_call', { name: 'custom', operation: 'change' })).isError,
    true,
  )
  assert.equal(
    (await run('library_adapter_write', { name: 'custom', operation: 'change' })).changed,
    true,
  )
  assert.equal((await run('library_check', { action: 'test', games: ['summit'] })).ok, true)
})

test('Read-only and ordinary library connections omit management tools', async (t) => {
  const library = fixture(t)
  const { tools, run } = await agent(t, library, '--read-only')
  for (const tool of [
    'project_create',
    'world_edit',
    'library_adapter_write',
    'library_use',
    'library_memory',
    'library_check',
    'library_upgrade',
  ])
    assert.ok(!tools.includes(tool))
  const adapter = await run('library_adapter_tools', { name: 'custom' })
  assert.deepEqual(
    adapter.tools.map((t) => t.id),
    ['echo'],
  )
  const standard = await agent(t, library)
  assert.ok(standard.tools.includes('world_edit'))
  assert.ok(!standard.tools.includes('project_create') && !standard.tools.includes('library_check'))
})

test('Studio accepts scoped local actions only and never offers a release or an arbitrary path', async (t) => {
  const library = fixture(t)
  const { url, server } = await startLibrary(library)
  t.after(() => server.close())
  const request = (action, options = {}, origin = url) =>
    fetch(url + '/api/action', {
      method: 'POST',
      headers: { origin, 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'summit', action, ...options }),
    })
  const games = await (await fetch(url + '/api/library')).json()
  assert.equal(games.games.length, 3)
  assert.equal(JSON.stringify(games).includes(library.base), false)
  assert.equal((await request('context', {}, 'https://example.org')).status, 403)
  assert.equal((await request('release')).status, 400)
  assert.equal((await request('context', { name: '../summit' })).status, 400)
  assert.equal((await request('context', { name: 'a'.repeat(5000) })).status, 400)
  const use = await request('use', { asset: 'firefly.json' })
  assert.equal(use.status, 200)
  const file = join(library.resolveGame('summit').root, 'assets/firefly.json')
  assert.ok(readFileSync(file).length > 0)
  assert.equal((await request('use', { asset: 'firefly.json' })).status, 400)
  assert.equal((await request('test', { name: 'shore' })).status, 400)
  assert.equal((await request('test')).status, 200)
})

test('Registration preserves hooks, blocks overlapping roots and retires per-game state', async (t) => {
  const library = fixture(t)
  const root = library.resolveGame('summit').root
  const updated = library.add('summit', root, { title: 'Highlands' })
  assert.equal(updated.config, join(root, 'game.mjs'))
  const child = join(root, 'nested')
  mkdirSync(child)
  copyFileSync(join(root, 'world.json'), join(child, 'world.json'))
  assert.throws(() => library.add('nested', child), /nested/)
  const png = join(library.workspace, 'previews/summit.png')
  writeFileSync(png, 'saved')
  await operate(library, 'test', 'summit')
  assert.equal((await operate(library, 'history', 'summit')).history.length, 1)
  library.remove('summit')
  assert.ok(!existsSync(png))
  library.add('summit', root)
  assert.equal((await operate(library, 'history', 'summit')).history.length, 0)
  const batchResult = await batch(library, 'test')
  assert.deepEqual(
    batchResult.results.map((r) => r.name),
    ['custom', 'summit'],
  )
})

test('Malformed registration rows do not shadow unrelated games or allow partial registry writes', (t) => {
  const library = fixture(t)
  const file = join(library.workspace, 'registry.json')
  const records = JSON.parse(readFileSync(file))
  records.games.push(null, records.games[0])
  writeFileSync(file, JSON.stringify(records))
  assert.deepEqual(
    catalog(library).games.map((game) => game.name),
    ['custom', 'shore'],
  )
  assert.throws(() => library.resolveGame('summit'))
  assert.throws(() => library.remove('custom'), /Repair/)
})

test('A failed registration returns a staged game to its original place', (t) => {
  const library = fixture(t)
  const stage = join(library.games, '.creating-123abc')
  mkdirSync(stage)
  copyFileSync('tools/starter/world.json', join(stage, 'world.json'))
  assert.throws(() => library.adopt('new', stage, { title: 't'.repeat(101) }), /title/)
  assert.ok(existsSync(join(stage, 'world.json')))
  assert.ok(!existsSync(join(library.games, 'new')))
  assert.ok(library.adopt('new', stage, {}).trusted)
})

test('A removed game cannot save through an open Studio session', async (t) => {
  const library = fixture(t)
  const sessions = launchers(library)
  t.after(() => sessions.close())
  const game = library.resolveGame('summit')
  const { url } = await sessions.open('edit', game.name)
  const before = await (await fetch(url + '/world.json')).json()
  library.remove(game.name)
  const response = await fetch(url + '/__world/save', {
    method: 'POST',
    headers: { origin: url, 'content-type': 'application/json' },
    body: JSON.stringify({ previous: before, doc: { ...before, seed: 947 } }),
  }).catch(() => null)
  assert.ok(!response || !response.ok)
  assert.deepEqual(JSON.parse(readFileSync(join(game.root, 'world.json'))), before)
})
