import { canvas } from '../core/pixels.js'
import { software } from './canvas.js'
import { webgl } from './webgl.js'

export function surface(layer, redraw) {
  const create = () => {
    const node = Object.assign(canvas(1, 1), { className: 'optics', hidden: true })
    if ('setAttribute' in node) {
      node.setAttribute('aria-hidden', 'true')
      layer.after(node)
    }
    return node
  }
  const fallback = create()
  const draw2d = software(fallback)
  const near = create()
  near.className = 'foreground'
  if (layer.parentNode) layer.parentNode.append(near)
  else layer.overlays = [fallback, near]
  const context = near.getContext('2d')
  if (!context || !('save' in context)) throw Error('A 2D foreground surface is required')
  const foreground = context
  let gpu,
    draw,
    active = fallback
  function select(fn) {
    active.hidden = true
    draw = fn ?? draw2d
    active = fn ? gpu : fallback
    active.hidden = false
    layer.dataset.renderer = fn ? 'webgl2' : 'canvas'
  }
  function setup() {
    try {
      select(webgl(gpu))
    } catch {
      select(null)
    }
  }
  function init(map) {
    if (map || !layer.parentNode) return select(null)
    gpu = create()
    gpu.addEventListener('webglcontextlost', (e) => {
      e.preventDefault()
      select(null)
      redraw()
    })
    gpu.addEventListener('webglcontextrestored', () => {
      setup()
      redraw()
    })
    setup()
  }
  function paint(batch, source, clip, map) {
    if (!draw) init(map)
    for (const node of [near, active]) {
      if (node.width !== batch.width || node.height !== batch.height) {
        node.width = batch.width
        node.height = batch.height
      }
    }
    near.hidden = false
    try {
      draw(batch, source, clip)
    } catch (error) {
      if (active === fallback) throw error
      select(null)
      fallback.width = batch.width
      fallback.height = batch.height
      draw2d(batch, source, clip)
    }
    foreground.save()
    if (clip) {
      foreground.beginPath()
      foreground.rect(clip.x, clip.y, clip.w, clip.h)
      foreground.clip()
    }
    foreground.clearRect(0, 0, batch.width, batch.height)
    return foreground
  }
  return paint
}
