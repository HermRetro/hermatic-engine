# Story and settlement

Use `createStory` once per playthrough. It reads plain data, indexes each command by ID and owns the resulting progress. There is no clock, storage, rendering or simulation dependency. The same definition, initial save, commands and context produce the same results in a game or an agent test.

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

TypeScript authors can use `satisfies StoryDefinition`. For JSON, `validateStory(data)` returns an empty array or the first diagnostic with a field path. `createStory` checks the definition itself and throws `StoryDataError` on invalid data. Use nonblank IDs, unique within each collection. Declare all items, flags, characters, locations and quests you reference. Authored data is copied at creation. To edit it, create a new instance.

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

Keep definitions and entity-to-command bindings in the game. A simulation behavior may run repeatedly, so use only `check` to decide its prompt. After a successful use, dispatch once with the environment that produced the prompt. For example, bind a repeatable entity labeled “Collect a board” to the gathering action.

```js
function use(sim, story) {
  const { hour, weather } = sim.environment
  const action = sim.step({ use: true })
  if (action?.id === 'board-stack' && !action.locked) {
    return story.act({ type: 'action', id: 'gather' }, { hour, weather })
  }
}
```

Use story counts for consumable supplies. The simulation's pickup set tracks unique pickups independently. Resolve appointment locations to game anchors and use `isRestored(id)` to select scenery. Recheck schedules when time, weather or progress changes. No per-tick update is needed.

Store `JSON.stringify({ simulation: sim.save(), story: story.save() })` in the host's save slot. Restore parsed story data with `story.load(data.story)`. A snapshot contains the save format version, story ID, authored revision (default 1), progress and conversation cursor. It excludes the definition and external clock. Loading validates the complete snapshot before replacing state. Bump `revision` for incompatible changes. The optional `migrateSave` hook runs on every load of a snapshot with the same story ID. Return current saves unchanged. A foreign ID, thrown error or invalid migration result leaves live state intact. For an atomic combined load, load both parts into fresh instances before swapping them in.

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
