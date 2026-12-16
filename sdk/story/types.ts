export type Amounts = Readonly<Record<string, number>>
type Stages = Readonly<Record<string, string>>

/** A simulation environment can be passed directly. */
export interface StoryContext {
  hour?: number
  weather?: string
}

/** All requirements must hold at the time the command is applied. */
export interface StoryConditions {
  flags?: readonly string[]
  unless?: readonly string[]
  items?: Amounts
  relationships?: Amounts
  quests?: Stages
  restored?: readonly string[]
  /** Start inclusive, end exclusive. A descending range crosses midnight. */
  hours?: readonly [number, number]
  weather?: string
}

export interface StoryRule {
  when?: StoryConditions
  consume?: Amounts
  give?: Amounts
  set?: readonly string[]
  clear?: readonly string[]
  /** Signed changes to character scores. */
  relationships?: Amounts
  /** Expected current stage per quest. Each advances exactly once. */
  advance?: Stages
}

export interface StoryAction extends StoryRule {
  id: string
  label: string
}

export interface Recipe extends StoryAction {
  consume: Amounts
  give: Amounts
}

export interface DialogueChoice extends StoryAction {
  /** Omit to finish the conversation. */
  next?: string
}

export interface DialogueNode {
  id: string
  speaker?: string
  text: string
  choices?: readonly DialogueChoice[]
}

export interface Dialogue {
  id: string
  label: string
  when?: StoryConditions
  /** The first node is the only entry point. */
  nodes: readonly DialogueNode[]
}

export interface Quest {
  id: string
  steps: readonly { id: string; label: string }[]
}

export interface ScheduleEntry {
  when?: StoryConditions
  location: string
  activity?: string
}

export interface StoryDefinition {
  id: string
  /** Change when existing saves would have different meanings. Defaults to 1. */
  revision?: number
  items?: readonly string[]
  flags?: readonly string[]
  /** A name is shown beside the character's lines. */
  characters?: readonly { id: string; name?: string; schedule?: readonly ScheduleEntry[] }[]
  locations?: readonly { id: string; restore?: StoryRule & { label: string } }[]
  quests?: readonly Quest[]
  dialogues?: readonly Dialogue[]
  recipes?: readonly Recipe[]
  actions?: readonly StoryAction[]
}

export interface Conversation {
  id: string
  node: string
}

export type StoryCommand =
  | { type: 'talk' | 'craft' | 'restore' | 'action'; id: string }
  | ({ type: 'choose'; choice: string } & Conversation)
  | { type: 'leave' }

export type StoryBlock =
  | { code: 'unknown' | 'busy' | 'stale' | 'hours' | 'weather' }
  | { code: 'flag' | 'excluded' | 'restoration' | 'restored' | 'overflow'; id: string }
  | { code: 'item' | 'relationship'; id: string; required: number; actual: number }
  | { code: 'quest'; id: string; required: string; actual: string }

export type StoryResult = { ok: true } | { ok: false; reason: StoryBlock }

export interface StoryOptions {
  /** Upgrade an older snapshot of this story before current-schema validation. */
  migrateSave?: (data: unknown) => unknown
}

export interface StorySave {
  version: 1
  story: string
  revision: number
  flags: string[]
  restored: string[]
  items: Record<string, number>
  relationships: Record<string, number>
  quests: Record<string, string>
  conversation: Conversation | null
}

export interface StoryOption {
  command: StoryCommand
  label: string
  blocked: StoryBlock | null
}

export interface StoryLine extends Conversation {
  speaker?: string
  /** The speaker's display name, when the character has one. */
  name?: string
  text: string
  choices: StoryOption[]
}

export interface Appointment {
  location: string
  activity?: string
}

export interface StoryInspection {
  state: StorySave
  line: StoryLine | null
  /** Includes blocked choices and a way to leave during dialogue. */
  options: StoryOption[]
  characters: { id: string; appointment: Appointment | null }[]
  quests: { id: string; stage: string; label?: string }[]
}

export interface Story {
  hasFlag(id: string): boolean
  isRestored(id: string): boolean
  count(item: string): number
  relationship(character: string): number
  quest(id: string): string
  schedule(character: string, context?: StoryContext): Appointment | null
  line(context?: StoryContext): StoryLine | null
  /** The prompt for a talk, action, craft or restore command, or null for an unknown ID. */
  label(command: StoryCommand): string | null
  inspect(context?: StoryContext): StoryInspection
  check(command: StoryCommand, context?: StoryContext): StoryResult
  act(command: StoryCommand, context?: StoryContext): StoryResult
  save(): StorySave
  load(data: unknown): void
}
