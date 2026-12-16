import type { ArtRecipe } from './types.ts'

/** Hand-placed starter studies. Clone one to keep local edits separate. */
export const artExamples = {
  lodge: {
    width: 160,
    height: 112,
    seed: 84,
    frames: 6,
    ticks: 16,
    layers: [
      {
        id: 'canopy',
        pieces: [
          { kind: 'tree', x: 23, y: 88, height: 86, lean: -0.09, snow: 0.32 },
          { kind: 'tree', x: 45, y: 84, height: 71 },
          { kind: 'tree', x: 147, y: 89, height: 74, lean: -0.08 },
        ],
      },
      {
        id: 'house',
        pieces: [
          { kind: 'cabin', x: 87, y: 89, width: 94, height: 66, roof: 'gambrel', floors: 2, snow: 0.27 },
          { kind: 'lantern', x: 28, y: 89, height: 26, radius: 14 },
        ],
      },
      {
        id: 'bank',
        pieces: [
          { kind: 'cliff', x: 80, y: 111, width: 160, height: 22, moss: 0.65 },
          { kind: 'meadow', x: 30, y: 89, width: 60, height: 9, wind: 1 },
          { kind: 'meadow', x: 135, y: 89, width: 50, height: 12, wind: 1 },
        ],
      },
    ],
  },
  grove: {
    width: 128,
    height: 102,
    seed: 71,
    style: 'ember',
    frames: 8,
    ticks: 12,
    layers: [
      {
        id: 'trunks',
        pieces: [
          { kind: 'tree', x: 98, y: 97, height: 84, species: 'birch', lean: 0.11, wind: 2 },
          { kind: 'tree', x: 51, y: 98, height: 94, species: 'oak', wind: 2 },
        ],
      },
      {
        id: 'verge',
        pieces: [{ kind: 'meadow', x: 64, y: 99, width: 126, height: 10, wind: 2, flower: 'light' }],
      },
    ],
  },
  beacon: {
    width: 32,
    height: 32,
    frames: 4,
    ticks: 10,
    style: 'frost',
    layers: [
      {
        id: 'signal',
        pieces: [
          { kind: 'lantern', x: 15, y: 29, height: 22, radius: 12 },
          { kind: 'block', x: 8, y: 28, width: 15, height: 4, color: 'slate', texture: 'brick' },
          { kind: 'stamp', x: 12, y: 1, rows: ['...f...', '..flf..', '.flnlf.', 'fff.fff'] },
        ],
      },
    ],
  },
} satisfies Record<string, ArtRecipe>
