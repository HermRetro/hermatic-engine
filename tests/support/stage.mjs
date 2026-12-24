import { createRenderer } from '../../lib/art/index.js'
import { projectOptions } from '../../lib/authoring/index.js'
import { createSimulation } from '../../lib/simulation/index.js'
import { compileWorld } from '../../lib/world/index.js'

export const [width, height] = [480, 270]

/** A game drawn on a canvas of its own, through the canvas of the native player. */
export function stage(world, { hour = 12, story, prepare = () => {}, ...options } = {}) {
  const canvas = document.createElement('canvas')
  Object.assign(canvas, { width, height })
  const { simulation, art } = projectOptions(world, { story })
  const sim = createSimulation(compileWorld(world), simulation)
  sim.setHour(hour)
  prepare(sim)
  const renderer = createRenderer(canvas, { markers: false, ...art, ...options })
  const draw = (view) => {
    renderer.setView(view ?? null)
    renderer.draw(sim)
    return Buffer.from(canvas.getContext('2d').getImageData(0, 0, width, height).data)
  }
  return { sim, renderer, draw }
}
/** A view of the room, from its left end and its top. */
export const inside = (x = -40, y = 0) => ({ region: 'inside', x, y })

/** The pixels of a rectangle on the screen. */
export function cut(image, [left, top, right, bottom]) {
  const rows = []
  for (let y = top; y < bottom; y++)
    rows.push(image.subarray(4 * (y * width + left), 4 * (y * width + right)))
  return Buffer.concat(rows)
}
/** One pixel. */
export const at = (image, x, y) => [...image.subarray(4 * (y * width + x), 4 * (y * width + x) + 3)]
export const bright = ([r, g, b]) => 0.3 * r + 0.59 * g + 0.11 * b
/** How bright a rectangle is. */
export const glow = (image, box) => {
  const pixels = cut(image, box)
  let sum = 0
  for (let i = 0; i < pixels.length; i += 4) sum += bright(pixels.subarray(i, i + 3))
  return sum / (pixels.length / 4)
}
