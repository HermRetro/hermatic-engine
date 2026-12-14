import { all } from '../shared.js'

const bindings = new Map([
  ['KeyA', 'left'],
  ['ArrowLeft', 'left'],
  ['KeyD', 'right'],
  ['ArrowRight', 'right'],
  ['Space', 'jump'],
  ['ArrowUp', 'up'],
  ['KeyW', 'up'],
  ['KeyE', 'use'],
  ['KeyS', 'drop'],
  ['ArrowDown', 'drop'],
])

export function controls(restart, pause, map) {
  const held = new Map()
  const taps = new Set()
  const buttons = all('[data-key]')
  const active = (key) => [...held.values()].includes(key)
  function highlight() {
    for (const button of buttons) button.classList.toggle('down', active(button.dataset.key))
  }
  function press(id, key) {
    if (!active(key)) taps.add(key)
    held.set(id, key)
    highlight()
  }
  function release(id) {
    if (held.delete(id)) highlight()
  }
  function clear() {
    held.clear()
    taps.clear()
    highlight()
  }
  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return
    if (e.code === 'Space' && e.target instanceof HTMLButtonElement) return
    if (!e.repeat && e.code === 'KeyR') restart()
    if (!e.repeat && e.code === 'KeyM') map()
    if (e.code === 'Escape') {
      e.preventDefault()
      if (!e.repeat) pause()
    }
    const key = bindings.get(e.code)
    if (!key) return
    e.preventDefault()
    if (!e.repeat) press(e.code, key)
  })
  document.addEventListener('keyup', (e) => release(e.code))
  for (const button of buttons) {
    button.onpointerdown = (e) => {
      if (e.button !== 0) return
      e.preventDefault()
      button.setPointerCapture(e.pointerId)
      press(e.pointerId, button.dataset.key)
    }
    button.onlostpointercapture =
      button.onpointercancel =
      button.onpointerup =
        (e) => release(e.pointerId)
    button.oncontextmenu = (e) => e.preventDefault()
    button.onclick = (e) => {
      if (!e.detail) taps.add(button.dataset.key)
    }
  }
  return {
    clear,
    read() {
      const input = {
        left: active('left') || taps.has('left'),
        right: active('right') || taps.has('right'),
        up: active('up') || taps.has('up'),
        upTap: taps.has('up'),
        use: taps.has('use'),
        jump: taps.has('jump'),
        held: active('jump'),
        drop: taps.has('drop'),
      }
      taps.clear()
      return input
    },
  }
}
