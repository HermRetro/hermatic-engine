import { createRenderer } from '../../lib/art/index.js'
import { projectOptions } from '../../lib/authoring/index.js'
import { createSimulation } from '../../lib/simulation/index.js'
import { compileWorld } from '../../lib/world/index.js'
import { height, width } from './stage.mjs'

const lives = (species, home, more) => ({ id: 'the-' + species, species, home, ...more })

/** One of every animal that lives outdoors, in dry weather that changes season every day. */
export const ecology = {
  seasonDays: 1,
  precipitation: { spring: 0, summer: 0, autumn: 0, winter: 0 },
  habitats: [
    { id: 'thicket', flora: [{ id: 'briar', species: 'bramble', x: 104 }] },
    { id: 'hollow', flora: [{ id: 'sloe', species: 'bramble', x: 366 }] },
    { id: 'bank', water: { y: 196 } },
  ],
  fauna: [
    lives('deer', 'thicket'),
    lives('fox', 'hollow'),
    lives('hare', 'hollow'),
    lives('frog', 'bank'),
    lives('owl', 'hollow', { perches: ['orchard'] }),
    lives('songbird', 'thicket', { perches: ['oak', 'lamp'] }),
  ],
}

const look = (variant) => ({ data: { hermatic: { states: [{ when: {}, set: { variant } }] } } })

/** A dip in a wood with a pool, lamps, trees and places for its animals. */
export function glade({ theme = 'forest', backdrop = 'woods' } = {}) {
  const at = (id, kind, x, more) => ({ id, kind, surface: 'path', x, ...more })
  return {
    version: 1,
    id: 'glade',
    seed: 21,
    spawn: 'start',
    regions: [
      {
        id: 'vale',
        name: 'Vale',
        kind: 'outdoor',
        theme,
        backdrop,
        bounds: { left: 0, top: -120, right: 960, bottom: 290 },
      },
    ],
    surfaces: [
      {
        id: 'path',
        region: 'vale',
        points: [
          [0, 176],
          [150, 190],
          [290, 214],
          [380, 206],
          [520, 186],
          [600, 192],
          [622, 236],
          [738, 236],
          [760, 192],
          [960, 178],
        ],
      },
    ],
    volumes: [
      {
        id: 'pool',
        region: 'vale',
        kind: 'water',
        bounds: { left: 600, top: 196, right: 760, bottom: 240 },
      },
    ],
    entities: [
      at('start', 'spawn', 250),
      at('oak', 'tree', 60, look('oak')),
      at('lamp', 'lamp', 186),
      at('orchard', 'tree', 410, look('orchard')),
      at('bench', 'bench', 310),
      at('poplar', 'tree', 480, look('poplar')),
      at('lantern', 'lamp', 560),
      at('far-oak', 'tree', 860, look('oak')),
      at('thicket', 'habitat', 130, { radius: 100 }),
      at('hollow', 'habitat', 340, { radius: 100 }),
      at('bank', 'habitat', 580, { radius: 60 }),
    ],
    links: [],
  }
}

/** The glade on a canvas of its own, a day in so that it is summer. */
export function outing({ hour, daySeconds, fauna = ecology.fauna, ...options }) {
  const canvas = document.createElement('canvas')
  Object.assign(canvas, { width, height })
  const { simulation, art } = projectOptions(glade(), { ecology: { ...ecology, fauna } })
  const sim = createSimulation(compileWorld(glade()), { ...simulation, daySeconds })
  sim.step({ waitHours: 24 })
  sim.setHour(hour)
  const renderer = createRenderer(canvas, { markers: false, ...art, ...options })
  const draw = (x) => {
    renderer.setView({ region: 'vale', x, y: 20 })
    renderer.draw(sim)
    return Buffer.from(canvas.getContext('2d').getImageData(0, 0, width, height).data)
  }
  return { sim, draw }
}
