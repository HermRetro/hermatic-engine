import type { Input } from '../simulation/index.ts'
import { gamepad, type GamepadOptions } from './gamepad.ts'

const keys = new Map([
  ['ArrowLeft', 'left'],
  ['KeyA', 'left'],
  ['ArrowRight', 'right'],
  ['KeyD', 'right'],
  ['Space', 'jump'],
  ['ArrowUp', 'up'],
  ['KeyW', 'up'],
  ['ArrowDown', 'down'],
  ['KeyS', 'down'],
  ['KeyE', 'use'],
  ['Enter', 'use'],
])

// Track each touch/key separately so lifting one finger cannot release another.
// The up keys jump as well, wherever `climbs` finds nothing to climb.
export function controls(
  root: HTMLElement,
  signal: AbortSignal,
  options?: false | GamepadOptions,
  climbs: () => boolean = () => false,
) {
  const pad = options === false ? undefined : gamepad(signal, options)
  let focused = true
  const held = new Map<string | number, string>()
  const taps = new Set<string>()
  function active(action: string) {
    for (const value of held.values()) if (value === action) return true
    return false
  }
  const press = (id: string | number, action: string) => {
    if (!active(action)) taps.add(action)
    held.set(id, action)
  }
  const clear = () => {
    pad?.clear()
    held.clear()
    taps.clear()
  }
  window.addEventListener(
    'keydown',
    (event) => {
      if (event.key === 'Meta') clear()
      if (event.altKey || event.ctrlKey || event.metaKey || event.defaultPrevented) return
      if (
        event.target instanceof HTMLElement &&
        (event.target.isContentEditable || event.target.closest('input, textarea, select, button'))
      )
        return
      const key = keys.get(event.code)
      if (!key) return
      event.preventDefault()
      if (!event.repeat) press(event.code, key)
    },
    { signal },
  )
  window.addEventListener('keyup', (event) => held.delete(event.code), { signal })
  window.addEventListener(
    'blur',
    () => {
      focused = false
      clear()
    },
    { signal },
  )
  window.addEventListener(
    'focus',
    () => {
      focused = true
    },
    { signal },
  )

  for (const button of root.querySelectorAll<HTMLElement>('[data-control]')) {
    const action = button.dataset.control!
    button.addEventListener(
      'pointerdown',
      (event) => {
        if (event.button !== 0) return
        event.preventDefault()
        button.setPointerCapture(event.pointerId)
        press(event.pointerId, action)
      },
      { signal },
    )
    const release = (event: PointerEvent) => held.delete(event.pointerId)
    button.addEventListener('pointerup', release, { signal })
    button.addEventListener('pointercancel', release, { signal })
    button.addEventListener('lostpointercapture', release, { signal })
    button.addEventListener(
      'click',
      (event) => {
        if (!event.detail) taps.add(action)
      },
      { signal },
    )
  }

  const input: Input = {}
  function read() {
    input.left = active('left') || taps.has('left')
    input.right = active('right') || taps.has('right')
    const jumps = !climbs()
    input.jump = taps.has('jump') || (jumps && taps.has('up'))
    input.held = active('jump') || (jumps && active('up'))
    input.up = active('up') || taps.has('up')
    input.down = active('down') || taps.has('down')
    input.use = taps.has('use')
    taps.clear()
    pad?.merge(input)
    return input
  }
  function poll() {
    if (focused) pad?.poll()
  }
  return { clear, read, poll }
}
