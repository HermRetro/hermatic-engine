import type { Entity } from '../world/types.ts'
import { during } from './environment.ts'

/** Every key given must hold. An empty condition always holds. */
export interface Condition {
  flags?: string[]
  without?: string[]
  /** Items the player carries at least one of. */
  items?: string[]
  /** Story locations and degraded habitats the player has repaired. */
  restored?: string[]
  /** Start inclusive, end exclusive. A descending range crosses midnight. */
  hours?: [number, number]
  /** Any one of these. */
  weather?: string[]
  night?: boolean
  /** Any one of these. Needs an ecology. */
  season?: string[]
  /** Whether snow lies on the ground. Without an ecology it follows the weather. */
  snow?: boolean
}

type Ids = Iterable<string>
type Known = { has(id: string): boolean }

/** A compiled condition can hold sets, and an entity's own gate can ask for low water. */
interface Needs extends Omit<Condition, 'flags' | 'without' | 'items' | 'restored'> {
  flags?: Ids
  without?: Ids
  items?: Ids
  restored?: Ids
  lowTide?: boolean
}

/** The cover at which snow shows on the ground. */
export const snowLine = 0.04

/** What a condition is held against. Anything left out counts as unmet. */
export interface ConditionContext {
  flags?: Known
  items?: Known
  restored?: Known
  hour?: number
  weather?: string
  night?: boolean
  season?: string
  snow?: boolean
  tide?: number
}

export interface Unmet {
  key: keyof Needs
  /** The flag, item or repair at fault. */
  id?: string
}

const includes = (names: string[], name: string | undefined) =>
  name !== undefined && names.includes(name)

function lacking(ids: Ids | undefined, known: Known | undefined) {
  for (const id of ids ?? []) if (!known?.has(id)) return id
}

/** The first part of a condition that fails, or null when all of it holds. */
export function unmet(needs: Needs, context: ConditionContext): Unmet | null {
  if (needs.hours) {
    const { hour } = context
    if (typeof hour !== 'number' || !(hour >= 0 && hour < 24) || !during(needs.hours, hour))
      return { key: 'hours' }
  }
  if (needs.weather && !includes(needs.weather, context.weather)) return { key: 'weather' }
  const flag = lacking(needs.flags, context.flags)
  if (flag !== undefined) return { key: 'flags', id: flag }
  for (const id of needs.without ?? []) if (context.flags?.has(id)) return { key: 'without', id }
  const repair = lacking(needs.restored, context.restored)
  if (repair !== undefined) return { key: 'restored', id: repair }
  const item = lacking(needs.items, context.items)
  if (item !== undefined) return { key: 'items', id: item }
  if (needs.night !== undefined && needs.night !== context.night) return { key: 'night' }
  if (needs.season && !includes(needs.season, context.season)) return { key: 'season' }
  if (needs.snow !== undefined && needs.snow !== context.snow) return { key: 'snow' }
  if (needs.lowTide && !(context.tide! <= 0.25)) return { key: 'lowTide' }
  return null
}

/** The one rule behind entity gates, dialogue lines, story conditions and entity states. */
export function meets(condition: Needs, context: ConditionContext) {
  return !unmet(condition, context)
}

/** An entity's own `when`, with what to tell the player until it holds. */
export const gates: Record<NonNullable<Entity['when']>, { needs: Needs; reason: string }> = {
  day: { needs: { night: false }, reason: 'Come back during the day' },
  night: { needs: { night: true }, reason: 'Come back at night' },
  rain: { needs: { weather: ['rain'] }, reason: 'Wait for rain' },
  'low-tide': { needs: { lowTide: true }, reason: 'Wait for low tide' },
}
