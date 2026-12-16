import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { createProject } from '../tools/cli/create.mjs'
import { createRemote, initializeGame, releaseGame } from '../tools/library/distribution.mjs'
import { checkCandidate, nextVersion, packGame } from '../tools/library/distribution/release.mjs'

const engine = '@hermretro/hermatic-engine'
const revision = 'a'.repeat(40)
const engineRevision = 'b'.repeat(40)
const spec = 'vendor/hermatic-engine-' + engineRevision + '.tgz'
const read = (file) => readFileSync(file, 'utf8')
const json = (file, data) => writeFileSync(file, JSON.stringify(data))
const hash = (data) => createHash('sha256').update(data).digest('hex')

function fixture(t) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'hermatic-distribution-')))
  const root = join(dir, 'game')
  mkdirSync(root)
  const file = (path) => join(root, path)
  const env = {
    PATH: dir + ':' + process.env.PATH,
    npm_config_offline: 'true',
    npm_config_cache: join(dir, 'cache'),
  }
  for (const [key, value] of Object.entries(env)) {
    const before = process.env[key]
    process.env[key] = value
    t.after(() => {
      if (before === undefined) delete process.env[key]
      else process.env[key] = before
    })
  }
  t.after(() => {
    assert.ok(readdirSync(dir).includes('game'))
    rmSync(dir, { recursive: true })
  })
  const run = (cmd, ...args) => execFileSync(cmd, args, { cwd: root, encoding: 'utf8' }).trim()
  const script = (name, body) =>
    writeFileSync(join(dir, name), '#!/bin/sh\nset -eu\n' + body, { mode: 0o755 })
  script('gh', 'exit 1')
  return { dir, root, file, run, script }
}

test('Only stable numeric 0.0.x tags count and explicit overrides cannot reuse tags', () => {
  const tags = ['0.0.9', '0.0.11', '0.0.12-beta.1', '0.0.013', 'v0.0.20', '1.0.0']
  assert.equal(nextVersion([]), '0.0.1')
  assert.equal(nextVersion(tags), '0.0.12')
  assert.equal(nextVersion(tags, '2.0.0'), '2.0.0')
  assert.throws(() => nextVersion(tags, '1.0.0'), /exists/)
  assert.throws(() => nextVersion(tags, 'v1.1.0'), /stable/)
})

test('Publication requires successful test jobs on the exact main push', () => {
  const run = { id: 42, event: 'push', head_branch: 'main', head_sha: revision, conclusion: 'success' }
  const verify = (overrides, jobs = [{ name: 'test', conclusion: 'success' }]) =>
    checkCandidate((path) => {
      if (path === 'actions/runs/42/jobs') return { jobs }
      assert.equal(
        path,
        'actions/workflows/checks.yml/runs?branch=main&event=push&head_sha=' + revision + '&per_page=1',
      )
      return { workflow_runs: [{ ...run, ...overrides }] }
    }, revision)
  verify()
  for (const bad of [
    { event: 'pull_request' },
    { head_branch: 'dev' },
    { head_sha: engineRevision },
    { conclusion: null },
  ])
    assert.throws(() => verify(bad), /main push/)
  assert.throws(() => verify({}, []), /did not pass/)
  assert.throws(() => verify({}, [{ name: 'test', conclusion: 'skipped' }]), /did not pass/)
})

test('A local starter becomes a standalone package of the committed engine without registry access', async (t) => {
  if (!existsSync(new URL('../.git', import.meta.url))) return t.skip('Requires an engine Git checkout')
  const { root, file } = fixture(t)
  const game = file('starter')
  await createProject(game)
  const path = (name) => join(game, name)
  const npm = (...args) => execFileSync('npm', [...args, '--no-audit', '--no-fund'], { cwd: game })
  // The starter test only runs the engine CLI. Satisfy the bundler peer locally
  // so this check also runs with an empty npm cache.
  const pkg = JSON.parse(read(path('package.json')))
  mkdirSync(path('vite'))
  json(path('vite/package.json'), { name: 'vite', version: pkg.devDependencies.vite })
  pkg.devDependencies.vite = 'file:vite'
  json(path('package.json'), pkg)
  const { engineRevision } = await initializeGame(game)
  const head = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
  assert.equal(engineRevision, head)
  const lock = read(path('package-lock.json'))
  assert.ok(!lock.includes('.hermatic/engine') && !lock.includes(root))
  const dependency = JSON.parse(lock).packages['node_modules/' + engine]
  assert.equal(dependency.resolved, 'file:vendor/hermatic-engine-' + head + '.tgz')
  assert.match(dependency.integrity, /^sha512-/)
  renameSync(path('.hermatic'), file('ignored'))
  npm('ci')
  npm('test')
  const installed = JSON.parse(read(path('node_modules/' + engine + '/package.json')))
  assert.equal(installed.hermaticRevision, head)
  assert.match(installed.version, /^0\.0\.0-local\./)
})

test('Generated games have independent Git history, checks and a read-only release preview', async (t) => {
  const { root, file, run, dir, script } = fixture(t)
  mkdirSync(file('vendor'))
  mkdirSync(join(dir, 'package'))
  json(join(dir, 'package/package.json'), {
    name: engine,
    version: '0.0.5',
    hermaticRevision: engineRevision,
  })
  run('tar', '-czf', spec, '-C', dir, 'package')
  json(file('package.json'), {
    private: true,
    name: 'coast',
    dependencies: { [engine]: 'file:' + spec },
    scripts: { test: 'node -e "console.log(123)"', build: 'node build.mjs' },
  })
  run('npm', 'install', '--no-fund', '--no-audit', '--ignore-scripts')
  assert.deepEqual(await initializeGame(root), { branch: 'main', engineRevision })
  assert.equal(run('git', 'symbolic-ref', '--short', 'HEAD'), 'main')
  assert.equal(run('git', 'rev-list', '--all'), '')
  assert.equal(run('git', 'ls-files'), '')
  assert.equal(run('git', 'remote'), '')
  await assert.rejects(initializeGame(root), /new game/)
  const checks = read(file('.github/workflows/checks.yml'))
  assert.match(checks, /push:[\s\S]*branches: \[main\][\s\S]*pull_request:/)
  assert.match(checks, /contents: read[\s\S]*npm ci[\s\S]*npm test[\s\S]*npm run build/)
  assert.doesNotMatch(checks, /publish|release|secrets/)
  assert.match((await releaseGame(root)).output, /coast 0\.0\.1 .*local preview/)
  await assert.rejects(releaseGame(root, { publish: true }), /GitHub origin/)
  await assert.rejects(createRemote(root, '--public'), /owner\/name/)
  const calls = join(dir, 'calls')
  script(
    'gh',
    `echo "$*" >> "${calls}"
case "$*" in
  'repo create Example/coast --private --source=. --remote=origin') ;;
  'api --hostname github.com --paginate --slurp repos/Example/coast/tags?per_page=100') echo '[[{"name":"0.0.3"}],[{"name":"0.0.9"}]]' ;;
  'api --hostname github.com repos/Example/coast/git/ref/heads/main') echo '{"object":{"sha":"${revision}"}}' ;;
  *) exit 1 ;;
esac`,
  )
  await createRemote(root, 'Example/coast')
  assert.equal(read(calls).trim(), 'repo create Example/coast --private --source=. --remote=origin')
  run('git', 'remote', 'add', 'origin', 'git@github.com:Example/coast.git')
  await assert.rejects(createRemote(root, 'Example/again'), /without an origin/)
  assert.match((await releaseGame(root)).output, /Example\/coast coast 0\.0\.10 a{40}/)
  assert.equal(read(calls).trim().split('\n').length, 3)
  assert.ok(!existsSync(file('dist')))
})

test('The library invokes existing game release scripts in their own directory with explicit flags', async (t) => {
  const { root, file } = fixture(t)
  json(file('package.json'), { scripts: { release: 'node existing.mjs' } })
  writeFileSync(
    file('existing.mjs'),
    'console.log(JSON.stringify([process.cwd(), ...process.argv.slice(2)]))',
  )
  assert.deepEqual(JSON.parse((await releaseGame(root)).output), [root])
  const options = { publish: true, version: '0.1.0' }
  assert.deepEqual(JSON.parse((await releaseGame(root, options)).output), [
    root,
    '--publish',
    '--version',
    '0.1.0',
  ])
  await assert.rejects(releaseGame(root, { publish: 'false' }), /boolean/)
  await assert.rejects(releaseGame(root, { version: '--publish' }), /stable/)
})

test('Browser releases contain only verified hosted assets and bind both revisions to the archive', (t) => {
  const { root, file, dir, run } = fixture(t)
  const asset = 'assets/coast/index-abc.js'
  mkdirSync(file('dist/assets/coast'), { recursive: true })
  mkdirSync(file('node_modules/' + engine), { recursive: true })
  json(file('node_modules/' + engine + '/package.json'), {
    name: engine,
    version: '0.0.5',
    hermaticRevision: engineRevision,
  })
  json(file('package.json'), { dependencies: { [engine]: 'file:' + spec } })
  json(file('world.json'), { id: 'coast' })
  writeFileSync(file('dist/index.html'), 'hello')
  writeFileSync(file('dist/' + asset), 'game')
  writeFileSync(file('dist/.env'), 'private')
  const files = { 'index.html': hash('hello'), [asset]: hash('game') }
  const manifest = { format: 1, id: 'coast', entry: 'index.html', files }
  json(file('dist/manifest.json'), manifest)
  const pack = () => packGame(root, dir, '0.0.3', revision)
  const { assets } = pack()
  assert.deepEqual(assets, [join(dir, 'coast-web.tar.gz'), join(dir, 'manifest.json')])
  assert.deepEqual(run('tar', '-tzf', assets[0]).split('\n'), Object.keys(files))
  assert.deepEqual(JSON.parse(read(assets[1])), {
    ...manifest,
    version: '0.0.3',
    revision,
    engineVersion: '0.0.5',
    engineRevision,
    archiveSha256: hash(readFileSync(assets[0])),
  })
  writeFileSync(file('dist/' + asset), 'changed')
  assert.throws(pack, /changed browser asset/)
  delete files[asset]
  files['assets/coast/../../.env'] = hash('private')
  json(file('dist/manifest.json'), manifest)
  assert.throws(pack, /Unexpected browser asset/)
})
