import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Client } from '@modelcontextprotocol/client'
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio'
import { resolve } from 'node:path'

test('MCP drives an isolated native application with no project file writes', async (t) => {
  const client = new Client({ name: 'desktop', version: '1' })
  t.after(() => client.close())
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [resolve('tools/cli/main.mjs'), 'mcp', '--project', 'tools/starter', '--read-only'],
    }),
  )
  const route = [
    { frames: 26, keys: 2 },
    { frames: 1, keys: 32 },
  ]
  const call = (name) => client.callTool({ name, arguments: { route } })
  const stats = await call('native_profile')
  assert.ok(!stats.isError, JSON.stringify(stats.content))
  assert.deepEqual(stats.structuredContent.checkpoints[1].flags, ['lens'])
  const capture = await call('native_capture')
  assert.equal(capture.content[0].mimeType, 'image/png')
})
