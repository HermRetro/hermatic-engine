import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { mkdtempSync, writeFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { test } from 'node:test'
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio'
import { makeServer } from '../tools/mcp/server.mjs'
import { projects } from '../tools/mcp/projects.mjs'
import { listen } from '../tools/mcp/http.mjs'
import route from '../tools/starter/route.json' with { type: 'json' }

async function connect(t, transport) {
  const client = new Client({ name: 'engine-test', version: '1.0.0' })
  t.after(() => client.close())
  await client.connect(transport)
  return client
}
const local = (...args) =>
  new StdioClientTransport({
    command: process.execPath,
    args: [resolve('tools/cli/main.mjs'), 'mcp', ...args],
  })
function call(client, name, args = {}) {
  return client.callTool({ name, arguments: args })
}
async function run(client, name, args) {
  const result = await call(client, name, args)
  assert.ok(!result.isError, JSON.stringify(result.content))
  return result.structuredContent
}

test('Independent stdio and HTTP sessions create, edit, play, restore and export against the same workspace', async (t) => {
  const workspace = mkdtempSync(join(tmpdir(), 'hermatic-games-'))
  t.after(() => {
    const files = readdirSync(workspace)
    assert.ok(files.every((f) => f === 'bay'))
    rmSync(workspace, { recursive: true })
  })
  const store = projects({ workspace })
  const token = randomBytes(32).toString('hex')
  const factory = () => makeServer(store, { workspace: true })
  await assert.rejects(listen(factory, 0, ''), /requires/)
  const host = await listen(factory, 0, token)
  t.after(() => host.close())
  const url = new URL('http://127.0.0.1:' + host.address().port + '/mcp')
  assert.equal((await fetch(url)).status, 401)
  const headers = { Authorization: 'Bearer ' + token }
  assert.equal(
    (await fetch(url, { headers: { ...headers, Origin: 'https://example.com' } })).status,
    403,
  )
  const remote = await connect(t, new StreamableHTTPClientTransport(url, { requestInit: { headers } }))
  const agent = await connect(t, local('--workspace', workspace))
  assert.ok((await agent.listTools()).tools.some((tool) => tool.name === 'game_capture'))
  const resources = (await agent.listResources()).resources
  for (const { uri } of resources)
    assert.ok((await agent.readResource({ uri })).contents[0].text.length > 100)
  const ref = { name: 'bay' }
  const schema = (await agent.listTools()).tools.find((t) => t.name === 'world_edit').inputSchema
  assert.ok(schema.required.includes('name'))
  assert.ok(schema.properties.name.pattern)
  const created = await run(agent, 'project_create', ref)
  assert.equal(created.world.id, 'bay')
  const large = structuredClone(created.world)
  large.entities[0].data = { text: '' }
  const base = Buffer.byteLength(JSON.stringify(large))
  large.entities[0].data.text = 'a'.repeat(4 * 1024 * 1024 - base)
  assert.equal((await run(remote, 'world_validate', { ...ref, world: large })).valid, true)
  assert.equal(
    (await call(agent, 'game_playtest', { ...ref, steps: [{ walk: 'key', wait: 10 }] })).isError,
    true,
  )
  const rest = await run(remote, 'game_playtest', { ...ref, steps: [{ rest: 2 }] })
  assert.equal(Math.floor(rest.environment.hour), 10)
  assert.deepEqual(await run(remote, 'project_list'), { projects: ['bay'] })
  const { revision } = await run(remote, 'project_open', ref)
  assert.equal(revision, created.revision)
  assert.match((await run(remote, 'engine_help', { section: 'authoring' })).text, /sprite/)
  assert.match((await run(remote, 'engine_help', { section: 'web-streaming' })).text, /streaming/)
  const plan = await run(remote, 'game_explore', { ...ref, target: 'signal' })
  assert.equal(plan.found, true)
  assert.deepEqual((await run(agent, 'game_playtest', { ...ref, steps: plan.steps })).flags, [
    'lens',
    'lit',
  ])
  const summary = await run(agent, 'project_open', { ...ref, includeWorld: false })
  assert.equal(summary.world, undefined)
  assert.equal(summary.revision, revision)
  const page = await run(agent, 'world_slice', { ...ref, collection: 'entities', count: 2, revision })
  assert.equal(page.next, 2)
  assert.equal(page.items.length, 2)
  const { snapshot } = await run(agent, 'project_snapshot', ref)
  const edit = {
    ...ref,
    revision,
    operations: [{ op: 'patch', collection: 'entities', id: 'key', value: { x: 250 } }],
  }
  const preview = await run(remote, 'world_edit', { ...edit, dryRun: true })
  assert.equal((await run(agent, 'world_inspect', { ...ref, id: 'key' })).entity.x, 235)
  const saved = await run(agent, 'world_edit', edit)
  assert.equal(saved.world, undefined)
  const stale = await call(remote, 'world_slice', {
    ...ref,
    collection: 'entities',
    offset: 2,
    revision,
  })
  assert.equal(JSON.parse(stale.content[0].text).code, 'CONFLICT')
  assert.equal(saved.revision, preview.revision)
  assert.equal((await call(remote, 'world_edit', edit)).isError, true)
  assert.equal(
    (await run(remote, 'world_query', { ...ref, region: 'island', x: 250, y: 200, radius: 0 }))
      .entities[0].id,
    'key',
  )
  assert.equal((await run(agent, 'world_validate', ref)).valid, true)
  const result = await run(remote, 'game_playtest', { ...ref, steps: route })
  assert.deepEqual(result.flags, ['lens', 'lit'])
  assert.equal((await run(remote, 'game_simulate', { ...ref, ticks: 60 })).tick, 60)
  assert.equal((await run(agent, 'game_benchmark', { ...ref, seconds: 1 })).ticks, 120)
  assert.deepEqual(
    (await run(remote, 'project_snapshots', ref)).snapshots.map((s) => s.id),
    [snapshot],
  )
  assert.equal(
    (await run(remote, 'project_restore', { ...ref, revision: saved.revision, snapshot })).revision,
    revision,
  )
  const build = await run(agent, 'game_export', { ...ref, revision, streaming: true })
  assert.ok(build.stats.startupBytes > 0)
  assert.equal(build.stats.deferredBytes, 0)
  assert.ok(build.files['index.html'])
  assert.ok(build.compressedBytes < 120000)
})

test('Read-only mode publishes no mutating tools and reports broken routes precisely', async (t) => {
  const agent = await connect(t, local('--project', 'tools/starter', '--read-only'))
  const tools = (await agent.listTools()).tools
  assert.ok(tools.every((t) => t.annotations.readOnlyHint))
  assert.ok(
    !tools.some((t) =>
      ['game_export', 'world_edit', 'project_create', 'project_restore'].includes(t.name),
    ),
  )
  const failure = await call(agent, 'game_playtest', { steps: [{ use: 'tower' }] })
  assert.equal(failure.isError, true)
  assert.equal(JSON.parse(failure.content[0].text).details.index, 0)
})

test('Host-selected adapters expose only their own scoped tools and obey read-only mode', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'hermatic-adapter-'))
  t.after(() => {
    assert.deepEqual(readdirSync(dir), ['adapter.mjs'])
    rmSync(dir, { recursive: true })
  })
  writeFileSync(
    join(dir, 'adapter.mjs'),
    `export function register(tool,{z,readOnly}){
    tool('inspect_game','Inspect',{id:z.string()},({id})=>({id,readOnly}))
    tool('write_game','Save',{},()=>({}),'replace')
  }`,
  )
  const client = await connect(t, local('--project', dir, '--adapter', 'adapter.mjs', '--read-only'))
  assert.deepEqual((await client.listTools()).tools.map((t) => t.name).sort(), [
    'engine_help',
    'inspect_game',
  ])
  assert.deepEqual(await run(client, 'inspect_game', { id: 'tree' }), { id: 'tree', readOnly: true })
  assert.equal((await call(client, 'inspect_game', { id: 'tree', unexpected: true })).isError, true)
})

test('An authored character can change progression without project JavaScript', async (t) => {
  const workspace = mkdtempSync(join(tmpdir(), 'hermatic-dialogue-'))
  t.after(() => {
    assert.deepEqual(readdirSync(workspace), ['game'])
    rmSync(workspace, { recursive: true })
  })
  const client = await connect(t, local('--workspace', workspace))
  const name = 'game'
  const { revision } = await run(client, 'project_create', { name })
  const hermatic = {
    dialogue: [{ label: 'Light the way', gives: ['torch'] }],
    sprite: { colors: { a: '#aaff55' }, frames: [['aa', 'aa']] },
  }
  const args = {
    name,
    revision,
    operations: [
      {
        op: 'add',
        collection: 'entities',
        id: 'guide',
        value: { surface: 'shore', kind: 'npc', x: 300, data: { hermatic } },
      },
    ],
  }
  const draft = await run(client, 'world_edit', { ...args, dryRun: true })
  const proof = await run(client, 'game_playtest', {
    name,
    world: draft.world,
    steps: [{ walk: 'guide' }, { use: 'guide' }],
  })
  assert.deepEqual(proof.inventory, ['torch'])
  const saved = await run(client, 'world_edit', args)
  const result = await run(client, 'game_playtest', {
    name,
    steps: [{ walk: 'guide' }, { use: 'guide' }, { reload: true }, { has: 'torch' }],
  })
  assert.deepEqual(result.inventory, ['torch'])
  hermatic.sprite.frames = [['z']]
  const invalid = await call(client, 'world_edit', {
    name,
    revision: saved.revision,
    operations: [{ ...args.operations[0], op: 'replace' }],
  })
  assert.equal(JSON.parse(invalid.content[0].text).diagnostics[0].code, 'sprite-pixel')
  assert.equal((await run(client, 'project_open', { name })).revision, saved.revision)
})
