import { paintArt } from './compile.ts'
import { validateArt } from './validate.ts'
import type { ArtRecipe, LayeredArt } from './types.ts'

export * from './profiles.ts'
export * from './types.ts'
export { flattenArt } from './compile.ts'
export { validateArt } from './validate.ts'
export { artExamples } from './examples.ts'

/** Compile on edit or asset load. No renderer, platform or storage is involved. */
export function compileArt(recipe: unknown): LayeredArt {
  const [issue] = validateArt(recipe)
  if (issue) throw new Error(issue.path + ' [' + issue.code + '] ' + issue.message)
  return paintArt(recipe as ArtRecipe)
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
