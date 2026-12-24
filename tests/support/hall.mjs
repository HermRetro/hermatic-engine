// A street with a house on it, and the two floors inside joined by stairs.
export const hall = (room = {}) => ({
  version: 1,
  id: 'hall',
  seed: 6,
  spawn: 'start',
  regions: [
    {
      id: 'street',
      name: 'Street',
      kind: 'outdoor',
      bounds: { left: 0, top: 0, right: 480, bottom: 270 },
    },
    {
      id: 'hall',
      name: 'Hall',
      kind: 'interior',
      bounds: { left: -40, top: -130, right: 480, bottom: 270 },
      ...(room && { room: { material: 'timber', ...room } }),
    },
  ],
  surfaces: [
    {
      id: 'road',
      region: 'street',
      points: [
        [0, 200],
        [480, 200],
      ],
    },
    {
      id: 'floor',
      region: 'hall',
      points: [
        [0, 200],
        [440, 200],
      ],
    },
    {
      id: 'loft',
      region: 'hall',
      style: 'deck',
      points: [
        [0, 90],
        [440, 90],
      ],
    },
  ],
  entities: [
    { id: 'start', surface: 'road', x: 60, kind: 'spawn' },
    { id: 'house', surface: 'road', x: 240, kind: 'tavern', label: 'Go in' },
    { id: 'door', surface: 'floor', x: 40, kind: 'door', label: 'Go out' },
    { id: 'foot', surface: 'floor', x: 270, kind: 'spawn' },
    { id: 'head', surface: 'loft', x: 350, kind: 'spawn' },
  ],
  links: [
    { id: 'way', from: 'house', to: 'door', bidirectional: true },
    { id: 'flight', from: 'foot', to: 'head', bidirectional: true, via: 'stairs' },
  ],
})
