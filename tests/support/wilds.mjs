/** A shore with a cottage, a wood and a pool, and animals written in its JSON alone. */
export function wilds(change = () => {}) {
  const at = (id, surface, x, kind, more = {}) => ({ id, surface, x, kind, ...more })
  const region = (id, kind, right, more) => ({
    id,
    name: id,
    kind,
    bounds: { left: 0, top: -120, right, bottom: 270 },
    ...more,
  })
  const world = {
    version: 1,
    id: 'wilds',
    seed: 19,
    spawn: 'start',
    regions: [
      region('shore', 'outdoor', 1600),
      region('room', 'interior', 420, { room: { material: 'timber', chimney: 300 } }),
    ],
    surfaces: [
      {
        id: 'path',
        region: 'shore',
        points: [
          [0, 200],
          [500, 200],
          [700, 180],
          [1000, 190],
          [1080, 236],
          [1300, 240],
          [1360, 190],
          [1600, 190],
        ],
      },
      {
        id: 'floor',
        region: 'room',
        points: [
          [20, 200],
          [400, 200],
        ],
      },
    ],
    volumes: [
      {
        id: 'pool',
        region: 'shore',
        kind: 'water',
        bounds: { left: 1016, top: 200, right: 1348, bottom: 270 },
      },
    ],
    entities: [
      at('start', 'path', 40, 'spawn'),
      at('cottage', 'path', 260, 'house', { label: 'Go in' }),
      at('fence', 'path', 380, 'fence'),
      at('oak', 'path', 620, 'tree'),
      at('warren', 'path', 760, 'rock'),
      at('meadow', 'path', 740, 'habitat', { radius: 120 }),
      at('bank', 'path', 1030, 'habitat', { radius: 60 }),
      at('green', 'path', 420, 'habitat', { radius: 100 }),
      at('post', 'path', 980, 'mooring'),
      at('way-out', 'floor', 60, 'door', { label: 'Go out' }),
      at('fire', 'floor', 300, 'hearth'),
      at('cot', 'floor', 180, 'bed'),
      at('pane', 'floor', 120, 'window'),
    ],
    links: [{ id: 'door', from: 'cottage', to: 'way-out', bidirectional: true }],
    species: {
      'silver-fox': { body: 'fox', size: 1.2, palette: { coat: '#9aa3b5' }, temperament: 'curious' },
    },
    ecology: {
      seasonDays: 4,
      precipitation: { spring: 0, summer: 0, autumn: 0, winter: 0 },
      habitats: [
        { id: 'green', flora: [{ id: 'briar', species: 'bramble', x: 440 }] },
        {
          id: 'meadow',
          flora: [{ id: 'clover', species: 'clover', x: 690, fruit: 'spring' }],
        },
        { id: 'bank' },
        { id: 'fire' },
      ],
      fauna: [
        { id: 'pip', species: 'hare', home: 'meadow', burrow: 'warren' },
        { id: 'ash', species: 'silver-fox', home: 'green' },
        { id: 'finch', species: 'songbird', home: 'green' },
        { id: 'gil', species: 'gull', home: 'bank', perches: ['cottage', 'post'] },
        { id: 'gull-2', species: 'gull', home: 'bank' },
        { id: 'croak', species: 'frog', home: 'bank' },
        { id: 'hoot', species: 'owl', home: 'green', burrow: 'oak' },
        { id: 'tabby', species: 'cat', home: 'fire' },
      ],
    },
  }
  change(world)
  return world
}
