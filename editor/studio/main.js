import * as project from '#project'
import { createSession } from '../session.js'
import { checkRooms } from '../../tools/cli/expedition/rooms.mjs'
import { checkSupports } from '../../tools/cli/expedition/supports.mjs'
import { checkWildlife } from '../../tools/cli/expedition/wildlife.mjs'
import { validateProject } from '../../tools/cli/validate.mjs'
import { compileWorld, WorldValidationError } from '../../tools/project.mjs'
import { problemsIn } from './options.js'
import { addItem, inspect } from './inspector.js'
import { button, element, find, icon } from './ui.js'
import { viewport } from './viewport.js'
import { openPlacement } from './placement.js'
import { playtest } from './playtest.js'
import { openAuthor } from './author.js'

// Two inspector fields show these, so both must follow a change to either.
const shared = ['data', 'look', 'states', 'mount', 'hero']

function status(message, error = false) {
  find('status').textContent = message
  find('status').toggleAttribute('data-error', error)
}

function explorer(map, region, selected, select, add) {
  const tree = find('explorer')
  const focused = document.activeElement.dataset.item
  tree.replaceChildren()
  find('region').replaceChildren(
    ...map.world.regions.map((r) => new Option(r.name, r.id, false, r.id === region)),
  )
  function group(table, label, rows, glyph) {
    const section = element('section')
    const heading = element('h2', label)
    const plus = button('', () => add(table), 'plus')
    plus.dataset.item = table
    plus.className = 'icon'
    plus.setAttribute(
      'aria-label',
      'Add ' +
        { surfaces: 'surface', volumes: 'volume', entities: 'entity', links: 'connection' }[table],
    )
    heading.append(plus)
    section.append(heading)
    for (const row of rows) {
      const item = button(row.id, () => select({ table, id: row.id }), glyph ?? row.kind)
      item.dataset.item = JSON.stringify([table, row.id])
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
    'volumes',
    'Blocks and water',
    (map.world.volumes ?? []).filter((v) => v.region === region),
    'volume',
  )
  group(
    'entities',
    'Entities',
    [...map.entities.values()].filter((e) => e.region === region),
  )
  group('links', 'Connections', map.world.links, 'link')
  if (focused)
    [...tree.querySelectorAll('button')].find((node) => node.dataset.item === focused)?.focus()
}

function diagnostics({ doc, map }) {
  const issues = find('issues')
  const list = validateProject(doc, project)
  const report = (code, { id, message }) => {
    if (list.length < 100) list.push({ path: id, message })
  }
  checkSupports(map, report)
  checkRooms(map, report)
  checkWildlife(map, project.ecology, report)
  issues.hidden = !list.length
  issues.querySelector('summary').textContent =
    list.length === 1 ? '1 warning' : list.length + ' warnings'
  issues
    .querySelector('ul')
    .replaceChildren(...list.map((d) => element('li', d.path + ' · ' + d.message)))
}

// The view plays the game's story, so turn away a change that would stop it, such as a lost actor.
// What the two already disagreed on is there to mend, one edit at a time.
const standing = new Set()
function compile(doc) {
  const map = compileWorld(doc)
  const fresh = project.story ? problemsIn(doc).filter(({ message }) => !standing.has(message)) : []
  if (fresh.length) throw new WorldValidationError(fresh)
  return map
}

async function start() {
  const response = await fetch('/world.json')
  if (!response.ok) throw Error(await response.text())
  const saved = await response.json()
  if (project.story) {
    compileWorld(saved)
    for (const { message } of problemsIn(saved)) standing.add(message)
  }
  const key = 'hermatic:' + response.headers.get('X-Hermatic-Session')
  const Session = createSession(saved, compile, key, { historyCharacters: 8 * 1024 * 1024 })
  const session = new Session()
  let storageAvailable = true
  try {
    session.restore()
  } catch {
    try {
      const raw = localStorage.getItem(key)
      if (raw) {
        const dialog = find('recovery')
        dialog.oncancel = (event) => event.preventDefault()
        dialog.onclose = () => {
          if (localStorage.getItem(key) === raw) dialog.showModal()
        }
        find('recover').onclick = () => session.export(raw)
        find('discard').onclick = () => {
          localStorage.removeItem(key)
          dialog.close()
        }
        dialog.showModal()
      }
    } catch {
      storageAvailable = false
    }
  }
  let selected = { table: 'entities', id: session.doc.spawn }
  let region = session.map.entities.get(selected.id).region
  let saving = false
  const view = viewport(select, change, commitField)

  function documentState() {
    find('undo').disabled = !session.previous.length
    find('redo').disabled = !session.future.length
    find('save').disabled = saving || session.conflict || !!invalidField() || !session.dirty
    find('project').textContent = session.doc.id + (session.dirty ? ' *' : '')
  }

  function controls() {
    documentState()
    if (session.conflict)
      status(
        session.conflictSource
          ? 'Map changed on disk. Download draft or undo to the disk version.'
          : 'Map changed on disk. Download draft and reload.',
        true,
      )
    else if (!storageAvailable)
      status('Local storage unavailable. Save or download before closing.', true)
    else
      status(
        selected.table === 'surfaces'
          ? 'Drag points  ·  Double-click to insert  ·  Select a marker to edit'
          : 'Drag to pan  ·  Select a marker or terrain to edit',
      )
  }

  function render(center, fields = true, tree = true) {
    const { doc, map } = session
    if (selected.table !== 'world' && !doc[selected.table]?.some((item) => item.id === selected.id)) {
      selected = map.regions.has(region)
        ? { table: 'regions', id: region }
        : { table: 'entities', id: doc.spawn }
      fields = center = true
    }
    if (!map.regions.has(region)) region = map.entities.get(doc.spawn).region
    if (selected.table === 'regions') region = selected.id
    if (selected.table === 'entities') region = map.entities.get(selected.id).region
    if (selected.table === 'surfaces') region = map.surfaces.get(selected.id).region
    if (selected.table === 'volumes') region = map.volumes.get(selected.id).region
    if (selected.table === 'links') {
      const link = doc.links.find((e) => e.id === selected.id)
      region = map.entities.get(link.from).region
    }
    if (tree) explorer(map, region, selected, select, add)
    if (fields)
      inspect(doc, selected, change, run, (key) => {
        if (commitField())
          openAuthor(session.map, selected.id, key, (edit) => change(edit, undefined, true))
      })
    if (selected.table === 'entities') {
      const authored = map.entities.get(selected.id).data?.hermatic
      for (const tool of find('fields').querySelectorAll('[data-author]'))
        tool.toggleAttribute('data-authored', !!authored?.[tool.dataset.author])
    }
    view.show(map, region, selected, center)
    controls()
  }

  function invalidField() {
    return find('fields').querySelector('[aria-invalid="true"]')
  }

  function commitField() {
    const fields = find('fields')
    if (
      fields.contains(document.activeElement) &&
      document.activeElement.matches('input, textarea, select')
    )
      document.activeElement.blur()
    const invalid = invalidField()
    if (invalid) {
      const section = invalid.closest('details')
      if (section) section.open = true
      invalid.focus()
      status('Correct the highlighted field first. Press Escape to revert the field.', true)
    }
    return !invalid
  }

  // A pending rename can replace the button between mousedown and click.
  // Keep focus until click, then dispatch to the control in the rebuilt form.
  const form = find('fields')
  document.addEventListener('mousedown', (event) => {
    if (
      form.contains(document.activeElement) &&
      event.target.closest('#fields button, #explorer button')
    )
      event.preventDefault()
  })
  document.addEventListener(
    'click',
    (event) => {
      const target = event.target.closest('#fields button, #explorer button')
      if (!target || !form.contains(document.activeElement)) return
      if (!commitField()) return event.stopImmediatePropagation()
      if (target.isConnected) return
      event.stopImmediatePropagation()
      const next = target.dataset.item
        ? [...find('explorer').querySelectorAll('button')].find(
            (button) => button.dataset.item === target.dataset.item,
          )
        : [...form.querySelectorAll('button')].find(
            (button) => button.textContent === target.textContent,
          )
      next?.click()
    },
    true,
  )

  function select(next, center = true) {
    if (!commitField()) {
      find('region').value = region
      return false
    }
    selected = next
    render(center)
    return true
  }

  function refresh(key) {
    const structural = !key || ['id', 'region', 'surface', 'from', 'points', ...shared].includes(key)
    render(
      ['region', 'surface', 'from', 'x', 'bounds'].includes(key),
      structural,
      structural || key === 'kind' || key === 'name',
    )
    diagnostics(session)
    try {
      session.persist()
    } catch {
      storageAvailable = false
      status('Local draft storage unavailable. Save or download before closing.', true)
    }
  }

  function change(edit, key, quiet = false) {
    if (!key && !commitField()) return 'Correct the highlighted field first.'
    let next
    try {
      session.change((doc) => {
        next = edit(doc)
      })
    } catch (error) {
      documentState()
      if (!quiet) status(error.message, true)
      return error.message
    }
    if (next) selected = next
    refresh(key)
    return true
  }

  function add(table) {
    if (change((doc) => addItem(doc, table, region, selected, view.middle())) === true) view.center()
  }

  function history(undo) {
    if (!commitField()) return
    session.history(undo)
    refresh()
  }
  find('place').onclick = () => {
    if (!commitField()) return
    if (!session.doc.surfaces.some((s) => s.region === region)) {
      status('Add terrain to this region before placing an entity.', true)
      return
    }
    openPlacement(session.map, region, selected, view.middle(), (edit) => {
      const result = change(edit, undefined, true)
      if (result !== true) return result
      view.center()
      if (!session.conflict && storageAvailable)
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
  find('download').onclick = () => {
    if (commitField()) session.export()
  }
  // Inspector fields commit on blur. Enable the button while typing so
  // clicking Save can move focus out of an otherwise pristine draft.
  find('fields').oninput = () => {
    if (!saving && !session.conflict) find('save').disabled = false
  }
  // Leaving a field, committed or reverted, settles whether there is a draft to save.
  find('fields').addEventListener('focusout', documentState)
  find('save').onclick = async () => {
    if (!commitField() || !session.dirty || session.conflict || saving) return documentState()
    saving = true
    controls()
    try {
      const persisted = await session.save()
      if (!persisted) {
        storageAvailable = false
        status(
          'Saved world.json. Local storage unavailable. Download any newer edits before closing.',
          true,
        )
      } else status(session.dirty ? 'Saved. You have newer edits.' : 'Saved world.json')
    } catch (error) {
      if (session.conflict) {
        try {
          const latest = await fetch('/world.json')
          if (latest.ok) session.markConflict(await latest.json())
        } catch {
          // Keep saving disabled until a valid disk version can be reloaded.
        }
        controls()
      } else status(error.message, true)
    } finally {
      saving = false
      documentState()
    }
  }
  find('play').onclick = () => run()
  function run(entity) {
    if (!commitField()) return
    try {
      playtest(session.doc, entity ? selected.id : undefined, find('hour').valueAsNumber, (message) =>
        status(message, true),
      )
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
  diagnostics(session)
  if (standing.size)
    status(
      'The story needs things this map does not have, listed below. Add them to see its people.',
      true,
    )
}

start().catch((error) => status(error.message, true))
