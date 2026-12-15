import { span } from './geometry.js'

// Bucket a footprint into each strip it touches. Cache only the last query, in painter order.
export function indexBySpan(items, bounds) {
  const strips = new Map()
  for (const [i, item] of items.entries()) {
    const [left, right] = bounds(item)
    for (let k = Math.floor(left / span); k <= Math.floor(right / span); k++) {
      if (!strips.has(k)) strips.set(k, [])
      strips.get(k).push(i)
    }
  }
  let first, last, nearby
  return (left, right) => {
    const a = Math.floor(left / span),
      b = Math.floor(right / span)
    if (first !== a || last !== b) {
      const hits = new Set()
      for (let k = a; k <= b; k++) {
        for (const index of strips.get(k) ?? []) hits.add(index)
      }
      nearby = Array.from(hits)
        .sort((i, j) => i - j)
        .map((i) => items[i])
      first = a
      last = b
    }
    return nearby
  }
}

// Keep a strip of scenery ahead of the camera. A larger eviction margin avoids rebuilding
// a whole path whenever the player turns around at its edge.
export function sceneryWindow(layers) {
  const nearby = indexBySpan(layers, (layer) => [layer.left, layer.right])
  const cache = new Map()
  return (left, right, top = -Infinity, bottom = Infinity) => {
    for (const layer of cache.keys()) {
      if (
        layer.right < left - 2 * span ||
        layer.left > right + 2 * span ||
        layer.bottom < top - 384 ||
        layer.top > bottom + 384
      )
        cache.delete(layer)
    }
    const visible = []
    for (const layer of nearby(left - span, right + span)) {
      if (layer.right < left - span || layer.left > right + span) continue
      if (layer.bottom < top - 128 || layer.top > bottom + 128) continue
      if (!cache.has(layer)) cache.set(layer, layer.build())
      if (layer.right >= left && layer.left <= right && !(layer.bottom < top || layer.top > bottom))
        visible.push(cache.get(layer))
    }
    return visible
  }
}
