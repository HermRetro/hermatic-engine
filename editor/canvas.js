import { ghost } from './ghost.js'
import { paintArt } from './preview.js'
import { regions } from '../games/world-404/regions/index.js'
import { span } from '../engine/core/geometry.js'
import { canShape } from './model.js'
import { mechanisms } from '../games/world-404/regions/hollow-layout.js'
import {
  boards,
  plate,
  lift,
  lamp,
  pool,
  relic,
  gate,
  rock,
  crates,
} from '../games/world-404/regions/lantern-hollow.js'

const surface = document.querySelector('#surface')
const mini = document.querySelector('#mini')
const amber = '#ffce88',
  mint = '#79eecf',
  lilac = '#c3baff'
const bounds = [
  boards,
  plate,
  lift,
  lamp,
  pool,
  relic,
  gate,
  rock,
  ...crates.map((a) => ({
    ...a,
    top: a.y - a.height,
    bottom: a.y,
    left: a.x - a.half,
    right: a.x + a.half,
  })),
]

export function targets(doc, map) {
  const nodes = map.ledges
    .filter((p) => !p.shaft)
    .map((p) => ({ id: p.key, type: 'point', x: p.x, y: p.y, p, editable: canShape(p, map) }))
  for (const [x, y] of map.bank)
    nodes.push({ id: 'bank-' + x, type: 'bank', x, y, editable: ![132, 672, 830, 1220].includes(x) })
  for (const vine of map.vines)
    nodes.push({ id: 'vine-' + vine.id, type: 'vine', x: vine.x, y: vine.y, vine, editable: true })
  for (const p of doc.props)
    nodes.push({
      id: p.id,
      type: 'prop',
      x: p.x,
      y: map.surfaces.get(p.path).surface(p.x),
      p,
      editable: true,
    })
  for (const [key, x] of Object.entries(map.machines))
    nodes.push({ id: 'machine-' + key, type: 'machine', x, y: mechanisms[key].y, key, editable: true })
  return nodes
}
export function position(canvas, e) {
  const rect = canvas.getBoundingClientRect()
  return { x: e.clientX - rect.left, y: e.clientY - rect.top }
}
export const view = { cx: 202, cy: 211, zoom: 1.5, grid: false, lines: true }
export function world(e) {
  const p = position(surface, e)
  return { x: Math.round(view.x + p.x / view.sx), y: Math.round(view.y + p.y / view.sy) }
}
export function hit(nodes, p, tool) {
  let best = null,
    distance = (['trail', 'link'].includes(tool) ? 22 : 16) / view.zoom
  for (const node of nodes) {
    if (['trail', 'link', 'coin', 'camp'].includes(tool) && node.type !== 'point') continue
    if (tool === 'terrain' && !['bank', 'point'].includes(node.type)) continue
    let y = node.y
    if (node.type === 'machine' && node.key === 'boards') y = Math.max(390, Math.min(473, p.y))
    if (node.type === 'vine') y = Math.max(node.vine.top + 12, Math.min(node.vine.bottom - 12, p.y))
    if (node.type === 'prop') {
      const base = node.y - (node.p.kind === 'bird' && node.x < 400 ? 44 : 0)
      y = Math.max(base - node.p.size, Math.min(base, p.y))
    }
    const d = Math.hypot(node.x - p.x, p.y - y)
    if (d <= distance) {
      distance = d
      best = node
    }
  }
  return best
}
function context(canvas) {
  const dpr = Math.min(2, window.devicePixelRatio || 1)
  const w = canvas.clientWidth,
    h = canvas.clientHeight
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr)
    canvas.height = Math.round(h * dpr)
  }
  const ctx = canvas.getContext('2d')
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, w, h)
  return ctx
}
export function overviewPoint(e, map) {
  const p = position(mini, e)
  return {
    x: map.left + ((map.right - map.left) * p.x) / mini.clientWidth,
    y: -1200 + (2400 * p.y) / mini.clientHeight,
  }
}
function overview(map) {
  const ctx = context(mini),
    w = mini.clientWidth,
    h = mini.clientHeight
  const X = (x) => ((x - map.left) * w) / (map.right - map.left),
    Y = (y) => ((y + 1200) * h) / 2400
  for (const r of regions) {
    ctx.fillStyle = r.accent + '0d'
    ctx.fillRect(X(r.start * span), 0, (r.profile.length * span * w) / (map.right - map.left) - 1, h)
  }
  for (const route of map.paths.values()) {
    ctx.lineWidth = 2
    for (let i = 0; i < route.length - 1; i++) {
      const p = route[i],
        q = route[i + 1]
      ctx.strokeStyle = p.trail ? lilac : regions[p.region].accent
      ctx.beginPath()
      ctx.moveTo(X(p.x), Y(p.y))
      ctx.lineTo(X(q.x), Y(q.y))
      ctx.stroke()
    }
  }
  ctx.fillStyle = '#726987'
  for (const { x, top, bottom } of map.shafts) ctx.fillRect(X(x), Y(top.y), 1, Y(bottom.y) - Y(top.y))
  ctx.fillStyle = mint
  for (const f of map.surfaces.values())
    if (f.id.includes(':') || f.id === 'rope-bridge')
      ctx.fillRect(X(f.left), Y(f.top), X(f.right) - X(f.left), 2)
  ctx.fillStyle = amber
  for (const p of map.camps) ctx.fillRect(X(p.x) - 1, Y(p.y) - 4, 3, 4)
  const frame = [
    X(view.x),
    Y(view.y),
    X(view.x + view.width) - X(view.x),
    Y(view.y + view.height) - Y(view.y),
  ]
  ctx.fillStyle = '#fff2cc24'
  ctx.fillRect(...frame)
  ctx.lineWidth = 1.5
  ctx.strokeStyle = '#ffdf9e'
  ctx.strokeRect(...frame)
}
export function draw(state) {
  const { nodes, map, selected, tool, drag, first, pointer, start } = state
  const ctx = context(surface)
  const w = surface.clientWidth,
    h = surface.clientHeight
  if (!w || !h) return
  view.width = Math.round(w / view.zoom)
  view.height = Math.round(h / view.zoom)
  view.x = Math.round(view.cx - view.width / 2)
  view.y = Math.round(view.cy - view.height / 2)
  view.sx = w / view.width
  view.sy = h / view.height
  const X = (x) => (x - view.x) * view.sx,
    Y = (y) => (y - view.y) * view.sy
  paintArt(view)
  if (view.grid) {
    const step = view.zoom >= 1 ? 16 : 32
    ctx.fillStyle = '#ecebff24'
    for (let x = Math.ceil(view.x / step) * step; x <= view.x + view.width; x += step)
      for (let y = Math.ceil(view.y / step) * step; y <= view.y + view.height; y += step)
        ctx.fillRect(X(x), Y(y), 1.5, 1.5)
  }
  const shape = tool === 'terrain'
  if (view.lines || shape) {
    ctx.lineWidth = shape ? 2 : 1.4
    for (const f of map.surfaces.values()) {
      const a = Math.max(f.left, view.x - 1),
        b = Math.min(f.right, view.x + view.width + 1)
      if (a > b) continue
      ctx.strokeStyle =
        (f.id === 'main' ? amber : f.id.startsWith('hollow:') ? mint : lilac) + (shape ? 'ff' : 'bb')
      ctx.beginPath()
      for (let x = a; x <= b; x += 2) ctx.lineTo(X(x), Y(f.surface(x)))
      ctx.stroke()
    }
    if (shape) {
      ctx.strokeStyle = '#f5aeaf'
      ctx.setLineDash([4, 4])
      for (const r of bounds) {
        const key = { breakable: 'boards', plate: 'plate', relic: 'pearl', crate: r.id }[r.kind]
        const left = key ? map.machines[key] - (r.right - r.left) / 2 : r.left
        ctx.strokeRect(X(left), Y(r.top), (r.right - r.left) * view.sx, (r.bottom - r.top) * view.sy)
      }
      ctx.setLineDash([])
    }
    for (const n of nodes) {
      if (n.type === 'vine') {
        ctx.strokeStyle = '#8acdab'
        ctx.setLineDash([4, 4])
        ctx.beginPath()
        ctx.moveTo(X(n.x), Y(n.vine.top))
        ctx.lineTo(X(n.x), Y(n.vine.bottom))
        ctx.stroke()
        ctx.setLineDash([])
      }
      if (
        n.p?.door != null &&
        !n.p.trail &&
        (tool === 'link' || selected === n.id || selected === map.ledges[n.p.door].key)
      ) {
        const dest = map.ledges[n.p.door]
        ctx.strokeStyle = mint
        ctx.setLineDash([4, 6])
        ctx.beginPath()
        ctx.moveTo(X(n.x), Y(n.y))
        ctx.lineTo(X(dest.x), Y(dest.y))
        ctx.stroke()
        ctx.setLineDash([])
      }
    }
  }
  ghost(ctx, state, view)
  const target = pointer && hit(nodes, pointer, tool)
  for (const n of nodes) {
    const on = selected === n.id || first === n.id,
      hot = n === target
    if (!view.lines && !shape && !on && !hot && !['trail', 'link', 'camp', 'coin'].includes(tool))
      continue
    const u = X(n.x),
      v = Y(n.y)
    if (u < -15 || u > w + 15 || v < -15 || v > h + 15) continue
    const r = on ? 6 : hot ? 5 : 3.5
    ctx.fillStyle = on ? amber : n.type === 'prop' ? mint : '#13182e'
    ctx.strokeStyle = on
      ? '#fff9e4'
      : n.type === 'bank' || n.type === 'vine'
        ? mint
        : n.editable
          ? '#f8eac8'
          : '#969ab5'
    ctx.lineWidth = 1.7
    ctx.beginPath()
    if (n.editable) ctx.arc(u, v, r, 0, Math.PI * 2)
    else ctx.rect(u - r, v - r, r * 2, r * 2)
    ctx.fill()
    ctx.stroke()
    if (on || hot) {
      ctx.beginPath()
      ctx.arc(u, v, r + 5, 0, Math.PI * 2)
      ctx.strokeStyle = amber
      ctx.stroke()
    }
  }
  if (pointer && (first || drag?.node)) {
    const n = first ? nodes.find((n) => n.id === first) : drag.node
    if (n) {
      const p = drag?.dest ?? pointer
      ctx.strokeStyle = amber
      ctx.lineWidth = 2
      ctx.setLineDash([5, 4])
      ctx.beginPath()
      ctx.moveTo(X(n.x), Y(n.y))
      ctx.lineTo(X(p.x), Y(p.y))
      ctx.stroke()
      ctx.setLineDash([])
      ctx.fillStyle = amber
      ctx.fillRect(X(p.x) - 4, Y(p.y) - 4, 8, 8)
    }
  }
  if (start) {
    const u = X(start.x),
      v = Y(start.y)
    ctx.fillStyle = '#fff7df'
    ctx.fillRect(u, v - 43, 2, 43)
    ctx.fillStyle = '#ff8c83'
    ctx.fillRect(u + 2, v - 43, 20, 13)
  }
  overview(map)
  document.querySelector('#scale').textContent = Math.round(view.zoom * 100) + '%'
  document.querySelector('#position').textContent =
    'X ' + (pointer?.x ?? Math.round(view.cx)) + '   Y ' + (pointer?.y ?? Math.round(view.cy))
  document.querySelector('#where').textContent = regions[map.regionAt(view.cx)].name
}
