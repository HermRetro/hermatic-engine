import assert from 'node:assert/strict'
import { execFile, spawnSync } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { promisify } from 'node:util'
import { withLock, writeMap } from '../tools/world-file.mjs'

const moduleUrl = new URL('../tools/world-file.mjs', import.meta.url).href

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'hermatic-lock-'))
  const file = join(root, 'world.json')
  writeFileSync(file, '{}')
  t.after(() => {
    const names = readdirSync(root)
    assert.ok(names.every((name) => ['world.json', 'world.json.hermatic-lock'].includes(name)))
    rmSync(root, { recursive: true })
  })
  return { root, file, lock: file + '.hermatic-lock' }
}

function child(file, code) {
  return [
    '--input-type=module',
    '-e',
    `
    import {withLock} from ${JSON.stringify(moduleUrl)}
    import {writeFileSync} from 'node:fs'
    const file = process.argv[1]
    ${code}
  `,
    file,
  ]
}

function crash(file) {
  // An abrupt exit bypasses finally, the same way a disconnected client can.
  const result = spawnSync(
    process.execPath,
    child(
      file,
      `
    withLock(file, ticket => {
      writeFileSync(ticket + '/document.tmp', 'incomplete')
      process.exit(43)
    })
  `,
    ),
  )
  assert.equal(result.status, 43, result.stderr.toString())
}

test('a dead writer and its unfinished map are reclaimed before the next save', (t) => {
  const { root, file, lock } = fixture(t)
  crash(file)
  assert.equal(readdirSync(lock).length, 1)
  writeMap(file, { ready: true }, {}, () => {})
  assert.deepEqual(JSON.parse(readFileSync(file)), { ready: true })
  assert.deepEqual(readdirSync(root), ['world.json'])
})

test('an async writer excludes other processes until its rejection releases the lock', async (t) => {
  const { root, file } = fixture(t)
  const other = child(
    file,
    `
    try {
      withLock(file, () => { throw Error('concurrent entry') })
    } catch(error) {
      if(!/in progress/.test(error.message)) throw error
      console.log('busy')
    }
  `,
  )
  const result = withLock(file, async (ticket) => {
    writeFileSync(join(ticket, 'document.tmp'), 'incomplete')
    const { stdout } = await promisify(execFile)(process.execPath, other)
    assert.equal(stdout.trim(), 'busy')
    throw Error('cancelled')
  })
  assert.throws(() => withLock(file, () => {}), /in progress/)
  await assert.rejects(result, /cancelled/)
  assert.deepEqual(readdirSync(root), ['world.json'])
  assert.equal(
    withLock(file, () => 42),
    42,
  )
})

test('concurrent recovery never admits two writers to the same critical section', async (t) => {
  const { file, root } = fixture(t)
  crash(file)
  const competitor = child(
    file,
    `
    import {rmdirSync, mkdirSync} from 'node:fs'
    try {
      await withLock(file, async () => {
        mkdirSync(file + '.exclusive')
        try {
          await new Promise(resolve=>setImmediate(resolve))
        } finally {
          rmdirSync(file + '.exclusive')
        }
      })
    } catch (error) {
      if(!/in progress/.test(error.message)) throw error
    }
  `,
  )
  await Promise.all(Array.from({ length: 8 }, () => promisify(execFile)(process.execPath, competitor)))
  assert.equal(
    withLock(file, () => true),
    true,
  )
  assert.deepEqual(readdirSync(root), ['world.json'])
})

test('a linked lock directory cannot redirect writes', (t) => {
  const { file, root, lock } = fixture(t)
  symlinkSync(root, lock, 'dir')
  assert.throws(() => withLock(file, () => {}), /regular lock directory/)
  assert.equal(readFileSync(file, 'utf8'), '{}')
})
