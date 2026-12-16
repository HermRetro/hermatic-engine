import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chromium } from 'playwright-core'
import { color, names } from '../../tools/native/canvas/paint.mjs'

const written = [
  'RGB(1,2,3)',
  'rgba(12, 34, 56, 0.5)',
  'rgb(255 0 0 / 50%)',
  'rgb(100% 50% 0%)',
  'rgb(300, -20, 127.5)',
  'hsl(120, 100%, 25%)',
  'hsl(210deg 40% 60%)',
  'hsl(-30 80% 50% / 0.5)',
  'hsla(300, 50%, 50%, 0.25)',
  'hsl(0, 0%, 100%)',
  '#abc',
  '#abcd',
  '#a1b2c3',
  '#a1b2c380',
]
const rejected = ['orangee', 'rgb(1, 2)', 'hsl(a, b, c)', '#12', 'rgb(1 2 3 4 5)', '']

test('The native canvas resolves CSS colors to the same pixels as a browser', async (t) => {
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage()
  const styles = [...names.keys(), ...written, ...rejected]
  const painted = await page.evaluate((styles) => {
    const ctx = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true })
    return styles.map((style) => {
      // An invalid assignment keeps this marker, exactly as the native shim keeps its state.
      ctx.fillStyle = '#010203'
      ctx.fillStyle = style
      ctx.clearRect(0, 0, 1, 1)
      ctx.fillRect(0, 0, 1, 1)
      return [...ctx.getImageData(0, 0, 1, 1).data]
    })
  }, styles)
  for (const [i, style] of styles.entries()) {
    const [r, g, b, a] = painted[i]
    const native = color(style)
    if (rejected.includes(style)) {
      assert.equal(native, undefined, style)
      assert.deepEqual([r, g, b, a], [1, 2, 3, 255], style)
      continue
    }
    assert.notEqual(native, undefined, style)
    const channels = [native >>> 24, (native >>> 16) & 255, (native >>> 8) & 255, native & 255]
    assert.equal(channels[3], a, style)
    // Reading back a translucent pixel rounds through premultiplied storage.
    const slack = a === 255 ? 0 : Math.ceil(255 / (a || 1))
    for (const [n, value] of [r, g, b].entries())
      assert.ok(
        a === 0 || Math.abs(channels[n] - value) <= slack,
        style + ' ' + channels + ' ' + painted[i],
      )
  }
})
