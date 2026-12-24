/** Two regions with a beacon beside the spawn, a post it can hang from and a spare in the far region. */
export function scene(hermatic, extra = {}) {
  const region = (id) => ({
    id,
    name: id,
    kind: 'outdoor',
    bounds: { left: 0, top: 0, right: 2000, bottom: 270 },
  })
  const surface = (id, region) => ({
    id,
    region,
    points: [
      [0, 200],
      [2000, 200],
    ],
  })
  return {
    version: 1,
    id: 'harbour',
    seed: 5,
    spawn: 'start',
    regions: [region('quay'), region('hill')],
    surfaces: [surface('path', 'quay'), surface('ridge', 'hill')],
    entities: [
      { id: 'start', surface: 'path', x: 300, kind: 'spawn' },
      {
        id: 'beacon',
        surface: 'path',
        x: 300,
        kind: 'beacon',
        ...(hermatic && { data: { hermatic } }),
      },
      { id: 'post', surface: 'path', x: 360, kind: 'lamp' },
      { id: 'cairn', surface: 'ridge', x: 300, kind: 'rock' },
    ],
    links: [{ id: 'climb', from: 'post', to: 'cairn', bidirectional: true }],
    ...extra,
  }
}
