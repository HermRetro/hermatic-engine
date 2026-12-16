import { frameAt } from '../../lib/art/index.js'
import { HZ } from '../../lib/simulation/index.js'
import { button, element, find } from './ui.js'
import { drawingSurface, thumbnail } from './pixels.js'
import { scene } from './scene.js'

function blank(width, height) {
  return Array(height).fill('.'.repeat(width))
}

export function newSprite() {
  return {
    colors: { a: 'sunlit', b: 'foam', c: 'leaf', d: 'stone', e: 'soil', f: 'deep', g: '#ff916e' },
    frames: [blank(16, 16)],
    ticks: 12,
  }
}

// Match the runtime anchor even across odd/even width changes.
function resize(rows, width, height) {
  const left = Math.floor(width / 2) - Math.floor(rows[0].length / 2)
  return blank(width, height).map((empty, y) => {
    const source = rows[y + rows.length - height]
    if (!source) return empty
    const row = left >= 0 ? '.'.repeat(left) + source : source.slice(-left)
    return row.padEnd(width, '.').slice(0, width)
  })
}

export function spriteEditor({ map, entity, state, record, check }) {
  const preview = scene(map, entity, 'entityArtists')
  const swatches = find('swatches')
  const picker = find('ink')
  const rgb = find('rgb')
  const theme = find('theme-color')
  const frames = find('frames')
  const width = find('pixel-width')
  const height = find('pixel-height')
  const ticks = find('ticks')
  const animate = find('animate')
  const current = () => state.value.frames[state.index]
  const inks = () => state.value.colors
  const colors = () =>
    Object.fromEntries(
      Object.entries(inks()).map(([key, value]) => [
        key,
        value.startsWith('#') ? value : preview.palette[value],
      ]),
    )
  let ink = Object.keys(inks())[0]
  let animation
  let start

  function show(rows) {
    const palette = colors()
    preview.draw(({ pixels }, { x, y, dir }) => {
      pixels.sprite(rows, palette, x - Math.floor(rows[0].length / 2), y - rows.length, dir === -1)
    }, rows.length / 2)
  }
  function play(now) {
    const { frames, ticks = 12 } = state.value
    const tick = ((now - start) * HZ) / 1000
    const frame = frameAt(frames, tick, ticks)
    if (frame !== animation.frame) {
      show(frame)
      animation.frame = frame
    }
    animation.id = requestAnimationFrame(play)
  }
  function stop() {
    if (animation) cancelAnimationFrame(animation.id)
    animation = null
    animate.textContent = 'Play animation'
  }
  animate.onclick = () => {
    if (animation) {
      stop()
      show(current())
    } else {
      animate.textContent = 'Stop animation'
      animation = {}
      start = performance.now()
      play(start)
    }
  }
  const surface = drawingSurface({
    state,
    record,
    colors,
    ink: () => ink,
    pick: selectColor,
    preview() {
      stop()
      show(current())
      thumbnail(frames.children[state.index].querySelector('canvas'), current(), colors())
      removeColor.disabled = !canRemove()
    },
  })

  const removeColor = find('remove-color')
  function canRemove() {
    return (
      Object.keys(inks()).length > 1 &&
      !state.value.frames.some((frame) => frame.some((row) => row.includes(ink)))
    )
  }
  function selectColor(key) {
    ink = key
    theme.value = inks()[ink].startsWith('#') ? '' : inks()[ink]
    // Trusted game palettes can use CSS colors. Resolve the displayed
    // swatch for RGB controls without replacing the saved theme reference.
    let color = colors()[ink]
    if (!/^#[0-9a-f]{6}$/i.test(color)) {
      const swatch = swatches.querySelector('[data-key="' + key + '"] canvas')
      const pixel = swatch.getContext('2d').getImageData(0, 0, 1, 1).data
      color = '#' + Array.from(pixel.slice(0, 3), (n) => n.toString(16).padStart(2, '0')).join('')
    }
    picker.value = rgb.value = color
    find('color-key').textContent = 'Key ' + ink
    removeColor.disabled = !canRemove()
    for (const node of swatches.querySelectorAll('[data-key]'))
      node.setAttribute('aria-pressed', node.dataset.key === ink)
    check()
  }
  theme.add(new Option('Custom RGB', ''))
  for (const name of Object.keys(preview.palette)) theme.add(new Option(name, name))
  theme.onchange = () => {
    inks()[ink] = theme.value || picker.value
    update()
  }
  picker.oninput = rgb.oninput = ({ target }) => {
    if (target.validity.valid) {
      inks()[ink] = target.value
      render(false)
    } else check()
  }
  picker.onchange = rgb.onchange = record
  removeColor.onclick = () => {
    delete inks()[ink]
    update()
  }

  function palette() {
    const resolved = colors()
    for (const [key, value] of Object.entries(inks())) {
      let swatch = swatches.querySelector('[data-key="' + key + '"]')
      if (!swatch) {
        swatch = button('', () => {
          selectColor(key)
          surface.choose('draw')
        })
        swatch.append(element('canvas'))
        swatch.dataset.key = key
        swatches.append(swatch)
      }
      thumbnail(swatch.firstChild, [key], resolved)
      swatch.title = key + ' · ' + value
      swatch.setAttribute('aria-label', 'Color ' + key + ' · ' + value)
    }
    for (const node of swatches.querySelectorAll('[data-key]'))
      if (!Object.hasOwn(inks(), node.dataset.key)) node.remove()
    add.disabled = Object.keys(inks()).length === 16
    if (swatches.lastChild !== add) swatches.append(add)
    selectColor(Object.hasOwn(inks(), ink) ? ink : Object.keys(inks())[0])
  }
  const add = button(
    '',
    () => {
      ink = [...'abcdefghijklmnopq'].find((key) => !Object.hasOwn(inks(), key))
      inks()[ink] = '#ffffff'
      update()
      surface.choose('draw')
      picker.focus()
    },
    'plus',
  )
  add.title = 'Add color'
  add.setAttribute('aria-label', add.title)

  function timeline() {
    const count = state.value.frames.length
    while (frames.children.length > count) frames.lastChild.remove()
    for (const [index, rows] of state.value.frames.entries()) {
      let item = frames.children[index]
      if (!item) {
        item = button('', () => update(index))
        item.append(element('canvas'), element('span', String(index + 1)))
        item.setAttribute('aria-label', 'Frame ' + (index + 1))
        frames.append(item)
      }
      thumbnail(item.firstChild, rows, colors())
      item.setAttribute('aria-pressed', index === state.index)
    }
    animate.disabled = find('delete-frame').disabled = count === 1
    find('duplicate').disabled = find('blank').disabled = count === 8
    find('earlier').disabled = state.index === 0
    find('later').disabled = state.index === count - 1
  }
  function render(reset = true) {
    stop()
    if (reset || width.validity.valid) width.value = current()[0].length
    if (reset || height.validity.valid) height.value = current().length
    if (reset || ticks.validity.valid) ticks.value = state.value.ticks ?? 12
    find('speed').textContent = Number((HZ / (state.value.ticks ?? 12)).toFixed(2)) + ' fps'
    palette()
    timeline()
    surface.render()
    show(current())
  }
  function update(index = state.index) {
    state.index = index
    render(false)
    record()
  }
  function move(offset) {
    const list = state.value.frames
    const [frame] = list.splice(state.index, 1)
    list.splice(state.index + offset, 0, frame)
    update(state.index + offset)
  }
  find('earlier').onclick = () => move(-1)
  find('later').onclick = () => move(1)
  find('delete-frame').onclick = () => {
    state.value.frames.splice(state.index, 1)
    update(Math.min(state.index, state.value.frames.length - 1))
  }
  function insert(frame) {
    state.value.frames.splice(state.index + 1, 0, frame)
    update(state.index + 1)
  }
  find('duplicate').onclick = () => insert(current().slice())
  const empty = () => blank(current()[0].length, current().length)
  find('blank').onclick = () => insert(empty())
  find('clear').onclick = () => {
    state.value.frames[state.index] = empty()
    update()
  }
  find('flip').onclick = () => {
    state.value.frames[state.index] = current().map((row) => [...row].reverse().join(''))
    update()
  }
  ticks.onchange = () => {
    if (ticks.validity.valid) {
      state.value.ticks = ticks.valueAsNumber
      render(false)
    }
    record()
  }
  for (const field of [width, height]) {
    field.onchange = () => {
      if (field.validity.valid) {
        const w = field === width ? width.valueAsNumber : current()[0].length
        const h = field === height ? height.valueAsNumber : current().length
        state.value.frames = state.value.frames.map((rows) => resize(rows, w, h))
        render(false)
      }
      record()
    }
  }
  return {
    render,
    busy: surface.busy,
    focus: surface.focus,
    dispose() {
      stop()
      preview.dispose()
    },
  }
}
