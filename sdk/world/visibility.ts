import { meets, type Condition, type ConditionContext } from '../simulation/conditions.ts'
import { dark } from '../simulation/environment.ts'
import { holdersOf, statesOf } from './traits.ts'
import type { Entity } from './types.ts'

// More situations than this are not worth going through one by one.
const limit = 4096

const lists = ['flags', 'without', 'items', 'restored', 'weather', 'season'] as const

// The analysis reads authored data before anything has checked it.
function sound(when: Condition) {
  const named = (names: unknown) => names === undefined || Array.isArray(names)
  return lists.every((key) => named(when[key])) && named(when.hours)
}

const listed = (states: Condition[], ...keys: (typeof lists)[number][]) => [
  ...new Set(states.flatMap((when) => keys.flatMap((key) => when[key] ?? []))),
]

function subsets(names: string[]) {
  const all: Set<string>[] = [new Set()]
  for (const name of names) for (const set of [...all]) all.push(new Set(set).add(name))
  return all
}

/** One situation per answer some conditions can tell apart, or null when there are too many. */
function situations(states: Condition[]): ConditionContext[] | null {
  const [items, flags, repairs, weather, season] = [
    listed(states, 'items'),
    listed(states, 'flags', 'without'),
    listed(states, 'restored'),
    listed(states, 'weather'),
    listed(states, 'season'),
  ]
  // Only the hours at which some answer changes matter.
  const hours = new Set(
    states.flatMap(({ hours, night }) => [...(hours ?? []), ...(night === undefined ? [] : [6, 18])]),
  )
  const clock = hours.size ? [...hours].map((hour) => hour % 24) : [12]
  const weathers = [...weather, undefined]
  const seasons = [...season, undefined]
  const grounds = states.some(({ snow }) => snow !== undefined) ? [false, true] : [false]
  const names = items.length + flags.length + repairs.length
  if (2 ** names * clock.length * weathers.length * seasons.length * grounds.length > limit) return null
  const found: ConditionContext[] = []
  for (const carried of subsets(items))
    for (const raised of subsets(flags))
      for (const restored of subsets(repairs))
        for (const hour of clock)
          for (const weather of weathers)
            for (const season of seasons)
              for (const snow of grounds)
                found.push({
                  // Carrying an item raises the flag of the same name.
                  flags: new Set([...raised, ...carried]),
                  items: carried,
                  restored,
                  hour,
                  night: dark(hour),
                  weather,
                  season,
                  snow,
                })
  return found
}

/** When entities show, worked out from their hidden states and those of whatever holds them up. */
export class Visibility {
  private entities: ReadonlyMap<string, Entity>
  private hiding = new Map<Entity, Entity[]>()

  constructor(entities: ReadonlyMap<string, Entity>) {
    this.entities = entities
  }

  /** The entity and its holders, as far as a state can hide them. */
  private veils(entity: Entity) {
    let veils = this.hiding.get(entity)
    if (!veils) {
      veils = [entity, ...holdersOf(this.entities, entity)].filter((e) => {
        const states = statesOf(e)
        return states?.some(({ set }) => set.hidden) && states.every(({ when }) => sound(when))
      })
      this.hiding.set(entity, veils)
    }
    return veils
  }

  /** Whether any state can hide it. */
  changes(entity: Entity) {
    return this.veils(entity).length > 0
  }

  private moments(entities: Entity[]) {
    const veils = [...new Set(entities.flatMap((entity) => this.veils(entity)))]
    const states = veils.flatMap((e) => statesOf(e)!.map(({ when }) => when))
    const shows = (context: ConditionContext) =>
      veils.every((e) => !statesOf(e)!.find(({ when }) => meets(when, context))?.set.hidden)
    return situations(states)?.filter(shows)
  }

  /** Whether two entities can ever show at once. */
  together(a: Entity, b: Entity) {
    if (!this.changes(a) && !this.changes(b)) return true
    return this.moments([a, b])?.length !== 0
  }

  /** The smallest sets of flags and items that let it show, or null when nothing can. */
  needs(entity: Entity): string[][] | null {
    if (!this.changes(entity)) return [[]]
    const moments = this.moments([entity])
    if (!moments) return [[]]
    const sets = moments
      .map(({ flags }) => [...(flags as Set<string>)])
      .sort((a, b) => a.length - b.length)
    const least: string[][] = []
    for (const set of sets)
      if (!least.some((known) => known.every((id) => set.includes(id)))) least.push(set)
    return least.length ? least : null
  }
}
