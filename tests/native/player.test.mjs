import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir, homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { execFileSync } from 'node:child_process'
import { exportNative } from '../../tools/native/export.mjs'
import { probeNative } from '../../tools/native/probe.mjs'
import { compileWorld } from '../../tools/project.mjs'
import { createSimulation } from '../../lib/simulation/index.js'
import world from '../../tools/starter/world.json' with { type: 'json' }

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'hermatic-player-'))
  t.after(() => {
    assert.ok(
      readdirSync(dir).every((f) => ['dist', 'test.mjs', 'replay.json', 'capture.png'].includes(f)),
    )
    rmSync(dir, { recursive: true })
  })
  return dir
}

test('Native export starts without Node or browser, never embeds the local checkout, replays the same SDK game and preserves a good build on failure', async (t) => {
  const root = fixture(t)
  const { entry, files } = await exportNative({ root, id: world.id, world })
  const exe = join(root, 'dist', entry)
  for (const f of Object.keys(files)) {
    const body = readFileSync(join(root, 'dist', f))
    for (const path of [resolve('.'), homedir()])
      assert.equal(body.includes(path), false, 'private build paths in ' + f)
  }
  const input = join(root, 'replay.json'),
    png = join(root, 'capture.png')
  const segments = [
    { frames: 26, keys: 2 },
    { frames: 1, keys: 32 },
    { frames: 12, keys: 6 },
    { frames: 16 },
  ]
  writeFileSync(input, JSON.stringify(segments))
  const result = JSON.parse(execFileSync(exe, ['--replay', input, '--capture', png], { cwd: root }))
  const sim = createSimulation(compileWorld(world))
  for (const [i, { frames, keys = 0 }] of segments.entries()) {
    for (let tick = 0; tick < frames * 2; tick++)
      sim.step({
        right: !!(keys & 2),
        jump: !!(keys & 4) && tick === 0,
        held: !!(keys & 4),
        use: !!(keys & 32) && tick === 0,
      })
    assert.deepEqual(result.checkpoints[i].player, sim.save().player)
  }
  assert.deepEqual(result.checkpoints.at(-1).flags, ['lens'])
  assert.ok(result.surfaceBytes < 16 * 1024 * 1024)
  assert.equal(readFileSync(png).readUInt32BE(16), 480)
  await assert.rejects(exportNative({ root, id: world.id, world: { ...world, spawn: 'missing' } }))
  assert.ok(readFileSync(exe).length > 0)
  const capture = await probeNative({ world, route: segments, capture: true })
  assert.deepEqual(Buffer.from(capture.png, 'base64'), readFileSync(png))
})

test('Custom native scripts draw layered art and call the Rust traversal kernel', async (t) => {
  const root = fixture(t)
  writeFileSync(
    join(root, 'test.mjs'),
    `
    export default function create({canvas, createCanvas}){
      const a=createCanvas(4,4), b=a.getContext('2d')
      b.fillStyle='#936bb4'
      b.fillRect(0,0,4,4)
      let body=[10,8,0,0]
      return {
        step(){body=__traverse(2,body,[1,0,0,1000])},
        draw(){canvas.getContext('2d').drawImage(a,body[0],body[1])},
        inspect(){return body}
      }
    }`,
  )
  const { entry } = await exportNative({ root, id: 'train', entry: 'test.mjs', width: 80, height: 32 })
  const frame = join(root, 'capture.png')
  const r = JSON.parse(execFileSync(join(root, 'dist', entry), ['--capture', frame]))
  assert.ok(r.checkpoints[0][0] > 10)
  assert.equal(readFileSync(frame).readUInt32BE(16), 80)
})

test('Streaming through thousands of temporary canvases stays below the surface budget', async (t) => {
  const root = fixture(t)
  writeFileSync(
    join(root, 'test.mjs'),
    `
    export default function({canvas,createCanvas}){
      return {step(){},draw(){
        for(let i=0;i<5;i++) createCanvas(12,12).getContext("2d")
        const strip=createCanvas(256,192)
        strip.getContext('2d').fillRect(0,0,4,2)
        canvas.getContext('2d').drawImage(strip,0,0)
      }}
    }`,
  )
  const { entry } = await exportNative({ root, id: 'scroll', entry: 'test.mjs', width: 16, height: 16 })
  const file = join(root, 'replay.json')
  writeFileSync(file, JSON.stringify([{ frames: 2400 }]))
  const report = JSON.parse(execFileSync(join(root, 'dist', entry), ['--replay', file]))
  assert.ok(report.surfaceBytes < 16 * 1024 * 1024)
})

test('An incompatible host or ambiguous native entry fails before publishing', async (t) => {
  const root = fixture(t)
  const opts = { root, id: world.id, world }
  await assert.rejects(exportNative({ ...opts, wasm: true }), /web export/)
  await assert.rejects(exportNative({ ...opts, entry: 'test.mjs' }), /one native entry/)
  await assert.rejects(exportNative({ ...opts, player: process.execPath }), /Incompatible/)
  assert.deepEqual(readdirSync(root), [])
})
