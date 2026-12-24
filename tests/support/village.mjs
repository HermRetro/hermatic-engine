// Two houses on one street, a cellar behind the first and two neighbours with a day each.
const floor = (id, region, width) => ({
  id,
  region,
  points: [
    [0, 200],
    [width, 200],
  ],
})
const region = (id, kind, width) => ({
  id,
  name: id,
  kind,
  bounds: { left: 0, top: -60, right: width, bottom: 270 },
})
const talk = (id) => ({ hermatic: { story: [{ type: 'talk', id }] } })

export const world = {
  version: 1,
  id: 'lane',
  seed: 5,
  spawn: 'arrival',
  regions: [region('street', 'outdoor', 1200), region('cottage', 'interior', 480)],
  surfaces: [floor('cobbles', 'street', 1200), floor('boards', 'cottage', 480)],
  entities: [
    { id: 'arrival', surface: 'cobbles', x: 40, kind: 'spawn' },
    { id: 'front', surface: 'cobbles', x: 300, kind: 'house', label: 'Go in' },
    { id: 'inn', surface: 'cobbles', x: 700, kind: 'tavern' },
    { id: 'lamp', surface: 'cobbles', x: 900, kind: 'lamp' },
    { id: 'ida', surface: 'cobbles', x: 560, kind: 'npc', data: talk('hello') },
    { id: 'joss', surface: 'cobbles', x: 1000, kind: 'npc', data: talk('errand') },
    { id: 'back', surface: 'boards', x: 120, kind: 'door', label: 'Go out' },
  ],
  links: [{ id: 'door', from: 'front', to: 'back', bidirectional: true }],
}

export const story = {
  id: 'lane',
  characters: [
    {
      id: 'ida',
      name: 'Ida',
      actor: 'ida',
      home: 'bed',
      schedule: [
        { when: { hours: [6, 12] }, location: 'stoop', activity: 'sweep' },
        { when: { hours: [12, 21] }, location: 'corner', activity: 'read' },
        { location: 'bed', activity: 'sleep' },
      ],
    },
    {
      id: 'joss',
      actor: 'joss',
      home: 'cot',
      schedule: [
        { when: { hours: [6, 21] }, location: 'yard', activity: 'chop' },
        { location: 'cot', activity: 'sleep' },
      ],
    },
  ],
  locations: [
    { id: 'stoop', spot: { surface: 'cobbles', x: 420 } },
    { id: 'corner', spot: { entity: 'lamp' } },
    { id: 'yard', spot: { surface: 'cobbles', x: 1000 } },
    { id: 'bed', spot: { surface: 'boards', x: 220 } },
    { id: 'cot', spot: { surface: 'boards', x: 340 } },
  ],
  quests: [{ id: 'letter', steps: [{ id: 'carry', label: 'Take the letter to Joss' }] }],
  dialogues: [
    { id: 'hello', label: 'Talk to Ida', nodes: [{ id: 'hi', speaker: 'ida', text: 'Morning.' }] },
    {
      id: 'errand',
      label: 'Talk to Joss',
      nodes: [
        {
          id: 'hi',
          speaker: 'joss',
          text: 'For me?',
          choices: [{ id: 'give', label: 'A letter.', advance: { letter: 'inactive' } }],
        },
      ],
    },
  ],
}

/** A copy of both to change for one test. */
export const village = () => structuredClone({ world, story })
