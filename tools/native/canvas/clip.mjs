// Most clips are a single rectangle. A clip or a shape made from several is kept as bands from
// top to bottom. All rows of a band share the same spans, as [left, right, left, right, …], so a
// translucent pixel is painted once and a tall shape takes one call to the host for each box in it.

function sameSpans(a, b) {
  return a.length === b.length && a.every((x, i) => x === b[i])
}

// Walks along one row through the edges of all rectangles in it and cuts the inside to `limits`.
function row(rects, limits, evenodd) {
  const edges = []
  for (const { left, right, turn } of rects) edges.push([left, turn], [right, -turn])
  edges.sort((a, b) => a[0] - b[0])
  const spans = []
  let winding = 0
  let start = 0
  for (let i = 0; i < edges.length;) {
    const x = edges[i][0]
    const outside = evenodd ? !(winding & 1) : !winding
    for (; i < edges.length && edges[i][0] === x; i++) winding += edges[i][1]
    if (outside === (evenodd ? !(winding & 1) : !winding)) continue
    if (outside) {
      start = x
      continue
    }
    for (let j = 0; j < limits.length; j += 2) {
      const left = Math.max(start, limits[j])
      const right = Math.min(x, limits[j + 1])
      if (left < right) spans.push(left, right)
    }
  }
  return spans
}

/** The part of a clip inside a path of rectangles, each with its corners and the way it turns. */
export function intersect(clip, path, rule) {
  if (!path.length) return { left: 0, top: 0, right: 0, bottom: 0 }
  if (path.length === 1 && !clip.bands) {
    const rect = path[0]
    return {
      left: Math.max(clip.left, rect.left),
      top: Math.max(clip.top, rect.top),
      right: Math.min(clip.right, rect.right),
      bottom: Math.min(clip.bottom, rect.bottom),
    }
  }

  const { left, top, right, bottom } = clip
  const old = clip.bands ?? [{ top, bottom, spans: [left, right] }]
  const rects = path
    .filter((rect) => rect.left < rect.right && rect.top < rect.bottom)
    .sort((a, b) => a.top - b.top)
  const edges = new Set([top, bottom])
  for (const { top, bottom } of [...rects, ...old]) edges.add(top).add(bottom)
  const rows = [...edges].filter((y) => y >= top && y <= bottom).sort((a, b) => a - b)
  const bands = []
  let current = []
  let next = 0
  let within = 0
  for (let i = 0; i + 1 < rows.length; i++) {
    const y = rows[i]
    while (rects[next]?.top <= y) current.push(rects[next++])
    current = current.filter((rect) => rect.bottom > y)
    while (old[within]?.bottom <= y) within++
    if (!current.length || !(old[within]?.top <= y)) continue
    const spans = row(current, old[within].spans, rule === 'evenodd')
    if (!spans.length) continue
    const above = bands.at(-1)
    if (above?.bottom === y && sameSpans(above.spans, spans)) above.bottom = rows[i + 1]
    else bands.push({ top: y, bottom: rows[i + 1], spans })
  }
  return { left, top, right, bottom, bands }
}

/** Calls paint for every box in which a rectangle and a clip overlap. */
export function eachBox(clip, left, top, right, bottom, paint) {
  left = Math.max(clip.left, left)
  top = Math.max(clip.top, top)
  right = Math.min(clip.right, right)
  bottom = Math.min(clip.bottom, bottom)
  if (!(left < right && top < bottom)) return
  const { bands } = clip
  if (!bands) return paint(left, top, right, bottom)
  // Find the first band that reaches below the top.
  let low = 0
  for (let high = bands.length; low < high;) {
    const middle = (low + high) >> 1
    if (bands[middle].bottom > top) high = middle
    else low = middle + 1
  }
  for (; low < bands.length && bands[low].top < bottom; low++) {
    const { spans } = bands[low]
    const from = Math.max(top, bands[low].top)
    const to = Math.min(bottom, bands[low].bottom)
    for (let i = 0; i < spans.length; i += 2) {
      const start = Math.max(left, spans[i])
      const end = Math.min(right, spans[i + 1])
      if (start < end) paint(start, from, end, to)
    }
  }
}
