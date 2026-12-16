import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readdirSync, writeFileSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright-core'
import { exportWeb } from '../../tools/web.mjs'

test('A portable game uses the embedded Rust traversal module offline', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'hermatic-boat-'))
  t.after(() => {
    assert.deepEqual(readdirSync(root).sort(), ['dist', 'index.html', 'main.js'])
    rmSync(root, { recursive: true })
  })
  writeFileSync(join(root, 'index.html'), '<script type="module" src="./main.js"></script>')
  writeFileSync(
    join(root, 'main.js'),
    `import {traverse} from 'physics'
    document.body.textContent=JSON.stringify([typeof globalThis.__traverse,traverse('train',{x:2,y:5},{left:0,right:80,drive:1})])`,
  )
  await exportWeb({
    root,
    id: 'train',
    target: 'portable',
    alias: { physics: resolve('engine/physics/traverse.js') },
    wasm: true,
    logLevel: 'silent',
  })
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage({ offline: true })
  await page.goto(pathToFileURL(join(root, 'dist/index.html')).href)
  const [host, body] = JSON.parse(await page.textContent('body'))
  assert.equal(host, 'function')
  assert.ok(body.x > 2)
})
