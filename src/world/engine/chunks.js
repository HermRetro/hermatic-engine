// Cells hold references to authored bounds. Runtime data belongs to the consumer
// (terrain paintings, colliders, actors), never to the cell a player first sees it in.
export const width = 256,
  height = 192

export function cells(left, top, right, bottom) {
  const result = []
  for (let row = Math.floor(top / height); row <= Math.floor(bottom / height); row++)
    for (let col = Math.floor(left / width); col <= Math.floor(right / width); col++)
      result.push({ key: col + ',' + row, x: col * width, y: row * height })
  return result
}

export function spatialIndex(items) {
  const buckets = new Map()
  for (const [order, item] of items.entries()) {
    const { left, right, top, bottom } = item
    if (![left, right, top, bottom].every(Number.isFinite) || left > right || top > bottom)
      throw Error('Invalid world bounds for ' + item.id)
    for (const { key } of cells(left, top, right, bottom)) {
      if (!buckets.has(key)) buckets.set(key, [])
      buckets.get(key).push(order)
    }
  }
  // A physics step usually revisits exactly the same cells as the last one.
  let previous,
    local = []
  return (left, top, right, bottom) => {
    const active = cells(left, top, right, bottom)
    const signature = active[0].key + '/' + active.at(-1).key
    if (signature !== previous) {
      const orders = new Set()
      for (const cell of active) for (const i of buckets.get(cell.key) ?? []) orders.add(i)
      local = [...orders].sort((a, b) => a - b).map((i) => items[i])
      previous = signature
    }
    return local.filter((p) => p.left <= right && p.right >= left && p.top <= bottom && p.bottom >= top)
  }
}

export function chunkWindow(build) {
  const cache = new Map()
  return (left, top, right, bottom) => {
    // Preheat in both axes, with one more cell of hysteresis on a reversal.
    for (const [key, c] of cache) {
      if (
        c.x + 3 * width < left ||
        c.x > right + 2 * width ||
        c.y + 3 * height < top ||
        c.y > bottom + 2 * height
      )
        cache.delete(key)
    }
    const visible = []
    for (const cell of cells(left - width, top - height, right + width, bottom + height)) {
      if (!cache.has(cell.key)) cache.set(cell.key, { ...cell, value: build(cell.x, cell.y) })
      if (cell.x < right && cell.x + width > left && cell.y < bottom && cell.y + height > top)
        visible.push(cache.get(cell.key))
    }
    return visible
  }
}
