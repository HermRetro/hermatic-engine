import { naturePanel } from './nature.js'
import { Session, local } from './session.js'
import { closest, addLink, addTrail, animals, lockedCoin, sizes, uid } from './model.js'
import { buildUI, highlight, pointChange } from './inspector.js'
import { draw, hit, targets, view, world, overviewPoint } from './canvas.js'
import { refresh, play } from './preview.js'

const $ = (s) => document.querySelector(s)
const canvas = $('#surface'),
  mini = $('#mini')
const state = Object.assign(new Session(), {
  selected: 'main:0',
  tool: 'select',
  above: true,
  start: null,
})
const paint = () => draw(state)
const ui = buildUI(state, { tool, go, edit, select, testAt })
const readZone = naturePanel(state, paint, edit)
function error(message = '') {
  $('#error').hidden = !message
  $('#error').textContent = message
}
function select(id) {
  state.selected = id
  ui.inspect()
  highlight(state)
  paint()
}
function status() {
  $('#undo').disabled = !state.previous.length
  $('#redo').disabled = !state.future.length
  $('#save').disabled = local && !state.dirty
  $('#status').textContent = state.dirty ? 'Draft' : 'Saved'
  if (!local) {
    $('#save').title = 'Download design.json'
    $('#save').lastChild.textContent = 'Save copy'
    $('#export').hidden = true
  }
}
function sync(id = state.selected) {
  state.drag = null
  state.nodes = targets(state.doc, state.map)
  state.first = null
  if (state.start) {
    const f = state.map.surfaces.get(state.start.path)
    state.start = f ? { ...state.start, y: f.surface(state.start.x), trail: f.trail } : null
  }
  readZone()
  ui.navigation()
  select(id)
  refresh(state.doc, paint)
  status()
  try {
    state.persist()
  } catch {
    error('Draft storage unavailable. Export a copy.')
  }
}
function edit(fn, id = state.selected) {
  error()
  try {
    state.change(fn)
    sync(id)
    return true
  } catch (e) {
    error(e.message)
    ui.inspect()
    return false
  }
}
function history(undo) {
  error()
  state.history(undo)
  sync()
}
function closePanels() {
  for (const el of document.querySelectorAll('aside')) el.classList.remove('open')
}
function tool(name) {
  state.first = null
  state.tool = name
  error()
  canvas.style.cursor = name === 'pan' ? 'grab' : name === 'select' ? 'default' : 'crosshair'
  if (name !== 'trail') closePanels()
  if (name === 'trail' && matchMedia('(max-width:960px)').matches) $('#right').classList.add('open')
  select(state.selected)
}
function go(x, y, id) {
  view.cx = x
  view.cy = y
  state.pointer = null
  closePanels()
  select(id)
}
function testAt(node) {
  state.start = closest(state.map, node.x, node.y)
  select(node.id)
  play(state.doc, state.start, view.settings)
}
function zoom(value, p = null) {
  const next = Math.max(0.5, Math.min(4, value))
  if (p) {
    view.cx = p.x + ((view.cx - p.x) * view.zoom) / next
    view.cy = p.y + ((view.cy - p.y) * view.zoom) / next
  }
  view.zoom = next
  paint()
}
function activate(n, p) {
  const { map, tool: name } = state
  if (name === 'start') {
    state.start = closest(map, p.x, p.y)
    tool('select')
    return
  }
  if (name === 'trail' || name === 'link') {
    if (!n || (name === 'trail' && n.p.trail))
      return error(name === 'trail' ? 'Select a main trail point' : 'Select a path point')
    const first = map.byKey.get(state.first)
    if (!first) {
      state.first = n.id
      select(n.id)
      return
    }
    if (n.id === state.first) return tool('select')
    let id = n.id
    const ok = edit((d) => {
      if (name === 'link') addLink(d, first, n.p)
      else id = addTrail(d, first, n.p, state.above)
    })
    if (ok) {
      const q = state.map.byKey.get(id)
      tool('select')
      go(q.x, q.y - 30, id)
    }
    return
  }
  if (['camp', 'coin'].includes(name)) {
    const close = closest(map, p.x, p.y, name === 'camp')
    if (!n && (close.distance > 64 || !map.paths.has(close.trail))) return error('Select a path point')
    const q = n?.p ?? map.nearest(close.x, close.trail)
    if (name === 'coin' && lockedCoin(q)) return error('Reserved pickup')
    if (q[name]) return error('Already placed')
    if (edit((d) => pointChange(d, q, { [name]: true }), q.key)) tool('select')
    return
  }
  if (Object.hasOwn(sizes, name)) {
    const { path, x, distance } = closest(map, p.x, p.y, animals.includes(name))
    if (distance > 150)
      return error(animals.includes(name) ? 'Select the main trail' : 'Select a nearby path')
    const id = 'prop-' + uid()
    if (edit((d) => d.props.push({ id, kind: name, x, path, size: sizes[name] }), id)) tool('select')
    return
  }
  select(n?.id)
}
function destination(node, p) {
  if (node.type === 'prop') return closest(state.map, p.x, p.y, animals.includes(node.p.kind))
  if (node.type === 'machine' || node.type === 'vine') return { x: p.x, y: node.y }
  return { x: node.x, y: p.y }
}
function move(n, dest) {
  const { x, y, path } = dest
  edit((doc) => {
    if (n.type === 'prop' && dest.distance > 150) throw Error('Outside the path')
    if (n.type === 'point') pointChange(doc, n.p, { y })
    if (n.type === 'prop')
      Object.assign(
        doc.props.find((q) => q.id === n.id),
        { x, path },
      )
    if (n.type === 'bank') doc.cavern[n.x] = y
    if (n.type === 'machine') doc.machines[n.key] = x
    if (n.type === 'vine') doc.vines[n.vine.id] = x
  }, n.id)
}
let space = false
canvas.onpointerdown = (e) => {
  if (state.drag || e.button > 1) return
  closePanels()
  error()
  canvas.focus()
  const p = world(e),
    n = hit(state.nodes, p, state.tool)
  const pan = space || e.button === 1 || state.tool === 'pan'
  const direct = !pan && ['select', 'terrain'].includes(state.tool)
  state.drag = {
    id: e.pointerId,
    origin: p,
    cx: view.cx,
    cy: view.cy,
    x: e.clientX,
    y: e.clientY,
    pan: pan || (direct && !n),
    node: direct && n?.editable ? n : null,
    hit: n,
    force: pan,
  }
  canvas.setPointerCapture(e.pointerId)
}
canvas.onpointermove = (e) => {
  const d = state.drag
  const p = (state.pointer = world(e))
  if (d && e.pointerId === d.id) {
    const dx = e.clientX - d.x,
      dy = e.clientY - d.y
    d.moved ||= Math.hypot(dx, dy) > 4
    if (d.moved && d.pan) {
      view.cx = Math.max(state.map.left, Math.min(state.map.right, d.cx - dx / view.sx))
      view.cy = Math.max(-1200, Math.min(1200, d.cy - dy / view.sy))
      state.pointer = world(e)
    } else if (d.moved && d.node)
      d.dest = destination(d.node, {
        x: d.node.x + p.x - d.origin.x,
        y: Math.round(d.node.y + p.y - d.origin.y),
      })
  }
  paint()
}
canvas.onpointerup = (e) => {
  const d = state.drag
  if (!d || d.id !== e.pointerId) return
  state.drag = null
  if (d.dest) move(d.node, d.dest)
  else if (!d.force && !(d.pan && d.moved)) activate(d.hit, d.origin)
  paint()
}
canvas.onpointercancel = () => {
  state.drag = state.pointer = null
  paint()
}
canvas.onpointerleave = () => {
  if (!state.drag) {
    state.pointer = null
    paint()
  }
}
canvas.onwheel = (e) => {
  e.preventDefault()
  zoom(Math.round(view.zoom * (e.deltaY > 0 ? 0.85 : 1.18) * 20) / 20, world(e))
}
mini.onpointerdown = (e) => {
  mini.setPointerCapture(e.pointerId)
  mini.onpointermove(e)
}
mini.onpointermove = (e) => {
  if (!mini.hasPointerCapture(e.pointerId)) return
  const { x, y } = overviewPoint(e, state.map)
  go(Math.max(state.map.left, Math.min(state.map.right, x)), Math.max(-1200, Math.min(1200, y)), null)
}
for (const [id, key] of [
  ['grid', 'grid'],
  ['lines', 'lines'],
]) {
  $('#' + id).onclick = (e) => {
    view[key] = !view[key]
    e.currentTarget.ariaPressed = String(view[key])
    paint()
  }
}
for (const b of document.querySelectorAll('[data-toggle]'))
  b.onclick = () => {
    const target = $('#' + b.dataset.toggle),
      open = target.classList.contains('open')
    closePanels()
    if (!open) target.classList.add('open')
  }
$('#minus').onclick = () => zoom(view.zoom - 0.25)
$('#plus').onclick = () => zoom(view.zoom + 0.25)
$('#scale').onclick = () => zoom(1)
$('#undo').onclick = () => history(true)
$('#redo').onclick = () => history(false)
$('#play').onclick = () => play(state.doc, state.start, view.settings)
$('#export').onclick = () => state.export()
$('#save').onclick = async () => {
  if (!local) return state.export()
  $('#save').disabled = true
  try {
    await state.save()
    error()
  } catch (e) {
    error(e.message)
  }
  status()
}
$('#import').onclick = () => $('#file').click()
$('#file').onchange = async (e) => {
  const file = e.target.files[0]
  if (!file) return
  try {
    if (file.size > 262144) throw Error('Map too large')
    const doc = JSON.parse(await file.text())
    state.replace(doc)
    state.start = null
    sync(null)
    tool('select')
  } catch (e) {
    error(e.message)
  }
  e.target.value = ''
}
window.onkeydown = (e) => {
  if ($('#test').open) return
  const k = e.key.toLowerCase(),
    mod = e.metaKey || e.ctrlKey
  if (mod && k === 's') {
    e.preventDefault()
    if (e.target.matches('input,select')) e.target.blur()
    $('#save').click()
    return
  }
  if (e.target.matches('input,select')) return
  if (mod && ['z', 'y'].includes(k)) {
    e.preventDefault()
    history(k === 'z' && !e.shiftKey)
  }
  if (mod || e.altKey) return
  if (k === ' ' && !e.target.closest('button')) {
    e.preventDefault()
    space = true
  }
  if (k === 'escape') {
    state.drag = null
    tool('select')
  }
  if (k === 'delete' || k === 'backspace') {
    const node = state.nodes.find((n) => n.id === state.selected)
    if (node?.type === 'prop') edit((d) => (d.props = d.props.filter((q) => q.id !== node.id)), null)
  }
  if (k === 'g' || k === 'h') $(k === 'g' ? '#grid' : '#lines').click()
  if (k === 'p') $('#play').click()
  if (k === 'v') tool('select')
  if (k === 't') tool('terrain')
  if (e.target === canvas && k.startsWith('arrow')) {
    e.preventDefault()
    const d = (e.shiftKey ? 96 : 24) / view.zoom
    view.cx += (Number(k === 'arrowright') - Number(k === 'arrowleft')) * d
    view.cy += (Number(k === 'arrowdown') - Number(k === 'arrowup')) * d
    paint()
  }
}
window.onkeyup = (e) => {
  if (e.code === 'Space') space = false
}
window.onblur = () => {
  space = false
  state.drag = null
}
try {
  state.restore()
} catch {
  error('Cannot recover local draft')
}
sync()
if (state.conflict) error('Project changed. Export this draft or undo to load the project.')
new ResizeObserver(paint).observe(canvas)
