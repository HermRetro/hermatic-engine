import { statesOf } from './traits.ts'
import type { CompiledWorld, Entity, PlacedEntity, World } from './types.ts'

/** What someone does with a piece of furniture. */
export type Use = 'sit' | 'sleep' | 'work' | 'serve' | 'warm'

/** A place for one person, in pixels from the foot of the piece. */
export interface Anchor {
  use: Use
  x: number
  /** Height of the seat, the mattress or the counter there. 0 is the floor. */
  y: number
}

/** The light a lit piece gives off, `y` pixels above its foot. */
export interface Glow {
  x: number
  y: number
  radius: number
  color?: string
  power?: number
  flicker?: number
}

export interface Furniture {
  width: number
  height: number
  /** What holds it: the floor, a wall behind it, the ceiling above it or the top of another piece. */
  place: 'floor' | 'wall' | 'ceiling' | 'surface'
  anchors: readonly Anchor[]
  light?: Glow
  /** The painter in the art SDK that draws it. */
  art: string
}

const sit = (x: number, y = 8): Anchor => ({ use: 'sit', x, y })
const work = (x = 0): Anchor => ({ use: 'work', x, y: 0 })
const warm = (x: number): Anchor => ({ use: 'warm', x, y: 0 })

function piece(
  art: string,
  place: Furniture['place'],
  width: number,
  height: number,
  anchors: Anchor[] = [],
  light?: Glow,
): Furniture {
  return { width, height, place, anchors, ...(light && { light }), art }
}

/** Every piece the engine draws. The art, the analyzer, the people and the tools all read this table. */
export const furniture = {
  table: piece('table', 'floor', 51, 17),
  chair: piece('chair', 'floor', 15, 24, [sit(0)]),
  bench: piece('bench', 'floor', 50, 7, [sit(-11, 7), sit(11, 7)]),
  stool: piece('stool', 'floor', 13, 9, [sit(0, 9)]),
  bed: piece('bed', 'floor', 46, 21, [{ use: 'sleep', x: 0, y: 11 }]),
  bunk: piece('bunk', 'floor', 48, 58, [
    { use: 'sleep', x: 0, y: 11 },
    { use: 'sleep', x: 0, y: 41 },
  ]),
  bar: piece('bar', 'floor', 84, 21, [
    { use: 'serve', x: -18, y: 21 },
    { use: 'serve', x: 18, y: 21 },
  ]),
  shelf: piece('shelf', 'wall', 38, 18),
  bookcase: piece('bookcase', 'floor', 40, 58, [work()]),
  cupboard: piece('cupboard', 'floor', 38, 54, [work()]),
  chest: piece('chest', 'floor', 25, 18),
  hearth: piece('hearth', 'floor', 61, 66, [work(-13), work(13), warm(-38), warm(38)], {
    x: 0,
    y: 10,
    radius: 62,
    power: 1.1,
    flicker: 1.4,
  }),
  stove: piece('stove', 'floor', 34, 38, [work(-13), work(13), warm(-28), warm(28)], {
    x: 0,
    y: 10,
    radius: 44,
    power: 0.9,
    flicker: 1.2,
  }),
  sink: piece('sink', 'floor', 36, 24, [work()]),
  workbench: piece('workbench', 'floor', 56, 22, [work()]),
  loom: piece('loom', 'floor', 46, 50, [work()]),
  desk: piece('desk', 'floor', 46, 19, [work()]),
  wardrobe: piece('wardrobe', 'floor', 36, 60),
  rug: piece('rug', 'floor', 64, 2),
  clock: piece('clock', 'floor', 17, 56),
  mirror: piece('mirror', 'wall', 17, 28),
  painting: piece('painting', 'wall', 29, 22),
  'hanging-herbs': piece('hanging-herbs', 'ceiling', 30, 20),
  'hanging-pots': piece('hanging-pots', 'ceiling', 38, 20),
  barrel: piece('barrel', 'floor', 17, 21),
  crate: piece('crate', 'floor', 21, 18),
  sacks: piece('sacks', 'floor', 30, 17),
  plant: piece('plant', 'floor', 20, 31),
  piano: piece('piano', 'floor', 50, 38, [work()]),
  cradle: piece('cradle', 'floor', 28, 18),
  'washing-line': piece('washing-line', 'ceiling', 72, 26, [work()]),
  'coat-hooks': piece('coat-hooks', 'wall', 34, 22),
} as const satisfies Record<string, Furniture>

export type FurnitureKind = keyof typeof furniture

/** Things out of doors that people use the same way. Landmarks draw them. */
const outdoors: Record<string, Furniture> = {
  campfire: piece('campfire', 'floor', 23, 20, [work(-13), work(13), warm(-30), warm(30)], {
    x: 0,
    y: 10,
    radius: 70,
    power: 1.26,
    flicker: 2,
  }),
  stall: piece('stall', 'floor', 61, 50, [{ use: 'serve', x: 0, y: 19 }]),
}

/** Other names a world may give a piece it draws for itself, which is then used like this one. */
const aliases: Record<string, FurnitureKind> = {
  seat: 'chair',
  sofa: 'bench',
  cot: 'bed',
  oven: 'stove',
  counter: 'bar',
}

const own = <T>(table: Record<string, T>, kind: string) =>
  Object.hasOwn(table, kind) ? table[kind] : undefined

/**
 * What a kind is to the people around it, or undefined for one nobody uses. A world that draws
 * the kind for itself sets the height of the seat, mattress or counter with `rest`.
 */
export function furnishing(kind: string, art?: World['art']): Furniture | undefined {
  const known = own<Furniture>(furniture, own(aliases, kind) ?? kind) ?? own(outdoors, kind)
  const rest = art && own(art, kind)?.rest
  if (!known || rest === undefined) return known
  return {
    ...known,
    anchors: known.anchors.map((anchor) => (anchor.y ? { ...anchor, y: rest } : anchor)),
  }
}

/** Whether a kind has a place for this use. */
export const offers = ({ kind }: Pick<Entity, 'kind'>, use: Use) =>
  !!furnishing(kind)?.anchors.some((anchor) => anchor.use === use)

/** Something with a fire to cook over and to sit by. */
export const isHearth = (entity: Pick<Entity, 'kind'>) => offers(entity, 'warm')

/** What a seat is drawn up to, the likelier first. */
const company = [
  ['table', 'desk', 'bar', 'workbench', 'piano', 'loom'],
  ['hearth', 'stove', 'campfire'],
  ['cradle'],
]
/** How far from a seat that may be. */
const reach = 48

/** Which way someone sits at a place on a floor: toward the nearest table, else a fire or a cradle. */
export function facing(
  map: CompiledWorld,
  { surface, x }: Pick<PlacedEntity, 'surface' | 'x'>,
): 1 | -1 | undefined {
  const near = [...map.entities.values()]
    .filter((e) => e.surface === surface && e.x !== x && Math.abs(e.x - x) <= reach)
    .sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x))
  for (const arts of company) {
    const found = near.find(({ kind }) => arts.includes(furnishing(kind)?.art ?? ''))
    if (found) return found.x < x ? -1 : 1
  }
}

/** The way a chair is turned: as its state says at every hour, else toward whatever it is drawn up to. */
export function turnOf(map: CompiledWorld, chair: PlacedEntity) {
  const always = statesOf(chair)?.find(({ when }) => !Object.keys(when).length)?.set.variant
  if (always === 'left' || always === 'right') return always === 'left' ? -1 : 1
  return facing(map, chair) ?? 1
}
