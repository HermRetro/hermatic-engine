import * as project from '#project'
import { projectOptions } from '../../lib/authoring/index.js'
import { validateProject } from '../../tools/cli/validate.mjs'

/** What keeps the project from starting with this map. */
export const problemsIn = (world) =>
  validateProject(world, project).filter(({ severity }) => severity === 'error')

const known = new WeakMap()

/** The project's options for a map. Nobody walks it while the story names things it does not have. */
export function optionsFor(world) {
  let options = known.get(world)
  if (!options) {
    const story = project.story && !problemsIn(world).length ? project.story : undefined
    known.set(world, (options = projectOptions(world, { ...project, story })))
  }
  return options
}
