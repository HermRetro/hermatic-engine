// Most clips are a single rectangle. For a path made from several rectangles,
// merge overlapping spans once at clip time so a translucent pixel is drawn once.
export function intersect(clip, path) {
  if (!path.length) return { left: 0, top: 0, right: 0, bottom: 0 }
  if (path.length === 1 && !clip.rows) {
    const rect = path[0]
    return {
      left: Math.max(clip.left, rect.left),
      top: Math.max(clip.top, rect.top),
      right: Math.min(clip.right, rect.right),
      bottom: Math.min(clip.bottom, rect.bottom),
    }
  }

  const rows = []
  for (const rect of path) {
    const bottom = Math.min(clip.bottom, rect.bottom)
    for (let y = Math.max(clip.top, rect.top); y < bottom; y++) {
      const spans = clip.rows ? clip.rows[y] : [clip]
      if (!spans) continue
      for (const span of spans) {
        const left = Math.max(span.left, rect.left)
        const right = Math.min(span.right, rect.right)
        if (right > left) (rows[y] ??= []).push({ left, right })
      }
    }
  }
  for (const row of rows) {
    if (!row || row.length < 2) continue
    row.sort((a, b) => a.left - b.left)
    let last = 0
    for (let i = 1; i < row.length; i++) {
      if (row[i].left <= row[last].right) row[last].right = Math.max(row[last].right, row[i].right)
      else row[++last] = row[i]
    }
    row.length = last + 1
  }
  return { ...clip, rows }
}

export function eachSpan(rows, left, top, right, bottom, paint) {
  for (let y = top; y < bottom; y++) {
    const row = rows[y]
    if (!row) continue
    for (const span of row) {
      const x = Math.max(left, span.left)
      const end = Math.min(right, span.right)
      if (x < end) paint(x, y, end, y + 1)
    }
  }
}
