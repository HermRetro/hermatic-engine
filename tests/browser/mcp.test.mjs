import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Client } from '@modelcontextprotocol/client'
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio'
import steps from '../../tools/starter/route.json' with { type: 'json' }

test('MCP agents receive rendered game pixels and measured frame costs without opening a web service', async (t) => {
  const client = new Client({ name: 'player-test', version: '1.0.0' })
  t.after(() => client.close())
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: ['tools/cli/main.mjs', 'mcp', '--project', 'tools/starter', '--read-only'],
    }),
  )
  for (const [width, args] of [
    [280, { phone: true, steps }],
    [1920, { panorama: true, region: 'island', x: 0, y: 0 }],
  ]) {
    const result = await client.callTool({ name: 'game_capture', arguments: args })
    assert.ok(!result.isError, result.content[0]?.text)
    const png = Buffer.from(result.content[0].data, 'base64')
    assert.equal(png.toString('ascii', 1, 4), 'PNG')
    assert.equal(png.readUInt32BE(16), width)
  }
  const startled = { hour: 9, startle: 'rabbit', frames: 5, every: 6 }
  const flight = await client.callTool({ name: 'game_capture', arguments: startled })
  assert.ok(!flight.isError, flight.content[0]?.text)
  assert.equal(flight.content[0].mimeType, 'image/png')
  const missing = await client.callTool({ name: 'game_capture', arguments: { startle: 'griffin' } })
  assert.match(missing.content[0].text, /No animal \\?"griffin/)
  const profile = await client.callTool({ name: 'game_profile', arguments: { low: true } })
  assert.ok(!profile.isError, profile.content[0]?.text)
  const { cache, medianMs, p95Ms } = profile.structuredContent
  assert.ok(cache.bytes > 0 && cache.bytes < 8 * 1024 * 1024)
  assert.ok(cache.count <= 32 && cache.hits > cache.misses)
  assert.ok(p95Ms >= medianMs)
})
