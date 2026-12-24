import type { Input } from '../simulation/index.ts'

export interface GamepadOptions {
  /** Use a particular controller slot. Defaults to the first standard controller. */
  index?: number
  /** Stick deflection required for movement. Range [0, 1). */
  deadZone?: number
  axis?: number
  leftButton?: number
  rightButton?: number
  jumpButton?: number
  useButton?: number
  /** Vertical axis and buttons for climbing, and for diving while swimming. */
  diveAxis?: number
  upButton?: number
  downButton?: number
}

const left = 1,
  right = 2,
  jump = 4,
  use = 8,
  down = 16,
  up = 32
const all = left | right | jump | use | down | up

/** Sample once per frame. Queue short taps until the next fixed simulation tick. */
export function gamepad(signal: AbortSignal, options: GamepadOptions = {}) {
  const {
    index,
    deadZone = 0.3,
    axis = 0,
    leftButton = 14,
    rightButton = 15,
    jumpButton = 0,
    useButton = 2,
    diveAxis = 1,
    upButton = 12,
    downButton = 13,
  } = options
  if (!(Number.isFinite(deadZone) && deadZone >= 0 && deadZone < 1))
    throw new RangeError('Expected gamepad.deadZone in [0, 1)')
  for (const n of [
    index ?? 0,
    axis,
    leftButton,
    rightButton,
    jumpButton,
    useButton,
    diveAxis,
    upButton,
    downButton,
  ])
    if (!Number.isSafeInteger(n) || n < 0)
      throw new RangeError('Expected nonnegative gamepad slots, buttons and axes')

  let scan = true
  let active: number | undefined
  let held = 0,
    taps = 0,
    blocked = 0

  function reset() {
    held = taps = blocked = 0
    active = undefined
  }

  // An empty device list need not be allocated every frame. The browser signals
  // a new controller even if it only became visible on the first button press.
  function wake() {
    scan = true
  }
  window.addEventListener('gamepadconnected', wake, { signal })
  window.addEventListener(
    'gamepaddisconnected',
    (event) => {
      if (event.gamepad.index === active) reset()
      wake()
    },
    { signal },
  )

  function current() {
    try {
      const pads = navigator.getGamepads?.()
      if (pads)
        for (const pad of pads) {
          if (
            pad?.connected &&
            pad.mapping === 'standard' &&
            (index === undefined || pad.index === index)
          )
            return pad
        }
    } catch {
      // A frame without permission for controllers still supports keys and touch.
    }
  }

  function poll() {
    if (!scan) return
    const pad = current()
    if (!pad) {
      reset()
      scan = false
      return
    }
    if (active !== undefined && pad.index !== active) reset()
    active = pad.index
    const x = pad.axes[axis] ?? 0
    let next = 0
    if (x < -deadZone || pad.buttons[leftButton]?.pressed) next |= left
    if (x > deadZone || pad.buttons[rightButton]?.pressed) next |= right
    if (pad.buttons[jumpButton]?.pressed) next |= jump
    if (pad.buttons[useButton]?.pressed) next |= use
    const y = pad.axes[diveAxis] ?? 0
    if (y > deadZone || pad.buttons[downButton]?.pressed) next |= down
    // A stick pushed along the path strays upward, which is no wish to climb.
    if ((-y > deadZone && -y > Math.abs(x)) || pad.buttons[upButton]?.pressed) next |= up
    // Held controls must be released before they can act again after a pause.
    blocked &= next
    next &= ~blocked
    taps |= next & ~held
    held = next
  }

  function merge(input: Input) {
    input.left ||= !!((held | taps) & left)
    input.right ||= !!((held | taps) & right)
    input.held ||= !!(held & jump)
    input.jump ||= !!(taps & jump)
    input.use ||= !!(taps & use)
    input.down ||= !!((held | taps) & down)
    input.up ||= !!((held | taps) & up)
    taps = 0
  }

  function clear() {
    held = taps = 0
    blocked = all
    wake()
  }

  return { poll, merge, clear }
}
