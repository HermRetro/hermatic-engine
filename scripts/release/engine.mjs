import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'
import { platformJobs, release } from './publish.mjs'

export function packEngine(out, version, revision) {
  // Rebuild the SDK from the tagged tree. Never package stale lib files or local tools.
  const source = join(out, 'source')
  mkdirSync(source)
  const archive = execFileSync('git', ['archive', revision], { maxBuffer: 64 * 1024 * 1024 })
  execFileSync('tar', ['-xf', '-'], { cwd: source, input: archive })
  const pkg = JSON.parse(readFileSync(join(source, 'package.json')))
  const require = createRequire(import.meta.url)
  if (require('typescript/package.json').version !== pkg.devDependencies.typescript)
    throw Error('Run npm ci to install the pinned TypeScript compiler')
  execFileSync(process.execPath, [require.resolve('typescript/bin/tsc'), '-p', 'tsconfig.sdk.json'], {
    cwd: source,
    stdio: 'inherit',
  })
  pkg.version = version
  pkg.hermaticRevision = revision
  writeFileSync(join(source, 'package.json'), JSON.stringify(pkg, null, 2) + '\n')
  const [pack] = JSON.parse(execFileSync('npm', ['pack', '--json', '--ignore-scripts'], { cwd: source }))
  const file = join(out, 'hermatic-engine.tgz')
  renameSync(join(source, pack.filename), file)
  return {
    assets: [file],
    notes:
      'Hermatic Engine ' + version + ' from ' + revision + '\n\nPackage integrity: ' + pack.integrity,
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  release({
    repo: 'hermatic-engine',
    title: 'Hermatic Engine',
    jobs: [...platformJobs, 'compatibility'],
    build: packEngine,
  })
