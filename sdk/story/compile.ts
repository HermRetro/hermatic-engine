import {
  amounts,
  check,
  each,
  fields,
  ids,
  integer,
  list,
  reference,
  stages,
  StoryDataError,
  text,
} from './read.ts'
import type { QuestIndex } from './read.ts'

type Fields = Record<string, unknown>

function named<T>(
  value: unknown,
  path: string,
  keys: string[],
  read: (data: Fields, path: string) => T,
) {
  const index = new Map<string, T>()
  each(value, path, (value, at) => {
    const data = fields(value, at, ['id', ...keys])
    const id = text(data.id, at + '.id')
    check(!index.has(id), at + '.id', 'Duplicate ID ' + id)
    index.set(id, read(data, at))
  })
  return index
}

const ruleKeys = ['when', 'consume', 'give', 'set', 'clear', 'relationships', 'advance']

export function compile(input: unknown) {
  const data = fields(input, '$', [
    'id',
    'revision',
    'flags',
    'items',
    'characters',
    'locations',
    'quests',
    'dialogues',
    'recipes',
    'actions',
  ])
  const id = text(data.id, '$.id')
  const revision = integer(data.revision === undefined ? 1 : data.revision, '$.revision')
  const flags = ids('flags' in data ? data.flags : [], '$.flags')
  const items = ids('items' in data ? data.items : [], '$.items')
  const characters = named(
    'characters' in data ? data.characters : [],
    '$.characters',
    ['name', 'schedule'],
    ({ name, schedule }, path) => ({
      name: name === undefined ? undefined : text(name, path + '.name'),
      schedule,
      path,
    }),
  )
  const locations = named(
    'locations' in data ? data.locations : [],
    '$.locations',
    ['restore'],
    ({ restore }, path) => ({ restore, path }),
  )
  const restorable = new Set<string>()
  for (const [id, location] of locations) if (location.restore !== undefined) restorable.add(id)

  const quests: QuestIndex = named(
    'quests' in data ? data.quests : [],
    '$.quests',
    ['steps'],
    ({ steps }, path) => {
      const labels = named(steps, path + '.steps', ['label'], ({ label }, at) =>
        text(label, at + '.label'),
      )
      check(labels.size, path + '.steps', 'Provide at least one step')
      const sequence = new Map<string, { label?: string; next?: string }>()
      let previous = 'inactive'
      for (const [step, label] of labels) {
        check(step !== 'inactive' && step !== 'complete', path + '.steps', 'Reserved step ID ' + step)
        sequence.set(previous, { label: labels.get(previous), next: step })
        previous = step
      }
      sequence.set(previous, { label: labels.get(previous), next: 'complete' })
      sequence.set('complete', {})
      return sequence
    },
  )

  function conditions(input: unknown, path: string) {
    if (input === undefined) return
    const data = fields(input, path, [
      'flags',
      'unless',
      'items',
      'relationships',
      'quests',
      'restored',
      'hours',
      'weather',
    ])
    let hours: [number, number] | undefined
    if ('hours' in data) {
      const range = list(data.hours, path + '.hours', (hour, at) => {
        check(typeof hour === 'number' && hour >= 0 && hour <= 24, at, 'Expected an hour from 0 to 24')
        return hour
      })
      check(
        range.length === 2 && range[0] < 24 && range[0] !== range[1],
        path + '.hours',
        'Provide a nonempty [start, end) range',
      )
      hours = [range[0], range[1]]
    }
    const required = 'flags' in data ? ids(data.flags, path + '.flags', flags) : undefined
    const unless = 'unless' in data ? ids(data.unless, path + '.unless', flags) : undefined
    if (unless)
      for (const flag of unless) check(!required?.has(flag), path + '.unless', 'Also required: ' + flag)
    return {
      needs: {
        hours,
        flags: required,
        without: unless,
        weather: 'weather' in data ? [text(data.weather, path + '.weather')] : undefined,
        restored: 'restored' in data ? ids(data.restored, path + '.restored', restorable) : undefined,
      },
      items: 'items' in data ? amounts(data.items, path + '.items', items) : undefined,
      relationships:
        'relationships' in data
          ? amounts(data.relationships, path + '.relationships', characters, true)
          : undefined,
      quests: 'quests' in data ? stages(data.quests, path + '.quests', quests) : undefined,
    }
  }

  function rule(data: Fields, path: string) {
    const when = conditions(data.when, path + '.when')
    const set = 'set' in data ? ids(data.set, path + '.set', flags) : undefined
    const clear = 'clear' in data ? ids(data.clear, path + '.clear', flags) : undefined
    if (clear) for (const flag of clear) check(!set?.has(flag), path + '.clear', 'Also set: ' + flag)
    const advance =
      'advance' in data ? stages(data.advance, path + '.advance', quests, 'complete') : undefined
    if (advance)
      for (const [id, stage] of advance) {
        check(
          !when?.quests?.has(id) || when.quests.get(id) === stage,
          path + '.advance.' + id,
          'Conflicting quest requirements',
        )
      }
    return {
      label: text(data.label, path + '.label'),
      when,
      set,
      clear,
      advance,
      consume: 'consume' in data ? amounts(data.consume, path + '.consume', items) : undefined,
      give: 'give' in data ? amounts(data.give, path + '.give', items) : undefined,
      relationships:
        'relationships' in data
          ? amounts(data.relationships, path + '.relationships', characters, true)
          : undefined,
    }
  }

  const schedules = new Map<
    string,
    { location: string; activity?: string; when: ReturnType<typeof conditions> }[]
  >()
  for (const [id, { schedule, path }] of characters) {
    schedules.set(
      id,
      list(schedule === undefined ? [] : schedule, path + '.schedule', (value, at) => {
        const data = fields(value, at, ['location', 'activity', 'when'])
        return {
          location: reference(data.location, at + '.location', locations),
          activity: 'activity' in data ? text(data.activity, at + '.activity') : undefined,
          when: conditions(data.when, at + '.when'),
        }
      }),
    )
  }
  const restorations = new Map<string, ReturnType<typeof rule>>()
  for (const [id, { restore, path }] of locations) {
    if (restore === undefined) continue
    const at = path + '.restore'
    restorations.set(id, rule(fields(restore, at, ['label', ...ruleKeys]), at))
  }
  const actions = named('actions' in data ? data.actions : [], '$.actions', ['label', ...ruleKeys], rule)
  const recipes = named(
    'recipes' in data ? data.recipes : [],
    '$.recipes',
    ['label', ...ruleKeys],
    (data, path) => {
      const recipe = rule(data, path)
      check(recipe.consume?.size, path + '.consume', 'Provide at least one ingredient')
      check(recipe.give?.size, path + '.give', 'Provide at least one output')
      return recipe
    },
  )
  const dialogues = named(
    'dialogues' in data ? data.dialogues : [],
    '$.dialogues',
    ['label', 'when', 'nodes'],
    (data, path) => {
      const links: [string, string][] = []
      const nodes = named(data.nodes, path + '.nodes', ['speaker', 'text', 'choices'], (node, at) => {
        const choices = named(
          'choices' in node ? node.choices : [],
          at + '.choices',
          ['label', 'next', ...ruleKeys],
          (choice, key) => {
            const next = 'next' in choice ? text(choice.next, key + '.next') : undefined
            if (next) links.push([next, key + '.next'])
            return { ...rule(choice, key), next }
          },
        )
        return {
          choices,
          speaker: 'speaker' in node ? reference(node.speaker, at + '.speaker', characters) : undefined,
          text: text(node.text, at + '.text'),
        }
      })
      const first = nodes.keys().next().value
      check(first, path + '.nodes', 'Provide at least one dialogue node')
      for (const [next, at] of links) reference(next, at, nodes)
      return {
        label: text(data.label, path + '.label'),
        when: conditions(data.when, path + '.when'),
        nodes,
        first,
      }
    },
  )
  const names = new Map<string, string>()
  for (const [id, { name }] of characters) if (name) names.set(id, name)
  return {
    id,
    revision,
    flags,
    items,
    names,
    schedules,
    restorations,
    quests,
    dialogues,
    actions,
    recipes,
  }
}

export type Catalog = ReturnType<typeof compile>
export type Rule = Catalog['actions'] extends Map<string, infer T> ? T : never

/** Stop at the first invalid field so an author can fix it and retry. */
export function validateStory(input: unknown) {
  try {
    compile(input)
    return []
  } catch (error) {
    if (!(error instanceof StoryDataError)) throw error
    return [{ severity: 'error' as const, code: 'story-data', path: error.path, message: error.message }]
  }
}
