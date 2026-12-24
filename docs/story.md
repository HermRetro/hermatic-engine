# Story and settlement

A story is plain data: quests, conversations, counted items, recipes, repairs and schedules. [Connect it to a game](#connect-a-game) and the simulation runs it. `createStory` also runs one on its own, for a custom host or an agent rehearsal. It has no clock, storage, rendering or simulation dependency. The same definition, initial save, commands and context produce the same results everywhere.

## A complete repair

The first choice starts a quest and lends a tool. Gathering supplies is repeatable. Crafting uses two boards and keeps the tool. Restoring the stall completes the quest and changes the maker's schedule.

```js
import { createStory } from '@hermretro/hermatic-engine/story'

const story = createStory({
  id: 'market',
  revision: 1,
  items: ['tool', 'board', 'shelf'],
  flags: ['open'],
  characters: [
    {
      id: 'maker',
      schedule: [
        { location: 'stall', activity: 'selling', when: { restored: ['stall'], hours: [8, 17] } },
        { location: 'home' },
      ],
    },
  ],
  locations: [
    { id: 'home' },
    {
      id: 'stall',
      restore: {
        label: 'Install the shelf',
        when: { relationships: { maker: 1 } },
        consume: { shelf: 1 },
        advance: { repair: 'install' },
        set: ['open'],
      },
    },
  ],
  quests: [
    {
      id: 'repair',
      steps: [
        { id: 'build', label: 'Make a shelf' },
        { id: 'install', label: 'Fit it to the stall' },
      ],
    },
  ],
  dialogues: [
    {
      id: 'request',
      label: 'Ask about the stall',
      when: { unless: ['open'] },
      nodes: [
        {
          id: 'offer',
          speaker: 'maker',
          text: 'Can you make a shelf?',
          choices: [
            {
              id: 'help',
              label: 'I can help.',
              advance: { repair: 'inactive' },
              relationships: { maker: 1 },
              give: { tool: 1 },
              next: 'thanks',
            },
            { id: 'later', label: 'Maybe later.' },
          ],
        },
        { id: 'thanks', speaker: 'maker', text: 'Take this tool.' },
      ],
    },
  ],
  actions: [{ id: 'gather', label: 'Collect a board', give: { board: 1 } }],
  recipes: [
    {
      id: 'shelf',
      label: 'Make a shelf',
      when: { items: { tool: 1 } },
      consume: { board: 2 },
      give: { shelf: 1 },
      advance: { repair: 'build' },
    },
  ],
})

const day = { hour: 10, weather: 'clear' }
story.act({ type: 'talk', id: 'request' }, day)
const help = story.line(day).choices[0]
story.act(help.command, day)
story.act({ type: 'leave' })
story.act({ type: 'action', id: 'gather' })
story.act({ type: 'action', id: 'gather' })
story.act({ type: 'craft', id: 'shelf' })
story.act({ type: 'restore', id: 'stall' })

console.log(story.quest('repair')) // complete
console.log(story.count('tool')) // 1
console.log(story.schedule('maker', day)) // { location: 'stall', activity: 'selling' }
```

## Authoring rules

TypeScript authors can use `satisfies StoryDefinition`. For JSON, `validateStory(data)` returns an empty array or the first diagnostic with a field path. `createStory` checks the definition itself and throws `StoryDataError` on invalid data. Use nonblank IDs, unique within each collection. Declare all items, flags, characters, locations and quests you reference. Give a character a `name` to show beside its lines. Authored data is copied at creation. To edit it, create a new instance.

Choices, actions, recipes and location repairs share these fields.

| Field           | Meaning                                                                                     |
| --------------- | ------------------------------------------------------------------------------------------- |
| `when`          | All conditions must pass. Omit to allow any state.                                          |
| `consume`       | Require and subtract each listed item count.                                                |
| `give`          | Add each listed item count after consumption. Recipes require both ingredients and outputs. |
| `set`, `clear`  | Lists of persistent flag IDs to enable or disable.                                          |
| `relationships` | Signed integer changes by character ID. Scores start at zero.                               |
| `advance`       | Map quest IDs to the **current** stage required. Each advances one step on success.         |

Quests start at `inactive`. Advancing from there enters the first step. Advancing from the last step enters `complete`. Both names are reserved. An outdated stage blocks the entire command, including any rewards. A location's `restore` rule runs only once. For other one-time rewards, gate on a stage or use `when: { unless: ['claimed'] }` with `set: ['claimed']`.

In `when`, use `flags` for required flags, `unless` for forbidden flags, `restored` for repaired locations and `quests` for exact stages. `items` and `relationships` are minimums. Item counts are positive safe integers. Requirements and consumption both test the original stack, so requiring three and consuming two leaves at least one. A missing item, bad stage or unsafe arithmetic leaves everything unchanged.

`hours: [20, 6]` includes 20:00 through just before 06:00. Context hours are in [0, 24), with fractions allowed. An end of 24 is valid. `weather` compares an exact string. Time and weather conditions fail when their input is absent. `schedule(id, context)` returns the first matching location and optional activity, or `null`. Put a fallback last.

## Commands and inspection

- `check(command, context)` previews one command. `act(command, context)` checks it again and applies it once. Both return `{ ok: true }` or `{ ok: false, reason }`. The first blocker includes a code and, for item, score and stage checks, the ID, required value and actual value.
- `talk` checks the dialogue's `when` and opens its first node. Render `line(context)` and send the chosen option's command, for example `{ type: 'choose', id: 'request', node: 'offer', choice: 'help' }`. Only choices for the current dialogue and node can run. A choice without `next` closes the conversation. `leave` closes any node, including one without choices. Previous effects remain. Other commands are blocked while talking.
- `inspect(context)` returns JSON-ready state, the current line, options with commands and blockers, quest labels and scheduled characters. It includes all story options in scope. The host controls physical reach, visibility and permissions. Call it when opening a menu or after a relevant story or context change. Reuse the result until a command, schedule boundary, weather change or save load invalidates it. Each inspection builds a detached snapshot of the entire story. For frequent queries use `check`, `count`, `relationship`, `quest`, `hasFlag`, `isRestored` or a single character's `schedule`.

## Connect a game

Give the definition to the game and name its commands on world entities. The simulation then runs the story, mirrors its progress into the world and saves both together. [The shell](shell.md), Studio's playtest, the native player and the scripted tools all play it.

```js
import { mount } from '@hermretro/hermatic-engine/shell'
import world from './world.json'
import story from './story.json'

mount(document.querySelector('main'), world, { story })
```

An entity offers commands through `data.hermatic.story` in [authored data](authoring.md). List `talk`, `action`, `craft` or `restore` commands in order of preference. The first one the story allows becomes the prompt, with the command's label.

```json
{
  "id": "maker",
  "surface": "street",
  "x": 90,
  "kind": "npc",
  "data": {
    "hermatic": {
      "story": [
        { "type": "talk", "id": "request" },
        { "type": "talk", "id": "thanks" }
      ]
    }
  }
}
```

- A command blocked by a missing item, a relationship score, the hour or the weather shows a locked prompt with the reason, such as `Requires 2 board`. A command blocked by progress, such as a flag or a quest stage, is skipped. An entity with nothing to offer has no prompt.
- Using a `talk` prompt opens the conversation. The player stands still until it ends, while time keeps passing. The villager who is speaking stands still until the conversation ends. The shell shows the speaker's `name`, the line and its replies. A reply the story blocks is shown but cannot be chosen. A line without open replies gets a Continue button.
- Story flags and items the player holds also count as [simulation](simulation.md) flags, and held items as inventory. A door with `"requires": ["open"]` opens when the story sets `open`, and closes again if the story clears it. Use different names for story flags and for the world's own `grants`.
- Story flags, held items and restored locations also drive entity [states](authoring.md#states). A stall can light its lamps with `{ "when": { "restored": ["stall"] }, "set": { "lit": true } }`.
- The entity's own `requires`, `when`, `grants` and links still apply, so a door can also offer a story action that acts as its key.
- The world's rewards do not reach the story. Count a supply the story needs with a story action on the entity that hands it out.

`validate --config game.mjs` and `world_validate` check the story against the world. An entity that offers a command the story does not define is the error `unknown-story-command`, since the game would refuse to start. A character with a schedule and no entity of the same ID gets the warning `unshown-schedule`. A scheduled location can be off the map, such as a home nobody visits.

Outside the shell, pass the definition as `story` to `projectOptions` or `createSimulation`. Read progress from `sim.story`, which offers every query on this page. Send replies as input with `sim.step({ choose: 'help' })` and `sim.step({ leave: true })`, so a recorded run repeats them. A used prompt carries its command in `action.story`, and each command the story accepts arrives as a `story` event.

The simulation save holds the story's snapshot in `story`. A snapshot contains the save format version, story ID, authored revision (default 1), progress and conversation cursor. Loading checks the whole snapshot before any progress changes. A save from before the game had a story starts the story afresh. Bump `revision` for incompatible changes and translate older saves in the simulation's `migrateSave` hook. A standalone story takes the same hook as `createStory(definition, { migrateSave })`, which runs on every load of a snapshot with the same story ID. Return current saves unchanged.

For example, if revision 2 stored the board count in a separate field and revision 3 uses the inventory, register the conversion when creating the story.

```js
const story = createStory(definition, {
  migrateSave(data) {
    if (data.revision !== 2) return data
    const { planks, ...rest } = data
    return { ...rest, revision: 3, items: { ...rest.items, board: planks } }
  },
})
```
