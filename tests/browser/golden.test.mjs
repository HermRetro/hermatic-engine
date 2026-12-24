import assert from 'node:assert/strict'
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { projectOptions } from '../../lib/authoring/index.js'
import { createSimulation } from '../../lib/simulation/index.js'
import { renderFrame } from '../../tools/cli/capture.mjs'
import { runScenario } from '../../tools/cli/scenario.mjs'
import { compileWorld } from '../../tools/project.mjs'
import grove from '../../tools/library/templates/grove.json' with { type: 'json' }
import shore from '../../tools/library/templates/shore.json' with { type: 'json' }
import summit from '../../tools/library/templates/summit.json' with { type: 'json' }
import starter from '../../tools/starter/world.json' with { type: 'json' }
import nell from '../../tools/starter/story.json' with { type: 'json' }
import route from '../../tools/starter/route.json' with { type: 'json' }
import { basin, gallery, parade, showcase } from '../support/gallery.mjs'
import { house, until } from '../support/house.mjs'
import { chamber, hill, homestead, inn, showroom } from '../support/interiors.mjs'
import * as living from '../support/meadow.mjs'
import { bestiary } from '../support/bestiary.mjs'
import * as tib from '../support/parlor.mjs'
import * as wild from '../support/wildlife.mjs'
import { market, parade as people, setOff } from '../support/people.mjs'
import { village } from '../support/waterside.mjs'
import { comparePixels, decodePng } from '../support/png.mjs'

// Rendered art is part of the engine's contract. Review a changed capture, then
// accept it with HERMATIC_UPDATE_GOLDEN=1 node --test tests/browser/golden.test.mjs
const update = !!process.env.HERMATIC_UPDATE_GOLDEN
// The accepted captures come from an x64 machine. ARM rounds a stack of translucent layers up to 3 steps away.
const rounding = process.arch === 'x64' ? 2 : 4
const file = (name, kind = '') =>
  fileURLToPath(new URL('../golden/' + name + kind + '.png', import.meta.url))
// A game as it ships, its people living the days of its story.
const game = ({ id, world, story }) => ({
  world: id ? { ...world, id } : world,
  settings: { story },
  story,
})
const support = (name) => fileURLToPath(new URL('../support/' + name + '.mjs', import.meta.url))
const meadow = support('meadow')
const seasons = (days) => Array.from({ length: days }, () => ({ rest: 24 }))

function rainy(sim) {
  for (let day = 0; day < 40; day++) {
    for (let hour = 9; hour < 16; hour += 0.25) {
      sim.setHour(hour)
      if (sim.environment.weather === 'rain') return
    }
    sim.step({ waitHours: 24 })
  }
  assert.fail('No rain fell by day')
}

// A dry hour, so nothing falls in front of a sheet.
function dry(sim) {
  for (let hour = 9; hour < 16 && sim.environment.weather !== 'clear'; hour += 0.25) sim.setHour(hour)
  assert.equal(sim.environment.weather, 'clear')
}

// The first rain to fall in the dark, a few days on.
function wetNight(sim) {
  for (let day = 0; day < 40; day++) {
    for (const hour of [21, 22, 23]) {
      sim.setHour(hour)
      if (sim.environment.weather === 'rain' && sim.environment.rainIntensity > 0.8) return
    }
    sim.step({ waitHours: 24 })
  }
  assert.fail('No rain fell at night')
}

// A room of each material, furnished alike and seen with the land around it.
const materials = {
  timber: chamber('timber'),
  stone: chamber('stone'),
  plaster: chamber('plaster', { wallpaper: 'sage' }),
  brick: chamber('brick'),
  cave: chamber('cave'),
  ship: chamber('ship'),
  tree: chamber('tree', {}, { theme: 'forest', backdrop: 'woods' }),
}
const rooms = Object.fromEntries(
  Object.entries(materials).map(([material, world]) => [
    'room-' + material,
    { world, region: 'inside', x: -40, y: 0, hour: 18 },
  ]),
)

// Halfway up a flight, with the hero on it.
const halfway = (via) => ({
  world: house(via),
  region: 'house',
  x: 0,
  y: 0,
  hour: 18,
  prepare: (sim) => until(sim, { up: true }, () => sim.player.climb?.at > 0.5),
})

// Half a sheet of every creature in every pose.
const sheet = (region) => ({
  world: bestiary(),
  config: support('bestiary'),
  region,
  x: 0,
  y: 0,
  panorama: true,
  prepare: dry,
})
// A wood with animals, at an hour of the first day of a season from spring on.
const glade = (season, hour, view) => ({
  world: wild.glade(),
  settings: wild,
  config: support('wildlife'),
  steps: seasons(season),
  hour,
  region: 'vale',
  y: 20,
  ...view,
})

const first = game({ world: starter, story: nell })
const scenes = {
  starter: first,
  'starter-phone': { ...first, phone: true },
  'starter-return': { ...first, steps: route },
  'starter-loft': { ...first, region: 'loft', x: 0, y: 0 },
  grove: game(grove),
  'grove-night': { ...game(grove), hour: 21 },
  // Everyone at home and on the way up to bed.
  'grove-kitchen': { ...game(grove), region: 'kitchen', x: 44, y: 0, hour: 22 },
  shore: game(shore),
  'shore-dawn': { ...game(shore), hour: 6 },
  'shore-rain': { ...game(shore), prepare: rainy },
  'shore-rain-night': { ...game(shore), prepare: wetNight },
  summit: game(summit),
  'gallery-coast': { world: gallery('coast'), panorama: true },
  'gallery-forest': { world: gallery('forest'), panorama: true },
  'gallery-dusk': { world: gallery('dusk'), panorama: true, hour: 19 },
  'gallery-alpine': { world: gallery('alpine'), panorama: true },
  'gallery-low': { world: gallery('coast'), panorama: true, low: true },
  ocean: { world: showcase('coast', 'ocean') },
  'ocean-sunset': { world: showcase('coast', 'ocean'), hour: 18.5 },
  'ocean-dusk': { world: showcase('dusk', 'ocean'), hour: 19 },
  woods: { world: showcase('forest', 'woods') },
  'woods-night': { world: showcase('forest', 'woods'), hour: 22 },
  peaks: { world: showcase('alpine', 'peaks') },
  dunes: { world: showcase('desert', 'dunes') },
  'dunes-low': { world: showcase('desert', 'dunes'), low: true },
  canyon: { world: showcase('desert', 'lake') },
  cave: { world: showcase('coast', 'cave', 'interior') },
  basin: { world: basin('forest', 'woods') },
  'basin-swim': {
    world: basin('desert', 'dunes'),
    steps: [
      { input: ['right', 'jump', 'held'], ticks: 50 },
      { input: ['right'], ticks: 140 },
      { wait: 240 },
    ],
  },
  village: { world: village(), hour: 13, panorama: true },
  'village-night': { world: village(), hour: 22, panorama: true },
  'village-dark': { world: village({ lit: false }), hour: 22, panorama: true },
  'village-dunes': {
    world: village({ theme: 'desert', backdrop: 'dunes' }),
    hour: 13,
    panorama: true,
  },
  'kinds-slope': { world: parade('ground'), hour: 13, panorama: true },
  'kinds-deck': { world: parade('deck'), hour: 13, panorama: true },
  'kinds-small': { world: parade('ground', 'small'), hour: 13, panorama: true },
  people: { world: people(), hour: 13, panorama: true },
  'people-night': { world: people(), hour: 21, panorama: true },
  'people-work': {
    ...game(market()),
    prepare: (sim) => setOff(sim, 13),
    panorama: true,
  },
  'people-work-night': {
    ...game(market()),
    prepare: (sim) => setOff(sim, 21),
    panorama: true,
  },
  ...rooms,
  'room-observatory': {
    world: chamber('stone', { roof: 'dome' }),
    region: 'inside',
    x: -40,
    y: -60,
    hour: 22,
  },
  homestead: { world: homestead(), region: 'inside', x: -20, y: -90, hour: 18 },
  'homestead-cellar': { world: homestead(), region: 'inside', x: -20, y: 130, hour: 18 },
  'climb-stairs': halfway('stairs'),
  'climb-ladder': halfway('ladder'),
  'climb-lift': halfway('lift'),
  // Steps up from ground that falls away below them, and a tree with a room inside it.
  'steps-slope': { world: hill(-30), hour: 13 },
  'tree-house': {
    world: chamber('tree', {}, { theme: 'forest', backdrop: 'woods', house: 'tree' }),
    hour: 20,
  },
  furniture: { world: showroom(), region: 'inside', x: 0, y: 0, hour: 11, panorama: true },
  'furniture-night': { world: showroom(), region: 'inside', x: 0, y: 0, hour: 22, panorama: true },
  // The same tavern full of guests and with everyone asleep upstairs.
  'inn-evening': { ...game(inn()), hour: 20 },
  'inn-asleep': { ...game(inn()), hour: 3 },
  'inn-inside-asleep': { ...game(inn()), region: 'inside', x: -20, y: 0, hour: 3 },
  'inn-inside': { ...game(inn()), region: 'inside', x: -20, y: 0, hour: 20 },
  'meadow-spring': { world: living.meadow(), settings: living, config: meadow, hour: 16 },
  'meadow-summer': {
    world: living.meadow(),
    settings: living,
    config: meadow,
    steps: seasons(1),
    hour: 9,
  },
  'meadow-night': {
    world: living.meadow(),
    settings: living,
    config: meadow,
    steps: seasons(2),
    hour: 22,
  },
  'meadow-winter': {
    world: living.meadow('alpine', 'peaks'),
    settings: living,
    config: meadow,
    steps: seasons(3),
    hour: 9,
  },
  'creatures-beasts': sheet('beasts'),
  'creatures-birds': sheet('birds'),
  'creatures-beasts-slope': sheet('beasts-slope'),
  'creatures-birds-slope': sheet('birds-slope'),
  'cat-hearth': {
    world: tib.parlor(),
    settings: tib,
    config: support('parlor'),
    region: 'inside',
    x: -40,
    y: 0,
    hour: 21.5,
  },
  'glade-day': glade(1, 9, { x: 0, panorama: true }),
  'glade-mist': glade(1, 6, { x: 0, panorama: true }),
  'glade-moths': glade(1, 21.5, { x: 20 }),
  'glade-fireflies': glade(1, 21.5, { x: 0, panorama: true }),
  'glade-autumn': glade(2, 10, { x: 0, panorama: true }),
  'glade-winter': glade(3, 9, { x: 0, panorama: true }),
}

for (const [name, { world, steps, hour, prepare, settings, ...view }] of Object.entries(scenes)) {
  test('The ' + name + ' scene renders the accepted pixels', async () => {
    const map = compileWorld(world)
    const { simulation } = projectOptions(world, settings)
    const sim = steps ? runScenario(map, steps, simulation).sim : createSimulation(map, simulation)
    if (hour !== undefined) sim.setHour(hour)
    prepare?.(sim)
    const camera = view.panorama && !view.region ? { region: sim.player.region, x: 0, y: 0 } : {}
    const png = Buffer.from(await renderFrame(sim, { ...camera, ...view }), 'base64')
    if (update) return writeFileSync(file(name), png)
    assert.ok(existsSync(file(name)), 'No accepted capture for ' + name)
    const { different, worst } = comparePixels(
      decodePng(png),
      decodePng(readFileSync(file(name))),
      rounding,
    )
    if (different) writeFileSync(file(name, '.actual'), png)
    else rmSync(file(name, '.actual'), { force: true })
    assert.equal(
      different,
      0,
      different + ' pixels changed by up to ' + worst + '. Compare tests/golden/' + name + '.actual.png',
    )
  })
}
