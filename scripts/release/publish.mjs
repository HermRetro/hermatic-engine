import { execFileSync } from 'node:child_process'
import { mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseArgs } from 'node:util'

const run = (command, ...args) => execFileSync(command, args, { encoding: 'utf8' }).trim()
const stable = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/

export function nextVersion(tags, requested) {
  let patch = 0n
  for (const tag of tags) {
    if (stable.test(tag) && tag.startsWith('0.0.')) {
      const n = BigInt(tag.slice(4))
      if (n > patch) patch = n
    }
  }
  const version = requested ?? '0.0.' + (patch + 1n)
  if (!stable.test(version)) throw Error('Use a stable version such as 0.0.1')
  if (tags.includes(version)) throw Error('Tag already exists: ' + version)
  return version
}

export function checkCandidate(api, sha, jobs) {
  const { workflow_runs } = api(
    'actions/workflows/checks.yml/runs?branch=main&event=push&head_sha=' + sha + '&per_page=1',
  )
  const run = workflow_runs[0]
  if (run?.head_sha !== sha || run.conclusion !== 'success')
    throw Error('Wait for successful checks on main at ' + sha)
  const results = api('actions/runs/' + run.id + '/jobs').jobs
  for (const name of jobs) {
    if (!results.some((job) => job.name === name && job.conclusion === 'success'))
      throw Error(name + ' did not pass at ' + sha)
  }
}

export const platformJobs = ['ubuntu-latest', 'macos-latest'].flatMap((os) =>
  ['test', 'desktop'].map((job) => job + ' (' + os + ')'),
)

export function release({ repo, title, jobs, prepare, build }) {
  const { values } = parseArgs({
    options: {
      version: { type: 'string' },
      publish: { type: 'boolean' },
      ...(prepare && { prepare: { type: 'boolean' } }),
    },
  })
  const api = (path) => JSON.parse(run('gh', 'api', 'repos/HermRetro/' + repo + '/' + path))
  const tags = () =>
    JSON.parse(
      run('gh', 'api', '--paginate', '--slurp', 'repos/HermRetro/' + repo + '/tags?per_page=100'),
    )
      .flat()
      .map(({ name }) => name)
  const main = () => api('git/ref/heads/main').object.sha
  const version = nextVersion(tags(), values.version)
  const revision = main()
  const label = title + ' ' + version
  console.log(label, revision)
  function assertCurrent() {
    if (
      run('git', 'branch', '--show-current') !== 'main' ||
      run('git', 'status', '--porcelain') ||
      run('git', 'rev-parse', 'HEAD') !== revision ||
      main() !== revision
    )
      throw Error('Start from a clean checkout of the current main commit')
  }
  const write = values.prepare || values.publish
  if (write) assertCurrent()
  if (prepare && !prepare(write)) return
  if (!values.publish) return

  checkCandidate(api, revision, jobs)
  execFileSync('npm', ['test'], { stdio: 'inherit' })
  const out = mkdtempSync(join(tmpdir(), repo + '-release-'))
  try {
    const { assets, notes } = build(out, version, revision)
    assertCurrent()
    if (prepare && !prepare(true)) return
    nextVersion(tags(), version)
    execFileSync(
      'gh',
      [
        'release',
        'create',
        version,
        '--repo',
        'HermRetro/' + repo,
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
    if (files.every((name) => !name.startsWith('.'))) rmSync(out, { recursive: true })
  }
}
