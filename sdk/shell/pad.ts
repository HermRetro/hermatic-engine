const UP = 12
const DOWN = 13
const LEFT = 14
const RIGHT = 15

export interface MenuPad {
  /** Move focus back or forward among the open card's buttons. */
  move(step: -1 | 1): void
  /** The bottom face button. */
  confirm(): void
  /** The right face button. */
  back(): void
  /** Start. */
  menu(): void
}

/** Let a standard controller work the cards and menus, which the game's own controls leave alone. */
export function menuPad(signal: AbortSignal, slot: number | undefined, on: MenuPad) {
  let request = 0
  let held = 0

  function sample() {
    request = 0
    let pad: Gamepad | null | undefined
    try {
      pad = navigator
        .getGamepads?.()
        .find(
          (p) => p?.connected && p.mapping === 'standard' && (slot === undefined || p.index === slot),
        )
    } catch {
      /* A frame without permission for controllers still has keys and touch. */
    }
    if (!pad) {
      held = 0
      return
    }
    const y = pad.axes[1] ?? 0
    const x = pad.axes[0] ?? 0
    const down = (button: number) => !!pad.buttons[button]?.pressed
    let next = 0
    if (down(UP) || down(LEFT) || y < -0.5 || x < -0.5) next |= 1
    if (down(DOWN) || down(RIGHT) || y > 0.5 || x > 0.5) next |= 2
    if (down(0)) next |= 4
    if (down(1)) next |= 8
    if (down(9)) next |= 16
    const pressed = next & ~held
    held = next
    if (pressed & 1) on.move(-1)
    if (pressed & 2) on.move(1)
    if (pressed & 4) on.confirm()
    if (pressed & 8) on.back()
    if (pressed & 16) on.menu()
    if (!signal.aborted) request = requestAnimationFrame(sample)
  }
  // Sample only while a controller is attached. The browser announces one on its first press.
  function wake() {
    if (!request && !signal.aborted) request = requestAnimationFrame(sample)
  }
  window.addEventListener('gamepadconnected', wake, { signal })
  signal.addEventListener('abort', () => cancelAnimationFrame(request))
  wake()
}
