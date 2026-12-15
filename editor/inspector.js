import { animals, columnOf, lockedCoin, pathOf, removeTrail, styles, uid } from './model.js'
import { regions } from '../games/world-404/regions/index.js'
import { mechanisms } from '../games/world-404/regions/hollow-layout.js'
import { span } from '../engine/core/geometry.js'
import { thumbnail, stamp, icon } from './icons.js'
import { view } from './canvas.js'

const $ = (id) => document.querySelector('#' + id)
export const tools = {
  select: 'Select',
  pan: 'Pan',
  terrain: 'Terrain',
  trail: 'Trail',
  link: 'Passage',
  start: 'Start',
}
export const labels = {
  coin: 'Coin',
  camp: 'Campfire',
  pine: 'Pine',
  flowers: 'Flowers',
  mushroom: 'Mushroom',
  boulder: 'Boulder',
  crystal: 'Crystal',
  lantern: 'Lantern',
  stag: 'Stag',
  bird: 'Kingfisher',
  fox: 'Fox',
  rabbit: 'Rabbit',
  frog: 'Frog',
  owl: 'Owl',
  bat: 'Bat',
  butterfly: 'Butterfly',
  fireflies: 'Fireflies',
}
const el = (tag, text = '') => {
  const node = document.createElement(tag)
  node.textContent = text
  return node
}
const button = (title, fn) => {
  const b = el('button')
  b.append(el('span', title))
  b.onclick = fn
  return b
}
export const pointChange = (doc, p, props) => (doc.points[p.key] = { ...doc.points[p.key], ...props })
export function buildUI(state, commands) {
  const { tool, go, edit, select } = commands
  for (const [id, title] of Object.entries(tools)) {
    const b = button(title, () => tool(id))
    b.dataset.icon = b.dataset.tool = id
    b.title = title
    b.ariaLabel = title
    $('tools').append(b)
  }
  for (const b of document.querySelectorAll('[data-icon]')) icon(b)
  for (const [id, title] of Object.entries(labels)) {
    const b = button(title, () => tool(id))
    b.dataset.tool = id
    b.prepend(stamp(id))
    $('palette').append(b)
  }
  const locations = [...regions, { name: 'Lantern Hollow', accent: '#7cf0cc' }]
  for (const [i, r] of locations.entries()) {
    const b = button(r.name, () => {
      if (i === 6) return go(302, 463, 'bank-312')
      const x = i === 1 ? 202 : (r.start + r.profile.length * 0.5) * span
      const p = state.map.nearest(x)
      go(x, i === 1 ? 211 : p.y - 44, p.key)
    })
    b.prepend(thumbnail(i, r.accent))
    b.dataset.region = i
    $('regions').append(b)
  }
  function navigation() {
    const { map, doc } = state
    $('routes').replaceChildren()
    for (const t of map.trails) {
      const route = map.paths.get(t.name)
      const middle = route[Math.floor(route.length / 2)]
      const b = button(t.name, () => go(middle.x, middle.y - 43, middle.key))
      b.style.setProperty('--dot', t.rise < 0 ? '#b6acff' : '#70ded2')
      b.dataset.route = t.name
      $('routes').append(b)
    }
    $('placed').replaceChildren()
    if (doc.props.length) $('placed').append(el('h2', 'Objects'))
    for (const p of doc.props) {
      const n = state.nodes.find((n) => n.id === p.id)
      const b = button(labels[p.kind], () => go(n.x, n.y - 45, n.id))
      b.append(el('span', String(p.x)))
      $('placed').append(b)
    }
    $('totals').textContent = map.totalCoins + ' coins · ' + map.camps.length + ' fires'
  }
  const panel = $('properties')
  function title(name) {
    panel.append(el('h3', name))
  }
  function field(name, value, change, options = null) {
    const label = el('label', name)
    const input = el(options ? 'select' : 'input')
    if (options) for (const id of options) input.add(new Option(id.replaceAll('-', ' '), id))
    if (typeof value === 'boolean') {
      input.type = 'checkbox'
      input.checked = value
    } else {
      if (typeof value === 'number') input.type = 'number'
      input.value = value
    }
    input.onchange = () =>
      change(
        input.type === 'checkbox'
          ? input.checked
          : input.type === 'number'
            ? input.valueAsNumber
            : input.value,
      )
    label.append(input)
    panel.append(label)
  }
  function action(text, fn, remove = false) {
    const b = button(text, fn)
    if (remove) b.className = 'remove'
    panel.append(b)
  }
  function inspect() {
    const { map, doc, selected, first } = state
    const node = state.nodes.find((n) => n.id === selected)
    panel.replaceChildren()
    if (['trail', 'link'].includes(state.tool)) {
      title(tools[state.tool])
      if (state.tool === 'trail')
        field('Direction', state.above ? 'Above' : 'Below', (s) => (state.above = s === 'Above'), [
          'Above',
          'Below',
        ])
      const origin = map.byKey.get(first)
      if (origin) panel.append(el('span', (origin.trail || 'Main trail') + ' · ' + columnOf(origin)))
      if (first) action('Cancel', () => tool('select'))
      return
    }
    if (state.start)
      action('Reset playtest start', () => {
        state.start = null
        select(selected)
      })
    if (!node) {
      title('World 4-04')
      action('Sunset Lake', () => $('regions').children[1].click())
      return
    }
    const { p, id, type, x, y } = node
    if (type === 'prop') {
      const change = (props) =>
        edit((d) =>
          Object.assign(
            d.props.find((q) => q.id === id),
            props,
          ),
        )
      title(labels[p.kind])
      field('X', x, (x) => change({ x }))
      if (!animals.includes(p.kind)) field('Size', p.size, (size) => change({ size }))
      action('Duplicate', () => {
        const copy = { ...p, id: 'prop-' + uid(), x: x + 32 }
        edit((d) => d.props.push(copy), copy.id)
      })
      action(
        'Delete object',
        () => edit((d) => (d.props = d.props.filter((q) => q.id !== id)), null),
        true,
      )
    } else if (type === 'machine') {
      title(mechanisms[node.key].name)
      field('X', node.x, (x) => edit((d) => (d.machines[node.key] = x)))
      if (doc.machines[node.key] !== undefined)
        action('Reset position', () => edit((d) => delete d.machines[node.key]))
    } else if (type === 'vine') {
      const key = node.vine.id
      title('Vine · ' + key)
      field('X', x, (v) => edit((d) => (d.vines[key] = v)))
      if (doc.vines[key] !== undefined) action('Reset vine', () => edit((d) => delete d.vines[key]))
    } else if (type === 'bank') {
      title('Lantern Hollow')
      if (node.editable) field('Elevation', y, (v) => edit((d) => (d.cavern[x] = v)))
      if (doc.cavern[x] !== undefined) action('Reset bank', () => edit((d) => delete d.cavern[x]))
    } else {
      title(p.trail || regions[p.region].name)
      const location = el('div', 'X ' + x + '   Y ' + y)
      location.className = 'coordinates'
      if ((p.camp && p === map.start) || p.bell || p.flag || p.cart >= 0) {
        const name = p.camp ? 'Campfire' : p.bell ? 'Bell' : p.flag ? 'Summit' : 'Cartridge'
        location.append(el('span', name))
      }
      panel.append(location)
      const patch = (props) => edit((d) => pointChange(d, p, props))
      if (node.editable) field('Elevation', p.y, (y) => patch({ y }))
      if (!lockedCoin(p)) field('Coin', p.coin, (coin) => patch({ coin }))
      if (!p.trail && !p.flag && p !== map.start) field('Campfire', p.camp, (camp) => patch({ camp }))
      if (doc.points[p.key]) action('Reset point', () => edit((d) => delete d.points[p.key]))
      if (p.door !== null) {
        const q = map.ledges[p.door]
        action('Go to exit', () => go(q.x, q.y - 40, q.key))
        const index = doc.links.findIndex((l) => l.from === columnOf(p.trail ? q : p))
        if (index !== -1) action('Remove passage', () => edit((d) => d.links.splice(index, 1)), true)
      }
      const trail = doc.trails.find((t) => t.id === pathOf(p))
      if (trail) {
        const change = (props) =>
          edit((d) =>
            Object.assign(
              d.trails.find((t) => t.id === trail.id),
              props,
            ),
          )
        field('Name', trail.name, (name) => change({ name }))
        field('Rise', trail.rise, (rise) => change({ rise }))
        field('Style', trail.style, (style) => change({ style }), styles)
        action('Delete trail', () => edit((d) => removeTrail(d, trail.id), null), true)
      }
    }
    if (type !== 'vine' && type !== 'machine') action('Play from here', () => commands.testAt(node))
  }
  return { navigation, inspect }
}

export function highlight(state) {
  for (const b of document.querySelectorAll('[data-tool]'))
    b.ariaPressed = String(b.dataset.tool === state.tool)
  const n = state.nodes.find((n) => n.id === state.selected)
  const i =
    n?.type === 'machine' ||
    n?.type === 'bank' ||
    n?.type === 'vine' ||
    n?.p?.path?.startsWith('hollow:')
      ? 6
      : state.map.regionAt(n?.x ?? view.cx)
  for (const b of $('regions').children) b.ariaPressed = String(Number(b.dataset.region) === i)
  for (const b of $('routes').children) b.ariaPressed = String(b.dataset.route === n?.p?.trail)
}
