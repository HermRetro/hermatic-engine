// Copied into each game. A fresh clone only needs Node, npm, Git, tar and gh.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { fileURLToPath } from 'node:url'

const run = (command, ...args) => execFileSync(command, args, { encoding: 'utf8' }).trim()
const git = (...args) => run('git', ...args)
const json = (path) => JSON.parse(readFileSync(path))
const digest = (path) => createHash('sha256').update(readFileSync(path)).digest('hex')
const stable = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/

export function nextVersion(tags, requested) {
  let patch = 0n
  for (const tag of tags) {
    if (stable.test(tag) && tag.startsWith('0.0.') && BigInt(tag.slice(4)) > patch)
      patch = BigInt(tag.slice(4))
  }
  const version = requested ?? '0.0.' + (patch + 1n)
  if (!stable.test(version)) throw Error('Use a stable version such as 0.0.1')
  if (tags.includes(version)) throw Error('Tag already exists: ' + version)
  return version
}

export function checkCandidate(api, revision) {
  const query = 'branch=main&event=push&head_sha=' + revision + '&per_page=1'
  const [run] = api('actions/workflows/checks.yml/runs?' + query).workflow_runs
  if (
    run?.head_sha !== revision ||
    run.head_branch !== 'main' ||
    run.event !== 'push' ||
    run.conclusion !== 'success'
  )
    throw Error('Wait for successful main push checks at ' + revision)
  const { jobs } = api('actions/runs/' + run.id + '/jobs')
  if (!jobs.some((job) => job.name === 'test' && job.conclusion === 'success'))
    throw Error('Game tests did not pass at ' + revision)
}

export function packGame(source, out, version, revision) {
  const dist = join(source, 'dist')
  const { id } = json(join(source, 'world.json'))
  const manifest = json(join(dist, 'manifest.json'))
  if (
    !/^[a-z][a-z0-9-]*$/.test(id) ||
    manifest.format !== 1 ||
    manifest.id !== id ||
    (manifest.revision !== undefined && manifest.revision !== revision) ||
    manifest.entry !== 'index.html' ||
    !manifest.files?.['index.html']
  )
    throw Error('Expected the hosted web export for this game')
  const name = '@hermretro/hermatic-engine'
  const engine = json(join(source, 'node_modules', name, 'package.json'))
  const spec = json(join(source, 'package.json')).dependencies[name]
  if (
    engine.name !== name ||
    !/^[a-f0-9]{40}$/.test(engine.hermaticRevision) ||
    (manifest.engineRevision !== undefined && manifest.engineRevision !== engine.hermaticRevision) ||
    spec !== 'file:vendor/hermatic-engine-' + engine.hermaticRevision + '.tgz'
  )
    throw Error('Pin the game engine and commit its archive and lockfile first')

  const paths = Object.keys(manifest.files)
  const prefix = 'assets/' + id + '/'
  for (const path of paths) {
    if (
      path !== manifest.entry &&
      (!path.startsWith(prefix) ||
        !/^[\w-]+\.(js|css|png|jpe?g|webp|svg|gif|ttf|woff2?|ogg|mp3|wav|wasm)$/.test(
          path.slice(prefix.length),
        ))
    )
      throw Error('Unexpected browser asset ' + path)
    const file = join(dist, path)
    if (
      !lstatSync(file).isFile() ||
      realpathSync(file) !== file ||
      digest(file) !== manifest.files[path]
    )
      throw Error('Invalid or changed browser asset ' + path)
  }
  const bundle = join(out, id + '-web.tar.gz')
  const pin = join(out, 'manifest.json')
  execFileSync('tar', ['-czf', bundle, ...paths], {
    cwd: dist,
    env: { ...process.env, COPYFILE_DISABLE: '1' },
  })
  const release = {
    format: 1,
    id,
    entry: manifest.entry,
    files: manifest.files,
    version,
    revision,
    engineVersion: engine.version,
    engineRevision: engine.hermaticRevision,
    archiveSha256: digest(bundle),
  }
  writeFileSync(pin, JSON.stringify(release, null, 2) + '\n', { flag: 'wx' })
  return { assets: [bundle, pin], release }
}

function build(out, version, revision) {
  // Reproduce CI from committed inputs, independent of ignored files and local links.
  const source = join(out, 'source')
  mkdirSync(source)
  const archive = join(out, 'source.tar')
  git('archive', '--output=' + archive, revision)
  execFileSync('tar', ['-xf', archive], { cwd: source })
  for (const args of [['ci'], ['test'], ['run', 'build']])
    execFileSync('npm', args, { cwd: source, stdio: 'inherit' })
  return packGame(source, out, version, revision)
}

function release() {
  const { values } = parseArgs({
    options: { publish: { type: 'boolean' }, version: { type: 'string' } },
  })
  const title = json('package.json').name
  if (realpathSync(git('rev-parse', '--show-toplevel')) !== realpathSync('.'))
    throw Error('Run the release from the game repository root')
  if (!git('remote').split('\n').includes('origin')) {
    if (values.publish) throw Error('Set up a GitHub origin and push main before publishing')
    console.log(title, nextVersion(git('tag').split('\n'), values.version), '(local preview, no origin)')
    return
  }
  const url = git('remote', 'get-url', 'origin')
  const repo =
    /^(?:https:\/\/github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)([\w-]+\/[\w.-]+?)(?:\.git)?\/?$/.exec(
      url,
    )?.[1]
  if (!repo) throw Error('Expected a GitHub origin')
  const api = (path) =>
    JSON.parse(run('gh', 'api', '--hostname', 'github.com', 'repos/' + repo + '/' + path))
  const tags = () =>
    JSON.parse(
      run(
        'gh',
        'api',
        '--hostname',
        'github.com',
        '--paginate',
        '--slurp',
        'repos/' + repo + '/tags?per_page=100',
      ),
    )
      .flat()
      .map(({ name }) => name)
  const main = () => api('git/ref/heads/main').object.sha
  const version = nextVersion(tags(), values.version)
  const revision = main()
  const label = title + ' ' + version
  console.log(repo, label, revision)
  if (!values.publish) return

  function verify() {
    if (
      git('branch', '--show-current') !== 'main' ||
      git('status', '--porcelain') ||
      git('rev-parse', 'HEAD') !== revision ||
      main() !== revision
    )
      throw Error('Start from a clean checkout of the current main commit')
    checkCandidate(api, revision)
  }
  verify()
  const out = realpathSync(mkdtempSync(join(tmpdir(), 'hermatic-release-')))
  try {
    const { assets, release } = build(out, version, revision)
    verify()
    if (nextVersion(tags(), values.version) !== version) throw Error('Release tags changed during build')
    const notes =
      label +
      ' from ' +
      revision +
      '\n\nHermatic Engine ' +
      release.engineVersion +
      ' at ' +
      release.engineRevision
    execFileSync(
      'gh',
      [
        'release',
        'create',
        version,
        '--repo',
        'github.com/' + repo,
        '--target',
        revision,
        '--title',
        label,
        '--latest',
        '--notes',
        notes,
        '--fail-on-no-commits',
        ...assets,
      ],
      { stdio: 'inherit' },
    )
  } finally {
    const files = readdirSync(out)
    if (
      files.every(
        (file) =>
          ['source', 'source.tar', 'manifest.json'].includes(file) || file.endsWith('-web.tar.gz'),
      )
    )
      rmSync(out, { recursive: true })
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) release()
