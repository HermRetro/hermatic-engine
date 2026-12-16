// A small valley with two healthy habitats and a spent one, for ecology tests and captures.
export const ecology = {
  seasonDays: 1,
  temperatures: { winter: -12 },
  precipitation: { spring: 0, summer: 0, autumn: 0, winter: 1 },
  habitats: [
    {
      id: 'thicket',
      flora: [
        { id: 'bramble', species: 'bramble', x: 150, fruit: 'summer' },
        { id: 'briar', species: 'bramble', x: 196 },
      ],
    },
    { id: 'hollow', flora: [{ id: 'sloe', species: 'bramble', x: 330 }] },
    { id: 'waste', degraded: true, flora: [{ id: 'husk', species: 'bramble', x: 428 }] },
  ],
  fauna: [
    { id: 'pip', species: 'hare', home: 'thicket', migration: { winter: 'hollow' } },
    { id: 'dot', species: 'hare', home: 'hollow' },
  ],
}

export function meadow(theme = 'forest', backdrop = 'woods') {
  return {
    version: 1,
    id: 'meadow',
    seed: 77,
    spawn: 'arrival',
    regions: [
      {
        id: 'vale',
        name: 'Vale',
        kind: 'outdoor',
        theme,
        backdrop,
        bounds: { left: 0, top: -120, right: 480, bottom: 270 },
      },
    ],
    surfaces: [
      {
        id: 'path',
        region: 'vale',
        points: [
          [0, 196],
          [120, 190],
          [260, 204],
          [380, 192],
          [480, 198],
        ],
      },
    ],
    entities: [
      { id: 'arrival', surface: 'path', x: 60, kind: 'spawn' },
      { id: 'thicket', surface: 'path', x: 170, kind: 'habitat', radius: 56 },
      { id: 'hollow', surface: 'path', x: 320, kind: 'habitat', radius: 48 },
      { id: 'waste', surface: 'path', x: 430, kind: 'habitat', radius: 30 },
    ],
    links: [],
  }
}
