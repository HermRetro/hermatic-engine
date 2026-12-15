import { createSession } from '../session.js'
import { compileWorld, validateWorld } from '../../tools/project.mjs'
import { addItem, inspect } from './inspector.js'
import { button, element, find, icon } from './ui.js'
import { viewport } from './viewport.js'
import { openPlacement } from './placement.js'
import { playtest } from './playtest.js'

function status(message, error = false) {
  find('status').textContent = message
  find('status').toggleAttribute('data-error', error)
}

function explorer(map, region, selected, select, add) {
  const tree = find('explorer')
  tree.replaceChildren()
  find('region').replaceChildren(
    ...map.world.regions.map((r) => new Option(r.name, r.id, false, r.id === region)),
  )
  function group(table, label, rows, glyph) {
    const section = element('section')
    const heading = element('h2', label)
    const plus = button('', () => add(table), 'plus')
    plus.className = 'icon'
    plus.setAttribute(
      'aria-label',
      'Add ' + { surfaces: 'surface', entities: 'entity', links: 'connection' }[table],
    )
    heading.append(plus)
    section.append(heading)
    for (const row of rows) {
      const item = button(row.id, () => select({ table, id: row.id }), glyph ?? row.kind)
      item.className = 'item'
      item.setAttribute('aria-pressed', selected.table === table && selected.id === row.id)
      section.append(item)
    }
    tree.append(section)
  }
  group(
    'surfaces',
    'Terrain',
    map.world.surfaces.filter((s) => s.region === region),
    'surface',
  )
  group(
    'entities',
    'Entities',
    [...map.entities.values()].filter((e) => e.region === region),
  )
  group('links', 'Connections', map.world.links, 'link')
}

function diagnostics(doc) {
  const issues = find('issues')
  const list = validateWorld(doc)
  issues.hidden = !list.length
  issues.querySelector('summary').textContent =
    list.length === 1 ? '1 warning' : list.length + ' warnings'
  issues
    .querySelector('ul')
    .replaceChildren(...list.map((d) => element('li', d.path + ' · ' + d.message)))
}

async function start() {
  const response = await fetch('/world.json')
  if (!response.ok) throw Error(await response.text())
  const saved = await response.json()
  const Session = createSession(saved, compileWorld, 'hermatic:world.json')
  const session = new Session()
  session.restore()
  let selected = { table: 'entities', id: session.doc.spawn }
  let region = session.map.entities.get(selected.id).region
  let saving = false
  const view = viewport(select, change)

  function documentState() {
    find('undo').disabled = !session.previous.length
    find('redo').disabled = !session.future.length
    find('save').disabled = saving || session.conflict || !session.dirty
    find('project').textContent = session.doc.id + (session.dirty ? ' *' : '')
  }

  function controls() {
    documentState()
    if (session.conflict)
      status('Map changed on disk. Download the draft or undo to the disk version.', true)
    else
      status(
        selected.table === 'surfaces'
          ? 'Drag points to shape terrain  ·  Double-click to insert'
          : 'Drag to pan  ·  Select a marker to edit',
      )
  }

  function render(center, fields = true, tree = true) {
    const { doc, map } = session
    if (selected.table !== 'world' && !doc[selected.table].some((item) => item.id === selected.id)) {
      selected = map.regions.has(region)
        ? { table: 'regions', id: region }
        : { table: 'entities', id: doc.spawn }
      fields = center = true
    }
    if (!map.regions.has(region)) region = map.entities.get(doc.spawn).region
    if (selected.table === 'regions') region = selected.id
    if (selected.table === 'entities') region = map.entities.get(selected.id).region
    if (selected.table === 'surfaces') region = map.surfaces.get(selected.id).region
    if (selected.table === 'links') {
      const link = doc.links.find((e) => e.id === selected.id)
      region = map.entities.get(link.from).region
    }
    if (tree) explorer(map, region, selected, select, add)
    if (fields) inspect(doc, selected, change, run)
    view.show(map, region, selected, center)
    controls()
  }

  function select(next, center = true) {
    selected = next
    render(center)
  }

  function refresh(key) {
    const structural = !key || ['id', 'region', 'surface', 'from'].includes(key)
    render(
      ['region', 'surface', 'from', 'x', 'bounds'].includes(key),
      structural,
      structural || key === 'kind' || key === 'name',
    )
    diagnostics(session.doc)
    try {
      session.persist()
    } catch {
      status('Local draft storage unavailable. Save or download before closing.', true)
    }
  }

  function change(edit, key) {
    let next
    try {
      session.change((doc) => {
        next = edit(doc)
      })
    } catch (error) {
      documentState()
      status(error.message, true)
      return false
    }
    if (next) selected = next
    refresh(key)
    return true
  }

  function add(table) {
    if (change((doc) => addItem(doc, table, region, selected, view.middle()))) view.center()
  }

  function history(undo) {
    session.history(undo)
    refresh()
  }
  find('place').onclick = () => {
    if (!session.doc.surfaces.some((s) => s.region === region)) {
      status('Add terrain to this region before placing an entity.', true)
      return
    }
    openPlacement(session.map, region, selected, view.middle(), (edit) => {
      if (!change(edit)) return find('status').textContent
      view.center()
      if (!find('status').hasAttribute('data-error'))
        status('Placed ' + selected.id + '. Drag its marker to move it or use Play here to try it.')
      return true
    })
  }
  find('undo').onclick = () => history(true)
  find('redo').onclick = () => history(false)
  find('region').onchange = (event) => select({ table: 'regions', id: event.target.value })
  find('project').onclick = () => select({ table: 'world' }, false)
  find('region-add').onclick = () => add('regions')
  find('settings').onclick = () => select({ table: 'regions', id: region })
  find('download').onclick = () => session.export()
  // Inspector fields commit on blur. Enable the button while typing so
  // clicking Save can move focus out of an otherwise pristine draft.
  find('fields').oninput = () => {
    if (!saving && !session.conflict) find('save').disabled = false
  }
  find('save').onclick = async () => {
    if (!session.dirty) return documentState()
    saving = true
    controls()
    try {
      await session.save()
      status(session.dirty ? 'Saved. You have newer edits.' : 'Saved world.json')
    } catch (error) {
      status(error.message, true)
    } finally {
      saving = false
      documentState()
    }
  }
  find('play').onclick = () => run()
  function run(entity) {
    try {
      playtest(session.doc, entity, find('hour').valueAsNumber)
    } catch (error) {
      status(error.message, true)
    }
  }
  document.addEventListener('keydown', (event) => {
    if (!(event.ctrlKey || event.metaKey) || document.querySelector('dialog[open]')) return
    const key = event.key.toLowerCase()
    if (key === 's') {
      event.preventDefault()
      document.activeElement.blur()
      find('save').click()
    }
    if (key === 'z' && !event.target.closest('input,select,textarea')) {
      event.preventDefault()
      history(!event.shiftKey)
    }
  })
  for (const node of document.querySelectorAll('[data-icon]')) node.prepend(icon(node.dataset.icon))
  render(true)
  diagnostics(session.doc)
}

start().catch((error) => status(error.message, true))
