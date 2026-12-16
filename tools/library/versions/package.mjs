import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { constants, lstatSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { ProjectError } from '../../problem.mjs'

export const name = '@hermretro/hermatic-engine'
export const installed = 'node_modules/' + name
export const stable = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/
export const commit = /^[a-f0-9]{40}$/
export const limit = 32 * 1024 * 1024
export const digest = (bytes) => 'sha256:' + createHash('sha256').update(bytes).digest('hex')
export const archive = (revision) => 'vendor/hermatic-engine-' + revision + '.tgz'
export const pinned = (spec) => /^file:vendor\/hermatic-engine-([a-f0-9]{40})\.tgz$/.exec(spec)?.[1]
export const stat = (file) => lstatSync(file, { throwIfNoEntry: false })

export function fail(message) {
  throw new ProjectError(message, 'ENGINE_VERSION')
}

export function read(file, max = limit) {
  const info = stat(file)
  if (!info) return null
  if (!info.isFile() || info.size > max) fail('Expected a regular, size-limited package file')
  return readFileSync(file, { flag: constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK })
}

export function unpack(bytes) {
  try {
    const json = execFileSync('tar', ['-xOzf', '-', 'package/package.json'], {
      input: bytes,
      maxBuffer: 1024 * 1024,
      stdio: ['pipe', 'pipe', 'ignore'],
      timeout: 10000,
    })
    return JSON.parse(json)
  } catch {
    fail('Cannot read the engine archive manifest')
  }
}

function metadata(pkg, mode, revision = pkg?.hermaticRevision) {
  const valid =
    pkg?.name === name &&
    typeof pkg.version === 'string' &&
    pkg.version.length <= 80 &&
    /^\d+\.\d+\.\d+(?:-[\w.-]+)?(?:\+[\w.-]+)?$/.test(pkg.version)
  const result = { mode, version: valid ? pkg.version : null }
  if (typeof revision === 'string' && commit.test(revision)) result.revision = revision
  return result
}

// Catalog refreshes should not launch one tar process per unchanged game.
// Upgrades always verify the actual release and archive bytes independently.
const manifests = new Map()
function archiveManifest(file) {
  const info = stat(file)
  if (!info?.isFile()) return null
  const key = [info.dev, info.ino, info.size, info.ctimeMs, info.mtimeMs].join('/')
  const previous = manifests.get(file)
  if (previous?.key === key) return previous.data
  const data = unpack(read(file))
  if (manifests.size >= 512) manifests.delete(manifests.keys().next().value)
  manifests.set(file, { key, data })
  return data
}

// Library scans also see games that have never had npm install run.
export function engineInfo(root) {
  let mode = 'missing'
  let revision
  try {
    const pkg = JSON.parse(read(join(root, 'package.json')))
    const spec = pkg?.dependencies?.[name] ?? pkg?.devDependencies?.[name]
    revision = pinned(spec)
    if (revision) {
      mode = 'vendored'
      if (stat(join(root, 'vendor'))?.isDirectory()) {
        const manifest = archiveManifest(join(root, archive(revision)))
        if (manifest && (!manifest.hermaticRevision || manifest.hermaticRevision === revision))
          return metadata(manifest, mode, revision)
      }
    } else if (spec === 'file:.hermatic/engine') {
      mode = 'linked'
      if (stat(join(root, '.hermatic'))?.isDirectory()) {
        const linked = JSON.parse(read(join(root, '.hermatic/engine/package.json')))
        if (linked) return metadata(linked, mode)
      }
    } else {
      const local = JSON.parse(read(join(root, installed, 'package.json')))
      if (local?.name === name) return metadata(local, 'installed')
    }
  } catch {
    // A missing or damaged install must not prevent discovery of other games.
  }
  return metadata(null, mode, revision)
}
