import type { Body, Species, World } from './types.ts'

/** What each body is without a species entry of its own. */
interface Nature {
  /** When it is up, start inclusive and end exclusive. A descending range crosses midnight. */
  hours: readonly [number, number]
  temperament: NonNullable<Species['temperament']>
  /** Pixels a second at a walk, and at a run or on the wing. */
  walk: number
  haste: number
  /** How near a runner comes before a shy one leaves. */
  nerve: number
  /** The ground it needs so that nobody stands inside it. */
  room: number
  flies?: boolean
  /** How large it is beside the hero, 1 as drawn. */
  size?: number
}

export const natures: Record<Body, Nature> = {
  fox: { hours: [4, 22], temperament: 'curious', walk: 34, haste: 140, nerve: 72, room: 48 },
  frog: { hours: [16, 10], temperament: 'shy', walk: 26, haste: 110, nerve: 40, room: 24 },
  owl: { hours: [18, 6], temperament: 'settled', walk: 20, haste: 84, nerve: 56, room: 16, flies: true },
  gull: {
    hours: [5, 20],
    temperament: 'settled',
    walk: 24,
    haste: 96,
    nerve: 52,
    room: 20,
    flies: true,
  },
  songbird: {
    hours: [5, 19],
    temperament: 'shy',
    walk: 18,
    haste: 120,
    nerve: 60,
    room: 12,
    flies: true,
  },
  hare: { hours: [6, 18], temperament: 'shy', walk: 30, haste: 170, nerve: 65, room: 36 },
  deer: { hours: [4, 21], temperament: 'shy', walk: 30, haste: 190, nerve: 96, room: 56 },
  cat: {
    hours: [6, 22],
    temperament: 'curious',
    walk: 36,
    haste: 130,
    nerve: 40,
    room: 36,
    size: 0.8,
  },
}

export const bodies = Object.keys(natures) as Body[]

export interface Kin extends Required<Omit<Species, 'palette' | 'hours'>>, Pick<Species, 'palette'> {
  name: string
  hours: readonly [number, number]
}

/** An entry a table has of its own, never one it inherits. */
export const own = <T>(table: Record<string, T> | undefined, name: string) =>
  table && Object.hasOwn(table, name) ? table[name] : undefined

/** Whether a world has an animal by this name, among its own species or the eight built in. */
export const knownSpecies = ({ species }: Pick<World, 'species'>, name: string) =>
  !!own(species, name) || !!own(natures, name)

/** A species with everything it leaves out filled in from its body. An unknown name is a hare. */
export function speciesOf({ species }: Pick<World, 'species'>, name = 'hare'): Kin {
  const entry = own<Species>(species, name)
  const body = entry?.body ?? (own(natures, name) ? (name as Body) : 'hare')
  const { hours, temperament, size = 1 } = natures[body]
  return { name, size, hours, temperament, call: body, ...entry, body }
}
