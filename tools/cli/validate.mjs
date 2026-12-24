// One validation pass for a project: the world, its authored data and,
// when the game has them, its story, ecology and art hooks.
import { landmarkKinds } from '../../lib/art/index.js'
import { createEcology } from '../../lib/ecology/index.js'
import { projectOptions } from '../../lib/authoring/index.js'
import { createStory, validateStory } from '../../lib/story/index.js'
import { compileWorld, validateWorld, WorldValidationError } from '../project.mjs'

// The kinds the renderer draws without help. Every other kind draws as a
// floating crystal unless the game supplies a sprite or an artist.
export const drawnKinds = new Set([...landmarkKinds, 'pickup', 'crystal'])
// Patrols stay within this many pixels each way. See simulation/actors.
export const roamLimit = 128

const warning = (path, code, message) => ({ path, code, message, severity: 'warning' })
const isError = (d) => d.severity === 'error'

function checkActors(world, art, diagnostics) {
  for (const [i, e] of world.entities.entries()) {
    const known =
      drawnKinds.has(e.kind) ||
      Object.hasOwn(art?.artists ?? {}, e.kind) ||
      Object.hasOwn(art?.entityArtists ?? {}, e.id) ||
      e.data?.hermatic?.sprite
    if (!known)
      diagnostics.push(
        warning(
          `$.entities[${i}].kind`,
          'unknown-kind',
          `"${e.id}" has kind "${e.kind}", which draws as a floating crystal. Use a built-in kind, give it a sprite or register an artist.` +
            (art ? '' : ' If the game already has an artist for it, validate with --config.'),
        ),
      )
    const roam = e.data?.roam
    if (roam === undefined) continue
    const path = `$.entities[${i}].data.roam`
    if (e.kind !== 'npc' && e.kind !== 'wildlife')
      diagnostics.push(
        warning(path, 'ignored-roam', `"${e.id}" is a ${e.kind}. Only npc and wildlife entities roam.`),
      )
    else if (typeof roam !== 'number' || !(roam >= 0))
      diagnostics.push(
        warning(
          path,
          'ignored-roam',
          `"${e.id}" stands still. Give roam a number of pixels, or 0 to stand still on purpose.`,
        ),
      )
    else if (roam > roamLimit)
      diagnostics.push(
        warning(
          path,
          'capped-roam',
          `"${e.id}" roams at most ${roamLimit} pixels each way, not ${roam}.`,
        ),
      )
  }
}

function checkStory(world, definition, diagnostics) {
  const [problem] = validateStory(definition)
  if (problem) return diagnostics.push({ ...problem, path: 'story:' + problem.path })
  const story = createStory(definition)
  // Story flags and held items count as simulation flags, so a door can require them.
  const held = new Set([...(definition.flags ?? []), ...(definition.items ?? [])])
  for (let i = diagnostics.length - 1; i >= 0; i--) {
    const { code, path } = diagnostics[i]
    const at = /^\$\.entities\[(\d+)\]\.requires\[(\d+)\]$/.exec(path)
    if (code === 'missing-grant' && held.has(world.entities[at[1]].requires[at[2]]))
      diagnostics.splice(i, 1)
  }
  const ids = new Set()
  for (const [i, e] of world.entities.entries()) {
    ids.add(e.id)
    for (const [j, command] of (e.data?.hermatic?.story ?? []).entries())
      if (story.label(command) === null)
        // The game refuses to start on one of these.
        diagnostics.push({
          path: `$.entities[${i}].data.hermatic.story[${j}]`,
          code: 'unknown-story-command',
          message: `"${e.id}" offers ${command.type} "${command.id}", which story "${definition.id}" does not define.`,
          severity: 'error',
        })
  }
  // A location can be off the map, such as a home nobody visits. Only the character needs a stand-in.
  for (const [i, { id, schedule = [] }] of (definition.characters ?? []).entries())
    if (schedule.length && !ids.has(id))
      diagnostics.push(
        warning(
          `story:$.characters[${i}].schedule`,
          'unshown-schedule',
          `"${id}" has a schedule, but no entity on the map has the ID "${id}" to stand for them.`,
        ),
      )
}

/** Diagnostics for a world document and the game's optional `art`, `story` and `ecology`. */
export function validateProject(world, { art, story, ecology } = {}) {
  const diagnostics = validateWorld(world)
  if (diagnostics.some(isError)) return diagnostics
  checkActors(world, art, diagnostics)
  if (story) checkStory(world, story, diagnostics)
  if (ecology) {
    try {
      createEcology(compileWorld(world), ecology)
    } catch (error) {
      diagnostics.push({
        path: 'ecology:$',
        code: 'ecology-data',
        message: error.message,
        severity: 'error',
      })
    }
  }
  return diagnostics
}

/** Whether diagnostics pass. A kind only counts against strict mode when the game's art was there to check. */
export function passes(diagnostics, { strict, art } = {}) {
  return !diagnostics.some((d) => isError(d) || (strict && (art || d.code !== 'unknown-kind')))
}

/** Simulation options for a project that can start. Anything that would stop it is thrown as diagnostics. */
export function startOptions(world, hooks) {
  const errors = validateProject(world, hooks).filter(isError)
  if (errors.length) throw new WorldValidationError(errors)
  return projectOptions(world, hooks).simulation
}

/** Simulation options for static analysis, which reports a broken story instead of refusing it. */
export function analysisOptions(world, { story, ...hooks } = {}) {
  return { ...(story && { story }), ...projectOptions(world, hooks).simulation }
}
