import { lstatSync, renameSync } from 'node:fs'
import { mkdtemp, readdir, rm } from 'node:fs/promises'
import { resolve } from 'node:path'
import { ProjectError } from './problem.mjs'

// Prepare the entire export beside its destination. No build failure should
// erase the last working game. Both renames stay on the same filesystem.
export async function replaceBuild(root, build) {
  const dist = resolve(root, 'dist')
  function check() {
    const info = lstatSync(dist, { throwIfNoEntry: false })
    if (info && !info.isDirectory()) throw new ProjectError('Expected a regular dist directory')
    return info
  }
  check()
  const stage = await mkdtemp(resolve(root, '.hermatic-build-'))
  const previous = resolve(stage, 'previous')
  let preserve = false
  try {
    const result = await build(stage)
    if (check()) {
      renameSync(dist, previous)
      preserve = true
    }
    try {
      renameSync(resolve(stage, 'dist'), dist)
    } catch (error) {
      if (preserve) {
        renameSync(previous, dist)
        preserve = false
      }
      throw error
    }
    preserve = false
    return result
  } finally {
    // If rollback itself failed, leave the previous build available for recovery.
    const contents = await readdir(stage)
    if (!preserve && contents.every((name) => name === 'dist' || name === 'previous'))
      await rm(stage, { recursive: true })
  }
}
