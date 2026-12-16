import { test } from 'node:test'
import assert from 'node:assert/strict'
import { nextVersion, checkCandidate, platformJobs } from '../scripts/release/publish.mjs'

test('Release tags advance numerically and never reuse a version', () => {
  assert.equal(nextVersion([]), '0.0.1')
  const tags = ['0.0.10', '0.0.9', '0.0.11-rc.1', '1.0.0']
  assert.equal(nextVersion(tags), '0.0.11')
  assert.equal(nextVersion(tags, '1.1.0'), '1.1.0')
  assert.throws(() => nextVersion(tags, '1.0.0'), /exists/)
  assert.throws(() => nextVersion(tags, 'v1.0.2'), /stable/)
})

test('Publication needs every requested job from the exact main push', () => {
  const run = { id: 1, head_sha: 'head', conclusion: 'success' }
  const jobs = platformJobs.map((name) => ({ name, conclusion: 'success' }))
  const api = (path) => (path.endsWith('/jobs') ? { jobs } : { workflow_runs: [run] })
  const check = () => checkCandidate(api, 'head', platformJobs)
  check()
  jobs[0].conclusion = 'skipped'
  assert.throws(check, /did not pass/)
  run.head_sha = 'other'
  assert.throws(check, /successful checks/)
})
