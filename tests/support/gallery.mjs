// One of every built-in landmark on the three ground styles, for whole-palette captures.
const kinds = [
  ['tree', 110],
  ['house', 230],
  ['flower', 300],
  ['sign', 340],
  ['lamp', 400],
  ['npc', 450],
  ['chest', 500],
  ['rock', 560],
  ['tower', 660],
  ['wildlife', 740],
  ['checkpoint', 800],
  ['tree', 900],
  ['boat', 1080],
  ['bridge', 1200],
  ['portal', 1380],
  ['pickup', 1460],
  ['crystal', 1520],
  ['flag', 1600],
  ['door', 1700],
  ['beacon', 1830],
]
// A second row for a 480 pixel capture of the props added later.
export const props = [
  ['windmill', 40],
  ['well', 95],
  ['ruin', 160],
  ['tent', 232],
  ['campfire', 275],
  ['cactus', 305],
  ['statue', 340],
  ['mushroom', 372],
  ['barrel', 398],
  ['fence', 440],
]
const surfaces = [
  [
    'meadow',
    'ground',
    [
      [0, 190],
      [700, 200],
      [1000, 180],
    ],
  ],
  [
    'pier',
    'deck',
    [
      [1000, 180],
      [1300, 180],
    ],
  ],
  [
    'ruin',
    'stone',
    [
      [1300, 180],
      [1920, 200],
    ],
  ],
]

/** A single screen with one of each later prop in front of the chosen backdrop. */
export function showcase(theme, backdrop, kind = 'outdoor') {
  const interior = kind === 'interior'
  return {
    version: 1,
    id: 'showcase',
    seed: 404,
    spawn: 'arrival',
    regions: [
      {
        id: 'field',
        name: 'Showcase',
        kind,
        theme,
        backdrop,
        bounds: { left: 0, top: interior ? 0 : -120, right: 480, bottom: 270 },
      },
    ],
    surfaces: [
      {
        id: 'ground',
        region: 'field',
        style: interior ? 'stone' : 'ground',
        points: interior
          ? [
              [0, 200],
              [480, 200],
            ]
          : [
              [0, 204],
              [200, 196],
              [330, 208],
              [480, 200],
            ],
      },
    ],
    entities: [
      { id: 'arrival', surface: 'ground', x: 250, kind: 'spawn' },
      ...props.map(([kind, x], index) => ({ id: kind + '-' + index, surface: 'ground', x, kind })),
    ],
    links: [],
  }
}

/** A walled pool with a ledge above it, for captures of blocks and water. */
export function basin(theme, backdrop) {
  const block = (id, left, top, right, bottom) => ({
    id,
    region: 'field',
    kind: 'solid',
    bounds: { left, top, right, bottom },
  })
  return {
    version: 1,
    id: 'basin',
    seed: 404,
    spawn: 'arrival',
    regions: [
      {
        id: 'field',
        name: 'Basin',
        kind: 'outdoor',
        theme,
        backdrop,
        bounds: { left: 0, top: -120, right: 480, bottom: 270 },
      },
    ],
    surfaces: [
      {
        id: 'ground',
        region: 'field',
        points: [
          [0, 170],
          [150, 170],
          [190, 236],
          [360, 236],
          [392, 170],
          [480, 170],
        ],
      },
    ],
    entities: [
      { id: 'arrival', surface: 'ground', x: 60, kind: 'spawn' },
      { id: 'shell', surface: 'ground', x: 300, kind: 'pickup' },
      { id: 'camp', surface: 'ground', x: 440, kind: 'tent' },
    ],
    links: [],
    volumes: [
      {
        id: 'pool',
        region: 'field',
        kind: 'water',
        bounds: { left: 150, top: 178, right: 392, bottom: 236 },
      },
      block('ledge', 236, 108, 330, 126),
      block('pillar', 100, 120, 124, 170),
      block('post', 392, 140, 410, 170),
    ],
  }
}

export function gallery(theme) {
  return {
    version: 1,
    id: 'gallery',
    seed: 404,
    spawn: 'arrival',
    regions: [
      {
        id: 'field',
        name: 'Gallery',
        kind: 'outdoor',
        theme,
        bounds: { left: 0, top: -120, right: 1920, bottom: 270 },
      },
    ],
    surfaces: surfaces.map(([id, style, points]) => ({ id, region: 'field', style, points })),
    entities: [
      { id: 'arrival', surface: 'meadow', x: 40, kind: 'spawn' },
      ...kinds.map(([kind, x], index) => ({
        id: kind + '-' + index,
        surface: surfaces.find(([, , points]) => x <= points.at(-1)[0])[0],
        x,
        kind,
      })),
    ],
    links: [],
  }
}

// Every look added with entity states, each at the middle of its own stretch.
const looks = [
  ['house', 'cottage'],
  ['house', 'barn'],
  ['house', 'gabled'],
  ['tavern'],
  ['stall'],
  ['entrance', 'hillside'],
  ['entrance', 'cellar'],
  ['entrance', 'stair'],
  ['entrance', 'stairwell'],
  ['ruin'],
  ['windmill'],
  ['tower'],
  ['tent'],
  ['boat'],
  ['well'],
  ['statue'],
  ['fence'],
]
const trees = ['oak', 'orchard', 'pine', 'poplar', 'snag'].map((variant) => ['tree', variant])
const small = [
  ['mooring'],
  ['lantern'],
  ['sign'],
  ['campfire'],
  ['cactus'],
  ['mushroom'],
  ['rock'],
  ['pickup', 'crystal'],
  ['pickup', 'coin'],
  ['bed'],
  ['bench'],
]

/** The buildings and entrances, or the trees and props, on rolling ground or level on a deck over water. */
export function parade(style, set = 'buildings') {
  const row =
    set === 'buildings'
      ? looks.map((look) => [look, look[0] === 'tavern' ? 130 : 96])
      : [...trees.map((look) => [look, 110]), ...small.map((look) => [look, 60])]
  let end = 20
  const entities = row.map(([[kind, variant], width], i) => {
    const x = end + width / 2
    end += width
    const states = [{ when: {}, set: { variant } }]
    return {
      id: kind + '-' + i,
      kind,
      surface: 'row',
      x,
      ...(variant && { data: { hermatic: { states } } }),
    }
  })
  const points = [[0, 190]]
  if (style !== 'deck')
    for (let x = 70, i = 0; x < 1900; x += 70, i++) points.push([x, i % 2 ? 180 : 200])
  points.push([1920, 190])
  return {
    version: 1,
    id: 'kinds',
    seed: 404,
    spawn: 'start',
    regions: [
      {
        id: 'row',
        name: 'Row',
        kind: 'outdoor',
        bounds: { left: 0, top: 0, right: 1920, bottom: 270 },
      },
    ],
    surfaces: [{ id: 'row', region: 'row', style, points }],
    entities: [{ id: 'start', kind: 'spawn', surface: 'row', x: 12 }, ...entities],
    links: [],
  }
}
