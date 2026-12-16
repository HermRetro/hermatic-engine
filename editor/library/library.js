const find = (id) => document.getElementById(id)
const article = document.querySelector('article')
const mobile = matchMedia('(max-width: 760px)')
const search = find('search')
const kind = find('kind')
const list = find('games')
const context = find('context')
const create = find('create')
const template = find('template')
const actions = document.querySelectorAll('[data-action]')

const paths = {
  assets: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  plus: 'M4 12h16M12 4v16',
  edit: 'M4 16 17 3l4 4L8 20l-5 1zM14 6l4 4',
  play: 'M5 3v18l15-9z',
  back: 'M4 12h16M11 5l-7 7 7 7',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0zm-2 5 6 6',
  refresh: 'M20 4v6h-6M4 20v-6h6M4 9a8.5 8.5 0 0 1 16 1M4 14a8.5 8.5 0 0 0 16 1',
  test: 'M8 3h8m-6 0v6L4 19q-1 2 2 2h12q3 0 2-2L14 9V3M8 14h8',
  benchmark: 'M3 18a10 10 0 1 1 18 0H3zm9-4 5-6M6 11l1 1M12 6v1',
  update: 'M5 12h14l-6-6m6 6-6 6M3 5v14',
  book: 'M12 6Q8 3 2 4v15q6-1 10 2 4-3 10-2V4q-6-1-10 2v15',
}

for (const control of document.querySelectorAll('[data-icon]')) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('aria-hidden', 'true')
  const path = document.createElementNS(svg.namespaceURI, 'path')
  path.setAttribute('d', paths[control.dataset.icon])
  svg.append(path)
  control.prepend(svg)
}

function element(tag, text) {
  const node = document.createElement(tag)
  node.textContent = text
  return node
}

async function request(body) {
  const response = body
    ? await fetch('/api/action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
    : await fetch('/api/library')
  const data = await response.json()
  if (!response.ok) throw Error(data.error || response.statusText)
  return data
}

let library = { games: [], templates: [], assets: [] }
let selected
const reports = new Map()

function artwork(game, thumbnail = false) {
  const frame = element('div')
  frame.className = 'art'
  function cartridge() {
    frame.replaceChildren(find('cartridge').content.cloneNode(true))
    if (!thumbnail) frame.append(element('span', 'No screenshot available'))
  }
  if (game.preview) {
    const img = new Image()
    img.alt = thumbnail ? '' : game.title + ' screenshot'
    if (thumbnail) img.loading = 'lazy'
    img.onerror = cartridge
    img.src = '/api/preview/' + encodeURIComponent(game.name)
    frame.append(img)
  } else cartridge()
  return frame
}

function status(game) {
  const label = element('span', game.status)
  label.className = 'status'
  if (game.lastCheck?.ok === false || /fail|error|invalid|unavailable/i.test(game.status))
    label.classList.add('error')
  else if (/ready|pass|healthy/i.test(game.status)) label.classList.add('ready')
  return label
}

function selectGame(game) {
  if (game?.name !== selected?.name || !game?.actions.includes('context')) {
    context.open = false
    find('notes').replaceChildren()
  }
  selected = game
  for (const row of list.children) row.setAttribute('aria-pressed', row.value === game?.name)
  article.hidden = !game
  if (!game) {
    document.body.classList.remove('inspecting')
    return
  }

  context.hidden = !game.actions.includes('context')
  find('title').textContent = game.title
  find('description').textContent = game.description
  find('status').replaceChildren(status(game))
  find('screen').replaceChildren(artwork(game))
  find('name').textContent = game.name
  find('type').textContent = game.kind
  find('version').textContent = game.engine.version || 'Unversioned'
  find('mode').textContent = game.engine.mode
  find('revision').textContent = game.engine.revision
  find('revision').title = game.engine.revision || ''
  find('revision-label').hidden = !game.engine.revision
  const check = game.lastCheck
  find('check').textContent = check ? `${check.ok ? 'Passed' : 'Failed'} · ${check.ms} ms` : 'Not run'
  find('check').classList.toggle('error', check?.ok === false)
  showReport()
}

function openGame(game) {
  selectGame(game)
  document.querySelector('main').scrollTop = 0
  if (mobile.matches) {
    document.body.classList.add('inspecting')
    find('title').focus()
  }
}

function filter(preferred = selected?.name) {
  const query = search.value.trim().toLowerCase()
  const matches = library.games.filter(
    (game) =>
      (!kind.value || kind.value === game.kind) &&
      [game.name, game.title, game.description].some((text) => text.toLowerCase().includes(query)),
  )
  find('count').textContent = matches.length
  find('notice').textContent = !library.games.length
    ? 'No games yet. Choose New game to start from a template.'
    : !matches.length
      ? 'No games match these filters.'
      : ''
  find('reset').hidden = !library.games.length || !!matches.length
  find('starters').hidden = library.games.length > 0 || !library.templates.length
  list.replaceChildren()
  for (const game of matches) {
    const row = element('button')
    row.value = game.name
    row.title = game.name
    const text = element('span')
    text.append(element('strong', game.title), status(game))
    row.append(artwork(game, true), text)
    row.onclick = () => openGame(game)
    list.append(row)
  }
  selectGame(matches.find((game) => game.name === preferred) || matches[0])
}

function clearFilters() {
  search.value = kind.value = ''
  filter()
  search.focus()
}

// Checks for different games can finish while a catalog refresh is in flight.
let refreshId = 0
async function refresh(created) {
  const id = ++refreshId
  find('refresh').disabled = find('new').disabled = true
  try {
    const catalog = await request()
    if (id !== refreshId) return
    library = catalog
    const choices = find('choices')
    choices.replaceChildren()
    if (!library.games.length) {
      for (const starter of library.templates) {
        const button = element('button')
        const text = element('span')
        text.append(element('strong', starter.title), element('span', starter.description))
        button.append(find('cartridge').content.cloneNode(true), text)
        button.onclick = () => newGame(starter.id)
        choices.append(button)
      }
    }
    if (created) search.value = kind.value = ''
    filter(created)
    if (created && selected?.name === created) {
      list.querySelector('[aria-pressed=true]').scrollIntoView({ block: 'nearest' })
      openGame(selected)
    }
    find('assets').disabled = false
  } catch (error) {
    if (id === refreshId) find('notice').textContent = 'Could not refresh the library. ' + error.message
  } finally {
    if (id === refreshId) {
      find('refresh').disabled = false
      find('new').disabled = !library.templates.length
    }
  }
}

find('refresh').onclick = () => refresh()
search.oninput = kind.onchange = () => filter()
find('reset').onclick = clearFilters

function back() {
  document.body.classList.remove('inspecting')
  list.querySelector('[aria-pressed=true]')?.focus()
}
find('back').onclick = back
mobile.onchange = () => document.body.classList.remove('inspecting')
document.addEventListener('keydown', (event) => {
  if (document.querySelector('dialog[open]') || event.ctrlKey || event.metaKey || event.altKey) return
  if (event.key === '/' && event.target !== search) {
    event.preventDefault()
    back()
    search.select()
  } else if (event.key === 'Escape' && document.body.classList.contains('inspecting')) back()
  else if (event.target === search && event.key === 'Enter' && selected) {
    openGame(selected)
    if (!mobile.matches) list.querySelector('[aria-pressed=true]').focus()
  } else if (event.target === search || list.contains(event.target)) {
    const row = event.target
    const target = {
      ArrowDown: row === search ? list.firstElementChild : row.nextElementSibling,
      ArrowUp: row === search ? list.lastElementChild : row.previousElementSibling,
    }[event.key]
    if (!(target instanceof HTMLButtonElement)) return
    event.preventDefault()
    target.focus()
    if (!mobile.matches) target.click()
  }
})

function showReport() {
  const report = reports.get(selected.name)
  for (const button of actions) {
    button.hidden = !selected.actions.includes(button.dataset.action)
    button.disabled = !!report?.busy
  }
  const result = find('result')
  result.replaceChildren()
  if (!report) return
  result.classList.toggle('error', !!report.error)
  result.append(element('strong', report.message))
  if (report.description) result.append(element('p', report.description))
  if (report.steps?.length) {
    const plan = element('ol')
    for (const step of report.steps) plan.append(element('li', step))
    result.append(plan)
  }
  if (report.data) {
    const details = element('details')
    details.append(
      element('summary', 'Full report'),
      element('pre', JSON.stringify(report.data, null, 2)),
    )
    result.append(details)
  }
}

function outcome(label, data) {
  const { ok, ms, ticks, elapsedMs, changePercent, changed, from, to, steps, ...extra } = data
  const message = label + (ok === false ? ' failed' : ' complete')
  let description = data.error
  if (to && from) {
    description = changed
      ? `Engine ${from.version || from.mode} → ${to.version}. No changes applied.`
      : `Engine ${to.version} is up to date.`
  } else if (ticks && Number.isFinite(elapsedMs)) {
    description = `${ticks.toLocaleString()} ticks in ${elapsedMs.toFixed(2)} ms`
    if (Number.isFinite(changePercent))
      description += ` · ${changePercent > 0 ? '+' : ''}${changePercent.toFixed(1)}% vs. ${data.comparison}`
  } else if (!description && Number.isFinite(ms)) description = `Finished in ${ms} ms`
  return {
    message,
    description,
    steps,
    error: ok === false,
    data: Object.keys(extra).length ? data : null,
  }
}

async function run(action, game) {
  const label = {
    play: 'Play',
    edit: 'Edit',
    update: 'Update preview',
    preview: 'Screenshot',
    test: 'Test',
    benchmark: 'Benchmark',
  }[action]
  const { name } = game
  reports.set(name, { busy: true, message: label + '…' })
  showReport()
  try {
    const data = await request({ action, name })
    if (action === 'play' || action === 'edit') {
      const destination = new URL(data.url, location.href)
      if (
        !data.url ||
        destination.protocol !== location.protocol ||
        destination.hostname !== location.hostname
      )
        throw Error('Invalid launch URL')
      reports.delete(name)
      if (selected?.name === name) location.assign(destination)
      else reports.set(name, { message: label + ' ready. Select ' + label + ' to open.' })
    } else {
      reports.set(name, outcome(label, data))
      if (['test', 'benchmark', 'preview'].includes(action)) await refresh()
    }
  } catch (error) {
    reports.set(name, { error: true, message: label + ' failed. ' + error.message })
  }
  if (selected?.name === name) showReport()
}
for (const button of actions) button.onclick = () => run(button.dataset.action, selected)

context.ontoggle = async () => {
  if (!context.open) return
  const content = element('div', 'Loading instructions and memory…')
  find('notes').replaceChildren(content)
  try {
    const { instructions, memory } = await request({ action: 'context', name: selected.name })
    content.replaceChildren(
      element('h3', 'Instructions'),
      element('pre', instructions || 'No instructions in AGENTS.md.'),
      element('h3', 'Memory'),
      element('pre', memory || 'No entries in MEMORY.md.'),
    )
  } catch (error) {
    content.textContent = error.message
    content.className = 'error'
  }
}

find('assets').onclick = () => {
  const files = find('files')
  files.replaceChildren()
  for (const { name, bytes } of library.assets) {
    const row = element('li', name)
    row.append(element('span', bytes.toLocaleString() + ' B'))
    const game = selected
    if (game?.actions.includes('use')) {
      const copy = element('button', 'Copy to ' + game.name)
      copy.onclick = async () => {
        copy.disabled = true
        try {
          const data = await request({ action: 'use', name: game.name, asset: name })
          copy.textContent = 'Copied to ' + data.path
        } catch (error) {
          copy.disabled = false
          copy.textContent = error.message
        }
      }
      row.append(copy)
    }
    files.append(row)
  }
  if (!library.assets.length) files.append(element('li', 'No shared assets in this workspace.'))
  find('shared').showModal()
}

template.onchange = () => {
  find('template-description').textContent = library.templates[template.selectedIndex].description
}
function newGame(id) {
  create.querySelector('form').reset()
  template.replaceChildren(...library.templates.map(({ title, id }) => new Option(title, id)))
  if (id) template.value = id
  template.onchange()
  find('create-error').textContent = ''
  create.showModal()
}
find('new').onclick = () => newGame()
find('cancel').onclick = () => create.close()
create.oncancel = (event) => {
  if (find('submit').disabled) event.preventDefault()
}
create.querySelector('form').onsubmit = async (event) => {
  event.preventDefault()
  const controls = Array.from(event.target.elements)
  const name = find('game-name').value.trim()
  find('create-error').textContent = ''
  find('progress').hidden = false
  for (const control of controls) control.disabled = true
  try {
    const result = await request({ action: 'create', name, template: template.value })
    if (result.ok === false) throw Error(result.error || 'Could not create the game.')
    create.close()
    await refresh(name)
  } catch (error) {
    find('create-error').textContent = error.message
  } finally {
    find('progress').hidden = true
    for (const control of controls) control.disabled = false
  }
}

refresh()
