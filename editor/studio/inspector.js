import * as project from '#project'
import { backdrops, interiors, landmarkKinds, palettes } from '../../lib/art/index.js'
import { ecologyOf } from '../../lib/ecology/index.js'
import { hoursUp } from '../../lib/ecology/life.js'
import { pace } from '../../lib/world/flights.js'
import { defaultRadius } from '../../lib/world/index.js'
import { speciesOf } from '../../lib/world/species.js'
import { setAuthored } from './author.js'
import { button, element, find } from './ui.js'

const kinds = new Set([
  ...landmarkKinds,
  'pickup',
  ...Object.keys(project.simulation?.behaviors ?? {}),
  ...Object.keys(project.art?.artists ?? {}),
])
const names = {
  world: 'World',
  regions: 'Region',
  surfaces: 'Surface',
  volumes: 'Volume',
  entities: 'Entity',
  links: 'Connection',
}

export function addItem(world, table, region, selected, x) {
  const base = names[table].toLowerCase()
  const used = new Set((world[table] ?? []).map((row) => row.id))
  let n = 1
  while (used.has(base + n)) n++
  const id = base + n
  const bounds = world.regions.find((row) => row.id === region).bounds
  if (table === 'regions') {
    world.regions.push({
      id,
      name: id,
      kind: 'outdoor',
      bounds: { left: 0, top: 0, right: 480, bottom: 270 },
    })
  } else if (table === 'surfaces') {
    const y = bounds.top + (bounds.bottom - bounds.top) * 0.75
    world.surfaces.push({
      id,
      region,
      points: [
        [bounds.left, y],
        [bounds.right, y],
      ],
    })
  } else if (table === 'volumes') {
    const left = Math.max(bounds.left, Math.min(bounds.right - 48, Math.round(x) - 24))
    const top = Math.round(bounds.top + (bounds.bottom - bounds.top) * 0.75) - 32
    world.volumes ??= []
    world.volumes.push({
      id,
      region,
      kind: 'solid',
      bounds: { left, top, right: left + 48, bottom: top + 32 },
    })
  } else if (table === 'entities') {
    const floors = world.surfaces.filter((s) => s.region === region)
    const floor = floors.find((s) => selected.table === 'surfaces' && s.id === selected.id) ?? floors[0]
    if (!floor) throw Error('Add terrain to this region before placing an entity.')
    const position = Math.max(floor.points[0][0], Math.min(floor.points.at(-1)[0], Math.round(x)))
    world.entities.push({ id, surface: floor.id, x: position, kind: 'marker' })
  } else {
    const from = selected.table === 'entities' ? selected.id : world.entities[0].id
    const target = world.entities.find((row) => row.id !== from)
    if (!target) throw Error('Place a second entity to connect to.')
    world.links.push({ id, from, to: target.id })
  }
  return { table, id }
}

function rename(world, table, id, next) {
  if (table === 'regions') {
    for (const s of world.surfaces) if (s.region === id) s.region = next
    for (const v of world.volumes ?? []) if (v.region === id) v.region = next
  }
  if (table === 'surfaces') {
    for (const e of world.entities) if (e.surface === id) e.surface = next
  }
  if (table === 'entities') {
    if (world.spawn === id) world.spawn = next
    for (const link of world.links) {
      if (link.from === id) link.from = next
      if (link.to === id) link.to = next
    }
    for (const { data } of world.entities)
      if (data?.hermatic?.mount?.on === id) data.hermatic.mount.on = next
    renameHome(world.ecology, id, next)
  }
}

// Animals name the places they live, land and hide by entity.
function renameHome({ habitats = [], fauna = [] } = {}, id, next) {
  const moved = (place) => (place === id ? next : place)
  for (const habitat of habitats) habitat.id = moved(habitat.id)
  for (const animal of fauna) {
    animal.home = moved(animal.home)
    if (animal.burrow) animal.burrow = moved(animal.burrow)
    if (animal.perches) animal.perches = animal.perches.map(moved)
    for (const season of Object.keys(animal.migration ?? {}))
      animal.migration[season] = moved(animal.migration[season])
  }
}

export function inspect(world, selection, change, run, author) {
  const container = find('fields')
  const { table, id } = selection
  const row = (doc) => (table === 'world' ? doc : doc[table].find((item) => item.id === id))
  const current = row(world)
  const focused = document.activeElement.dataset.field
  const activeButton =
    container.contains(document.activeElement) && document.activeElement.matches('button')
      ? document.activeElement.textContent
      : null
  const pointIndex = container.querySelector('[aria-label="Point"]')?.selectedIndex
  const same = container.dataset.selection === JSON.stringify(selection)
  container.dataset.selection = JSON.stringify(selection)
  container.replaceChildren(element('h3', names[table]))
  function field(
    label,
    key,
    {
      options,
      empty = 'Always',
      type = 'text',
      placeholder,
      parent = container,
      lines,
      suggestions,
      authored,
    } = {},
  ) {
    const node = element(options ? 'select' : lines > 1 ? 'textarea' : 'input')
    node.dataset.field = key
    const value = (authored ? current.data?.hermatic : current)?.[key]
    if (options) {
      for (const option of options) node.add(new Option(option || empty, option))
    } else if (lines > 1) node.rows = lines
    else node.type = type
    if (suggestions) {
      const list = element('datalist')
      list.id = key + '-options'
      for (const item of suggestions) list.append(new Option(item, item))
      parent.append(list)
      node.setAttribute('list', list.id)
    }
    if (type === 'number') node.step = 'any'
    if (placeholder) node.placeholder = placeholder
    const initial = value == null ? '' : lines ? JSON.stringify(value, null, lines === 1 ? 0 : 2) : value
    let previous = initial
    if (type === 'checkbox') node.checked = !!value
    else if (key !== 'style' || initial) node.value = initial
    const wrapper = element('label', label)
    if (lines > 1) wrapper.className = 'block'
    wrapper.append(node)
    parent.append(wrapper)
    const error = element('small')
    error.id = 'error-' + key
    error.setAttribute('data-error', '')
    error.setAttribute('role', 'alert')
    parent.append(error)
    node.setAttribute('aria-describedby', error.id)
    function resetError() {
      error.textContent = ''
      node.removeAttribute('aria-invalid')
    }
    node.onkeydown = (event) => {
      if (event.key === 'Escape' && node.hasAttribute('aria-invalid')) {
        node.value = previous
        resetError()
        node.blur()
      }
      if (event.key === 'Tab' && ['id', 'points'].includes(key) && node.value !== previous) {
        const order =
          'button:enabled,input:enabled,select:enabled,textarea:enabled,summary,[tabindex="0"]'
        const controls = () =>
          [...document.querySelectorAll(order)].filter((el) => el.getClientRects().length)
        const before = controls()
        const offset = event.shiftKey ? -1 : 1
        event.preventDefault()
        node.blur()
        const after = controls()
        const at = after.indexOf(container.querySelector('[data-field="' + key + '"]'))
        const destination = after[at + offset] ?? before[before.indexOf(node) + offset]
        ;(node.hasAttribute('aria-invalid') ? node : destination)?.focus()
      }
    }
    node.onchange = () => {
      const otherError = container.querySelector('[aria-invalid="true"]')
      if (otherError && otherError !== node) {
        if (type === 'checkbox') node.checked = !!previous
        else node.value = previous
        otherError.focus()
        return
      }
      resetError()
      const result = change((doc) => {
        const target = row(doc)
        if (type === 'checkbox') target[key] = node.checked
        else if (authored) setAuthored(target, key, node.value ? JSON.parse(node.value) : undefined)
        else if (node.validity.badInput) throw Error('Enter a valid number.')
        else if (node.value === '') delete target[key]
        else if (type === 'number') target[key] = node.valueAsNumber
        else if (lines) target[key] = JSON.parse(node.value)
        else target[key] = node.value
        if (key === 'id' && table !== 'world') {
          rename(doc, table, id, target.id)
          return { table, id: target.id }
        }
        if (key === 'surface') {
          const { points } = doc.surfaces.find((s) => s.id === target.surface)
          target.x = Math.max(points[0][0], Math.min(points.at(-1)[0], target.x))
        }
      }, key)
      if (result === true) previous = type === 'checkbox' ? node.checked : node.value
      else {
        error.textContent = result
        if (type === 'checkbox') node.checked = !!previous
        else if (lines) {
          node.setAttribute('aria-invalid', 'true')
          find('save').disabled = true
        } else node.value = previous
      }
    }
  }

  field('ID', 'id')
  if (table === 'world') {
    field('Seed', 'seed', { type: 'number' })
    field('Spawn', 'spawn', { options: world.entities.map((e) => e.id) })
    field('Art by kind', 'art', { lines: 10, placeholder: '{"stall":{"recipe":{}}}' })
    field('Species', 'species', {
      lines: 5,
      placeholder: '{"red-fox":{"body":"fox","size":1.1}}',
    })
    field('Ecology', 'ecology', {
      lines: 12,
      placeholder: '{"habitats":[{"id":"den"}],"fauna":[{"id":"rusty","species":"fox","home":"den"}]}',
    })
    if (project.ecology)
      container.append(
        element('p', 'Whatever the project’s own ecology sets takes the place of the same field here.'),
      )
    restoreFocus()
    return
  }
  if (table === 'entities') {
    field('Kind', 'kind', { suggestions: new Set([...kinds, ...Object.keys(world.art ?? {})]) })
    const tools = element('div')
    tools.className = 'entity-tools'
    for (const [key, label, glyph] of [
      ['sprite', 'Pixel art', 'pixels'],
      ['light', 'Light', 'sun'],
      ['dialogue', 'Dialogue', 'talk'],
    ]) {
      const action = button(label, () => author(key), glyph)
      action.dataset.author = key
      tools.append(action)
    }
    container.append(tools)
    field('Surface', 'surface', { options: world.surfaces.map((s) => s.id) })
    field('X', 'x', { type: 'number' })
    field('Label', 'label')
    field('Radius', 'radius', { type: 'number', placeholder: String(defaultRadius) })
    field('When', 'when', { options: ['', 'day', 'night', 'rain', 'low-tide'] })
    field('Requires', 'requires', { lines: 1, placeholder: '["key"]' })
    field('Grants', 'grants', { lines: 1, placeholder: '["lit"]' })
    if (current.kind === 'npc' || current.data?.hermatic?.look)
      field('Look', 'look', {
        authored: true,
        lines: 3,
        placeholder: '{"body":"tall","hair":"bun","outfit":"apron"}',
      })
    field('States', 'states', {
      authored: true,
      lines: 3,
      placeholder: '[{"when":{"flags":["lit"]},"set":{"lit":true}}]',
    })
    field('Mount', 'mount', { authored: true, lines: 1, placeholder: '{"as":"wall","lift":30}' })
    if (world.spawn === id) field('Hero', 'hero', { authored: true, lines: 3 })
    const person = project.story?.characters?.find(({ actor }) => actor === id)
    if (person) container.append(dayOf(person))
    const ecology = ecologyOf(world, project.ecology)
    if (ecology?.habitats?.some((habitat) => habitat.id === id))
      container.append(homeOf(world, ecology, id))
    const extra = element('details')
    extra.append(element('summary', 'Custom data'))
    field('JSON', 'data', { parent: extra, lines: 5 })
    container.append(extra)
    if (world.spawn !== id) {
      container.append(button('Play here', () => run(id), 'play'))
      container.append(
        button('Set spawn', () =>
          change((doc) => {
            doc.spawn = id
          }),
        ),
      )
    }
  } else if (table === 'surfaces') {
    field('Region', 'region', { options: world.regions.map((r) => r.id) })
    field('Style', 'style', { options: ['ground', 'deck', 'stone'] })
    field('Points [x, y]', 'points', { lines: 12 })
    pointTools(
      container,
      current,
      (edit) => change((doc) => edit(row(doc).points)),
      same ? pointIndex : 0,
    )
  } else if (table === 'volumes') {
    field('Region', 'region', { options: world.regions.map((r) => r.id) })
    field('Kind', 'kind', { options: ['solid', 'water'] })
    field('Bounds', 'bounds', { lines: 7 })
  } else if (table === 'regions') {
    field('Name', 'name')
    field('Kind', 'kind', { options: ['outdoor', 'interior'] })
    field('Theme', 'theme', { suggestions: Object.keys(palettes) })
    field('Backdrop', 'backdrop', {
      options: ['', ...(current.kind === 'interior' ? interiors : backdrops)],
      empty: 'Default',
    })
    field('Bounds', 'bounds', { lines: 7 })
    if (current.kind === 'interior' || current.room)
      field('Room', 'room', { lines: 5, placeholder: '{"material":"timber","roof":"gable"}' })
  } else {
    const options = world.entities.map((e) => e.id)
    field('From', 'from', { options })
    field('To', 'to', { options })
    field('By', 'via', { options: ['', ...Object.keys(pace), 'door'], empty: 'Prompt' })
    field('Two-way', 'bidirectional', { type: 'checkbox' })
  }
  function restoreFocus() {
    if (activeButton) {
      const target = [...container.querySelectorAll('button:enabled')].find(
        (button) => button.textContent === activeButton,
      )
      ;(target ?? container.querySelector('[aria-label="Point"],[data-field="id"]'))?.focus({
        preventScroll: true,
      })
    }
    if (focused)
      container.querySelector('[data-field="' + focused + '"]')?.focus({ preventScroll: true })
  }
  restoreFocus()
  if (table === 'entities' && world.spawn === id) return
  const remove = button('Remove', () =>
    change((doc) => {
      doc[table] = doc[table].filter((item) => item.id !== id)
    }),
  )
  remove.className = 'remove'
  container.append(remove)
}

const clock = (hour) =>
  String(Math.floor(hour)).padStart(2, '0') + ':' + String(Math.round((hour % 1) * 60)).padStart(2, '0')

// The story decides where a person is, so list their day here to read beside the map.
function dayOf({ id, name = id, home, schedule = [] }) {
  const section = element('details')
  section.className = 'day'
  section.append(element('summary', name + '’s day'))
  const list = element('ol')
  for (const { when = {}, location, activity } of schedule) {
    const { hours, ...rest } = when
    const parts = [
      hours
        ? clock(hours[0]) + '–' + clock(hours[1])
        : Object.keys(rest).length
          ? 'Any time'
          : 'Otherwise',
      location + (activity ? ', ' + activity : ''),
    ]
    if (Object.keys(rest).length) parts.push('when ' + JSON.stringify(rest))
    list.append(element('li', parts.join(' · ')))
  }
  // Home is where the day leads when no entry holds.
  if (home !== undefined && schedule.every(({ when = {} }) => Object.keys(when).length))
    list.append(element('li', 'Otherwise · ' + home))
  section.append(list, element('p', 'Edit this in story.json and restart Studio.'))
  return section
}

// Who lives in a habitat, and when they are up, to read beside the map.
function homeOf(world, { fauna = [] }, id) {
  const section = element('details')
  section.className = 'day'
  section.append(element('summary', 'Animals here'))
  const list = element('ul')
  for (const { id: name, species, home, nocturnal, migration = {} } of fauna) {
    const kin = speciesOf(world, species)
    const { body } = kin
    // A cat keeps to its house all year.
    const seasons = Object.keys(body === 'cat' ? {} : migration).filter(
      (season) => migration[season] === id,
    )
    if (home !== id && !seasons.length) continue
    const parts = [name, species === body ? species : species + ', a ' + body]
    const [from, to] = hoursUp(kin, nocturnal)
    parts.push('up ' + clock(from) + '–' + clock(to))
    if (home !== id) parts.push('in ' + seasons.join(' and '))
    list.append(element('li', parts.join(' · ')))
  }
  if (!list.children.length) list.append(element('li', 'None yet'))
  section.append(list, element('p', 'Edit this under Ecology in the project.'))
  return section
}

// Offer touch and keyboard users the same point edits as the canvas.
function pointTools(container, { points }, edit, index = 0) {
  const choice = element('select')
  const label = element('label', 'Point')
  choice.setAttribute('aria-label', 'Point')
  const insert = button('Insert after', () =>
    edit((draft) => {
      const index = choice.selectedIndex
      const [x, y] = draft[index]
      const [right, bottom] = draft[index + 1]
      draft.splice(index + 1, 0, [(x + right) / 2, (y + bottom) / 2])
    }),
  )
  const remove = button('Remove point', () =>
    edit((draft) => {
      draft.splice(choice.selectedIndex, 1)
    }),
  )
  points.forEach(([x, y], i) => choice.add(new Option(i + 1 + ' · ' + x + ', ' + y)))
  choice.onchange = () => {
    const index = choice.selectedIndex
    insert.disabled = index === points.length - 1
    remove.disabled = index === 0 || index === points.length - 1
  }
  choice.selectedIndex = Math.min(index, points.length - 1)
  choice.onchange()
  label.append(choice)
  container.append(label, insert, remove)
}
