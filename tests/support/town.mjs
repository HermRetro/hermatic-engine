/** A street, an inn with a stair to its loft, a cottage and a row of lamps, for people with routines. */
export function town() {
  const region = (id, kind, right) => ({
    id,
    name: id,
    kind,
    bounds: { left: 0, top: 0, right, bottom: 270 },
  })
  const surface = (id, region, left, right, y) => ({
    id,
    region,
    points: [
      [left, y],
      [right, y],
    ],
  })
  const at = (id, surface, x, kind, data) => ({ id, surface, x, kind, ...(data && { data }) })
  return {
    version: 1,
    id: 'town',
    seed: 11,
    spawn: 'start',
    regions: [
      region('street', 'outdoor', 1200),
      region('inn', 'interior', 400),
      region('cottage', 'interior', 300),
    ],
    surfaces: [
      surface('west', 'street', 0, 600, 200),
      surface('east', 'street', 600, 1200, 200),
      surface('taproom', 'inn', 0, 400, 220),
      surface('loft', 'inn', 0, 400, 100),
      surface('room', 'cottage', 0, 300, 200),
    ],
    entities: [
      at('start', 'west', 20, 'spawn'),
      at('mara', 'west', 300, 'npc'),
      at('tom', 'west', 340, 'npc'),
      at('cottage-door', 'west', 200, 'house'),
      at('cottage-exit', 'room', 40, 'door'),
      at('inn-door', 'east', 900, 'tavern'),
      at('inn-exit', 'taproom', 40, 'door'),
      at('stair-foot', 'taproom', 300, 'door'),
      at('stair-head', 'loft', 300, 'door'),
      at('lamp-a', 'west', 420, 'lamp'),
      at('lamp-b', 'west', 560, 'lamp'),
      at('lamp-c', 'east', 700, 'lamp'),
      at('lamp-far', 'loft', 60, 'lamp'),
    ],
    links: [
      { id: 'cottage-way', from: 'cottage-door', to: 'cottage-exit', bidirectional: true },
      { id: 'inn-way', from: 'inn-door', to: 'inn-exit', bidirectional: true },
      { id: 'stair', from: 'stair-foot', to: 'stair-head', bidirectional: true },
    ],
  }
}

/** Mara sleeps in the cottage and works in the loft of the inn. Tom lights the lamps. */
export function townsfolk() {
  return {
    id: 'townsfolk',
    flags: ['fair', 'met'],
    locations: [
      { id: 'home', spot: { surface: 'room', x: 200 } },
      { id: 'loft', spot: { surface: 'loft', x: 100 } },
      { id: 'square', spot: { surface: 'west', x: 500 } },
      { id: 'lamps', spot: { surface: 'east', x: 760 } },
    ],
    characters: [
      {
        id: 'mara',
        name: 'Mara',
        actor: 'mara',
        home: 'home',
        schedule: [
          { when: { flags: ['fair'], hours: [8, 20] }, location: 'square', activity: 'serve' },
          { when: { hours: [8, 16] }, location: 'loft', activity: 'mend' },
        ],
        barks: [
          { text: 'Mind the step.', when: { hours: [8, 20] } },
          { text: 'Evening, Tom.', with: 'tom', when: { hours: [20, 24] } },
        ],
      },
      {
        id: 'tom',
        actor: 'tom',
        home: 'home',
        schedule: [
          {
            when: { hours: [18, 19] },
            location: 'lamps',
            activity: 'tend',
            affects: { kind: 'lamp', set: { lit: true } },
          },
          {
            when: { hours: [6, 7] },
            location: 'lamps',
            activity: 'tend',
            affects: { entities: ['lamp-a', 'lamp-b', 'lamp-c'], set: { lit: false } },
          },
        ],
      },
    ],
    dialogues: [
      { id: 'chat', label: 'Talk', nodes: [{ id: 'hello', speaker: 'mara', text: 'Good day.' }] },
    ],
    actions: [{ id: 'open-fair', label: 'Ring the bell', set: ['fair'] }],
  }
}
