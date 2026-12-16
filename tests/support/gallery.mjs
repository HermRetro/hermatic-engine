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
