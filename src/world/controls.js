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
  let direction = null,
    frames = 0
  const buttons = all('[data-key]')
  const active = (key) => [...held.values()].includes(key)
  function highlight() {
    for (const button of buttons) button.classList.toggle('down', active(button.dataset.key))
  }
  function press(id, key) {
    if (!active(key)) taps.add(key)
    held.set(id, key)
    if (key === 'left' || key === 'right') {
      direction = key
      frames = 6
    }
    highlight()
  }
  function release(id) {
    if (!held.delete(id)) return
    if (active('left') || active('right')) frames = 0
    highlight()
  }
  function clear() {
    held.clear()
    frames = 0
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
    if (document.querySelector('dialog[open]')) return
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
      if (!e.detail) {
        press('keyboard', button.dataset.key)
        release('keyboard')
      }
    }
  }
  return {
    clear,
    interact() {
      taps.add('use')
    },
    read() {
      let move = frames > 0 ? direction : null
      for (const key of held.values()) if (key === 'left' || key === 'right') move = key
      if (frames > 0) frames--
      const input = {
        left: move === 'left',
        right: move === 'right',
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
