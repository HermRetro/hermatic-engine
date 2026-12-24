import { check, fields } from './read.ts'
import { compile } from './compile.ts'
import { apply, blocked, unmet } from './rules.ts'
import { initialState, readSave, snapshot } from './save.ts'
import type {
  Story,
  StoryBlock,
  StoryCommand,
  StoryContext,
  StoryDefinition,
  StoryLine,
  StoryOption,
  StoryOptions,
  StoryResult,
} from './types.ts'

export type * from './types.ts'
export { validateStory } from './compile.ts'
export { StoryDataError } from './read.ts'

const success: StoryResult = Object.freeze({ ok: true })

function reject(reason: StoryBlock): StoryResult {
  return { ok: false, reason }
}

export function createStory(definition: StoryDefinition, { migrateSave }: StoryOptions = {}): Story {
  const book = compile(definition)
  const commands = new Map([
    ['action', book.actions],
    ['craft', book.recipes],
    ['restore', book.restorations],
  ] as const)
  let state = initialState()

  function quest(id: string) {
    if (!book.quests.has(id)) throw new RangeError('Unknown quest ' + id)
    return state.quests.get(id) ?? 'inactive'
  }

  function schedule(id: string, context: StoryContext = {}) {
    const entries = book.schedules.get(id)
    if (!entries) return null
    for (const { appointment, when } of entries)
      if (!unmet(when, state, context)) return { ...appointment }
    const location = book.homes.get(id)
    return location === undefined ? null : { location }
  }

  const gates = [...book.schedules.values()].flat().map(({ when }) => when)
  const anytime = {
    hours: undefined,
    weather: undefined,
    night: undefined,
    season: undefined,
    snow: undefined,
  }
  const outlook = () =>
    gates
      .map((when) =>
        unmet(when && { ...when, needs: { ...when.needs, ...anytime } }, state, {}) ? 0 : 1,
      )
      .join('')

  const barks = (id: string, context: StoryContext = {}) =>
    (book.barks.get(id) ?? [])
      .filter(({ when }) => !unmet(when, state, context))
      .map(({ bark }) => ({ ...bark }))

  function line(context: StoryContext = {}): StoryLine | null {
    const cursor = state.conversation
    if (!cursor) return null
    const node = book.dialogues.get(cursor.id)!.nodes.get(cursor.node)!
    const result: StoryLine = { ...cursor, text: node.text, choices: [] }
    if (node.speaker) {
      result.speaker = node.speaker
      const name = book.names.get(node.speaker)
      if (name) result.name = name
    }
    for (const [choice, rule] of node.choices) {
      result.choices.push({
        command: { type: 'choose', ...cursor, choice },
        label: rule.label,
        blocked: blocked(rule, state, context),
      })
    }
    return result
  }

  function run(command: StoryCommand, context: StoryContext, commit: boolean): StoryResult {
    if (!command || typeof command !== 'object') return reject({ code: 'unknown' })
    const cursor = state.conversation
    const { type } = command
    if (type === 'leave') {
      if (!cursor) return reject({ code: 'stale' })
      if (commit) state.conversation = null
      return success
    }
    const { id } = command
    if (type === 'choose') {
      if (!cursor || cursor.id !== id || cursor.node !== command.node) return reject({ code: 'stale' })
      const choice = book.dialogues.get(id)!.nodes.get(cursor.node)!.choices.get(command.choice)
      if (!choice) return reject({ code: 'unknown' })
      const reason = blocked(choice, state, context)
      if (reason) return reject(reason)
      if (commit) {
        apply(choice, state, book)
        state.conversation = choice.next ? { id, node: choice.next } : null
      }
      return success
    }
    if (cursor) return reject({ code: 'busy' })
    if (type === 'talk') {
      const dialogue = book.dialogues.get(id)
      if (!dialogue) return reject({ code: 'unknown' })
      const reason = unmet(dialogue.when, state, context)
      if (reason) return reject(reason)
      if (commit) state.conversation = { id, node: dialogue.first }
      return success
    }
    const rule = commands.get(type)?.get(id)
    if (!rule) return reject({ code: 'unknown' })
    if (type === 'restore' && state.restored.has(id)) return reject({ code: 'restored', id })
    const reason = blocked(rule, state, context)
    if (reason) return reject(reason)
    if (commit) {
      apply(rule, state, book)
      if (type === 'restore') state.restored.add(id)
    }
    return success
  }

  function inspect(context: StoryContext = {}) {
    const current = line(context)
    const options: StoryOption[] = current ? current.choices.slice() : []
    function offer(command: StoryCommand, label: string) {
      const result = run(command, context, false)
      options.push({ command, label, blocked: result.ok ? null : result.reason })
    }
    if (current) {
      offer({ type: 'leave' }, 'Leave')
    } else {
      for (const [id, dialogue] of book.dialogues) offer({ type: 'talk', id }, dialogue.label)
      for (const [type, rules] of commands) {
        for (const [id, rule] of rules) offer({ type, id }, rule.label)
      }
    }
    const quests = Array.from(book.quests, ([id, steps]) => {
      const stage = quest(id)
      const label = steps.get(stage)!.label
      return label ? { id, stage, label } : { id, stage }
    })
    const characters = Array.from(book.schedules.keys(), (id) => ({
      id,
      appointment: schedule(id, context),
    }))
    return { state: snapshot(book, state), line: current, options, characters, quests }
  }

  return {
    hasFlag: (id) => state.flags.has(id),
    isRestored: (id) => state.restored.has(id),
    count: (id) => state.items.get(id) ?? 0,
    relationship: (id) => state.relationships.get(id) ?? 0,
    quest,
    schedule,
    outlook,
    barks,
    line,
    label(command) {
      if (command.type === 'talk') return book.dialogues.get(command.id)?.label ?? null
      if (command.type === 'leave' || command.type === 'choose') return null
      return commands.get(command.type)?.get(command.id)?.label ?? null
    },
    inspect,
    check: (command, context = {}) => run(command, context, false),
    act: (command, context = {}) => run(command, context, true),
    save: () => snapshot(book, state),
    load(data) {
      if (migrateSave) {
        // A migration may revise the format, but must never relabel a different story.
        check(fields(data, '$').story === book.id, '$.story', 'Different story')
        data = migrateSave(data)
      }
      state = readSave(book, data)
    },
  }
}
