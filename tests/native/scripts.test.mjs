import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, test } from 'node:test'
import { bundleGame } from '../../tools/native/bundle.mjs'
import { probeNative } from '../../tools/native/probe.mjs'
import grove from '../../tools/library/templates/grove.json' with { type: 'json' }
import starter from '../../tools/starter/world.json' with { type: 'json' }
import { players } from '../support/players.mjs'

// Plays a small game and resolves with its report, or with what the player printed before it gave up.
async function play(t, player, source, route = [{ frames: 1 }]) {
  const dir = mkdtempSync(join(tmpdir(), 'hermatic-scripts-'))
  t.after(() => rmSync(dir, { recursive: true }))
  const file = (name, text) => {
    writeFileSync(join(dir, name), text)
    return join(dir, name)
  }
  file('test.mjs', source)
  const game = await bundleGame({ root: dir, id: 'test', entry: 'test.mjs', width: 16, height: 16 })
  const args = ['--game', file('game.hpk', game), '--replay', file('route.json', JSON.stringify(route))]
  return new Promise((done) => {
    execFile(player.file, args, { timeout: 60000 }, (error, stdout, stderr) =>
      done(error ? { error: stderr, code: error.code } : JSON.parse(stdout)),
    )
  })
}

for (const player of players) {
  describe('On ' + player.name, { skip: player.skip, concurrency: 4 }, () => {
    test('a script that never ends is stopped and says where it was', async (t) => {
      const from = Date.now()
      const { error } = await play(
        t,
        player,
        `const endless = () => { for (;;); }
        export default () => ({ step() {}, draw: endless })`,
      )
      assert.match(error, /interrupted.*at \w+ \(\w+:\d+:\d+\)/s)
      assert.ok(Date.now() - from > 4500)
    })

    test('a game that never starts is stopped as well', async (t) => {
      const { error } = await play(t, player, 'export default () => { for (;;); }')
      assert.match(error, /interrupted/)
    })

    test('scripts that keep everything run out of memory without taking the computer along', async (t) => {
      const keep = (what) =>
        `const all = []
        export default () => ({ step() {}, draw() { for (;;) all.push(${what}) } })`
      const [lists, buffers, piece] = await Promise.all([
        play(t, player, keep('new Array(1 << 18).fill(0.5)')),
        play(t, player, keep('new Uint8Array(1 << 20)')),
        // V8 cannot go on after this one. The player still ends in an orderly way.
        play(t, player, keep('new Array(3e7).fill(0.5)')),
      ])
      assert.match(lists.error, /out of memory/i)
      assert.match(buffers.error, /out of memory|allocation failed/i)
      assert.match(piece.error, /out of memory/i)
      assert.deepEqual([lists.code, buffers.code, piece.code], [1, 1, 1])
    })

    test('a game can go on without a buffer that is too large', async (t) => {
      const { checkpoints } = await play(
        t,
        player,
        `let caught
        export default ({ canvas }) => ({
          step() {},
          draw() {
            try { canvas.getContext('2d').createImageData(1e5, 1e5) } catch (error) { caught = error.name }
          },
          inspect: () => caught,
        })`,
      )
      assert.equal(checkpoints[0], 'RangeError')
    })

    test('an error says its message and where it came from', async (t) => {
      const { error } = await play(
        t,
        player,
        `function broken(thing) { return thing.missing.part }
        export default () => ({ step() {}, draw: () => broken({}) })`,
      )
      assert.match(error, /undefined.*at \w+ \(\w+:\d+:\d+\)/s)
    })

    test('what a promise, a microtask or a finalizer throws is not lost', async (t) => {
      const game = (draw) => `
        const registry = new FinalizationRegistry(() => { throw new Error('from a finalizer') })
        export default ({ createCanvas }) => ({ step() {}, draw() { ${draw} } })`
      const [task, finalizer, endless] = await Promise.all([
        play(t, player, game("queueMicrotask(() => { throw new Error('from a task') })")),
        play(t, player, game('for (let i = 0; i < 200; i++) registry.register(createCanvas(64, 64))'), [
          { frames: 600 },
        ]),
        play(t, player, game('Promise.resolve().then(() => { for (;;); })')),
      ])
      assert.match(task.error, /from a task.*at .*\w+:\d+:\d+/s)
      assert.match(finalizer.error, /from a finalizer/)
      assert.match(endless.error, /interrupted/)
    })

    test('scripts find neither modules nor files, and only the names a game knows', async (t) => {
      const { checkpoints } = await play(
        t,
        player,
        `let found
        import(['./other', 'mjs'].join('.')).catch(() => { found = 'nothing' })
        export default () => ({ step() {}, draw() {}, inspect: () => [
          found, typeof require, typeof fetch, typeof WebAssembly, atob(btoa('caf\\xe9')),
        ] })`,
        [{ frames: 1 }],
      )
      assert.deepEqual(checkpoints[0], ['nothing', 'undefined', 'undefined', 'undefined', 'caf\xe9'])
    })

    test('promises run after the frame that made them', async (t) => {
      const { checkpoints } = await play(
        t,
        player,
        `const order = []
        export default () => ({
          step() {},
          draw() {
            queueMicrotask(() => order.push('task'))
            Promise.resolve().then(() => order.push('promise'))
            order.push('frame')
          },
          inspect: () => order,
        })`,
        [{ frames: 2 }],
      )
      assert.deepEqual(checkpoints[0], ['frame', 'task', 'promise', 'frame', 'task', 'promise'])
    })

    test('saves are kept, removed and refused beyond their budget', async (t) => {
      const { checkpoints } = await play(
        t,
        player,
        `const log = []
        export default () => ({
          step() {},
          draw() {
            log.push(localStorage.getItem('camp'))
            localStorage.setItem('camp', 'Höhle \\u{1f525}')
            log.push(localStorage.getItem('camp'))
            try { localStorage.setItem('camp', 'a'.repeat(5 << 20)) } catch (error) { log.push(error.message) }
            log.push(localStorage.getItem('camp'))
            localStorage.removeItem('camp')
            log.push(localStorage.getItem('camp'))
          },
          inspect: () => log,
        })`,
      )
      const kept = 'Höhle \u{1f525}'
      assert.deepEqual(checkpoints[0], [null, kept, 'Failed to write game save', kept, null])
    })

    test('canvases nobody holds any more give their surfaces back', async (t) => {
      const { surfaceBytes, checkpoints } = await play(
        t,
        player,
        `const kept = []
        export default ({ canvas, createCanvas }) => ({
          step() {},
          draw() {
            for (let i = 0; i < 5; i++) createCanvas(12, 12).getContext('2d')
            const strip = createCanvas(256, 192)
            strip.getContext('2d').fillRect(0, 0, 4, 2)
            canvas.getContext('2d').drawImage(strip, 0, 0)
            if (kept.length < 3) kept.push(strip)
          },
          inspect: () => kept.map((strip) => strip.getContext('2d').getImageData(3, 1, 1, 1).data[3]),
        })`,
        [{ frames: 4800 }],
      )
      // All of them together would take 900 MB. V8 lets more of them pile up before it looks.
      assert.ok(surfaceBytes < (player.fast ? 128 : 16) * 1024 * 1024, surfaceBytes)
      assert.deepEqual(checkpoints[0], [255, 255, 255])
    })

    test('images far outside, turned around and enlarged land where they should', async (t) => {
      // Enough calls for the fast player to compile this and call the host without a detour.
      const { checkpoints } = await play(
        t,
        player,
        `export default ({ canvas, createCanvas }) => {
          const ctx = canvas.getContext('2d'), image = createCanvas(2, 1), art = image.getContext('2d')
          art.fillStyle = '#f00'
          art.fillRect(0, 0, 1, 1)
          art.fillStyle = '#00f'
          art.fillRect(1, 0, 1, 1)
          function draw() {
            ctx.setTransform(1, 0, 0, 1, 0, 0)
            ctx.clearRect(0, 0, 16, 16)
            ctx.drawImage(image, 6e9, 0, 2, 1)
            ctx.drawImage(image, -1e9 + 1, 0, 2e9, 1)
            ctx.setTransform(-1, 0, 0, 1, 16, 0)
            ctx.drawImage(image, 0, 4)
          }
          return { step() {}, draw() { for (let i = 0; i < 400; i++) draw() }, inspect: () =>
            [[0, 0], [1, 0], [14, 4], [15, 4], [13, 4]].map(([x, y]) => [...ctx.getImageData(x, y, 1, 1).data]) }
        }`,
        [{ frames: 60 }],
      )
      const [red, blue] = [
        [255, 0, 0, 255],
        [0, 0, 255, 255],
      ]
      assert.deepEqual(checkpoints[0], [red, blue, blue, red, [0, 0, 0, 0]])
    })
  })
}

test('Both players show the same frames for the same route', { skip: players[1].skip }, async () => {
  const route = [
    { frames: 26, keys: 2 },
    { frames: 1, keys: 32 },
    { frames: 40, keys: 6 },
    { frames: 1, keys: 512 },
    { frames: 90, keys: 1 },
  ]
  for (const world of [starter, { ...grove.world, id: 'grove' }]) {
    const [small, fast] = await Promise.all(
      players.map(async ({ fast }) => ({
        report: await probeNative({ world, route, fast }),
        frame: await probeNative({ world, route, fast, capture: true }),
      })),
    )
    assert.deepEqual(fast.report.checkpoints, small.report.checkpoints)
    assert.ok(fast.frame.png === small.frame.png, world.id + ' looks different')
  }
})
