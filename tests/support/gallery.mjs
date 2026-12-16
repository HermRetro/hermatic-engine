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
