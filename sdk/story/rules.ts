import { unmet as failing } from '../simulation/conditions.ts'
import type { Catalog, Rule } from './compile.ts'
import type { State } from './save.ts'
import type { StoryBlock, StoryContext } from './types.ts'

const blocks = { flags: 'flag', without: 'excluded', restored: 'restoration' } as const

function minimum(
  required: Map<string, number> | undefined,
  values: Map<string, number>,
  code: 'item' | 'relationship',
): StoryBlock | null {
  if (required)
    for (const [id, amount] of required) {
      const actual = values.get(id) ?? 0
      if (actual < amount) return { code, id, required: amount, actual }
    }
  return null
}

function stage(required: Map<string, string> | undefined, state: State): StoryBlock | null {
  if (required)
    for (const [id, expected] of required) {
      const actual = state.quests.get(id) ?? 'inactive'
      if (actual !== expected) return { code: 'quest', id, required: expected, actual }
    }
  return null
}

export function unmet(when: Rule['when'], state: State, context: StoryContext): StoryBlock | null {
  if (!when) return null
  const { hour, weather, night, season, snow } = context
  const { flags, restored } = state
  const failed = failing(when.needs, { flags, restored, hour, weather, night, season, snow })
  if (failed)
    return failed.id === undefined
      ? { code: failed.key as 'hours' | 'weather' | 'night' | 'season' | 'snow' }
      : { code: blocks[failed.key as keyof typeof blocks], id: failed.id }
  return (
    minimum(when.items, state.items, 'item') ??
    minimum(when.relationships, state.relationships, 'relationship') ??
    stage(when.quests, state)
  )
}

// Preflight the full transaction, including credits to stacks that are also debited.
export function blocked(rule: Rule, state: State, context: StoryContext): StoryBlock | null {
  const reason =
    unmet(rule.when, state, context) ??
    minimum(rule.consume, state.items, 'item') ??
    stage(rule.advance, state)
  if (reason) return reason
  if (rule.give)
    for (const [id, amount] of rule.give) {
      const remaining = (state.items.get(id) ?? 0) - (rule.consume?.get(id) ?? 0)
      if (!Number.isSafeInteger(remaining + amount)) return { code: 'overflow', id }
    }
  if (rule.relationships)
    for (const [id, delta] of rule.relationships) {
      if (!Number.isSafeInteger((state.relationships.get(id) ?? 0) + delta))
        return { code: 'overflow', id }
    }
  return null
}

function add(values: Map<string, number>, id: string, delta: number) {
  const next = (values.get(id) ?? 0) + delta
  if (next === 0) values.delete(id)
  else values.set(id, next)
}

export function apply(rule: Rule, state: State, book: Catalog) {
  if (rule.consume) for (const [id, n] of rule.consume) add(state.items, id, -n)
  if (rule.give) for (const [id, n] of rule.give) add(state.items, id, n)
  if (rule.relationships) for (const [id, n] of rule.relationships) add(state.relationships, id, n)
  if (rule.set) for (const id of rule.set) state.flags.add(id)
  if (rule.clear) for (const id of rule.clear) state.flags.delete(id)
  if (rule.advance)
    for (const [id, step] of rule.advance) {
      state.quests.set(id, book.quests.get(id)!.get(step)!.next!)
    }
}
