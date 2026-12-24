export interface Tone {
  wave?: 'sine' | 'triangle' | 'square' | 'sawtooth' | 'noise'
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

export type Score = (tick: number, state: Readonly<SoundState>, eighth: number) => unknown

export type Cue = 'pickup' | 'jump' | 'land' | 'door' | 'locked' | 'talk'

export type Surface =
  'grass' | 'dirt' | 'mud' | 'ice' | 'stone' | 'wood' | 'metal' | 'sand' | 'snow' | 'water'

export interface Soundscape {
  update(seconds: number, changes?: SoundState): void
  note(tone: Tone, options?: Place): boolean
  play(cue: Cue, options?: Place): boolean
  step(surface?: Surface, options?: Place): boolean
  stop(): void
  dispose(): void
}

export const defaultScore: Score

export function createSoundscape(options?: {
  context?: AudioContext
  bpm?: number
  score?: Score | null
}): Soundscape
