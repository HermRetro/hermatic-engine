// Rooms with walls of their own, for the captures and the tests that look inside them.

import { furnishing } from '../../lib/world/furniture.js'

const level = (id, region, y, left, right, style) => ({
  id,
  region,
  ...(style && { style }),
  points: [
    [left, y],
    [right, y],
  ],
})
const mounted = (as, lift, on) => ({ data: { hermatic: { mount: { as, lift, ...(on && { on }) } } } })

/** Entities from short rows of kind, place and anything else. */
const stand = (surface, rows) =>
  rows.map(([kind, x, more], i) => ({ id: surface + '-' + kind + '-' + i, surface, kind, x, ...more }))

/** A house in a street, whose rooms are the regions given. */
function street(id, rooms, { theme = 'coast', backdrop = 'lake', house = 'house' } = {}) {
  const [{ region, surfaces, entities, links = [] }] = rooms
  return {
    version: 1,
    id,
    seed: 11,
    spawn: 'start',
    regions: [
      {
        id: 'street',
        name: 'Street',
        kind: 'outdoor',
        theme,
        backdrop,
        bounds: { left: 0, top: 0, right: 480, bottom: 270 },
      },
      { name: 'Inside', kind: 'interior', ...region },
    ],
    surfaces: [level('road', 'street', 200, 0, 480), ...surfaces],
    entities: [
      { id: 'start', surface: 'road', x: 60, kind: 'spawn' },
      { id: 'front', surface: 'road', x: 240, kind: house, label: 'Go in' },
      ...entities,
    ],
    links: [{ id: 'way', from: 'front', to: 'inside', bidirectional: true }, ...links],
  }
}

/** One room of a material, furnished the same way as the others so only the building differs. */
export function chamber(material, room = {}, place = {}) {
  const wild = material === 'cave' || material === 'ship'
  return street(
    material,
    [
      {
        region: {
          id: 'inside',
          bounds: { left: 0, top: 0, right: 400, bottom: 270 },
          room: { material, ...room },
        },
        surfaces: [level('floor', 'inside', 200, 0, 400)],
        entities: [
          { id: 'inside', surface: 'floor', x: 40, kind: 'door', label: 'Go out' },
          ...stand('floor', [
            ['hearth', 150],
            ['rug', 150],
            ['chair', 102],
            ['lantern', 262, mounted('hang', 56)],
            ['table', 262],
            ['stool', 226],
            ['bookcase', 370],
            ['barrel', 326],
            ...(wild
              ? [['porthole', 216]]
              : [
                  ['window', 80],
                  ['window', 312, mounted('wall', 32)],
                  ['painting', 216],
                ]),
          ]).filter(({ kind }) => material !== 'cave' || kind !== 'porthole'),
        ],
      },
    ],
    place,
  )
}

/** Two floors over a cellar, joined by stairs, with a lean-to beside the upper floor. */
export function homestead() {
  return street('homestead', [
    {
      region: {
        id: 'inside',
        bounds: { left: 0, top: -120, right: 440, bottom: 380 },
        room: { material: 'timber', roof: 'gable', cellar: true },
      },
      surfaces: [
        level('cellar', 'inside', 304, 0, 440),
        level('hall', 'inside', 200, 0, 440),
        level('loft', 'inside', 96, 70, 370, 'deck'),
      ],
      entities: [
        { id: 'inside', surface: 'hall', x: 200, kind: 'door', label: 'Go out' },
        { id: 'down', surface: 'hall', x: 84, kind: 'marker' },
        { id: 'bottom', surface: 'cellar', x: 164, kind: 'marker' },
        { id: 'up', surface: 'hall', x: 400, kind: 'marker' },
        { id: 'top', surface: 'loft', x: 330, kind: 'marker' },
        ...stand('cellar', [
          ['barrel', 24],
          ['barrel', 44],
          ['shelf', 222],
          ['sacks', 226],
          ['crate', 300],
          ['crate', 324],
          ['lantern', 262, mounted('hang', 56)],
          ['hanging-herbs', 330],
          ['workbench', 390],
        ]),
        ...stand('hall', [
          ['bookcase', 24],
          ['window', 155],
          ['bench', 155],
          ['hearth', 270],
          ['rug', 270],
          ['chair', 226],
          ['lantern', 57, mounted('hang', 56)],
          ['plant', 426],
        ]),
        ...stand('loft', [
          ['bed', 110],
          ['window', 160],
          ['chest', 160],
          ['window', 230],
          ['desk', 230],
          ['chair', 198],
          ['lantern', 190, mounted('hang', 58)],
        ]),
      ],
      links: [
        { id: 'cellar-stairs', from: 'bottom', to: 'down', bidirectional: true, via: 'stairs' },
        { id: 'loft-stairs', from: 'up', to: 'top', bidirectional: true, via: 'stairs' },
      ],
    },
  ])
}

/** A slope that falls or rises beside a deck, with a flight from the turf up to the deck. */
export function hill(rise, via = 'steps') {
  const spot = (id, surface, x) => ({ id, surface, x, kind: 'spawn' })
  return {
    version: 1,
    id: 'hill',
    seed: 4,
    spawn: 'start',
    regions: [
      {
        id: 'hill',
        name: 'Hill',
        kind: 'outdoor',
        theme: 'coast',
        backdrop: 'lake',
        bounds: { left: 0, top: 0, right: 480, bottom: 270 },
      },
    ],
    surfaces: [
      {
        id: 'turf',
        region: 'hill',
        points: [
          [0, 190],
          [180, 190],
          [330, 190 - rise],
          [480, 190 - rise],
        ],
      },
      level('deck', 'hill', 130, 230, 400, 'deck'),
    ],
    entities: [spot('start', 'turf', 30), spot('foot', 'turf', 170), spot('head', 'deck', 240)],
    links: via ? [{ id: 'flight', from: 'foot', to: 'head', bidirectional: true, via }] : [],
  }
}

const wares = [
  ...[
    'chair',
    'stool',
    'table',
    'bench',
    'rug',
    'desk',
    'bookcase',
    'bed',
    'bunk',
    'cradle',
    'wardrobe',
  ],
  ...['chest', 'mirror', 'clock', 'painting', 'coat-hooks', 'piano', 'plant', 'hearth', 'stove'],
  ...['hanging-pots', 'sink', 'cupboard', 'shelf', 'barrel', 'crate', 'sacks', 'hanging-herbs', 'bar'],
  ...['workbench', 'loom', 'washing-line'],
]
const windows = ['window', 'tall-window', 'round-window', 'porthole', 'skylight']

/** Every piece of furniture and every window side by side in one long room, as wide as each needs. */
export function showroom(kinds = [...wares, ...windows]) {
  let x = 64
  const rows = kinds.map((kind) => {
    const { width } = furnishing(kind) ?? { width: 34 }
    const at = x + Math.ceil(width / 2)
    x += width + 9
    return [kind, at]
  })
  return street('showroom', [
    {
      region: {
        id: 'inside',
        bounds: { left: 0, top: 0, right: x + 10, bottom: 270 },
        room: { material: 'timber', roof: 'flat' },
      },
      surfaces: [level('floor', 'inside', 200, 0, x + 10)],
      entities: [{ id: 'inside', surface: 'floor', x: 30, kind: 'door' }, ...stand('floor', rows)],
    },
  ])
}

/** A tavern whose keeper serves by day and evening, with guests at the tables after dark, and all asleep by three. */
export function inn(change = () => {}) {
  const world = street(
    'inn',
    [
      {
        region: {
          id: 'inside',
          bounds: { left: 0, top: -120, right: 440, bottom: 270 },
          room: { material: 'plaster', roof: 'gable', wallpaper: 'rose' },
        },
        surfaces: [level('floor', 'inside', 200, 0, 440), level('loft', 'inside', 96, 0, 440, 'deck')],
        entities: [
          { id: 'inside', surface: 'floor', x: 36, kind: 'door' },
          { id: 'up', surface: 'floor', x: 84, kind: 'marker' },
          { id: 'top', surface: 'loft', x: 164, kind: 'marker' },
          {
            id: 'fire',
            surface: 'floor',
            x: 224,
            kind: 'hearth',
            data: { hermatic: { states: [{ when: { hours: [1, 9] }, set: { lit: false } }] } },
          },
          ...stand('floor', [
            ['bench', 290],
            ['table', 290],
            ['bar', 382],
            ['shelf', 382],
            ['lantern', 330, mounted('hang', 58)],
          ]),
          ...stand('loft', [
            ['bed', 260],
            ['bed', 330],
            ['bed', 400],
            ['window', 296],
            ['window', 366],
            ['wardrobe', 30],
          ]),
          ...['keeper', 'guest', 'friend'].map((id, i) => ({
            id,
            surface: 'floor',
            x: 250 + i * 24,
            kind: 'npc',
          })),
        ],
        links: [{ id: 'stairs', from: 'up', to: 'top', bidirectional: true, via: 'stairs' }],
      },
    ],
    { house: 'tavern' },
  )
  const days = (id, location, activity) => ({
    id,
    actor: id,
    home: id + '-bed',
    schedule: [
      { when: { hours: [9, 1] }, location, activity },
      { location: id + '-bed', activity: 'sleep' },
    ],
  })
  const beds = { keeper: 'loft-bed-0', guest: 'loft-bed-1', friend: 'loft-bed-2' }
  const story = {
    id: 'inn',
    characters: [
      days('keeper', 'bar', 'serve'),
      days('guest', 'table', 'sit'),
      days('friend', 'table', 'sit'),
    ],
    locations: [
      { id: 'bar', spot: { entity: 'floor-bar-2' } },
      { id: 'table', spot: { entity: 'floor-bench-0' } },
      ...Object.entries(beds).map(([id, entity]) => ({ id: id + '-bed', spot: { entity } })),
    ],
    dialogues: [
      { id: 'chat', label: 'Talk', nodes: [{ id: 'hi', speaker: 'keeper', text: 'Sit by the fire.' }] },
    ],
  }
  change(world, story)
  return { world, story }
}
