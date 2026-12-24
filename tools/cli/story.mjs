import { constants, lstatSync, readFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { projectLimit } from '../world-file.mjs'
import { ProjectError } from '../problem.mjs'

/** Read a story definition. Its contents are checked with the world, by validateProject. */
export function readStory(file) {
  const info = lstatSync(file, { throwIfNoEntry: false })
  if (!info?.isFile()) throw new ProjectError('Expected a regular story file')
  if (info.size > projectLimit) throw new ProjectError('Story too large')
  try {
    return JSON.parse(
      readFileSync(file, { encoding: 'utf8', flag: constants.O_RDONLY | constants.O_NOFOLLOW }),
    )
  } catch (error) {
    throw new ProjectError(
      (error instanceof SyntaxError ? 'Invalid JSON in ' : 'Cannot read ') + basename(file),
    )
  }
}

/** The story.json beside a world is part of the game. It is data, so it needs no trusted config. */
export function storyBeside(root) {
  const file = join(root, 'story.json')
  return lstatSync(file, { throwIfNoEntry: false }) ? readStory(file) : undefined
}

/** A game's trusted config, when it has one, with the story.json beside its world unless it exports a story. `story` names a file to use instead of either. */
export async function gameHooks(root, config, story) {
  const hooks = config ? await import(pathToFileURL(config)) : {}
  return { ...hooks, story: story ? readStory(story) : (hooks.story ?? storyBeside(root)) }
}
