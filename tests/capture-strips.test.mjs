import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { test } from 'node:test'
import { z } from 'zod'
import { rangeOf } from '../lib/art/plans.js'
import { compileWorld } from '../tools/project.mjs'
import { frameOf, stripOf } from '../tools/cli/capture.mjs'
import { registerRuntime } from '../tools/mcp/runtime.mjs'
import { projects } from '../tools/mcp/projects.mjs'
import { decodePng } from './support/png.mjs'
import world from '../tools/starter/world.json' with { type: 'json' }
import route from '../tools/starter/route.json' with { type: 'json' }

// Crop one cell of a strip, below its label band.
function cell(sheet, index, width, columns) {
  const left = (index % columns) * (width + 2)
  const top = Math.floor(index / columns) * (14 + 270 + 2) + 14
  const data = Buffer.alloc(width * 270 * 4)
  for (let y = 0; y < 270; y++)
    sheet.data.copy(
      data,
      y * width * 4,
      ((top + y) * sheet.width + left) * 4,
      ((top + y) * sheet.width + left + width) * 4,
    )
  return data
}

test('Strip options pick hours or spaced frames and reject everything else', () => {
  assert.equal(stripOf({}), null)
  assert.deepEqual(stripOf({ hours: [6, 22] }), { hours: [6, 22] })
  assert.deepEqual(stripOf({ frames: 4 }), { frames: 4, every: 30 })
  for (const [options, message] of [
    [{ hours: [] }, /1–12 hours/],
    [{ hours: [24] }, /1–12 hours/],
    [{ hours: [NaN] }, /1–12 hours/],
    [{ hour: 6, hours: [7] }, /one of/],
    [{ hours: [6], frames: 2 }, /one of/],
    [{ frames: 1 }, /2–24 frames/],
    [{ frames: 3, every: 0 }, /every/],
    [{ every: 30 }, /Set frames/],
    [{ hours: [6], every: 30 }, /every with frames, not hours/],
  ])
    assert.throws(() => stripOf(options), message)
})

test('CLI captures label a grid of hours and a sheet of frames for routes and free cameras', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'hermatic-strip-'))
  t.after(() => rmSync(root, { recursive: true }))
  writeFileSync(join(root, 'world.json'), JSON.stringify(world))
  writeFileSync(join(root, 'route.json'), JSON.stringify(route))
  const map = compileWorld(world)
  function capture(file, ...args) {
    const { stdout, stderr, status } = spawnSync(
      process.execPath,
      [resolve('tools/cli/main.mjs'), 'capture', file, ...args],
      { cwd: root, encoding: 'utf8' },
    )
    assert.equal(status, 0, stderr)
    const report = JSON.parse(stdout)
    const image = decodePng(readFileSync(report.file))
    assert.deepEqual([image.width, image.height], [report.width, report.height])
    return { report, image }
  }

  const hours = capture(
    'hours.png',
    '--hours',
    '6,12.5,22',
    '--x',
    '-100',
    '--y',
    '0',
    '--region',
    'island',
  )
  assert.deepEqual(
    hours.report.cells.map((c) => c.label),
    ['06:00', '12:30', '22:00'],
  )
  assert.deepEqual([hours.report.width, hours.report.height], [480 * 3 + 4, 284])
  const [dawn, noon, night] = [0, 1, 2].map((i) => cell(hours.image, i, 480, 3))
  assert.notDeepEqual(dawn, noon)
  assert.notDeepEqual(noon, night)

  const frames = capture(
    'frames.png',
    '--route',
    'route.json',
    '--frames',
    '8',
    '--every',
    '60',
    '--phone',
  )
  assert.deepEqual([frames.report.width, frames.report.height], [280 * 6 + 10, 2 * 286 - 2])
  const ticks = frames.report.cells.map((c) => c.tick)
  assert.deepEqual(
    ticks.map((tick) => tick - ticks[0]),
    [0, 60, 120, 180, 240, 300, 360, 420],
  )
  assert.match(frames.report.cells[2].label, /^\+1\.00 s · tick \d+$/)
  assert.notDeepEqual(cell(frames.image, 0, 280, 6), cell(frames.image, 7, 280, 6))

  const { report, image } = capture('loft.png', '--region', 'loft', '--whole')
  const { left, top, right, bottom } = rangeOf(map, map.regions.get('loft'), { width: 480, height: 270 })
  assert.deepEqual([report.width, report.height], [right - left, bottom - top])
  assert.ok(image.height > 270, 'Both floors and the roof are in view')
  assert.throws(() => frameOf({ map }, { region: 'loft', whole: true, phone: true }), /its own view/)
  assert.throws(() => frameOf({ map }, { region: 'attic', whole: true }), /Unknown region/)

  const wide = capture('wide.png', '--hours', '9,21', '--panorama')
  assert.deepEqual([wide.report.width, wide.report.height], [1920, 2 * 286 - 2])
})

test('game_capture returns strips for a free camera and a route', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'hermatic-strip-mcp-'))
  t.after(() => rmSync(root, { recursive: true }))
  writeFileSync(join(root, 'world.json'), JSON.stringify(world))
  let run
  registerRuntime(
    (id, _, fields, handler) => {
      if (id === 'game_capture') run = (args) => handler(z.strictObject(fields).parse(args))
    },
    projects({ project: root }),
    { readOnly: true },
  )
  const { png } = await run({ hours: [6, 20], region: 'island', x: -480, y: 0 })
  const image = decodePng(Buffer.from(png, 'base64'))
  assert.deepEqual([image.width, image.height], [962, 284])
  const sheet = decodePng(Buffer.from((await run({ frames: 2, every: 1, steps: route })).png, 'base64'))
  assert.deepEqual([sheet.width, sheet.height], [962, 284])
  await assert.rejects(run({ hour: 6, hours: [7] }), /one of/)
  await assert.rejects(run({ hours: [7], every: 30 }), /every with frames, not hours/)
})
