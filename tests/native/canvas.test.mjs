import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, describe, test } from 'node:test'
import { chromium } from 'playwright-core'
import { bundleGame } from '../../tools/native/bundle.mjs'
import { blended, modes, shaped } from '../support/drawings.mjs'
import { players } from '../support/players.mjs'

// On x64 a browser stays within 3 steps for blended colors and 2 for shapes. On ARM it rounds
// differently, see parity.test.mjs, so allow as much more there.
const rounding = process.arch === 'x64' ? 0 : 2

async function onDesktop(t, player, draw, input) {
  const dir = mkdtempSync(join(tmpdir(), 'hermatic-canvas-'))
  t.after(() => rmSync(dir, { recursive: true }))
  writeFileSync(
    join(dir, 'test.mjs'),
    `const draw = ${draw}
    export default ({ createCanvas }) => ({
      step() {},
      draw() {},
      inspect: () => draw(createCanvas, ${JSON.stringify(input)}),
    })`,
  )
  writeFileSync(
    join(dir, 'game.hpk'),
    await bundleGame({ root: dir, id: 'canvas', entry: 'test.mjs', width: 8, height: 8 }),
  )
  const report = execFileSync(
    player.file,
    ['--game', join(dir, 'game.hpk'), '--capture', join(dir, 'frame.png')],
    { maxBuffer: 1 << 26 },
  )
  return JSON.parse(report).checkpoints[0]
}

// Colors are compared as they are stored, multiplied by their alpha.
function furthest(a, b) {
  assert.equal(a.length, b.length)
  let worst = 0
  for (let i = 0; i < a.length; i++) {
    const alpha = i | 3
    const far = i === alpha ? a[i] - b[i] : (a[i] * a[alpha] - b[i] * b[alpha]) / 255
    worst = Math.max(worst, Math.abs(far))
  }
  return worst
}

for (const player of players) {
  describe('The canvas of ' + player.name + ' and a browser', { skip: player.skip }, async () => {
    const browser = await chromium.launch()
    after(() => browser.close())
    const page = await browser.newPage()
    const inBrowser = (draw, input) =>
      page.evaluate(
        `(${draw})((width, height) => {
          const canvas = document.createElement('canvas')
          return Object.assign(canvas, { width, height })
        }, ${JSON.stringify(input)})`,
      )

    for (const mode of modes)
      test('blend alike with ' + mode, async (t) => {
        const [desktop, web] = [
          await onDesktop(t, player, blended, mode),
          await inBrowser(blended, mode),
        ]
        const worst = furthest(desktop, web)
        assert.ok(worst <= 3 + rounding, 'colors differ by up to ' + worst)
      })

    test('fill, clip, cover and reset alike', async (t) => {
      const [desktop, web] = [await onDesktop(t, player, shaped), await inBrowser(shaped)]
      const size = 40 * 40 * 4
      for (let i = 0; i < web.length; i += size) {
        const worst = furthest(desktop.slice(i, i + size), web.slice(i, i + size))
        assert.ok(worst <= 2 + rounding, 'picture ' + i / size + ' differs by up to ' + worst)
      }
    })
  })
}
