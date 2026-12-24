/** The names an editor offers. A table of them read from plain JavaScript is a table of strings. */
type Named<Name extends string> = Name | (string & {})

export interface Tone {
  wave?: Named<'sine' | 'triangle' | 'square' | 'sawtooth' | 'noise'>
  hz?: number
  to?: number
  duration?: number
  attack?: number
  delay?: number
  gain?: number
  pan?: number
  cutoff?: number
}

export interface Place {
  x?: number
  y?: number
  range?: number
  volume?: number
  outside?: boolean
}

export interface SoundState {
  x?: number
  y?: number
  intensity?: number
  night?: number | boolean
  wind?: number
  rain?: number
  water?: number | Place
  interior?: number | boolean
  music?: number
  ambience?: number
  effects?: number
  volume?: number
  [field: string]: unknown
}

/** The state is everything the game has passed to update, its own fields included. */
export type Score<State = any> = (tick: number, state: State, eighth: number) => unknown

export type Cue = 'pickup' | 'jump' | 'land' | 'door' | 'locked' | 'talk'

/** The animals with a voice. */
export type Call = 'fox' | 'frog' | 'owl' | 'gull' | 'songbird' | 'hare' | 'deer' | 'cat'

export type Surface =
  'grass' | 'dirt' | 'mud' | 'ice' | 'stone' | 'wood' | 'metal' | 'sand' | 'snow' | 'water'

export interface Soundscape {
  update(seconds: number, changes?: SoundState): void
  note(tone: Tone, options?: Place): boolean
  play(cue: Named<Cue>, options?: Place): boolean
  step(surface?: Named<Surface>, options?: Place): boolean
  /** Sound an animal from its place, on the chord and the beat of the score. Declined while another is heard. */
  call(animal: Named<Call>, options?: Place): boolean
  stop(): void
  dispose(): void
}

export function defaultScore(tick: number, state: Readonly<SoundState>, eighth: number): Tone[]

export function createSoundscape(options?: {
  context?: AudioContext
  bpm?: number
  score?: Score | null
}): Soundscape
