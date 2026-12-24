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

`hours: [20, 6]` includes 20:00 through just before 06:00. Context hours are in [0, 24), with fractions allowed. An end of 24 is valid. `weather` is one name or a list of which any one will do, and `night` is true or false. A schedule entry or a bark can also ask for a list of `season` names and for `snow`. Conditions on the time, the weather or the season fail when their input is absent. `schedule(id, context)` returns the first entry that holds with its location, activity and job, or else the character's `home`, or `null`. Put a fallback last.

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
- Name an `actor` for each character and the entity [lives the schedule](#people-with-a-day) on the map.
- The world's rewards do not reach the story. Count a supply the story needs with a story action on the entity that hands it out.

`validate` and `world_validate` check the `story.json` beside the world, or the story of a `--config` module, against the world. An entity that offers a command the story does not define is the error `unknown-story-command`, since the game would refuse to start. A character with a schedule and nobody on the map to walk it gets the warning `unshown-schedule`. [People with a day](#people-with-a-day) have checks of their own.

## People with a day

Bind a character to a world entity with `actor` and give each location a `spot`. The entity then follows the schedule. It walks between places along the surfaces and through the doors, stairs and lifts the player uses, and stands where its day has it whether or not anyone is watching.

```json
{
  "characters": [
    {
      "id": "wick",
      "name": "Wick",
      "actor": "lamplighter",
      "home": "cottage",
      "schedule": [
        {
          "when": { "hours": [18, 20] },
          "location": "pier-end",
          "activity": "stand",
          "affects": { "kind": "lamp", "set": { "lit": true } }
        },
        {
          "when": { "hours": [6, 8] },
          "location": "pier-end",
          "activity": "stand",
          "affects": { "kind": "lamp", "set": { "lit": false } }
        },
        { "when": { "hours": [8, 16], "weather": "rain" }, "location": "inn", "activity": "read" },
        { "when": { "hours": [8, 16] }, "location": "bench", "activity": "fish" }
      ],
      "barks": [
        { "text": "The light goes early these days.", "when": { "hours": [16, 20] } },
        { "text": "Any catch, Mara?", "with": "mara" }
      ]
    }
  ],
  "locations": [
    { "id": "pier-end", "spot": { "surface": "pier", "x": 760 } },
    { "id": "bench", "spot": { "entity": "bench" } },
    { "id": "inn", "spot": { "surface": "taproom", "x": 140 } },
    { "id": "cottage", "spot": { "surface": "cottage-floor", "x": 90 } }
  ]
}
```

- `actor` is the ID of an entity, usually an `npc`. Each character needs an entity of their own. Place the entity where the person belongs when nothing else is known. It keeps its prompt, [look](authoring.md#looks) and story commands wherever it goes.
- `spot` is `{ "entity": id }` or `{ "surface": id, "x": n }`. Put it in the room itself, not at the door outside. People who share a spot stand 20 pixels apart and face each other, so leave some room around it. Someone who comes to `sit`, `sleep`, `serve` or `cook` takes a free place at the [furniture](world.md#furniture) within 48 pixels. A second person at a `bed` lies on the floor beside it, so give each their own, or let two share a `bunk`. A spot in water deeper than 5 pixels is out of reach.
- `home` is the location for every hour the schedule leaves open. Indoors at night a person sleeps there unless an entry says otherwise. Without a home they go back to where their entity is placed.
- People walk 48 pixels a second, which is 400 pixels in an hour of the default 240 second day, and hurry at 72 in rain. They leave when an entry starts. When the walk would take more than half of the entry's hours they set off early. They look at the clock and the sky every quarter of an hour, and at the exact start and end of an entry's hours.
- `requires` and `when` on a door or a flight do not stop them. People have keys to their own doors.
- `activity` is any text. The ones with a pose are `stand`, `sit`, `sleep`, `fish`, `mend`, `sweep`, `cook`, `serve`, `read`, `play-music`, `lean`, `carry`, `chop`, `tend`, `paint` and `wave`.
- A person within 40 pixels of the player on the same surface turns and greets them. Someone on the way stops for up to four seconds and then walks on. A sleeper does not wake.
- `barks` are things a person says in passing, up to 60 characters each. Give one a `when`, or `with` the character it is said to, who must be within 48 pixels. One person in the region speaks at a time, chosen by the clock and the seed whoever is in view, and nobody does during a conversation.

**Jobs.** `affects` names the entities an entry works on, by `kind` or as a list of `entities`, and the `hidden`, `lit` or `variant` it sets. The work is done as the person reaches each one on the way to the location, with a short stop to reach up to it, or on arrival. `radius` is how near they must come, 24 pixels by default. Put the location past the last lamp of the row, and give nobody else a spot right under a lamp. The effect goes over any authored [state](authoring.md#states) and lasts for as long as the person stays on that entry, and after it until another entry undoes it or through the next day. So pair each round that lights the lamps with one that puts them out.

When a story command changes someone's day they walk to the new place from where they are.

`validate` checks all of this against the map.

| Code                                              | What to do                                                                                            |
| ------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `unknown-actor`, `unknown-spot`, `unknown-target` | Errors. Create the entity or surface, or correct the ID. A spot's x must be on its surface.           |
| `story-data` at an `actor`                        | An error. Two characters are bound to one entity.                                                     |
| `unplaced-location`                               | Give the location a spot. Until then the person waits at their entity.                                |
| `unreachable-spot`                                | Join the spot to the rest of the map with a way there and back. A solid block closes a path.          |
| `unwalkable-schedule`                             | The person has to leave before arriving. Allow more hours or bring the places closer.                 |
| `crowded-spot`                                    | Move the spot off a short ledge, or spread its visitors over the day.                                 |
| `shared-bed`                                      | Someone else has the bed. Give this person one of their own.                                          |
| `idle-job`                                        | The walks of the day miss this target, or every one. Move the location past them or raise the radius. |
| `ignored-roam`                                    | Remove `roam` from the entity. The schedule moves it.                                                 |
| `unknown-activity`                                | The person will just stand there. Use one of the activities above.                                    |
| `missing-season`, `unknown-weather`               | The entry or bark waits for a season without an ecology, or for weather there never is.               |
| `state-variant`, `unlit-kind`                     | The job sets a look its target does not have.                                                         |
| `still-actor`                                     | The actor is a building or a thing. Bind the character to an `npc`.                                   |
| `unbound-character`                               | Barks and jobs need someone on the map. Set `actor`.                                                  |

## Run a story yourself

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
