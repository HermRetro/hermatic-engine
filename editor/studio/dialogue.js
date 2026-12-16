import { buildAuthoredOptions } from '../../lib/authoring/index.js'
import { button, element, find } from './ui.js'

const lists = ['flags', 'items', 'grants', 'gives']

export function dialogueEditor({ entity, state, record, check }) {
  const lines = find('lines')
  const hour = find('test-hour')
  const output = find('line-preview')
  const tests = find('conditions')
  const selected = () => state.value[state.index]
  const field = (key) => find('line-' + key)
  hour.value = Math.floor(find('hour').valueAsNumber)

  function preview() {
    find('test-time').value = hour.value.padStart(2, '0') + ':00'
    if (!check()) {
      output.value = 'Complete the lines to preview.'
      return
    }
    const { simulation } = buildAuthoredOptions({
      entities: [{ id: entity.id, data: { hermatic: { dialogue: state.value } } }],
    })
    const context = {
      entity,
      environment: { hour: hour.valueAsNumber },
      flags: new Set(),
      inventory: new Set(),
    }
    for (const input of tests.querySelectorAll(':checked')) {
      context[input.name].add(input.value)
      if (input.name === 'inventory') context.flags.add(input.value)
    }
    const effect = simulation.entityBehaviors[entity.id](context)
    output.value = effect ? (effect.reason ?? 'E · ' + effect.label) : 'No matching line'
  }

  function conditions() {
    const active = new Set([...tests.querySelectorAll(':checked')].map((i) => i.name + ':' + i.value))
    tests.replaceChildren()
    for (const key of ['flags', 'items']) {
      const names = new Set(state.value.flatMap((line) => line[key]?.slice(0, 8) ?? []))
      for (const name of names) {
        const label = element('label', (key === 'flags' ? 'Flag · ' : 'Item · ') + name)
        const input = element('input')
        input.type = 'checkbox'
        input.name = key === 'flags' ? 'flags' : 'inventory'
        input.value = name
        input.checked = active.has(input.name + ':' + name)
        label.prepend(input)
        tests.append(label)
      }
    }
  }
  hour.oninput = tests.onchange = preview

  function title(index) {
    return index + 1 + ' · ' + (state.value[index].label || 'New line')
  }

  function render() {
    const line = selected()
    const count = state.value.length
    lines.replaceChildren(
      ...state.value.map((_, i) => {
        const choice = button(title(i), () => {
          state.index = i
          record()
          render()
          lines.children[i].focus()
        })
        choice.setAttribute('aria-pressed', state.index === i)
        return choice
      }),
    )
    field('number').textContent = 'Line ' + (state.index + 1) + ' of ' + count
    field('up').disabled = state.index === 0
    field('down').disabled = state.index === count - 1
    field('delete').disabled = count === 1
    field('add').disabled = count === 16
    for (const key of ['label', 'reason']) field(key).value = line[key] ?? ''
    for (const key of lists) field(key).value = line[key]?.join('\n') ?? ''
    field('start').value = line.hours?.[0] ?? ''
    field('end').value = line.hours?.[1] ?? ''
    conditions()
    preview()
  }

  for (const key of ['label', 'reason', ...lists, 'start', 'end']) {
    const input = field(key)
    input.oninput = () => {
      const line = selected()
      const text = input.value
      if (key === 'start' || key === 'end') {
        const hours = [field('start'), field('end')].map((el) =>
          el.value === '' ? null : el.valueAsNumber,
        )
        if (hours.every((n) => n === null)) delete line.hours
        else line.hours = hours
      } else if (lists.includes(key)) {
        const names = text
          .split('\n')
          .map((name) => name.trim())
          .filter(Boolean)
        if (names.length) line[key] = names
        else delete line[key]
      } else if (!text && key !== 'label') delete line[key]
      else line[key] = text
      lines.children[state.index].textContent = title(state.index)
      if (key === 'flags' || key === 'items') conditions()
      preview()
    }
    input.onchange = record
  }

  function update(index) {
    state.index = index
    render()
    record()
  }
  function move(offset) {
    const index = state.index + offset
    const [line] = state.value.splice(state.index, 1)
    state.value.splice(index, 0, line)
    update(index)
  }
  field('up').onclick = () => move(-1)
  field('down').onclick = () => move(1)
  field('add').onclick = () => {
    const last = state.value.at(-1)
    const fallback = !last.flags && !last.items && !last.hours
    const index = state.value.length - Number(fallback)
    state.value.splice(index, 0, { label: '' })
    update(index)
    field('label').focus()
  }
  field('delete').onclick = () => {
    state.value.splice(state.index, 1)
    update(Math.min(state.index, state.value.length - 1))
  }
  return { render, focus: () => field('label').focus() }
}
