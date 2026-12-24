# Game shell

`mount(root, world)` from `@hermretro/hermatic-engine/shell` turns one element into a complete game page. It builds the stage, starts the simulation and player, and supplies the interface every exploration game needs. New games use it by default.

```js
import { mount } from '@hermretro/hermatic-engine/shell'
import world from './world.json'

mount(document.querySelector('main'), world)
```

The shell provides these parts.

| Part       | Behavior                                                                                                           |
| ---------- | ------------------------------------------------------------------------------------------------------------------ |
| Stage      | A 270 pixel tall canvas scaled by whole device pixels. It shows 280 to 480 game pixels across                      |
| Start card | The title with Play, or Continue and New game when a save exists. Its press also unlocks sound                     |
| Plaque     | The current region name and an optional objective line                                                             |
| Prompt     | The nearest action as a button. A locked action has a dashed border and explains itself when tried                 |
| Message    | One line of text that times out or ends when the player turns to another prompt                                    |
| Talk       | The open [story](story.md) conversation with the speaker, the line and its replies, clear of the speaker           |
| Climb      | The key that climbs from here and where it leads, or why it does not. Hidden everywhere else                       |
| Touch pad  | Left, right and jump buttons on touch devices, Up and Down at a climb and Dive while swimming                      |
| Pause menu | Escape, Start or the pause button. Shows a hint, carried items, the save status, Resume and New game               |
| Saves      | Browser storage on each successful action, every 10 seconds, on pause and when the page is hidden                  |
| Sound      | A [soundscape](soundscape.md#games-on-the-shell) of score, weather, animals and footsteps with a remembered toggle |

The stage stays at a whole number of device pixels per game pixel, so every pixel has the same size at any window size. Leftover space takes the `--hm-ink` color. Keep every region at least 480 pixels wide so the widest view stays inside its bounds.

## Add game copy

Pass trusted hooks beside the world. `simulation` and `art` take the same options as [the simulation](simulation.md) and [the renderer](art.md), merged over the world's [authored data](authoring.md). The shell keeps its own event listener, so an `onEvent` hook still runs.

```js
const shell = mount(document.querySelector('main'), world, {
  title: 'Tidelight',
  objective: (sim) => (sim.flags.has('lens') ? 'Light the lamp' : 'Find the lens'),
  hint: (sim) => (sim.environment.night ? 'The lamp room opens after dusk.' : undefined),
  onAction(action, shell) {
    if (action.id === 'keeper' && !action.locked) shell.say('Mind the tide on your way back.', 'keeper')
  },
})
```

`onAction` runs after the built-in cue, message and save for every use of a prompt, including locked ones. Check `action.locked` before describing a success. `say(text, about, seconds)` shows a line for 6 seconds by default. Name the entity it concerns in `about` to end the line when the player turns to another prompt.

With a `story`, the plaque shows the current step of the first quest under way, a line reports each item received, and the pause menu lists what the player carries. New game asks once before erasing.

A person can be on the way somewhere when the player speaks to them. The prompt and the conversation carry a small tail that points at them on every frame, while the buttons stay where they are for a finger, a mouse or a controller's focus. Each line of a conversation settles once: over the foot of the scene, under the plaques or, on a tall page, below the scene in place of the touch pad, whichever leaves the speaker in view. The speaker is the entity bound to the line's character through [`actor`](story.md#people-with-a-day), or else the one whose prompt was used.

The returned shell exposes `simulation`, `say`, `save()`, `pause()` and `dispose()`. `save()` returns false when storage is unavailable. Call `dispose()` before mounting another game in the same element.

| Option      | Default              | Use                                                                    |
| ----------- | -------------------- | ---------------------------------------------------------------------- |
| `title`     | The page title       | Start card heading and canvas label                                    |
| `save`      | `<world id>.save.v1` | Storage key. Use `false` to keep progress for one visit only           |
| `start`     | `true`               | Use `false` to begin at once from your own menu. Sound then starts off |
| `gamepad`   | Standard mapping     | The same [gamepad options](controls.md) as the player, or `false`      |
| `story`     | None                 | A [story definition](story.md) to run, show and save                   |
| `ecology`   | None                 | [Seasons and habitats](ecology.md) to run, draw and save               |
| `objective` | The current quest    | One line under the place name, read every frame                        |
| `hint`      | None                 | One paragraph in the pause menu, read when it opens                    |

## Saves

The stored document is `{ "format": 1, "simulation": … }` holding one [simulation save](simulation.md), which includes the progress of the story and the ecology. The simulation recovers the player's position after terrain or movement changes. A document it still cannot read moves to `<key>.unreadable` and the game starts again with a message. The sound preference lives at `<key>.sound`. Change the key when a new release must not resume old progress. Local files and private windows may share or discard storage, so a hosted game or [installed app](pwa.md) is the reliable place for progress.

## Restyle

Set custom properties on the root element. The interface text scales with the stage.

```css
main {
  --hm-ink: #101f2b; /* page and menu background */
  --hm-panel: #112631ed; /* plaque, prompt and button fill */
  --hm-text: #fff2ce;
  --hm-accent: #ffde98; /* borders and key caps */
  --hm-shade: #162129; /* drop shadow under panels */
  --hm-press: #396354; /* pressed button */
}
```

Every part has a stable class for larger changes, such as `.hm-plaque`, `.hm-objective`, `.hm-message`, `.hm-story`, `.hm-action`, `.hm-climb`, `.hm-pad`, `.hm-start` and `.hm-menu`. Add your own elements inside the root for inventory or status displays and update them from `objective` or `onAction`.

A game that needs a different interface can still call [`play`](controls.md) with its own canvas and controls.
