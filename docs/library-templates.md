# Game starters and development notes

From a built engine checkout with an initialized library, choose a name and a starter.

```sh
node tools/cli/main.mjs library create lantern-walk --template grove
node tools/cli/main.mjs library context lantern-walk
```

| Starter           | First quest                                                                     | What the sample route checks                                                                                             |
| ----------------- | ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `shore` (default) | Find a lens on Gull Spit, light the beacon, ring the fleet home and tell Maren. | A locked tower, a return trip up and down its stairs, a story action after reloading and a quest step given to a person. |
| `grove`           | Borrow a jar, cross the brook and return a firefly to the keeper.               | A reply that lends an item, a catch that requires it and a quest step after reloading.                                   |
| `summit`          | Jump the ravine, light the summit fire and walk home through a mine.            | A checkpoint, a held jump with movement input, two cave mouths joined by a tunnel and a talk at the fire.                |

Each starter shows the pieces a natural place is built from, so copy from it. The ground was made with [`shape`](cli.md#shaping-the-ground). Lanterns hang from the eaves, a beam or a branch, or are fixed to a wall clear of its windows. A tower door leads to a stone room with stairs up to the lantern, a cottage door to a kitchen with bedrooms over it, and a cave mouth into the hill. Each building is cut open to show its walls, floors and roof, which come from the `room` of its region, and the stairs are a link with `"via": "stairs"`. Most of the furniture was placed with [`furnish`](cli.md#furnishing-a-room), so another run gives the same house a new arrangement. Something the player repairs stays changed: the lighthouse, the keeper's lantern or the summit fire is dark until its flag is granted, through `states` in the entity's [authored data](authoring.md).

Two people live in each starter, and `story.json` holds their day. They have a name, a look and a home with a bed, and they walk between three or more places as the hours pass: Maren mends nets, cooks and tends the lamps, Bram chops wood and fishes from the bridge, Sigrid keeps a fire at the mouth of the pass. One person in each has a job that changes the world. Maren's `affects` lights the lanterns at dusk and puts them out in the morning, so nobody wrote those states by hour. [People with a day](story.md#people-with-a-day) describes every field.

Animals live in each starter too, under `ecology` and `species` in its world. They fit the place: gulls keep to the mooring posts, the boat and the lighthouse of the Shore and a cat to Maren's fire, the Grove has a frog in the brook, a fox, a hare, a deer and an owl in the oak, and on the Summit a chamois grazes below a ruin where an owl sits. Each has a habitat with a tree, a rock or water beside it, a bird has real things to land on, and a hare has a burrow. The Shore and the Summit give a [species](ecology.md) of their own to an animal that needs another coat or size. Temperatures suit the place as well, so the first morning of the Shore and the Grove has no snow.

- Read the day with `npx hermatic day`, and look at it with `npx hermatic capture day.png --hours 6,9,12,15,18,21 --follow maren`. Read when the animals are about with `npx hermatic inspect`, and follow one the same way.
- Keep three places or more for each person, at least one of them outdoors by day, and let one person's job change something the player can see.
- The recorded route meets people at the hours it passes. After changing a schedule run `npm test`. Prefer an entry that waits for the quest over a longer wait in the route.
- A person who sleeps at a `bed`, `cot` or `bunk` lies on it, and unrolls a mat anywhere else. Someone who sits, cooks or serves takes a free place at the furniture near their spot, as Tobias does at the table in the evening. Furnish a home with a `hearth` to cook at, a `table` with chairs and a `bed` for each person, or let two share a `bunk` as Sigrid and Per do.

Each game owns its copy of `world.json`, `story.json` and `route.json`. In the game directory, use `npm run dev` to play or `npm run edit` to change the world. Run `npm test` to validate the map strictly and replay the [route](cli.md#route-format). Keep a check for the final reward when extending a quest.

## Working across sessions

Read `AGENTS.md` for the game's working agreements and `MEMORY.md` for development notes. Keep both files in the game repository. Record decisions, open questions and the last tested route in the notes. Keep proposals separate from approved work. Leave out credentials, machine-specific paths and player saves.

Existing games need no migration. Missing files read as empty strings. Saving notes creates or replaces only `MEMORY.md`. Change instructions directly in the game repository.

## Library integration

[templates.mjs](../tools/library/templates.mjs) exports `templates`, an array of `{ id, title, description }`, and `async scaffold(root, name, template = 'shore')`. Pass a new game directory under an existing parent and a validated library name. The directory can be a staging path. The name determines the package and world ID, even when the directory has a different name. The function returns the project creator's `{ directory, next }`. The library handles dependency installation and Git initialization separately.

[context.mjs](../tools/library/context.mjs) takes a canonical game directory from the local library registry. Both functions are synchronous.

```js
import { readContext, writeMemory } from './tools/library/context.mjs'

const { instructions, memory, revision } = readContext(root)
// After reviewing the instructions and merging the intended change
const updated = writeMemory(root, { revision, memory: memory + '\n## Open questions\n' })
```

Both calls return `{ instructions, memory, revision }`. Each file must be a regular, unlinked UTF-8 file of at most 64 KiB. The revision is a lowercase SHA-256 hex digest covering both texts. Library writers check the revision under a lock and replace the notes atomically. On `CONFLICT`, read the current context, merge the changes and save with the new revision. On `BUSY`, another writer holds the lock.
