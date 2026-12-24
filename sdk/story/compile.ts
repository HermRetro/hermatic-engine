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
import type { Appointment, Bark, Job, Spot } from './types.ts'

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

function spot(value: unknown, path: string): Spot {
  const data = fields(value, path, ['entity', 'surface', 'x'])
  if ('entity' in data) {
    check(!('surface' in data || 'x' in data), path, 'Give either an entity or a surface and x')
    return { entity: text(data.entity, path + '.entity') }
  }
  const { x } = data
  check(typeof x === 'number' && Number.isFinite(x), path + '.x', 'Expected a number')
  return { surface: text(data.surface, path + '.surface'), x }
}

function job(value: unknown, path: string): Job {
  const data = fields(value, path, ['kind', 'entities', 'radius', 'set'])
  check('kind' in data !== 'entities' in data, path, 'Give either a kind or a list of entities')
  const { radius } = data
  check(
    radius === undefined || (typeof radius === 'number' && radius >= 0 && radius <= 1024),
    path + '.radius',
    'Expected 0 to 1024 pixels',
  )
  const set = fields(data.set, path + '.set', ['hidden', 'lit', 'variant'])
  check(Object.keys(set).length, path + '.set', 'Provide hidden, lit or variant')
  for (const key of ['hidden', 'lit'])
    check(
      set[key] === undefined || typeof set[key] === 'boolean',
      path + '.set.' + key,
      'Expected true or false',
    )
  if ('variant' in set) text(set.variant, path + '.set.variant')
  const targets =
    'kind' in data
      ? { kind: text(data.kind, path + '.kind') }
      : { entities: [...ids(data.entities, path + '.entities')] }
  check(!targets.entities || targets.entities.length, path + '.entities', 'Name at least one entity')
  return { ...targets, ...(radius !== undefined && { radius }), set: { ...set } }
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
    ['name', 'actor', 'home', 'schedule', 'barks'],
    ({ name, actor, home, schedule, barks }, path) => ({
      name: name === undefined ? undefined : text(name, path + '.name'),
      actor: actor === undefined ? undefined : text(actor, path + '.actor'),
      home,
      schedule,
      barks,
      path,
    }),
  )
  const bound = new Map<string, string>()
  for (const [id, { actor, path }] of characters) {
    if (!actor) continue
    const other = bound.get(actor)
    check(!other, path + '.actor', `${other} is already bound to ${actor}. Give each their own entity`)
    bound.set(actor, id)
  }
  const locations = named(
    'locations' in data ? data.locations : [],
    '$.locations',
    ['restore', 'spot'],
    ({ restore, spot: place }, path) => {
      if (place !== undefined) spot(place, path + '.spot')
      return { restore, path }
    },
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

  function conditions(input: unknown, path: string, seasonal = false) {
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
      'night',
      ...(seasonal ? ['season', 'snow'] : []),
    ])
    for (const key of ['night', 'snow'])
      check(!(key in data) || typeof data[key] === 'boolean', path + '.' + key, 'Expected true or false')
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
        weather: Array.isArray(data.weather)
          ? [...ids(data.weather, path + '.weather')]
          : 'weather' in data
            ? [text(data.weather, path + '.weather')]
            : undefined,
        night: data.night as boolean | undefined,
        season: 'season' in data ? [...ids(data.season, path + '.season')] : undefined,
        snow: data.snow as boolean | undefined,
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
    { appointment: Appointment; when: ReturnType<typeof conditions> }[]
  >()
  const homes = new Map<string, string>()
  const barks = new Map<string, { bark: Omit<Bark, 'when'>; when: ReturnType<typeof conditions> }[]>()
  for (const [id, { schedule, home, path, ...character }] of characters) {
    if (home !== undefined) homes.set(id, reference(home, path + '.home', locations))
    schedules.set(
      id,
      list(schedule === undefined ? [] : schedule, path + '.schedule', (value, at) => {
        const data = fields(value, at, ['location', 'activity', 'affects', 'when'])
        return {
          appointment: {
            location: reference(data.location, at + '.location', locations),
            ...('activity' in data && { activity: text(data.activity, at + '.activity') }),
            ...('affects' in data && { affects: job(data.affects, at + '.affects') }),
          },
          when: conditions(data.when, at + '.when', true),
        }
      }),
    )
    barks.set(
      id,
      list(character.barks === undefined ? [] : character.barks, path + '.barks', (value, at) => {
        const data = fields(value, at, ['text', 'with', 'when'])
        const line = text(data.text, at + '.text')
        check(line.length <= 60, at + '.text', 'Use at most 60 characters')
        const partner = 'with' in data ? reference(data.with, at + '.with', characters) : undefined
        check(partner !== id, at + '.with', 'Name another character')
        return {
          bark: { text: line, ...(partner && { with: partner }) },
          when: conditions(data.when, at + '.when', true),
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
    homes,
    barks,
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
