// One validation pass for a project: the world, its authored data and,
// when the game has them, its story, ecology and art hooks.
import { givesLight } from '../../lib/art/glows.js'
import { landmarkKinds } from '../../lib/art/index.js'
import { isWindow } from '../../lib/art/windows.js'
import { createEcology, ecologyOf } from '../../lib/ecology/index.js'
import { projectOptions, validateEcology, validateRoutines } from '../../lib/authoring/index.js'
import { variantsOf } from '../../lib/authoring/kinds.js'
import { createStory, validateStory } from '../../lib/story/index.js'
import { roamLimit } from '../../lib/simulation/actors.js'
import { statesOf } from '../../lib/world/traits.js'
import { compileWorld, validateWorld, WorldValidationError } from '../project.mjs'

// The kinds the renderer draws without help. Every other kind draws as a gem in
// a ring of stones unless the game supplies a sprite or an artist.
export const drawnKinds = new Set([...landmarkKinds, 'pickup', 'crystal'])

const pairs = (word) => [...word.slice(1)].map((letter, i) => word[i] + letter)

/** The built-in kinds whose names have the most in common with a word. */
function closest(kind) {
  const own = new Set(pairs(kind.toLowerCase()))
  const alike = (name) =>
    (2 * pairs(name).filter((pair) => own.has(pair)).length) / (own.size + name.length - 1)
  return [...drawnKinds]
    .map((name) => ({ name, score: alike(name) }))
    .filter(({ score }) => score > 0.3)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map(({ name }) => `"${name}"`)
}

const warning = (path, code, message) => ({ path, code, message, severity: 'warning' })
const isError = (d) => d.severity === 'error'

function checkActors(world, art, diagnostics) {
  for (const [i, e] of world.entities.entries()) {
    const known =
      drawnKinds.has(e.kind) ||
      Object.hasOwn(world.art ?? {}, e.kind) ||
      Object.hasOwn(art?.artists ?? {}, e.kind) ||
      Object.hasOwn(art?.entityArtists ?? {}, e.id) ||
      e.data?.hermatic?.sprite
    if (!known) {
      const near = closest(e.kind)
      diagnostics.push(
        warning(
          `$.entities[${i}].kind`,
          'unknown-kind',
          `"${e.id}" has kind "${e.kind}", which draws as a gem in a ring of stones. Use a built-in kind${near.length ? ' such as ' + near.join(', ') : ''}, draw it under "art", give it a sprite or register an artist. The drawing guide, docs/art.md, lists every kind.` +
            (art ? '' : ' If the game already has an artist for it, validate with --config.'),
        ),
      )
    }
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

// Follow a diagnostic's path, such as $.entities[2].requires[0], into the document.
const valueAt = (world, path) => path.match(/[^.[\]$]+/g).reduce((value, key) => value?.[key], world)

// The weather the engine makes. A game's own climate can add to it.
const weathers = ['clear', 'rain', 'snow']

// The world alone cannot know which places a story or an ecology lets the player repair.
function checkConditions(world, { story, simulation, art, ...hooks }, diagnostics) {
  const ecology = ecologyOf(world, hooks.ecology)
  const aside =
    art || hooks.ecology || simulation ? '' : ' If the game already has one, validate with --config.'
  const checkSky = (when, at, outcome) => {
    if (when.season && !ecology)
      diagnostics.push(
        warning(
          at + '.season',
          'missing-season',
          `This game has no ecology to give it seasons, so ${outcome}.` + aside,
        ),
      )
    // A story may name one weather without a list.
    const listed = Array.isArray(when.weather)
    for (const [k, name] of [when.weather ?? []].flat().entries())
      if (!weathers.includes(name) && !simulation?.climate)
        diagnostics.push(
          warning(
            `${at}.weather` + (listed ? `[${k}]` : ''),
            'unknown-weather',
            `The weather is never "${name}". Use ${weathers.join(', ')}, or make it in a climate of the game's own.` +
              aside,
          ),
        )
  }
  for (const [i, { schedule = [], barks = [] }] of (story?.characters ?? []).entries())
    for (const [list, entries, outcome] of [
      ['schedule', schedule, 'this entry never holds'],
      ['barks', barks, 'nobody ever says this'],
    ])
      for (const [j, { when = {} }] of entries.entries())
        checkSky(when, `story:$.characters[${i}].${list}[${j}].when`, outcome)
  const repairs = new Set([
    ...(story?.locations ?? []).filter(({ restore }) => restore).map(({ id }) => id),
    ...(ecology?.habitats ?? []).filter(({ degraded }) => degraded).map(({ id }) => id),
  ])
  for (const [i, e] of world.entities.entries())
    for (const [j, { when }] of (statesOf(e) ?? []).entries()) {
      const at = `$.entities[${i}].data.hermatic.states[${j}].when`
      for (const [k, id] of (when.restored ?? []).entries())
        if (!repairs.has(id))
          diagnostics.push(
            warning(
              `${at}.restored[${k}]`,
              'missing-repair',
              `Nothing can restore "${id}", so this state never holds. Name a story location with a restore rule or a degraded habitat.` +
                aside,
            ),
          )
      checkSky(when, at, 'this state never holds')
    }
}

// Whether the game's own code draws an entity, so that the map cannot say what it looks like.
const handDrawn = (e, art) =>
  Object.hasOwn(art?.artists ?? {}, e.kind) || Object.hasOwn(art?.entityArtists ?? {}, e.id)

// People and what they work on have to look the part.
function checkCast(world, { story, art }, diagnostics) {
  const entities = new Map(world.entities.map((e) => [e.id, e]))
  const lights = (e) => {
    const { variants = {}, ...look } = world.art?.[e.kind] ?? {}
    return (
      e.data?.hermatic?.light ||
      Object.hasOwn(art?.entityLights ?? {}, e.id) ||
      (world.art?.[e.kind]
        ? [look, ...Object.values(variants)].some(({ lit }) => lit)
        : isWindow(e.kind) ||
          [undefined, ...(variantsOf(world, e.kind) ?? [])].some((variant) =>
            givesLight(e.kind, false, variant),
          ))
    )
  }
  for (const [i, { id, actor, schedule = [] }] of (story.characters ?? []).entries()) {
    const person = entities.get(actor)
    const path = `story:$.characters[${i}]`
    if (
      person &&
      schedule.length &&
      landmarkKinds.includes(person.kind) &&
      !['npc', 'wildlife'].includes(person.kind) &&
      !Object.hasOwn(world.art ?? {}, person.kind) &&
      !person.data?.hermatic?.sprite &&
      !handDrawn(person, art)
    )
      diagnostics.push(
        warning(
          path + '.actor',
          'still-actor',
          `"${actor}" is a ${person.kind}, which would slide along the path. Bind "${id}" to an npc entity.`,
        ),
      )
    for (const [j, { affects }] of schedule.entries()) {
      if (!affects) continue
      const { kind, entities: ids = [], set } = affects
      const at = `${path}.schedule[${j}].affects.set`
      const targets = world.entities.filter((e) => e.kind === kind || ids.includes(e.id))
      for (const e of targets) {
        if (handDrawn(e, art)) continue
        const known = variantsOf(world, e.kind)
        const { variant, lit } = set
        if (variant !== undefined && (e.data?.hermatic?.sprite || (known && !known.includes(variant)))) {
          diagnostics.push(
            warning(
              at + '.variant',
              'state-variant',
              `"${e.id}" has no variant "${variant}". ` +
                (known?.length ? `Use ${known.join(', ')}.` : `Add it under art.${e.kind}.variants.`),
            ),
          )
          break
        }
        if (lit !== undefined && !lights(e)) {
          diagnostics.push(
            warning(
              at + '.lit',
              'unlit-kind',
              `"${e.id}" looks the same lit or not. Work on a light, or give the art for "${e.kind}" a lit picture.`,
            ),
          )
          break
        }
      }
    }
  }
}

function checkStory(world, hooks, diagnostics) {
  const { story: definition, simulation } = hooks
  const [problem] = validateStory(definition)
  if (problem) return diagnostics.push({ ...problem, path: 'story:' + problem.path })
  const story = createStory(definition)
  // Story flags and held items count as simulation flags, so a door can require them.
  const held = new Set([...(definition.flags ?? []), ...(definition.items ?? [])])
  for (let i = diagnostics.length - 1; i >= 0; i--) {
    const { code, path } = diagnostics[i]
    if (code === 'missing-grant' && held.has(valueAt(world, path))) diagnostics.splice(i, 1)
  }
  const ids = new Set(world.entities.map(({ id }) => id))
  for (const [i, e] of world.entities.entries())
    for (const [j, command] of (e.data?.hermatic?.story ?? []).entries())
      if (story.label(command) === null)
        // The game refuses to start on one of these.
        diagnostics.push({
          path: `$.entities[${i}].data.hermatic.story[${j}]`,
          code: 'unknown-story-command',
          message: `"${e.id}" offers ${command.type} "${command.id}", which story "${definition.id}" does not define.`,
          severity: 'error',
        })
  // A location can be off the map, such as a home nobody visits. Only the character needs a stand-in.
  for (const [i, { id, actor, schedule = [] }] of (definition.characters ?? []).entries())
    if (schedule.length && actor === undefined && !ids.has(id))
      diagnostics.push(
        warning(
          `story:$.characters[${i}].schedule`,
          'unshown-schedule',
          `"${id}" has a schedule, but nobody on the map to walk it. Set its actor to the ID of an npc entity.`,
        ),
      )
  checkCast(world, hooks, diagnostics)
  diagnostics.push(...validateRoutines(world, definition, simulation))
}

// An ecology from code goes through the checks of one in the world. What is wrong with a field shows
// under the source it came from.
function checkEcology(world, given, diagnostics) {
  const seen = new Set(diagnostics.map(({ path, code }) => path + ' ' + code))
  const whole = { ...world, ecology: ecologyOf(world, given) }
  // Code may keep notes of its own beside the fields of an animal.
  const shape = validateWorld(whole).filter(({ code }) => code !== 'unknown-field')
  const found = shape.some(isError) ? shape : [...shape, ...validateEcology(whole)]
  for (const issue of found) {
    const { path, code } = issue
    const field = path.match(/^\$\.ecology\.?(\w*)/)?.[1]
    if (field === undefined || seen.has(path + ' ' + code)) continue
    seen.add(path + ' ' + code)
    const coded = !field || Object.hasOwn(given, field)
    diagnostics.push(coded ? { ...issue, path: path.replace('$.ecology', 'ecology:$') } : issue)
  }
}

/** Diagnostics for a world document and the game's optional `art`, `story`, `ecology` and `simulation`. */
export function validateProject(world, hooks = {}) {
  const { art, story } = hooks
  const diagnostics = validateWorld(world)
  if (diagnostics.some(isError)) return diagnostics
  checkActors(world, art, diagnostics)
  if (story) checkStory(world, hooks, diagnostics)
  checkConditions(world, hooks, diagnostics)
  if (hooks.ecology) {
    checkEcology(world, hooks.ecology, diagnostics)
    if (diagnostics.some(isError)) return diagnostics
  }
  if (world.ecology || hooks.ecology) {
    try {
      createEcology(compileWorld(world), hooks.ecology)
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

// What a game's own code can settle, so the world alone cannot fail on it.
const undecided = new Set([
  ...['unknown-kind', 'missing-repair', 'missing-season', 'unknown-weather'],
  ...['still-actor', 'unlit-kind'],
])

/** Whether diagnostics pass. Strict mode counts what a game's hooks could settle only when they were there to check. */
export function passes(diagnostics, { strict, hooked } = {}) {
  return !diagnostics.some((d) => isError(d) || (strict && (hooked || !undecided.has(d.code))))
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
