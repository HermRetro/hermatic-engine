import { artKeys, artPalettes, type Role } from './profiles.ts'
import { validateArt } from './validate.ts'
import { Grid, randomFor } from './grid.ts'
import { tree, meadow } from './botany.ts'
import { cliff, block } from './terrain.ts'
import { cabin, lantern } from './structures.ts'
import type { ArtRecipe, LayeredArt } from './types.ts'
import type { PixelSprite } from '../authoring/build.ts'

export * from './profiles.ts'
export * from './types.ts'
export { validateArt } from './validate.ts'
export { artExamples } from './examples.ts'

/** Compile on edit or asset load. No renderer, platform or storage is involved. */
export function compileArt(recipe: unknown): LayeredArt {
  const [issue] = validateArt(recipe)
  if (issue) throw new Error(issue.path + ' [' + issue.code + '] ' + issue.message)
  const {
    width,
    height,
    layers,
    style = 'dusk',
    seed = 1,
    frames = 1,
    ticks = 12,
    palette,
  } = recipe as ArtRecipe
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

type Context = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D
function index(art: LayeredArt, tick: number) {
  return Math.floor(Math.max(0, tick) / art.ticks) % art.layers[0].frames.length
}

/** Draw an editable preview, grouping each run of same-colored pixels. */
export function drawArt(ctx: Context, art: LayeredArt, x: number, y: number, tick = 0) {
  const frame = index(art, tick)
  const left = Math.round(x),
    top = Math.round(y)
  const previous = ctx.fillStyle
  for (const layer of art.layers) {
    if (!layer.visible) continue
    const rows = layer.frames[frame]
    for (let j = 0; j < art.height; j++) {
      const row = rows[j]
      for (let start = 0; start < art.width;) {
        const key = row[start]
        let end = start + 1
        while (end < art.width && row[end] === key) end++
        if (key !== '.') {
          ctx.fillStyle = art.colors[key]
          ctx.fillRect(left + start, top + j, end - start, 1)
        }
        start = end
      }
    }
  }
  ctx.fillStyle = previous
}

/** Convert layers to one cached surface per frame. Re-bake after editing. */
export function bakeArt(
  art: LayeredArt,
  makeCanvas: (width: number, height: number) => HTMLCanvasElement | OffscreenCanvas,
) {
  const ticks = art.ticks
  const frames = art.layers[0].frames.map((_, i) => {
    const image = makeCanvas(art.width, art.height)
    const ctx = image.getContext('2d')
    if (!ctx) throw new Error('Atelier requires a 2D canvas.')
    drawArt(ctx, art, 0, 0, i * ticks)
    return image
  })
  return (ctx: Context, x: number, y: number, tick = 0) => {
    ctx.drawImage(
      frames[Math.floor(Math.max(0, tick) / ticks) % frames.length],
      Math.round(x),
      Math.round(y),
    )
  }
}
