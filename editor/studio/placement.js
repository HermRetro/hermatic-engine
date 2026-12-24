import { defaultRadius } from '../../lib/world/index.js'
import { furnishing } from '../../lib/world/furniture.js'
import { potentialRewards } from '../../lib/world/traits.js'
import { interactive } from '../../tools/cli/expedition/shared.mjs'
import { flightsOn } from '../../tools/cli/rooms.mjs'
import { stairsNear } from '../../tools/cli/stairs.mjs'
import { find } from './ui.js'

// Half the width of whoever is placed.
const half = 14

// How far an entity keeps others away. Two prompts must not compete, and furniture only takes up
// its own width.
function elbow(map, entity) {
  const spec = furnishing(entity.kind, map.world.art)
  if (spec && map.entities.has(entity.id) && !interactive(map, {}, entity))
    return spec.place === 'floor' ? spec.width / 2 + half : 0
  return (entity.radius ?? defaultRadius) + defaultRadius + 1
}

// Reserve a gap on each side of every existing prompt, piece of furniture and flight of stairs.
// Search interval ends instead of walking the terrain one pixel at a time, even in huge worlds.
function nearestSpace(map, doc, surface, center) {
  const floor = doc.surfaces.find((item) => item.id === surface)
  const left = floor.points[0][0]
  const right = floor.points.at(-1)[0]
  const flights = flightsOn(map, map.regions.get(floor.region), surface)
  const gaps = doc.entities
    .filter((item) => item.surface === surface)
    .map((item) => [item.x - elbow(map, item), item.x + elbow(map, item)])
    .concat(flights.map(({ left, right }) => [left - half, right + half]))
    .sort(([a], [b]) => a - b)
  const target = Math.round(center ?? (left + right) / 2)
  let start = left
  let best
  for (const [end, next] of [...gaps, [right, right]]) {
    if (start <= Math.min(right, end)) {
      const x = Math.max(start, Math.min(target, end, right))
      if (best === undefined || Math.abs(x - target) < Math.abs(best - target)) best = x
    }
    start = Math.max(start, next)
    if (start > right) break
  }
  if (best === undefined)
    throw Error('No free space on ' + surface + '. Move an entity or choose another surface.')
  return best
}

function unused(names, prefix) {
  let n = 1
  while (names.has(prefix + n)) n++
  return prefix + n
}

function firefly(color) {
  const wings = [
    ['.w...w.', '.wc.cw.', '..cwc..', '...c...'],
    ['.......', '...c...', 'wwcwcww', '..wcw..'],
  ]
  return {
    sprite: {
      colors: { c: color, w: '#fff4c6' },
      frames: wings.map((frame) => [...frame, ...Array(10).fill('.......')]),
      ticks: 14,
    },
    light: { color, height: 12, radius: 22 },
  }
}

// Every template only appends new records. A complete passage, including
// both endpoints, participates in the same validated undo step.
function place(map, doc, values, center) {
  const { template, floor, destination, storey, requirement } = values
  function stand(prefix, kind, surface, x) {
    const id = unused(new Set(doc.entities.map((e) => e.id)), prefix)
    const entity = { id, kind, surface, x }
    doc.entities.push(entity)
    return entity
  }
  const actor = (prefix, kind, surface, x) =>
    stand(prefix, kind, surface, nearestSpace(map, doc, surface, x))
  const join = (prefix, from, to, via) => {
    const id = unused(new Set(doc.links.map((link) => link.id)), prefix)
    doc.links.push({ id, from: from.id, to: to.id, bidirectional: true, ...(via && { via }) })
    return id
  }
  if (template === 'stairs') {
    const floors = [floor, storey].map((id) => map.surfaces.get(id)).sort((a, b) => level(b) - level(a))
    const spot = stairsNear(map, floors, Math.round(center))
    if (!spot)
      throw Error('No room for stairs between ' + floor + ' and ' + storey + '. Move what stands there.')
    const foot = stand('foot', 'spawn', floors[0].id, spot.foot)
    const head = stand('head', 'spawn', floors[1].id, spot.head)
    return { table: 'links', id: join('stairs', foot, head, 'stairs') }
  }
  const kinds = { guide: 'npc', firefly: 'pickup', wildlife: 'wildlife', passage: 'door' }
  const entity = actor(template, kinds[template], floor, center)
  if (template === 'guide') {
    const flag = unused(rewards(doc), 'met-guide-')
    entity.data = {
      hermatic: {
        dialogue: [
          { label: values.returning.trim(), flags: [flag] },
          { label: values.greeting.trim(), grants: [flag] },
        ],
      },
    }
  } else if (template === 'firefly') {
    entity.label = values.prompt.trim()
    entity.grants = [values.reward.trim()]
    entity.data = { hermatic: firefly(values.glow) }
  } else if (template === 'wildlife') {
    entity.data = { roam: Number(values.roam) }
  } else {
    const exit = actor('exit', 'door', destination)
    entity.label = values.enter.trim()
    exit.label = 'Return'
    if (requirement) entity.requires = [requirement]
    join('path', entity, exit)
  }
  return { table: 'entities', id: entity.id }
}

const level = ({ points }) => points[0][1]

function rewards(doc) {
  return new Set(doc.entities.flatMap((entity) => potentialRewards(entity) ?? []))
}

export function openPlacement(map, region, selected, center, apply) {
  const dialog = find('placement')
  const form = dialog.querySelector('form')
  const fields = form.elements
  const error = find('placement-error')
  const available = rewards(map.world)
  form.reset()
  error.textContent = ''
  const floors = map.world.surfaces.filter((s) => s.region === region)
  const chosen =
    selected.table === 'entities'
      ? map.entities.get(selected.id).surface
      : selected.table === 'surfaces'
        ? selected.id
        : undefined
  fields.floor.replaceChildren(...floors.map((s) => new Option(s.id, s.id, false, s.id === chosen)))
  fields.requirement.replaceChildren(
    new Option('No requirement', ''),
    ...[...available].sort().map((flag) => new Option(flag, flag)),
  )
  fields.reward.value = unused(available, 'spark-')

  function destinations() {
    const choices = map.world.surfaces.filter((s) => s.id !== fields.floor.value)
    fields.destination.replaceChildren(
      ...choices.map((s) => new Option(map.regions.get(s.region).name + ' · ' + s.id, s.id)),
    )
    if (!choices.length) fields.destination.add(new Option('Add another surface first', ''))
    const storeys = floors.filter((s) => s.id !== fields.floor.value)
    fields.storey.replaceChildren(...storeys.map((s) => new Option(s.id, s.id)))
    if (!storeys.length) fields.storey.add(new Option('Add another floor to this region first', ''))
  }
  destinations()
  fields.floor.onchange = () => {
    destinations()
    error.textContent = ''
  }
  function choose() {
    error.textContent = ''
    for (const group of form.querySelectorAll('fieldset')) {
      group.hidden = group.disabled = group.dataset.template !== fields.template.value
    }
  }
  choose()
  for (const choice of fields.template) choice.onchange = choose
  find('cancel-placement').onclick = () => dialog.close()
  form.onsubmit = (event) => {
    event.preventDefault()
    const values = Object.fromEntries(new FormData(form))
    if (values.template === 'firefly' && available.has(values.reward.trim())) {
      error.textContent =
        'This reward is already in use. Choose a new name so your firefly stays collectible.'
      fields.reward.focus()
      return
    }
    if (Object.values(values).some((value) => value !== '' && !value.trim())) {
      error.textContent = 'Enter words or numbers instead of spaces.'
      return
    }
    const result = apply((doc) => place(map, doc, values, center))
    if (result === true) dialog.close()
    else error.textContent = result
  }
  dialog.showModal()
}
