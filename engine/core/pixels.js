function canvas(w, h) {
  if (typeof document === 'undefined') return new OffscreenCanvas(w, h)
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c
}
function sprite(rows, map) {
  const c = canvas(rows[0].length, rows.length),
    x = c.getContext('2d')
  rows.forEach((row, y) => {
    for (let i = 0; i < row.length; i++) {
      const ch = row[i]
      if (ch !== '.' && map[ch]) {
        x.fillStyle = map[ch]
        x.fillRect(i, y, 1, 1)
      }
    }
  })
  return c
}
function outlined(c, color) {
  const x = c.getContext('2d'),
    d = x.getImageData(0, 0, c.width, c.height),
    w = c.width,
    h = c.height
  const on = (i, j) => i >= 0 && j >= 0 && i < w && j < h && d.data[(j * w + i) * 4 + 3] > 0
  const add = []
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++)
      if (!on(i, j) && (on(i - 1, j) || on(i + 1, j) || on(i, j - 1) || on(i, j + 1))) add.push([i, j])
  x.fillStyle = color
  for (const [i, j] of add) x.fillRect(i, j, 1, 1)
  return c
}

function pixels(ctx) {
  return (color, x, y, w = 1, h = 1) => {
    ctx.fillStyle = color
    ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h))
  }
}
export { canvas, sprite, outlined, pixels }
