import { compileWorld } from '../../lib/world/index.js'

const floor = (id, y, right = 480) => ({
  id,
  region: 'house',
  style: 'deck',
  points: [
    [0, y],
    [right, y],
  ],
})
const at = (id, surface, x, kind = 'marker', more = {}) => ({ id, surface, x, kind, ...more })

/** Two floors 100 px apart, with a flight from x 120 up to x 220 unless `via` goes straight up. */
export function house(via = 'stairs', change = () => {}) {
  const straight = !['stairs', 'steps'].includes(via)
  const world = {
    version: 1,
    id: 'house',
    seed: 3,
    spawn: 'mat',
    regions: [
      {
        id: 'house',
        name: 'House',
        kind: 'interior',
        bounds: { left: 0, top: -80, right: 480, bottom: 260 },
        room: { material: 'timber', roof: 'gable', chimney: 400 },
      },
    ],
    surfaces: [floor('hall', 200), floor('landing', 100)],
    entities: [
      at('mat', 'hall', 120, 'spawn'),
      at('foot', 'hall', 120),
      at('head', 'landing', straight ? 120 : 220),
    ],
    links: [{ id: 'flight', from: 'foot', to: 'head', bidirectional: true, via }],
  }
  change(world)
  return world
}

export const compiled = (via, change) => compileWorld(house(via, change))

/** Step with one input until a test passes, and return the ticks it took. */
export function until(sim, input, test, limit = 1200) {
  for (let tick = 0; tick < limit; tick++) {
    if (test(sim)) return tick
    sim.step(input)
  }
  throw Error('Nothing happened within ' + limit + ' ticks')
}

/** The house with a bench, a bunk, a table with chairs and people who use them. */
export function household(change = () => {}) {
  const world = house('stairs', ({ entities }) => {
    entities.push(
      at('bench', 'hall', 300, 'bench'),
      at('bunk', 'landing', 340, 'bunk'),
      at('table', 'hall', 400, 'table'),
      at('chair', 'hall', 366, 'chair'),
      ...['ann', 'bo', 'cy'].map((id, i) => at(id, 'hall', 20 + i * 24, 'npc')),
    )
  })
  const lives = (id) => ({
    id,
    actor: id,
    home: 'beds',
    schedule: [
      { when: { hours: [8, 20] }, location: 'seats', activity: 'sit' },
      { location: 'beds', activity: 'sleep' },
    ],
  })
  const story = {
    id: 'household',
    characters: ['ann', 'bo', 'cy'].map(lives),
    locations: [
      { id: 'seats', spot: { entity: 'bench' } },
      { id: 'beds', spot: { entity: 'bunk' } },
    ],
    dialogues: [
      { id: 'chat', label: 'Talk', nodes: [{ id: 'hi', speaker: 'ann', text: 'Mind the step.' }] },
    ],
  }
  change(world, story)
  return { world, story, map: compileWorld(world) }
}
