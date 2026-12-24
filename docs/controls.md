# Player controls

The [game shell](shell.md) mounts these controls for you. A custom page calls `play(canvas, simulation)` from `@hermretro/hermatic-engine/player` to enable them. Players can switch between keyboard, touch and a standard gamepad during a run. Press a controller button after opening the page if the controller has not appeared yet.

| Action   | Keyboard       | Touch control | Standard gamepad              |
| -------- | -------------- | ------------- | ----------------------------- |
| Move     | A / D or ← / → | Left / Right  | Left stick or directional pad |
| Jump     | Space, W or ↑  | Jump          | Bottom face button (0)        |
| Climb    | W / S or ↑ / ↓ | Up / Down     | Left stick or pad up / down   |
| Dive     | S or ↓         | Dive          | Left stick or pad down        |
| Interact | E or Enter     | Action prompt | Left face button (2)          |

Hold jump for a higher arc, or to rise while swimming. Dive only acts in water. At the foot of [stairs, a ladder or a lift](world.md#stairs-ladders-and-lifts) W and ↑ climb instead of jumping, and Space still jumps. Left and right also walk the stairs once on them, and a jump leaves them. The Up and Down buttons show only where they lead somewhere.

In a [conversation](story.md) under the shell, pick a reply with its number key, the arrow keys and Enter, a tap, or the directional pad and the bottom face button. Escape or the right face button (1) leaves. Start (9) opens and closes the pause menu, and the same controller buttons work the start card and the menu. A press starts a single jump or interaction, even if one display frame advances several simulation ticks. Left and right together cancel horizontal input. The player clears held controls when the window loses focus, the game pauses or the tab changes visibility. Release a held control before pressing again after resuming.

## Customize a game

Use `data-control="left"`, `right`, `up`, `down`, `jump` and `use` on accessible buttons in the game's control container. Set `touch-action: none` on the buttons to keep browser gestures from interrupting a held press. Pass the container as `root`. The keyboard listener ignores editable fields, focused buttons and modified shortcuts.

```js
import { play } from '@hermretro/hermatic-engine/player'

const player = play(canvas, simulation, {
  root: document.querySelector('main'),
  gamepad: {
    deadZone: 0.4,
    jumpButton: 0,
    useButton: 1,
  },
})
```

A gamepad uses the first connected device with a standard mapping. To choose one controller, set its zero-based `index`. Horizontal movement uses `axis` 0, `leftButton` 14 and `rightButton` 15 by default. Climbing and diving use `diveAxis` 1, `upButton` 12 and `downButton` 13. A stick climbs only when it points more up than sideways. The stick must move past `deadZone` in either direction. Choose a value from 0 up to, but excluding, 1. Increase the default of 0.3 for a drifting stick. Axis, slot and button numbers must be nonnegative integers.

Set `gamepad: false` to disable controller polling. Keyboard and touch remain usable if the browser cannot expose controllers. Test the actual game in its target browser or wrapper to confirm the mapping and device permissions.

## Replay and automation

Provide `input(tick)` to replace all built-in controls, or record copies of the inputs with `onStep`. Both callbacks receive the tick number from before the input was applied. For an exact replay start a fresh simulation with the same map, options and initial save. Represent rest as `{ waitHours: 6 }` in the input log. Changes outside the input stream, such as calling `setHour` directly, must be reproduced separately.

```js
const log = []
const player = play(canvas, simulation, {
  onStep(tick, buttons) {
    log[tick] = buttons
  },
})

// After recording, release the listeners before mounting the replay.
player.dispose()
play(canvas, freshSimulation, { input: (tick) => log[tick] ?? {} })
```

For long sessions, stream the recorded inputs or group repeated samples instead of keeping every tick in memory. The [CLI](cli.md) can run short JSON scenarios with no display.
