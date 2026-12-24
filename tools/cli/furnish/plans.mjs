// What belongs together in a room, and which rooms want it.

const spare = (kind) => ({ kind, spare: true })

// A group is a row of pieces along the floor. A piece can name what goes with it:
//   over   on the wall above it, the first of these that fits
//   top    standing on it
//   hang   from the ceiling above it, `aside` by so many pixels
//   front  drawn up to it, from this side of the counter
//   rug    on the floor under it
//   spare  left out where room is short
// `likes` pull the group toward a place in the room: the chimney, a corner, the middle, the fire,
// away from the door or close to it.
const groups = {
  fireside: {
    row: [spare('chair'), { kind: 'hearth', rug: true }, spare('stool')],
    likes: { chimney: 4, middle: 1 },
  },
  hearth: { row: [{ kind: 'hearth', rug: true }], likes: { chimney: 4, middle: 1 } },
  dining: {
    row: ['chair', { kind: 'table', hang: 'lantern' }, 'chair'],
    likes: { fire: 1, middle: 1 },
  },
  benches: { row: ['bench', { kind: 'table', hang: 'lantern' }, spare('bench')], likes: { middle: 1 } },
  counter: {
    row: [
      spare('barrel'),
      { kind: 'bar', front: ['stool', 'stool'], over: ['shelf'], hang: 'lantern' },
      spare('barrel'),
    ],
    likes: { far: 2 },
  },
  till: {
    row: [
      { kind: 'bar', over: ['shelf'], hang: 'lantern' },
      { kind: 'crate', top: 'plant' },
    ],
    likes: { far: 2 },
  },
  cooking: {
    row: [
      spare('cupboard'),
      { kind: 'stove', hang: 'hanging-pots', aside: -17 },
      { kind: 'sink', over: ['window', 'shelf'] },
    ],
    likes: { chimney: 2, corner: 1 },
  },
  pantry: { row: [{ kind: 'sacks', over: ['shelf'] }, 'barrel'], likes: { corner: 2 } },
  bedside: {
    row: [
      { kind: 'bed', rug: true, over: ['painting', 'window'] },
      { kind: 'stool', top: 'lantern' },
    ],
    likes: { far: 2, corner: 1 },
  },
  bunkside: {
    row: [{ kind: 'bunk' }, { kind: 'chest', top: 'lantern' }],
    likes: { far: 2, corner: 2 },
  },
  nursery: { row: ['cradle', 'chair'], likes: { far: 1, fire: 1 } },
  dressing: { row: ['wardrobe', { kind: 'chest', over: ['mirror'] }], likes: { corner: 1, far: 1 } },
  writing: {
    row: [{ kind: 'desk', over: ['window', 'painting'], rug: true, hang: 'lantern' }, 'chair'],
    likes: { far: 1 },
  },
  reading: { row: ['bookcase', { kind: 'chair', over: ['painting'] }], likes: { fire: 1, corner: 1 } },
  books: { row: ['bookcase', 'bookcase'], likes: { corner: 1 } },
  dresser: { row: ['cupboard'], likes: { corner: 1 } },
  music: {
    row: [{ kind: 'piano', front: ['stool'], over: ['painting'] }],
    likes: { corner: 1, far: 1 },
  },
  bench: {
    row: [{ kind: 'workbench', over: ['shelf', 'window'], hang: 'lantern' }, 'stool'],
    likes: { middle: 1, far: 1 },
  },
  weaving: { row: ['loom', 'stool'], likes: { far: 1 } },
  stack: { row: [{ kind: 'crate', top: 'crate' }, 'crate', 'barrel'], likes: { corner: 3 } },
  stores: {
    row: [
      { kind: 'sacks', over: ['shelf'] },
      { kind: 'crate', top: 'crate' },
    ],
    likes: { corner: 2 },
  },
  casks: { row: ['barrel', 'barrel'], likes: { corner: 3 } },
  strongbox: { row: [{ kind: 'chest', over: ['painting'] }], likes: { corner: 2 } },
  greenery: { row: ['plant'], likes: { corner: 1, door: 1 } },
  timepiece: { row: ['clock'], likes: { corner: 1, door: 1 } },
  threshold: { row: [{ kind: 'bench', over: ['coat-hooks'] }], likes: { door: 3 } },
  laundry: { row: [{ kind: 'sink', hang: 'washing-line' }], likes: { corner: 1 } },
  altar: {
    row: [
      spare('plant'),
      { kind: 'table', variant: 'bare', top: 'lantern', rug: true, over: ['round-window', 'painting'] },
      spare('plant'),
    ],
    likes: { far: 6 },
  },
  pew: { row: ['bench'], likes: { middle: 2 } },
}

// Groups in the order they matter. Those in `must` go in at any density, the rest until the room is full enough.
const plans = {
  home: {
    must: ['fireside', 'dining'],
    more: ['dresser', 'greenery', 'threshold', 'reading', 'strongbox', 'pantry', 'timepiece'],
    walls: ['window', 'painting'],
    ceiling: ['hanging-herbs'],
  },
  tavern: {
    must: ['counter', 'benches', 'hearth'],
    more: ['benches', 'music', 'casks', 'greenery', 'dining', 'threshold'],
    walls: ['window', 'painting'],
  },
  shop: {
    must: ['till', 'stores'],
    more: ['dresser', 'books', 'casks', 'greenery', 'threshold', 'stack'],
    walls: ['window', 'shelf'],
  },
  workshop: {
    must: ['bench', 'stack'],
    more: ['weaving', 'stores', 'strongbox', 'casks', 'pantry'],
    walls: ['window', 'shelf', 'coat-hooks'],
  },
  kitchen: {
    must: ['cooking', 'dining'],
    more: ['pantry', 'dresser', 'casks', 'laundry', 'greenery'],
    walls: ['window', 'shelf'],
    ceiling: ['hanging-herbs'],
  },
  bedroom: {
    must: ['bedside', 'dressing'],
    more: ['writing', 'greenery', 'reading', 'nursery', 'bedside', 'strongbox'],
    walls: ['window', 'painting', 'mirror'],
  },
  study: {
    must: ['writing', 'books'],
    more: ['reading', 'greenery', 'strongbox', 'timepiece', 'hearth'],
    walls: ['window', 'painting'],
  },
  storeroom: {
    must: ['stack', 'stores'],
    more: ['casks', 'strongbox', 'pantry', 'dresser'],
    walls: ['shelf', 'coat-hooks'],
    ceiling: ['hanging-herbs'],
  },
  chapel: {
    must: ['altar', 'pew', 'pew'],
    more: ['pew', 'pew', 'books', 'greenery'],
    walls: ['tall-window', 'round-window', 'painting'],
  },
  'ship-cabin': {
    must: ['bunkside', 'writing'],
    more: ['casks', 'strongbox', 'dresser', 'stack'],
    walls: ['porthole', 'coat-hooks', 'painting'],
  },
}

export const purposes = Object.keys(plans)

// What the floors above the first are for.
const upstairs = {
  home: 'bedroom',
  tavern: 'bedroom',
  shop: 'bedroom',
  workshop: 'storeroom',
  kitchen: 'storeroom',
  chapel: 'study',
}

export const planOf = (purpose) => plans[purpose]
/** What a storey is for, counted up from the street. A cellar is -1. */
export function purposeOf(purpose, storey) {
  if (storey < 0) return 'storeroom'
  return storey ? (upstairs[purpose] ?? purpose) : purpose
}

const piece = (entry) => (typeof entry === 'string' ? { kind: entry } : entry)

/** The groups of a plan with their pieces spelled out. A home on one floor sleeps where it lives. */
export function groupsOf(purpose, { storeys }) {
  const { must, more } = plans[purpose]
  const spell = (id) => ({ id, ...groups[id], row: groups[id].row.map(piece) })
  const nights = purpose === 'home' && storeys === 1 ? ['bedside'] : []
  return { must: [...must, ...nights].map(spell), more: more.map(spell) }
}
