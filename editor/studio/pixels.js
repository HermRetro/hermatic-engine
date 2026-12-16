import { Pixels } from '../../lib/art/index.js'
import { find } from './ui.js'

function put(rows, x, y, ink) {
  const row = rows[y]
  rows[y] = row.slice(0, x) + ink + row.slice(x + 1)
}

function fill(rows, x, y, ink) {
  const before = rows[y][x]
  if (ink === before) return
  const stack = [[x, y]]
  while (stack.length) {
    const [a, b] = stack.pop()
    if (rows[b]?.[a] !== before) continue
    put(rows, a, b, ink)
    stack.push([a - 1, b], [a + 1, b], [a, b - 1], [a, b + 1])
  }
}

export function thumbnail(canvas, rows, colors) {
  canvas.width = rows[0].length
  canvas.height = rows.length
  new Pixels(canvas.getContext('2d')).sprite(rows, colors, 0, 0)
}

export function drawingSurface({ state, record, colors, ink, pick, preview }) {
  const canvas = find('pixels')
  const ctx = canvas.getContext('2d')
  const brushes = [...find('brushes').querySelectorAll('button')]
  const grid = find('grid')
  const onion = find('onion')
  let x = 0,
    y = 0
  let stroke
  let brush
  const rows = () => state.value.frames[state.index]

  function choose(tool) {
    brush = tool
    for (const button of brushes) button.setAttribute('aria-pressed', button.dataset.brush === tool)
  }
  for (const button of brushes) button.onclick = () => choose(button.dataset.brush)
  choose('draw')

  function render() {
    const frame = rows()
    const w = frame[0].length,
      h = frame.length
    const cell = Math.max(32, Math.ceil(640 / Math.max(w, h)))
    x = Math.min(w - 1, x)
    y = Math.min(h - 1, y)
    if (canvas.width !== w * cell || canvas.height !== h * cell) {
      canvas.width = w * cell
      canvas.height = h * cell
    }
    onion.disabled = state.value.frames.length === 1
    const palette = colors()
    ctx.setTransform(cell, 0, 0, cell, 0, 0)
    for (let j = 0; j < h; j++) {
      for (let i = 0; i < w; i++) {
        ctx.fillStyle = (i + j) % 2 ? '#344053' : '#293445'
        ctx.fillRect(i, j, 1, 1)
      }
    }
    const pixels = new Pixels(ctx)
    if (onion.checked && !onion.disabled) {
      ctx.globalAlpha = 0.32
      pixels.sprite(state.value.frames.at(state.index - 1), palette, 0, 0)
      ctx.globalAlpha = 1
    }
    pixels.sprite(frame, palette, 0, 0)
    if (grid.checked) {
      ctx.fillStyle = '#10162270'
      for (let i = 1; i < w; i++) ctx.fillRect(i, 0, 1 / cell, h)
      for (let i = 1; i < h; i++) ctx.fillRect(0, i, w, 1 / cell)
    }
    if (canvas.matches(':focus-visible')) {
      ctx.lineWidth = 4 / cell
      ctx.strokeStyle = '#101622'
      ctx.strokeRect(x + 0.07, y + 0.07, 0.86, 0.86)
      ctx.lineWidth = 2 / cell
      ctx.strokeStyle = '#ffffff'
      ctx.strokeRect(x + 0.07, y + 0.07, 0.86, 0.86)
    }
    find('pixel-position').value = x + 1 + ', ' + (y + 1) + ' · ' + frame[y][x]
  }
  canvas.onfocus = canvas.onblur = grid.onchange = onion.onchange = render

  function dab(tool) {
    if (tool === 'sample') {
      const color = rows()[y][x]
      if (color !== '.') pick(color)
      choose(color === '.' ? 'erase' : 'draw')
    } else if (tool === 'fill') fill(rows(), x, y, ink())
    else put(rows(), x, y, tool === 'erase' ? '.' : ink())
    render()
    preview()
  }

  function locate(event) {
    const box = canvas.getBoundingClientRect()
    const column = Math.floor(((event.clientX - box.left) * rows()[0].length) / box.width)
    const row = Math.floor(((event.clientY - box.top) * rows().length) / box.height)
    return rows()[row]?.[column] === undefined ? null : { column, row }
  }
  canvas.oncontextmenu = (event) => event.preventDefault()
  canvas.onpointerdown = (event) => {
    if (stroke || !event.isPrimary || ![0, 2].includes(event.button)) return
    const point = locate(event)
    if (!point) return
    canvas.focus({ preventScroll: true })
    x = point.column
    y = point.row
    const tool = event.button === 2 ? 'erase' : brush
    if (tool === 'draw' || tool === 'erase') {
      canvas.setPointerCapture(event.pointerId)
      stroke = { id: event.pointerId, before: rows().slice(), color: tool === 'draw' ? ink() : '.' }
    }
    dab(tool)
    if (!stroke) record()
  }
  canvas.onpointermove = (event) => {
    if (stroke?.id !== event.pointerId) return
    const point = locate(event)
    if (!point) {
      stroke.outside = true
      return
    }
    const dx = point.column - x,
      dy = point.row - y
    // Re-enter with a single dab instead of drawing across the gap.
    const distance = stroke.outside ? 1 : Math.max(Math.abs(dx), Math.abs(dy))
    stroke.outside = false
    if (!distance) return
    // Pointer events can skip entire cells on a fast stroke.
    for (let i = 1; i <= distance; i++)
      put(rows(), Math.round(x + (dx * i) / distance), Math.round(y + (dy * i) / distance), stroke.color)
    x = point.column
    y = point.row
    render()
    // Keep the brush immediate, but redraw the scene at most once per frame.
    stroke.preview ??= requestAnimationFrame(() => {
      stroke.preview = null
      preview()
    })
  }
  function endStroke(cancelled) {
    if (cancelled) {
      state.value.frames[state.index] = stroke.before
      render()
    }
    if (stroke.preview != null) cancelAnimationFrame(stroke.preview)
    if (cancelled || stroke.preview != null) preview()
    stroke = null
  }
  canvas.onpointerup = (event) => {
    if (stroke?.id !== event.pointerId) return
    canvas.onpointermove(event)
    endStroke(false)
    record()
  }
  canvas.onpointercancel = canvas.onlostpointercapture = (event) => {
    if (stroke?.id !== event.pointerId) return
    endStroke(true)
  }
  canvas.onkeydown = (event) => {
    if (stroke || event.ctrlKey || event.metaKey || event.altKey) return
    const tool = { b: 'draw', f: 'fill', i: 'sample', e: 'erase' }[event.key.toLowerCase()]
    if (tool) choose(tool)
    else if (event.key === 'ArrowLeft') x = Math.max(0, x - 1)
    else if (event.key === 'ArrowRight') x++
    else if (event.key === 'ArrowUp') y = Math.max(0, y - 1)
    else if (event.key === 'ArrowDown') y++
    else if ([' ', 'Enter', 'Delete', 'Backspace'].includes(event.key)) {
      dab(['Delete', 'Backspace'].includes(event.key) ? 'erase' : brush)
      record()
    } else return
    event.preventDefault()
    render()
  }
  return { render, choose, busy: () => !!stroke, focus: () => canvas.focus({ preventScroll: true }) }
}
