import { artKeys, artPalettes, type Role } from './profiles.ts'
import { Grid, randomFor } from './grid.ts'
import { tree, meadow } from './botany.ts'
import { cliff, block } from './terrain.ts'
import { cabin, lantern } from './structures.ts'
import type { ArtRecipe, LayeredArt } from './types.ts'
import type { PixelSprite } from '../authoring/build.ts'

/** Paint a recipe that validateArt has passed. A game that only plays ships this without the checks. */
export function paintArt(recipe: ArtRecipe): LayeredArt {
  const { width, height, layers, style = 'dusk', seed = 1, frames = 1, ticks = 12, palette } = recipe
  const roles = { ...artPalettes[style], ...palette }
  const colors: Record<string, string> = {}
  for (const key of Object.keys(artKeys) as Role[]) colors[artKeys[key]] = roles[key]

  return {
    width,
    height,
    ticks,
    colors,
    layers: layers.map(({ id, pieces, visible = true }) => ({
      id,
      visible,
      frames: Array.from({ length: frames }, (_, frame) => {
        const grid = new Grid(width, height)
        const phase = (2 * Math.PI * frame) / frames
        for (const piece of pieces) {
          if (piece.frame !== undefined && piece.frame !== frame) continue
          const brush = { grid, rnd: randomFor(seed, id, piece), phase }
          switch (piece.kind) {
            case 'tree':
              tree(brush, piece)
              break
            case 'meadow':
              meadow(brush, piece)
              break
            case 'cliff':
              cliff(brush, piece)
              break
            case 'block':
              block(brush, piece)
              break
            case 'cabin':
              cabin(brush, piece)
              break
            case 'lantern':
              lantern(brush, piece)
              break
            case 'stamp':
              grid.stamp(piece)
              break
          }
        }
        return grid.rows()
      }),
    })),
  }
}

export function flattenArt(art: LayeredArt): PixelSprite {
  const { width, height, layers, ticks, colors } = art
  const frames = layers[0].frames.map((_, frame) => {
    const result: string[] = []
    const row = new Array<string>(width)
    for (let y = 0; y < height; y++) {
      row.fill('.')
      for (const layer of layers) {
        if (!layer.visible) continue
        const source = layer.frames[frame][y]
        for (let x = 0; x < width; x++) if (source[x] !== '.') row[x] = source[x]
      }
      result.push(row.join(''))
    }
    return result
  })
  return { colors: { ...colors }, ticks, frames }
}
