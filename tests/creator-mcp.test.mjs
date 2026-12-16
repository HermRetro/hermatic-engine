import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Client } from '@modelcontextprotocol/client'
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio'
import { resolve } from 'node:path'

test('Read-only creator tools deliver editable animated pixels, forecasts, quest choices and simulation journeys', async (t) => {
  const client = new Client({ name: 'creative', version: '1' })
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [resolve('tools/cli/main.mjs'), 'mcp', '--project', 'tools/starter', '--read-only'],
    }),
  )
  t.after(() => client.close())
  async function run(name, args = {}) {
    const r = await client.callTool({ name, arguments: args })
    assert.ok(!r.isError, JSON.stringify(r.content))
    return r.structuredContent ?? r.content[0]
  }
  const {
    recipes: { beacon },
  } = await run('art_examples')
  const { sprite, entityCompatible } = await run('art_compile', { recipe: beacon })
  assert.equal(entityCompatible, true)
  assert.equal(sprite.frames.length, 4)
  const image = await run('art_capture', { recipe: beacon, frame: 2 })
  assert.equal(image.mimeType, 'image/png')
  assert.equal(Buffer.from(image.data, 'base64').readUInt32BE(16), 32)
  const sky = await run('climate_forecast', { seed: 44, seasonDays: 1, times: [{ day: 3, hour: 12 }] })
  assert.equal(sky.samples[0].season, 'winter')
  const story = {
    id: 'jetty',
    flags: ['fixed'],
    actions: [{ id: 'nail', label: 'Repair', set: ['fixed'], when: { unless: ['fixed'] } }],
  }
  const command = { type: 'action', id: 'nail' }
  const { state } = await run('story_rehearse', { story, steps: [{ command }] })
  assert.deepEqual(state.flags, ['fixed'])
  assert.equal(
    (await run('story_rehearse', { story, steps: [{ command }], save: state })).reason.code,
    'excluded',
  )
  assert.equal((await run('game_journey', { target: 'signal' })).found, true)
  assert.ok((await run('world_analyze')).interactions > 0)
})
