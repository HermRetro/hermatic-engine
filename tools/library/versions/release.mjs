import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { commit, digest, fail, limit, name, stable, unpack } from './package.mjs'

const run = promisify(execFile)
const repo = 'repos/HermRetro/hermatic-engine/'

async function api(path, format = 'json') {
  const binary = format === 'binary'
  const args = ['api', '--hostname', 'github.com', repo + path]
  if (binary) args.push('-H', 'Accept: application/octet-stream')
  if (format === 'sha') args.push('--jq', '.sha')
  try {
    const { stdout } = await run('gh', args, {
      encoding: 'buffer',
      timeout: 60000,
      maxBuffer: binary ? limit : 1024 * 1024,
      env: { ...process.env, GH_PROMPT_DISABLED: '1' },
    })
    if (format === 'sha') return stdout.toString().trim()
    return binary ? stdout : JSON.parse(stdout)
  } catch (error) {
    if (path === 'releases/latest' && String(error.stderr).includes('HTTP 404'))
      fail(
        'Cannot read a stable engine release. Check repository access or keep the current pin until the first release.',
      )
    fail('Cannot read the engine release. Check the stable tag and GitHub CLI sign-in.')
  }
}

export async function verifiedRelease(version = 'latest') {
  const latest = version === 'latest'
  if (!latest && (typeof version !== 'string' || !stable.test(version)))
    fail('Use latest or a stable version such as 0.0.1')
  const release = await api(latest ? 'releases/latest' : 'releases/tags/' + version)
  const tag = release.tag_name
  if (
    release.draft !== false ||
    release.prerelease !== false ||
    typeof tag !== 'string' ||
    !stable.test(tag) ||
    (!latest && tag !== version)
  )
    fail('Expected the requested stable engine release')

  const files = release.assets?.filter((item) => item.name === 'hermatic-engine.tgz')
  const file = files?.[0]
  if (
    files?.length !== 1 ||
    file.state !== 'uploaded' ||
    !Number.isSafeInteger(file.id) ||
    file.id < 1 ||
    !Number.isSafeInteger(file.size) ||
    file.size < 1 ||
    file.size > limit ||
    typeof file.digest !== 'string' ||
    !/^sha256:[a-f0-9]{64}$/.test(file.digest)
  )
    fail('Missing or invalid engine release asset or digest')

  const revision = await api('commits/' + tag, 'sha')
  if (typeof revision !== 'string' || !commit.test(revision)) fail('Invalid release commit')
  const bytes = await api('releases/assets/' + file.id, 'binary')
  if (bytes.length !== file.size || digest(bytes) !== file.digest)
    fail('Engine release checksum mismatch')
  const pkg = unpack(bytes)
  if (pkg.name !== name || pkg.version !== tag || pkg.hermaticRevision !== revision)
    fail('Engine package does not match the release tag and commit')
  return { to: { mode: 'vendored', version: tag, revision }, digest: file.digest, bytes }
}
