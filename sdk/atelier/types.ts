import type { artPalettes, ArtPalette, Role } from './profiles.ts'

export interface Tree {
  kind: 'tree'
  height: number
  species?: 'oak' | 'pine' | 'birch'
  lean?: number
  density?: number
  snow?: number
  wind?: number
}

export interface Cabin {
  kind: 'cabin'
  width: number
  height: number
  roof?: 'gable' | 'shed' | 'gambrel'
  floors?: number
  chimney?: boolean
  lit?: boolean
  snow?: number
}

export interface Meadow {
  kind: 'meadow'
  width: number
  height: number
  density?: number
  flower?: Role
  wind?: number
}

export interface Cliff {
  kind: 'cliff'
  width: number
  height: number
  moss?: number
  snow?: number
}

export interface Lantern {
  kind: 'lantern'
  height: number
  radius?: number
  lit?: boolean
}

export interface Block {
  kind: 'block'
  width: number
  height: number
  color: Role | 'clear'
  texture?: 'flat' | 'dither' | 'boards' | 'brick'
  detail?: Role
}

export interface Stamp {
  kind: 'stamp'
  rows: string[]
  flipX?: boolean
  flipY?: boolean
}

export type ArtPiece = {
  x: number
  y: number
  seed?: number
  /** Show on just this zero-based frame. */
  frame?: number
} & (Tree | Cabin | Meadow | Cliff | Lantern | Block | Stamp)

export interface ArtRecipe {
  width: number
  height: number
  style?: keyof typeof artPalettes
  palette?: Partial<ArtPalette>
  frames?: number
  ticks?: number
  seed?: number
  layers: { id: string; pieces: ArtPiece[]; visible?: boolean }[]
}

/** Editable, JSON-compatible, indexed frames. Each row is one string. */
export interface LayeredArt {
  width: number
  height: number
  ticks: number
  colors: Record<string, string>
  layers: { id: string; visible: boolean; frames: string[][] }[]
}
