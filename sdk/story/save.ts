import { amounts, check, fields, ids, reference, stages } from './read.ts'
import type { Catalog } from './compile.ts'
import type { Conversation, StorySave } from './types.ts'

export function initialState() {
  return {
    flags: new Set<string>(),
    restored: new Set<string>(),
    items: new Map<string, number>(),
    relationships: new Map<string, number>(),
    quests: new Map<string, string>(),
    conversation: null as Conversation | null,
  }
}

export type State = ReturnType<typeof initialState>

export function readSave(book: Catalog, value: unknown): State {
  const data = fields(value, '$', [
    'version',
    'story',
    'revision',
    'flags',
    'restored',
    'items',
    'relationships',
    'quests',
    'conversation',
  ])
  check(data.version === 1, '$.version', 'Unsupported story save version')
  check(data.story === book.id, '$.story', 'Different story')
  check(data.revision === book.revision, '$.revision', 'Different story revision')
  let conversation: Conversation | null = null
  if (data.conversation !== null) {
    const cursor = fields(data.conversation, '$.conversation', ['id', 'node'])
    const id = reference(cursor.id, '$.conversation.id', book.dialogues)
    const node = reference(cursor.node, '$.conversation.node', book.dialogues.get(id)!.nodes)
    conversation = { id, node }
  }
  return {
    flags: ids(data.flags, '$.flags', book.flags),
    restored: ids(data.restored, '$.restored', book.restorations),
    items: amounts(data.items, '$.items', book.items),
    relationships: amounts(data.relationships, '$.relationships', book.schedules, true),
    quests: stages(data.quests, '$.quests', book.quests, 'inactive'),
    conversation,
  }
}

export function snapshot(book: Catalog, state: State): StorySave {
  return {
    version: 1,
    story: book.id,
    revision: book.revision,
    flags: [...state.flags],
    restored: [...state.restored],
    items: Object.fromEntries(state.items),
    relationships: Object.fromEntries(state.relationships),
    quests: Object.fromEntries(state.quests),
    conversation: state.conversation && { ...state.conversation },
  }
}
