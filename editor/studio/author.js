import * as project from '#project'
import { validateAuthored } from '../../lib/authoring/index.js'
import { find, icon } from './ui.js'
import { spriteEditor, newSprite } from './sprite.js'
import { lightEditor } from './scene.js'
import { dialogueEditor } from './dialogue.js'

const editors = {
  sprite: {
    title: 'Pixel art',
    create: newSprite,
    open: spriteEditor,
    hooks: project.art?.entityArtists,
  },
  light: {
    title: 'Light',
    create: () => ({ color: '#ffca77', radius: 20, height: 12 }),
    open: lightEditor,
    hooks: project.art?.entityLights,
  },
  dialogue: {
    title: 'Dialogue',
    create: () => [{ label: '' }],
    open: dialogueEditor,
    hooks: project.simulation?.entityBehaviors,
  },
}

/** Set or clear one field of data.hermatic, leaving no empty objects behind. */
export function setAuthored(target, key, value) {
  if (value !== undefined) {
    target.data ??= {}
    target.data.hermatic ??= {}
    target.data.hermatic[key] = structuredClone(value)
    return
  }
  if (!target.data?.hermatic) return
  delete target.data.hermatic[key]
  if (!Object.keys(target.data.hermatic).length) delete target.data.hermatic
  if (!Object.keys(target.data).length) delete target.data
}

// Keep work in progress separate from the validated world. A brush stroke or a
// field change checkpoints only this property. Apply is one document edit.
export function openAuthor(map, id, key, apply) {
  const dialog = find('author')
  const discard = find('author-discard')
  const body = find('author-body')
  const error = find('author-error')
  const undo = find('author-undo')
  const redo = find('author-redo')
  const remove = find('author-remove')
  const entity = map.entities.get(id)
  const original = entity.data?.hermatic?.[key]
  const editor = editors[key]
  const state = { value: structuredClone(original ?? editor.create()), index: 0 }
  const initial = JSON.stringify(state.value)
  const previous = []
  const future = []
  let saved = structuredClone(state)
  let panel

  find('author-title').textContent = editor.title
  find('author-entity').textContent = id
  remove.hidden = !original
  remove.textContent = 'Remove ' + editor.title.toLowerCase()
  body.replaceChildren(find(key + '-editor').content.cloneNode(true))
  for (const node of body.querySelectorAll('[data-icon]')) node.prepend(icon(node.dataset.icon))
  if (editor.hooks && Object.hasOwn(editor.hooks, id)) {
    const warning = document.createElement('p')
    warning.className = 'hook-warning'
    warning.textContent = 'A project hook overrides this setting in playtests and in the game.'
    body.prepend(warning)
  }

  function check() {
    const invalid = body.querySelector(':invalid')
    const draft = { regions: [], entities: [{ id, data: { hermatic: { [key]: state.value } } }] }
    const issue = validateAuthored(draft).find((d) => d.severity === 'error')
    const line = issue?.path.match(/dialogue\[(\d+)\]/)
    const prefix = line ? 'Line ' + (Number(line[1]) + 1) + ' · ' : ''
    error.textContent = issue
      ? prefix + issue.message
      : invalid?.title || invalid?.validationMessage || ''
    return !issue && !invalid
  }

  function controls() {
    undo.disabled = !previous.length
    redo.disabled = !future.length
    check()
  }

  function record() {
    if (JSON.stringify(saved.value) !== JSON.stringify(state.value)) {
      previous.push(saved)
      if (previous.length > 100) previous.shift()
      future.length = 0
      saved = structuredClone(state)
    }
    saved.index = state.index
    controls()
  }

  function history(from, to) {
    if (panel.busy?.() || !from.length) return
    to.push(saved)
    saved = from.pop()
    Object.assign(state, structuredClone(saved))
    panel.render()
    controls()
  }

  function finish(value) {
    if (panel.busy?.()) return
    const result = apply((doc) =>
      setAuthored(
        doc.entities.find((row) => row.id === id),
        key,
        value,
      ),
    )
    if (result === true) dialog.close()
    else error.textContent = result
  }

  panel = editor.open({ map, entity, state, record, check })
  panel.render()
  controls()
  body.oninput = (event) => {
    // A first edit needs to make Undo clickable before leaving the field.
    if (event.target.matches('textarea, input:not([type=range],[type=checkbox])')) undo.disabled = false
  }
  undo.onclick = () => history(previous, future)
  redo.onclick = () => history(future, previous)
  find('author-cancel').onclick = () => dialog.close()
  dialog.oncancel = (event) => {
    event.preventDefault()
    if (panel.busy?.()) return
    // Size, timing and RGB edits commit on blur, including before Escape.
    const field = body.querySelector('input:focus')
    field?.blur()
    if (JSON.stringify(state.value) === initial && !body.querySelector('input:invalid')) {
      dialog.close()
      return
    }
    discard.returnValue = ''
    discard.onclose = () => {
      if (discard.returnValue === 'discard') dialog.close()
      else field?.focus()
    }
    discard.showModal()
  }
  remove.onclick = () => finish()
  find('author-apply').onclick = () => {
    if (check()) finish(state.value)
    else body.querySelector(':invalid')?.focus()
  }
  dialog.onkeydown = (event) => {
    if (event.target.closest('input,textarea,select')) return
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
      event.preventDefault()
      if (event.shiftKey) redo.click()
      else undo.click()
    }
  }
  // A second touch must not resize or switch the frame beneath an active pen.
  function beforeAction(event) {
    if (panel.busy?.() && event.target !== find('pixels')) {
      event.preventDefault()
      event.stopPropagation()
    } else if (
      event.type === 'click' &&
      event.target.closest('button') &&
      body.contains(document.activeElement) &&
      document.activeElement.matches('input,textarea,select')
    ) {
      document.activeElement.blur()
    }
  }
  dialog.addEventListener('pointerdown', beforeAction, true)
  dialog.addEventListener('click', beforeAction, true)
  dialog.onclose = () => {
    dialog.removeEventListener('pointerdown', beforeAction, true)
    dialog.removeEventListener('click', beforeAction, true)
    body.oninput = null
    panel.dispose?.()
    body.replaceChildren()
    discard.onclose = dialog.oncancel = dialog.onclose = dialog.onkeydown = null
    for (const button of dialog.querySelectorAll('button')) button.onclick = null
    find('fields')
      .querySelector('[data-author="' + key + '"]')
      ?.focus({ preventScroll: true })
  }
  dialog.showModal()
  panel.focus?.()
}
