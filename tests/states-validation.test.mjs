import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import {
  authoredOptions,
  compileKinds,
  heroSprite,
  pictureOf,
  validateAuthored,
} from '../lib/authoring/index.js'
import { landmarkVariants } from '../lib/art/landmarks.js'
import { validateWorld } from '../lib/world/index.js'
import { validateProject } from '../tools/cli/validate.mjs'
import { compileWorld } from '../tools/project.mjs'
import { scene } from './support/states.mjs'

const dot = { colors: { a: '#ffffff' }, frames: [['a']] }
const square = (size, ch = 'a') => ({
  colors: { a: '#ffffff', b: '#222222' },
  frames: [Array(size).fill(ch.repeat(size))],
})
const recipe = {
  width: 12,
  height: 10,
  layers: [
    { id: 'base', pieces: [{ kind: 'block', x: 0, y: 0, width: 12, height: 10, color: 'stone' }] },
  ],
}
const on = (when, set = { lit: true }) => ({ states: [{ when, set }] })
const mount = { as: 'hang', lift: 40 }

function expect(world, path, code, words, severity = 'error') {
  const issue = validateAuthored(world).find((d) => d.code === code)
  assert.ok(issue, code + ' in ' + JSON.stringify(validateAuthored(world)))
  assert.equal(issue.path, path)
  assert.match(issue.message, words)
  assert.equal(issue.severity, severity)
  if (severity === 'error') assert.throws(() => authoredOptions(world), new RegExp(code))
  else assert.doesNotThrow(() => authoredOptions(world))
}

test('each broken state names the field and what to change', () => {
  for (const [entry, path, code, words] of [
    [{ states: [] }, 'states', 'state-list', /1–8 states/],
    [{ states: [{ when: {} }] }, 'states[0].set', 'authored-object', /object/],
    [on({ moon: true }), 'states[0].when.moon', 'authored-field', /season, snow/],
    [on({ flags: ['a', 'a'] }), 'states[0].when.flags', 'condition-names', /unique/],
    [on({ weather: 'rain' }), 'states[0].when.weather', 'condition-names', /1–8/],
    [on({ hours: [6, 6] }), 'states[0].when.hours', 'condition-hours', /\[18, 6\]/],
    [on({ season: ['monsoon'] }), 'states[0].when.season', 'condition-season', /spring, summer/],
    [on({ night: 'yes' }), 'states[0].when.night', 'condition-switch', /true or false/],
    [on({}, { x: 4 }), 'states[0].set.x', 'authored-field', /hidden, lit, variant, label/],
    [on({}, { lit: 1 }), 'states[0].set.lit', 'state-switch', /true or false/],
    [on({}, { label: ' ' }), 'states[0].set.label', 'state-label', /1–160/],
    [on({}, { variant: '' }), 'states[0].set.variant', 'state-variant-name', /1–64/],
  ])
    expect(scene(entry), '$.entities[1].data.hermatic.' + path, code, words)
})

test('a state that can never hold is reported with the reason', () => {
  const at = '$.entities[1].data.hermatic.states'
  expect(
    scene(on({ flags: ['lens'], without: ['lens'] })),
    at + '[0].when',
    'state-never',
    /needs "lens"/,
  )
  expect(
    scene(on({ items: ['oil'], without: ['oil'] })),
    at + '[0].when',
    'state-never',
    /Carrying "oil"/,
  )
  const pair = (first, second) => ({
    states: [
      { when: first, set: {} },
      { when: second, set: {} },
    ],
  })
  for (const [first, second] of [
    [{}, { night: true }],
    [{ flags: ['a'] }, { flags: ['b', 'a'], night: true }],
    [{ hours: [18, 6] }, { hours: [22, 4] }],
    [{ weather: ['rain', 'snow'] }, { weather: ['snow'] }],
  ])
    expect(scene(pair(first, second)), at + '[1].when', 'state-never', /states\[0\] holds/)
  for (const [first, second] of [
    [{ night: true }, {}],
    [{ flags: ['a', 'b'] }, { flags: ['a'] }],
    [{ hours: [22, 4] }, { hours: [18, 6] }],
    [{ weather: ['snow'] }, { weather: ['snow', 'rain'] }],
    [{ snow: true }, { snow: false }],
  ])
    assert.deepEqual(validateAuthored(scene(pair(first, second))), [])
  // A custom climate can hold the night, so this one is only a warning.
  const noon = scene(on({ night: true, hours: [9, 12] }))
  expect(noon, at + '[0].when', 'state-never', /custom climate/, 'warning')
})

test('a flag or item no entity grants is a warning on the state that waits for it', () => {
  const world = scene(on({ flags: ['lens'], items: ['oil'] }))
  const missing = () => validateWorld(world).filter((d) => d.code === 'missing-grant')
  assert.deepEqual(
    missing().map((d) => d.path),
    ['flags', 'items'].map((key) => `$.entities[1].data.hermatic.states[0].when.${key}[0]`),
  )
  world.entities[2].grants = ['lens']
  world.entities.push({ id: 'oil', surface: 'path', x: 500, kind: 'pickup' })
  assert.deepEqual(missing(), [])
})

test('a variant must come from the art of its kind', () => {
  const path = '$.entities[1].data.hermatic.states[0].set.variant'
  const world = scene(on({}, { variant: 'ruined' }))
  expect(world, path, 'state-variant', /"beacon" has no variant "ruined"/, 'warning')
  world.entities[1].kind = 'orrery'
  assert.deepEqual(validateAuthored(world), [], 'a game artist may draw it')
  Object.assign(world.entities[1], { kind: 'house' })
  expect(world, path, 'state-variant', new RegExp('Use ' + landmarkVariants.house[0]), 'warning')
  world.entities[1].data.hermatic.states[0].set.variant = landmarkVariants.house[0]
  assert.deepEqual(validateAuthored(world), [])
  world.entities[1].data.hermatic.states[0].set.variant = 'ruined'
  world.entities[1].kind = 'beacon'
  world.art = { beacon: { sprite: dot } }
  expect(world, path, 'state-variant', /no variant "ruined".*art\.beacon\.variants/, 'warning')
  world.art.beacon.variants = { mended: { sprite: dot } }
  expect(world, path, 'state-variant', /Use mended/, 'warning')
  world.art.beacon.variants.ruined = { recipe }
  assert.deepEqual(validateAuthored(world), [])
  world.entities[1].data.hermatic.sprite = dot
  expect(world, path, 'state-variant', /its own sprite/, 'warning')
})

test('a mount names a holder that exists, stands in the same place and does not lean back on it', () => {
  const at = '$.entities[1].data.hermatic.mount'
  for (const [change, path, code, words] of [
    [{ as: 'float' }, '.as', 'mount-as', /wall, hang or stand/],
    [{ lift: 161 }, '.lift', 'mount-lift', /0–160/],
    [{ depth: 0.1 }, '.depth', 'mount-depth', /0\.2/],
    [{ on: 'mast' }, '.on', 'mount-on', /"mast"/],
    [{ on: 'cairn' }, '.on', 'mount-region', /region "hill".*"quay"/],
    [{ on: 'beacon' }, '.on', 'mount-self', /cannot hold itself/],
    [{ on: 'post', depth: 0.5 }, '.depth', 'mount-parallax', /depth of "post"/],
  ])
    expect(scene({ mount: { ...mount, ...change } }), at + path, code, words)
  const world = scene({ mount: { ...mount, on: 'post' } })
  assert.deepEqual(validateAuthored(world), [])
  world.entities[2].data = { hermatic: { mount: { ...mount, on: 'beacon' } } }
  expect(world, at + '.on', 'mount-loop', /hold each other/)
})

test('scenery in the distance cannot offer anything to do', () => {
  const at = '$.entities[1].data.hermatic.mount.depth'
  const world = scene({ mount: { as: 'stand', lift: 0, depth: 0.5 } })
  assert.deepEqual(validateAuthored(world), [])
  world.entities[1].label = 'Wave'
  expect(world, at, 'mount-scenery', /nobody can use it/)
  delete world.entities[1].label
  world.links[0].from = 'beacon'
  expect(world, at, 'mount-scenery', /links/)
})

test('kind art takes a recipe or a sprite up to 96 pixels, with lit pictures and variants', () => {
  const draw = (beacon) => scene(undefined, { art: { beacon } })
  for (const [art, path, code, words] of [
    [{}, '', 'kind-picture', /either a recipe or a sprite/],
    [{ sprite: dot, recipe }, '', 'kind-picture', /either/],
    [{ sprite: dot, size: 3 }, '.size', 'authored-field', /lit, variants/],
    [{ sprite: square(97) }, '.sprite.frames[0]', 'sprite-height', /1–96 rows/],
    [{ recipe: { ...recipe, width: 97 } }, '.recipe', 'kind-size', /96 by 96/],
    [{ recipe: { ...recipe, width: 0 } }, '.recipe.width', 'art-field', /integer/],
    [{ sprite: dot, lit: { sprite: dot, lit: {} } }, '.lit.lit', 'authored-field', /recipe, sprite/],
    [{ sprite: dot, variants: {} }, '.variants', 'kind-variants', /1–8/],
    [{ sprite: dot, variants: { old: {} } }, '.variants.old', 'kind-picture', /either/],
  ])
    expect(draw(art), '$.art.beacon' + path, code, words)
  const many = Object.fromEntries(Array.from({ length: 65 }, (_, i) => ['k' + i, { sprite: dot }]))
  expect(scene(undefined, { art: many }), '$.art', 'kind-limit', /64 kinds/)

  const world = draw({
    recipe,
    lit: { sprite: square(96) },
    variants: { ruined: { sprite: square(4), lit: { sprite: square(4, 'b') } }, bare: { sprite: dot } },
  })
  assert.deepEqual([...validateWorld(world), ...validateAuthored(world)], [])
  const kind = compileKinds(world.art).get('beacon')
  const top = (state) => pictureOf(kind, state).frames[0][0]
  assert.equal(top().length, 12)
  assert.equal(top({ lit: false }).length, 12)
  assert.equal(top({ lit: true }).length, 96)
  assert.equal(top({ variant: 'ruined' }), 'aaaa')
  assert.equal(top({ variant: 'ruined', lit: true }), 'bbbb')
  assert.equal(top({ variant: 'bare', lit: true }), 'a')
  assert.equal(compileKinds().size, 0)
  assert.equal(validateWorld({ ...world, art: [] })[0].path, '$.art')
})

test('the hero belongs to the spawn, needs an idle pose and falls back to it', () => {
  const world = scene({ hero: { sprites: { idle: dot } } })
  expect(world, '$.entities[1].data.hermatic.hero', 'hero-entity', /spawn entity/)
  const dress = (hero) => {
    const world = scene()
    world.entities[0].data = { hermatic: { hero } }
    return world
  }
  const at = '$.entities[0].data.hermatic.hero'
  for (const [hero, path, code, words] of [
    [{ sprites: { run: dot } }, '.sprites.idle', 'hero-idle', /Draw idle/],
    [{ sprites: { idle: dot, fly: dot } }, '.sprites.fly', 'authored-field', /reach, swim/],
    [{ sprites: { idle: square(33) } }, '.sprites.idle.frames[0]', 'sprite-height', /1–32/],
    [{ sprites: { idle: dot }, outline: 'white' }, '.outline', 'hero-outline', /#RRGGBB/],
  ])
    expect(dress(hero), at + path, code, words)
  const hero = { sprites: { idle: dot, run: square(3) }, outline: false }
  assert.deepEqual(validateAuthored(dress(hero)), [])
  assert.equal(heroSprite(hero, 'run'), hero.sprites.run)
  assert.equal(heroSprite(hero, 'swim'), dot)
})

test('a story and an ecology supply what the states of a world wait for', () => {
  const when = { flags: ['relit'], items: ['oil'], restored: ['mill', 'marsh'], season: ['winter'] }
  const world = scene(on(when))
  const at = '$.entities[1].data.hermatic.states[0].when.'
  const paths = (hooks) =>
    validateProject(world, hooks).flatMap(({ code, path }) =>
      path.startsWith(at) ? [code + ' ' + path.slice(at.length)] : [],
    )
  assert.deepEqual(paths(), [
    'missing-grant flags[0]',
    'missing-grant items[0]',
    'missing-repair restored[0]',
    'missing-repair restored[1]',
    'missing-season season',
  ])
  const story = {
    id: 'tale',
    flags: ['relit'],
    items: ['oil'],
    locations: [{ id: 'mill', restore: { label: 'Mend the mill' } }, { id: 'marsh' }],
  }
  assert.deepEqual(paths({ story }), ['missing-repair restored[1]', 'missing-season season'])
  world.entities.push({ id: 'marsh', surface: 'path', x: 800, kind: 'habitat' })
  assert.deepEqual(paths({ story, ecology: { habitats: [{ id: 'marsh', degraded: true }] } }), [])
})

test('a warning about authored data does not stop a world from compiling', () => {
  const world = scene({ states: [{ when: {}, set: { variant: 'gothic' } }] })
  assert.equal(compileWorld(world).world.id, 'harbour')
  world.entities[1].data.hermatic.states[0].set.lit = 'yes'
  assert.throws(() => compileWorld(world), /state-switch/)
})

test('nothing can be left hanging by a holder that walks about', () => {
  const world = scene({ mount: { ...mount, on: 'post' } })
  Object.assign(world.entities[2], { kind: 'npc', data: { roam: 40 } })
  world.links = []
  expect(world, '$.entities[1].data.hermatic.mount.on', 'mount-roams', /walks about/)
  world.entities[2].data.roam = 0
  assert.deepEqual(validateAuthored(world), [])
})

test('a picture with nothing painted is an error', () => {
  const world = scene()
  world.art = { crate: { sprite: { colors: { a: '#ffffff' }, frames: [['...', '...']] } } }
  expect(world, '$.art.crate.sprite.frames', 'kind-blank', /at least one pixel/)
  world.art.crate.sprite.frames.push(['.a.', '...'])
  assert.deepEqual(validateAuthored(world), [])
})

test('the route analysis follows what states hide', () => {
  const world = scene()
  const found = () => validateWorld(world).map(({ code, path }) => code + ' ' + path)
  const hide = (i, when) =>
    (world.entities[i].data = { hermatic: { states: [{ when, set: { hidden: true } }] } })
  world.entities[1].label = 'Look'
  world.entities[2].x = 320
  assert.deepEqual(found(), ['overlapping-actions $.entities[2].x'])
  // One or the other shows, so only one ever answers.
  world.entities[3].grants = ['built']
  hide(1, { flags: ['built'] })
  hide(2, { without: ['built'] })
  assert.ok(!found().some((line) => line.startsWith('overlapping-actions')))
  // The way to the hill is hidden until something on the hill is found.
  assert.ok(found().includes('unreachable-region $.regions[1]'))
  world.entities.push({ id: 'plan', surface: 'path', x: 700, kind: 'sign', grants: ['built'] })
  assert.deepEqual(found(), [])
  hide(2, {})
  assert.ok(found().includes('never-shown $.entities[2].data.hermatic.states'))
  // A flag that is misspelled under "without" never ends the state.
  hide(2, { without: ['biult'] })
  assert.match(
    validateWorld(world).find((d) => d.code === 'missing-grant').message,
    /Grant "biult".*nothing ever ends this state/,
  )
})

test('the kind art in the authoring guide is valid and every picture in it stands as tall as a person', () => {
  const guide = readFileSync('docs/authoring.md', 'utf8')
  const { art } = [...guide.matchAll(/```json\n([\s\S]*?)```/g)]
    .map(([, source]) => JSON.parse(source))
    .find((example) => example.art)
  const world = scene()
  world.art = art
  assert.deepEqual(validateAuthored(world), [])
  for (const { base, variants } of compileKinds(art).values())
    for (const picture of [base, ...[...variants.values()].map((look) => look.base)])
      assert.ok(picture.frames[0].filter((row) => /[^.]/.test(row)).length >= 20)
})

test('kind art names the height of its seat in whole pixels', () => {
  const world = scene({})
  world.art = { chair: { sprite: { colors: { a: '#ffffff' }, frames: [['a']] }, rest: 8 } }
  assert.deepEqual(validateAuthored(world), [])
  world.art.chair.rest = 0
  expect(world, '$.art.chair.rest', 'kind-rest', /1–96/)
})
