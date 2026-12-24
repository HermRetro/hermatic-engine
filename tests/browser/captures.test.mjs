import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { rangeOf } from '../../lib/art/plans.js'
import { createSimulation } from '../../lib/simulation/index.js'
import { frameOf, renderFrame } from '../../tools/cli/capture.mjs'
import { startOptions } from '../../tools/cli/validate.mjs'
import { projects } from '../../tools/mcp/projects.mjs'
import { registerRuntime } from '../../tools/mcp/runtime.mjs'
import { compileWorld } from '../../tools/project.mjs'
import starter from '../../tools/starter/world.json' with { type: 'json' }
import route from '../../tools/starter/route.json' with { type: 'json' }
import { decodePng } from '../support/png.mjs'
import { project, tools } from '../support/project.mjs'
import { story, village, world } from '../support/village.mjs'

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

test('CLI captures label a grid of hours and a sheet of frames for routes and free cameras', (t) => {
  const { cli } = project(t, { 'world.json': starter, 'route.json': route })
  const map = compileWorld(starter)
  function capture(...args) {
    const { status, ...report } = cli('capture', ...args)
    assert.equal(status, 0, report.error)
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
  const { root } = project(t, { 'world.json': starter })
  const { game_capture: run } = tools(registerRuntime, projects({ project: root }), { readOnly: true })
  const { png } = await run({ hours: [6, 20], region: 'island', x: -480, y: 0 })
  const image = decodePng(Buffer.from(png, 'base64'))
  assert.deepEqual([image.width, image.height], [962, 284])
  const sheet = decodePng(Buffer.from((await run({ frames: 2, every: 1, steps: route })).png, 'base64'))
  assert.deepEqual([sheet.width, sheet.height], [962, 284])
  await assert.rejects(run({ hour: 6, hours: [7] }), /one of/)
  await assert.rejects(run({ hours: [7], every: 30 }), /every with frames, not hours/)
})

test('A strip of hours follows one person through doors and labels where they are', (t) => {
  const { root, cli } = project(t, { 'world.json': world, 'story.json': story })
  const report = cli('capture', 'day.png', '--hours', '8,15,23', '--follow', 'ida')
  assert.deepEqual(
    report.cells.map((c) => c.label),
    ['08:00 · ida · street', '15:00 · ida · street', '23:00 · ida · cottage'],
  )
  const image = decodePng(readFileSync(join(root, 'day.png')))
  assert.deepEqual([image.width, image.height], [report.width, report.height])
  assert.match(cli('capture', 'no.png', '--follow', 'bram').error, /Unknown entity bram/)
  assert.match(cli('capture', 'no.png', '--follow', 'ida', '--x', '0', '--y', '0').error, /not both/)
})

test('game_capture follows a person over MCP', async (t) => {
  const { root } = project(t, { 'world.json': world, 'story.json': story })
  const { game_capture } = tools(registerRuntime, projects({ project: root }))
  const shot = async (hours, follow) =>
    decodePng(Buffer.from((await game_capture({ hours, follow })).png, 'base64'))
  const [ida, joss] = [await shot([15, 23], 'ida'), await shot([15, 23], 'joss')]
  assert.deepEqual([ida.width, ida.height], [2 * 482 - 2, 284])
  assert.ok(!ida.data.equals(joss.data), 'each strip keeps its own person in view')
  await assert.rejects(shot([8], 'bram'), /Unknown entity bram/)
})

test('a capture shows the story it was given over the one in the config', async (t) => {
  const { root } = project(t, { 'game.mjs': 'export const story = ' + JSON.stringify(story) })
  const draft = village().story
  draft.characters[0].schedule = [{ location: 'corner', activity: 'read' }]
  const map = compileWorld(world)
  const at = async (given) => {
    const sim = createSimulation(map, startOptions(world, { story: given }))
    sim.setHour(9)
    return renderFrame(sim, {
      config: join(root, 'game.mjs'),
      story: given,
      region: 'street',
      x: 660,
      y: -60,
    })
  }
  assert.notEqual(await at(draft), await at(story))
})
