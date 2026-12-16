import { execFile } from 'node:child_process'
import { constants } from 'node:fs'
import { copyFile, mkdir, mkdtemp, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { ProjectError } from '../problem.mjs'
import { archive, name, pinned, stable, stat } from './versions/package.mjs'

const execute = promisify(execFile)
const engine = fileURLToPath(new URL('../../', import.meta.url))
const template = (file) => new URL('./distribution/' + file, import.meta.url)
const readPackage = async (root) => JSON.parse(await readFile(join(root, 'package.json'), 'utf8'))

async function run(cwd, command, args) {
  const { stdout } = await execute(command, args, { cwd, maxBuffer: 16 * 1024 * 1024 })
  return stdout.trim()
}

async function pinEngine(root, spec) {
  const revision = pinned(spec)
  if (revision && stat(join(root, archive(revision)))?.isFile()) return revision
  if (
    spec !== 'file:.hermatic/engine' ||
    !stat(join(engine, '.git')) ||
    !stat(join(root, '.hermatic/engine')) ||
    (await realpath(join(root, '.hermatic/engine'))) !== (await realpath(engine))
  )
    throw new ProjectError(
      'Pin a Hermatic Engine release or create the game from an engine Git checkout',
    )

  const head = await run(engine, 'git', ['rev-parse', 'HEAD'])
  const out = await mkdtemp(join(tmpdir(), 'hermatic-package-'))
  try {
    await run(engine, process.execPath, [fileURLToPath(template('vendor.mjs')), out, head])
    const file = archive(head)
    await mkdir(join(root, 'vendor'))
    await copyFile(join(out, 'hermatic-engine.tgz'), join(root, file), constants.COPYFILE_EXCL)
    await run(root, 'npm', [
      'install',
      '--ignore-scripts',
      '--package-lock=true',
      '--include=dev',
      '--no-audit',
      '--no-fund',
      '--prefer-offline',
      'file:' + file,
    ])
    return head
  } finally {
    const files = await readdir(out)
    if (files.every((file) => ['source', 'hermatic-engine.tgz'].includes(file)))
      await rm(out, { recursive: true })
  }
}

// Called only for a new scaffold. Existing games keep their repository,
// release policy and CI, even when imported into a library.
export async function initializeGame(root) {
  root = resolve(root)
  const pkg = await readPackage(root)
  if (
    !pkg.private ||
    !pkg.scripts?.test ||
    !pkg.scripts.build ||
    pkg.scripts.release ||
    ['.git', 'scripts', '.github'].some((file) => stat(join(root, file)))
  )
    throw new ProjectError('Expected a new game without existing Git or release configuration')
  const engineRevision = await pinEngine(root, pkg.dependencies?.[name])
  const updated = await readPackage(root)
  const lock = JSON.parse(await readFile(join(root, 'package-lock.json'), 'utf8'))
  const dependency = lock.packages?.['node_modules/' + name]
  if (
    pinned(updated.dependencies[name]) !== engineRevision ||
    dependency?.resolved !== updated.dependencies[name] ||
    !dependency.integrity
  )
    throw new ProjectError('Expected the game engine archive to be pinned in the npm lockfile')
  updated.scripts.release = 'node scripts/release.mjs'
  await mkdir(join(root, 'scripts'))
  await mkdir(join(root, '.github/workflows'), { recursive: true })
  await copyFile(
    template('checks.yml'),
    join(root, '.github/workflows/checks.yml'),
    constants.COPYFILE_EXCL,
  )
  await copyFile(template('release.mjs'), join(root, 'scripts/release.mjs'), constants.COPYFILE_EXCL)
  await writeFile(join(root, 'package.json'), JSON.stringify(updated, null, 2) + '\n')
  await run(root, 'git', ['init', '--initial-branch=main'])
  return { branch: 'main', engineRevision }
}

export async function createRemote(root, repository) {
  if (
    typeof repository !== 'string' ||
    !/^[a-zA-Z0-9][a-zA-Z0-9-]*\/[a-zA-Z0-9_][a-zA-Z0-9_.-]*$/.test(repository)
  )
    throw new ProjectError('Expected a GitHub repository in owner/name form')
  if (!stat(join(root, '.git')) || (await run(root, 'git', ['remote'])).split('\n').includes('origin'))
    throw new ProjectError('Expected a local game repository without an origin')
  await run(root, 'gh', ['repo', 'create', repository, '--private', '--source=.', '--remote=origin'])
  return { repository, private: true }
}

export async function releaseGame(root, { publish = false, version } = {}) {
  if (
    typeof publish !== 'boolean' ||
    (version !== undefined && (typeof version !== 'string' || !stable.test(version)))
  )
    throw new ProjectError('Expected a boolean publish option and a stable numeric version')
  if (!(await readPackage(root)).scripts?.release)
    throw new ProjectError('This game has no npm release script')
  const args = ['run', '--silent', 'release', '--']
  if (publish) args.push('--publish')
  if (version !== undefined) args.push('--version', version)
  return { output: await run(root, 'npm', args) }
}
