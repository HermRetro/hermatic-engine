import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { engineInfo, planUpgrade, rollback, upgrade, batchVersion } from '../tools/library/versions.mjs'

const name = '@hermretro/hermatic-engine'
const revision = 'a'.repeat(40)
const second = 'b'.repeat(40)
const vendor = (sha) => 'vendor/hermatic-engine-' + sha + '.tgz'
const json = (path, data) => writeFileSync(path, JSON.stringify(data))
const read = (path) => JSON.parse(readFileSync(path))
const installed = 'node_modules/' + name
const testScript = `node -e "require('node:fs').writeFileSync('tested', require('./${installed}/package.json').version)"`

// Fake only the signed-in GitHub CLI. Exercise the real tar, npm installer and game scripts offline.
function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'hermatic-versions-'))
  const root = join(dir, 'game')
  const file = (path) => join(root, path)
  mkdirSync(root)
  mkdirSync(join(dir, 'package'))
  const env = {
    PATH: dir + ':' + process.env.PATH,
    npm_config_offline: 'true',
    npm_config_cache: join(dir, 'cache'),
  }
  for (const [key, value] of Object.entries(env)) {
    const original = process.env[key]
    process.env[key] = value
    t.after(() => {
      if (original === undefined) delete process.env[key]
      else process.env[key] = original
    })
  }
  t.after(() => {
    assert.ok(readdirSync(dir).includes('game'))
    rmSync(dir, { recursive: true })
  })
  writeFileSync(
    join(dir, 'gh'),
    `#!/bin/sh
set -eu
cd "$(dirname "$0")"
test "$1" = api && test "$2" = --hostname && test "$3" = github.com || exit 1
case "$4" in
  repos/HermRetro/hermatic-engine/releases/latest|repos/HermRetro/hermatic-engine/releases/tags/0.0.1) cat release.json ;;
  repos/HermRetro/hermatic-engine/commits/*) test "$5" = --jq && test "$6" = .sha && cat sha ;;
  repos/HermRetro/hermatic-engine/releases/assets/42) test "$6" = 'Accept: application/octet-stream' && cat release.tgz ;;
  *) exit 1 ;;
esac
`,
    { mode: 0o755 },
  )
  const manifest = { name: 'game', private: true, scripts: { test: testScript }, dependencies: {} }
  function pack(pkg) {
    json(join(dir, 'package/package.json'), pkg)
    return execFileSync('tar', ['-czf', '-', 'package'], { cwd: dir })
  }
  function release(version = '0.0.1', sha = revision, overrides = {}) {
    const bytes = pack({
      name,
      version,
      hermaticRevision: sha,
      scripts: { postinstall: 'exit 1' },
      ...overrides,
    })
    const digest = 'sha256:' + createHash('sha256').update(bytes).digest('hex')
    writeFileSync(join(dir, 'sha'), sha)
    writeFileSync(join(dir, 'release.tgz'), bytes)
    const data = {
      tag_name: version,
      draft: false,
      prerelease: false,
      assets: [{ name: 'hermatic-engine.tgz', state: 'uploaded', id: 42, size: bytes.length, digest }],
    }
    json(join(dir, 'release.json'), data)
    return data
  }
  function install(spec) {
    manifest.dependencies[name] = spec
    json(file('package.json'), manifest)
    execFileSync('npm', ['install', '--ignore-scripts', '--no-audit', '--no-fund'], { cwd: root })
  }
  json(file('package.json'), manifest)
  release()
  return { root, file, dir, manifest, pack, release, install }
}

test('Engine discovery reports missing, installed and legacy vendored engines without disclosing paths', (t) => {
  const { root, file, manifest, pack } = fixture(t)
  assert.deepEqual(engineInfo(root), { mode: 'missing', version: null })
  mkdirSync(file(installed), { recursive: true })
  json(file(installed + '/package.json'), { name, version: '1.2.3', hermaticRevision: revision })
  assert.deepEqual(engineInfo(root), { mode: 'installed', version: '1.2.3', revision })
  json(file(installed + '/package.json'), { name, version: root, hermaticRevision: root })
  assert.deepEqual(engineInfo(root), { mode: 'installed', version: null })
  manifest.dependencies[name] = 'file:' + vendor(second)
  json(file('package.json'), manifest)
  mkdirSync(file('vendor'))
  writeFileSync(file(vendor(second)), pack({ name, version: '0.1.0' }))
  assert.deepEqual(engineInfo(root), { mode: 'vendored', version: '0.1.0', revision: second })
})

test('Planning is read-only, a generated link migrates and rollback restores npm links offline', async (t) => {
  const { dir, root, file, install } = fixture(t)
  const checkout = join(dir, 'checkout')
  mkdirSync(checkout)
  json(join(checkout, 'package.json'), { name, version: '0.0.0' })
  mkdirSync(file('.hermatic'))
  symlinkSync(checkout, file('.hermatic/engine'), 'dir')
  install('file:.hermatic/engine')
  const before = engineInfo(root)
  assert.deepEqual(before, { mode: 'linked', version: '0.0.0' })
  const pkg = readFileSync(file('package.json'))
  const lock = readFileSync(file('package-lock.json'))
  const listing = readdirSync(root, { recursive: true })
  const plan = await planUpgrade(root, { version: '0.0.1' })
  assert.deepEqual(plan.from, before)
  assert.deepEqual(plan.to, { mode: 'vendored', version: '0.0.1', revision })
  assert.ok(plan.changed && plan.steps.length)
  assert.ok(!JSON.stringify(plan).includes(dir))
  assert.deepEqual(readdirSync(root, { recursive: true }), listing)
  assert.deepEqual(readFileSync(file('package.json')), pkg)
  assert.deepEqual(readFileSync(file('package-lock.json')), lock)
  assert.deepEqual(await upgrade(root), { ...plan, tested: true })
  assert.equal(readFileSync(file('tested'), 'utf8'), '0.0.1')
  assert.equal(realpathSync(file('.hermatic/engine')), realpathSync(checkout))
  assert.ok(!lstatSync(file(installed)).isSymbolicLink())
  assert.equal(read(file('package-lock.json')).packages[installed].resolved, 'file:' + vendor(revision))
  assert.doesNotMatch(readFileSync(file('package-lock.json'), 'utf8'), /checkout|\.hermatic\/engine/)
  assert.deepEqual(readdirSync(checkout), ['package.json'])
  assert.equal((await upgrade(root)).changed, false)
  assert.deepEqual(await rollback(root), { from: plan.to, to: before, changed: true })
  assert.deepEqual(readFileSync(file('package.json')), pkg)
  assert.deepEqual(readFileSync(file('package-lock.json')), lock)
  assert.equal(realpathSync(file(installed)), realpathSync(checkout))
  assert.ok(!existsSync(file('vendor')))
  await assert.rejects(rollback(root), /No engine rollback/)
})

test('A local source archive can be replaced by a release of the same commit and restored byte-for-byte', async (t) => {
  const { root, file, pack, install } = fixture(t)
  mkdirSync(file('vendor'))
  const version = '0.0.0-local.' + revision
  const local = pack({ name, version, hermaticRevision: revision })
  writeFileSync(file(vendor(revision)), local)
  install('file:' + vendor(revision))
  await upgrade(root)
  assert.equal(engineInfo(root).version, '0.0.1')
  assert.equal((await rollback(root)).to.version, version)
  assert.deepEqual(readFileSync(file(vendor(revision))), local)
  assert.equal(read(file(installed + '/package.json')).version, version)
})

test('A failed game test restores the old installation and preserves the previous rollback', async (t) => {
  const { root, file, manifest, pack, install, release } = fixture(t)
  mkdirSync(file('vendor'))
  const original = 'c'.repeat(40)
  const bytes = pack({ name, version: '0.1.0' })
  writeFileSync(file(vendor(original)), bytes)
  writeFileSync(file('vendor/music.tgz'), 'unrelated')
  manifest.scripts.test =
    testScript +
    " && node -e \"if (require('node:fs').readFileSync('tested','utf8')==='0.0.2') process.exit(1)\""
  install('file:' + vendor(original))
  await upgrade(root)
  assert.ok(!existsSync(file(vendor(original))))
  const pin = readFileSync(file('package.json'))
  const lock = readFileSync(file('package-lock.json'))
  writeFileSync(file('node_modules/marker'), 'previous')
  release('0.0.2', second)
  await assert.rejects(upgrade(root), { code: 'ENGINE_VERSION', message: /npm test/ })
  assert.equal(readFileSync(file('tested'), 'utf8'), '0.0.2')
  assert.deepEqual(readFileSync(file('package.json')), pin)
  assert.deepEqual(readFileSync(file('package-lock.json')), lock)
  assert.equal(readFileSync(file('node_modules/marker'), 'utf8'), 'previous')
  assert.equal(read(file(installed + '/package.json')).version, '0.0.1')
  assert.deepEqual(readdirSync(file('vendor')).sort(), [vendor(revision).slice(7), 'music.tgz'])
  assert.equal((await rollback(root)).to.version, '0.1.0')
  assert.deepEqual(readFileSync(file(vendor(original))), bytes)
  assert.equal(readFileSync(file('vendor/music.tgz'), 'utf8'), 'unrelated')
})

test('Only one rollback is kept and later package edits are protected', async (t) => {
  const { root, file, release } = fixture(t)
  await upgrade(root)
  release('0.0.2', second)
  await upgrade(root)
  assert.deepEqual(readdirSync(file('.hermatic')), ['engine-rollback'])
  const pin = readFileSync(file('package.json'))
  writeFileSync(file('package.json'), pin + '\n')
  await assert.rejects(rollback(root), /changed since/)
  assert.equal(engineInfo(root).version, '0.0.2')
  writeFileSync(file('package.json'), pin)
  assert.equal((await rollback(root)).to.version, '0.0.1')
  assert.equal(read(file(installed + '/package.json')).version, '0.0.1')
  await assert.rejects(rollback(root), /No engine rollback/)
})

test('A failed npm install leaves an uninstalled game without a lockfile or dependencies', async (t) => {
  const { root, file, manifest } = fixture(t)
  manifest.dependencies.foo = 'file:missing.tgz'
  json(file('package.json'), manifest)
  await assert.rejects(upgrade(root), { code: 'ENGINE_VERSION', message: /npm install/ })
  assert.deepEqual(read(file('package.json')), manifest)
  assert.deepEqual(readdirSync(root), ['package.json'])
})

test('Only exact stable tags with matching GitHub metadata and archive contents are accepted', async (t) => {
  const { root, dir, release } = fixture(t)
  const metadata = join(dir, 'release.json')
  await assert.rejects(planUpgrade(root, { version: '../0.0.1' }), /stable version/)
  await assert.rejects(
    planUpgrade(root, { version: '0.0.2' }),
    (error) => error.code === 'ENGINE_VERSION' && !error.message.includes(dir),
  )
  const data = read(metadata)
  for (const invalid of [
    { draft: true },
    { prerelease: true },
    { tag_name: '0.0.1-beta' },
    { tag_name: '0.0.2' },
  ]) {
    json(metadata, { ...data, ...invalid })
    await assert.rejects(planUpgrade(root, { version: '0.0.1' }), /stable engine release/)
  }
  json(metadata, { ...data, assets: [{ ...data.assets[0], digest: null }] })
  await assert.rejects(planUpgrade(root), /digest/)
  json(metadata, { ...data, assets: [{ ...data.assets[0], digest: 'sha256:' + '0'.repeat(64) }] })
  await assert.rejects(upgrade(root), /checksum/)
  for (const bad of [
    { name: 'unrelated' },
    { version: '0.1.0' },
    { hermaticRevision: undefined },
    { hermaticRevision: second },
  ]) {
    release('0.0.1', revision, bad)
    await assert.rejects(planUpgrade(root), /release tag and commit/)
  }
  assert.deepEqual(readdirSync(root), ['package.json'])
})

test('Refuse linked project directories, conflicting archives and tampered rollback data', async (t) => {
  const { root, file, dir } = fixture(t)
  const target = join(dir, 'outside')
  mkdirSync(target)
  symlinkSync(target, file('vendor'), 'dir')
  await assert.rejects(upgrade(root), /regular engine project directories/)
  assert.deepEqual(readdirSync(target), [])
  assert.ok(lstatSync(file('vendor')).isSymbolicLink())
  rmSync(file('vendor'))
  mkdirSync(file('vendor'))
  writeFileSync(file(vendor(revision)), 'conflicting')
  await assert.rejects(upgrade(root), /archive has changed/)
  assert.equal(readFileSync(file(vendor(revision)), 'utf8'), 'conflicting')
  rmSync(file(vendor(revision)))
  await upgrade(root)
  const state = file('.hermatic/engine-rollback/state.json')
  json(state, { ...read(state), revisions: ['../outside'] })
  await assert.rejects(rollback(root), /Invalid engine rollback/)
  assert.equal(engineInfo(root).version, '0.0.1')
  assert.deepEqual(readdirSync(target), [])
})

test('An interrupted install can be rolled back offline without losing a changed manifest', async (t) => {
  const { root, file } = fixture(t)
  const original = { name: 'demo', scripts: { test: 'true' }, description: 'uncommitted' }
  json(file('package.json'), original)
  mkdirSync(file('node_modules'))
  json(file('node_modules/original.json'), { ok: true })
  const history = new URL('../tools/library/versions/history.mjs', import.meta.url)
  const script = `
    import {change} from '${history}'
    import {writeFileSync} from 'node:fs'
    await change(process.cwd(),['${revision}'],async()=>{
      writeFileSync('package.json','{}')
      process.exit(0)
    })`
  execFileSync(process.execPath, ['--input-type=module', '-e', script], { cwd: root })
  assert.equal(existsSync(file('node_modules')), false)
  await assert.rejects(planUpgrade(root), /interrupted/)
  await rollback(root)
  assert.deepEqual(read(file('package.json')), original)
  assert.ok(read(file('node_modules/original.json')).ok)
  assert.equal(existsSync(file('.hermatic/engine-pending')), false)
  const displaced = readdirSync(file('.hermatic')).find((f) => f.startsWith('engine-displaced-'))
  assert.deepEqual(read(file('.hermatic/' + displaced + '/package.json')), {})
})

test('A batch retains the same verified release if latest changes halfway through', async (t) => {
  const { root, release } = fixture(t)
  const batch = batchVersion()
  const first = await planUpgrade(root, batch)
  release('0.0.2', second)
  assert.deepEqual(await planUpgrade(root, batch), first)
  assert.equal((await planUpgrade(root)).to.version, '0.0.2')
})
