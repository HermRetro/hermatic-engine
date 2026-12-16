/** Shared readers for definitions and saves. Return detached data throughout. */
export class StoryDataError extends Error {
  readonly path: string
  constructor(path: string, message: string) {
    super(path + ': ' + message)
    this.name = 'StoryDataError'
    this.path = path
  }
}

export function check(condition: unknown, path: string, message: string): asserts condition {
  if (!condition) throw new StoryDataError(path, message)
}

type Fields = Record<string, unknown>
export function fields(value: unknown, path: string, allowed?: string[]): Fields {
  check(value && typeof value === 'object' && !Array.isArray(value), path, 'Expected an object')
  const proto = Object.getPrototypeOf(value)
  check(proto === Object.prototype || proto === null, path, 'Expected a plain object')
  const result: Fields = Object.create(null)
  for (const key of Object.keys(value)) {
    check(!allowed || allowed.includes(key), path + '.' + key, 'Unknown field')
    const descriptor = Object.getOwnPropertyDescriptor(value, key)!
    check(
      'value' in descriptor && descriptor.value !== undefined,
      path + '.' + key,
      'Expected JSON data',
    )
    result[key] = descriptor.value
  }
  return result
}

export function text(value: unknown, path: string): string {
  check(typeof value === 'string' && value.trim(), path, 'Expected a non-blank string')
  return value
}

export function reference(value: unknown, path: string, known: { has(id: string): boolean }) {
  const id = text(value, path)
  check(known.has(id), path, 'Unknown ID ' + id)
  return id
}

export function each(value: unknown, path: string, read: (item: unknown, at: string) => void) {
  check(Array.isArray(value), path, 'Expected an array')
  for (let i = 0; i < value.length; i++) {
    const at = path + '[' + i + ']'
    const descriptor = Object.getOwnPropertyDescriptor(value, i)
    check(descriptor && 'value' in descriptor, at, 'Expected a dense JSON array')
    read(descriptor.value, at)
  }
}

export function list<T>(value: unknown, path: string, read: (item: unknown, at: string) => T): T[] {
  const items: T[] = []
  each(value, path, (item, at) => items.push(read(item, at)))
  return items
}

export function ids(value: unknown, path: string, known?: { has(id: string): boolean }) {
  const result = new Set<string>()
  each(value, path, (raw, at) => {
    const id = known ? reference(raw, at, known) : text(raw, at)
    check(!result.has(id), at, 'Duplicate ID ' + id)
    result.add(id)
  })
  return result
}

export function integer(value: unknown, path: string, signed = false): number {
  check(
    typeof value === 'number' && Number.isSafeInteger(value) && (signed || value > 0),
    path,
    signed ? 'Expected a safe integer' : 'Expected a positive safe integer',
  )
  return value
}

export function amounts(
  value: unknown,
  path: string,
  known: { has(id: string): boolean },
  signed = false,
) {
  const result = new Map<string, number>()
  for (const [id, amount] of Object.entries(fields(value, path))) {
    const at = path + '.' + id
    reference(id, at, known)
    result.set(id, integer(amount, at, signed))
  }
  return result
}

export type QuestIndex = Map<string, Map<string, { label?: string; next?: string }>>

export function stages(value: unknown, path: string, quests: QuestIndex, exclude?: string) {
  const result = new Map<string, string>()
  for (const [id, stage] of Object.entries(fields(value, path))) {
    const at = path + '.' + id
    reference(id, at, quests)
    check(stage !== exclude, at, 'Unexpected quest stage ' + exclude)
    result.set(id, reference(stage, at, quests.get(id)!))
  }
  return result
}
