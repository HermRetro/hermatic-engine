import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { projectOptions } from '../../lib/authoring/index.js'
import { createSimulation } from '../../lib/simulation/index.js'
import { renderFrame } from '../../tools/cli/capture.mjs'
import { bundleGame } from '../../tools/native/bundle.mjs'
import { installedPlayer } from '../../tools/native/installed.mjs'
import { compileWorld } from '../../tools/project.mjs'
import grove from '../../tools/library/templates/grove.json' with { type: 'json' }
import starter from '../../tools/starter/world.json' with { type: 'json' }
import { basin, gallery, parade as props, showcase } from '../support/gallery.mjs'
import { chamber, homestead, inn, showroom } from '../support/interiors.mjs'
import { ecology, meadow } from '../support/meadow.mjs'
import { market, parade } from '../support/people.mjs'
import { village } from '../support/waterside.mjs'
import { comparePixels, decodePng } from '../support/png.mjs'

const lib = (part) =>
  JSON.stringify(fileURLToPath(new URL('../../lib/' + part + '/index.js', import.meta.url)))
const fair = market()
const tavern = inn()
const rooms = Object.fromEntries(
  ['timber', 'stone', 'plaster', 'brick', 'cave', 'ship', 'tree'].map((material) => [
    'a ' + material + ' room',
    { world: chamber(material), view: { region: 'inside', x: -40, y: 0 }, hour: 18 },
  ]),
)
const scenes = {
  'a daylit shore': { world: starter },
  'an interior': { world: starter, view: { region: 'loft', x: 0, y: 0 } },
  'lamps at night': { world: { ...grove.world, id: 'grove' }, hour: 21 },
  'every landmark': { world: gallery('coast'), view: { region: 'field', x: 0, y: 0 }, panorama: true },
  'a misty forest at night': { world: showcase('forest', 'woods'), hour: 22 },
  'desert dunes': { world: showcase('desert', 'dunes') },
  'a cave': { world: showcase('coast', 'cave', 'interior') },
  'blocks and a pool': { world: basin('forest', 'woods') },
  'a campfire night': { world: showcase('forest', 'woods'), hour: 21.5 },
  'a cabin at night': { world: starter, view: { region: 'loft', x: 0, y: 0 }, hour: 22 },
  'a dusk sky': { world: showcase('dusk', 'ocean'), hour: 18.4 },
  'a village with mounts and distant scenery': { world: village(), hour: 13, panorama: true },
  'a lamplit village at night': { world: village(), hour: 22, panorama: true },
  people: { world: parade(), hour: 13, panorama: true },
  'people at night': { world: parade(), hour: 21, panorama: true },
  'people at work': {
    world: fair.world,
    settings: { story: fair.story },
    hour: 12,
    panorama: true,
  },
  'sleepers in their beds': {
    world: { ...grove.world, id: 'grove' },
    settings: { story: grove.story },
    view: { region: 'kitchen', x: 0, y: 0 },
    hour: 22,
  },
  'props and furniture': { world: props('ground', 'small'), hour: 13, panorama: true },
  ...rooms,
  // It rains at noon there.
  'rain behind the windows and over a glass dome': {
    world: chamber('stone', { roof: 'dome' }),
    view: { region: 'inside', x: -40, y: -60 },
    hour: 12,
  },
  'every piece of furniture': {
    world: showroom(),
    view: { region: 'inside', x: 0, y: 0 },
    panorama: true,
  },
  'the upper floors of a house with stairs': {
    world: homestead(),
    view: { region: 'inside', x: -20, y: -70 },
    hour: 18,
  },
  'a tavern in the evening': {
    world: tavern.world,
    settings: { story: tavern.story },
    view: { region: 'inside', x: -20, y: 0 },
    hour: 20,
  },
  'a snowy meadow': {
    world: meadow('alpine', 'peaks'),
    settings: { ecology },
    config: fileURLToPath(new URL('../support/meadow.mjs', import.meta.url)),
    days: 3,
    hour: 9,
  },
}

// The same renderer runs on both hosts. Only rounding may differ, by a step for each translucent layer.
// Daylight stays within one or two. Where many lamps overlap at night it adds up to 4 on x64 and 5 on ARM.
const rounding = process.arch === 'x64' ? 4 : 6
for (const [name, { world, hour, view, panorama, settings, config, days = 0 }] of Object.entries(
  scenes,
)) {
  test('The native player and a browser draw ' + name + ' alike', async (t) => {
    const dir = mkdtempSync(join(tmpdir(), 'hermatic-parity-'))
    t.after(() => rmSync(dir, { recursive: true }))
    writeFileSync(
      join(dir, 'scene.mjs'),
      `import { buildWorld } from ${lib('world')}
      import { createSimulation } from ${lib('simulation')}
      import { createRenderer } from ${lib('art')}
      import { projectOptions } from ${lib('authoring')}
      const world = ${JSON.stringify(world)}
      export default function create({ canvas }) {
        const options = projectOptions(world, ${JSON.stringify(settings ?? {})})
        const sim = createSimulation(buildWorld(world), options.simulation)
        for (let day = 0; day < ${days}; day++) sim.step({ waitHours: 24 })
        ${hour === undefined ? '' : 'sim.setHour(' + hour + ')'}
        const renderer = createRenderer(canvas, options.art)
        ${view ? 'renderer.setView(' + JSON.stringify(view) + ')' : ''}
        return { step() {}, draw: () => renderer.draw(sim) }
      }`,
    )
    const game = join(dir, 'game.hpk')
    const frame = join(dir, 'frame.png')
    const width = panorama ? 1920 : 480
    writeFileSync(game, await bundleGame({ root: dir, id: 'parity', entry: 'scene.mjs', width }))
    execFileSync(installedPlayer(), ['--game', game, '--capture', frame])
    const sim = createSimulation(compileWorld(world), projectOptions(world, settings).simulation)
    for (let day = 0; day < days; day++) sim.step({ waitHours: 24 })
    if (hour !== undefined) sim.setHour(hour)
    const browser = Buffer.from(
      await renderFrame(sim, { ...view, panorama, config, story: settings?.story }),
      'base64',
    )
    const { different, worst } = comparePixels(
      decodePng(readFileSync(frame)),
      decodePng(browser),
      rounding,
    )
    assert.equal(different, 0, different + ' pixels differ by up to ' + worst)
  })
}
