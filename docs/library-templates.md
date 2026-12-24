# Game starters and development notes

From a built engine checkout with an initialized library, choose a name and a starter.

```sh
node tools/cli/main.mjs library create lantern-walk --template grove
node tools/cli/main.mjs library context lantern-walk
```

| Starter           | First quest                                                          | What the sample route checks                                                          |
| ----------------- | -------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `shore` (default) | Find a lens on Gull Spit, light the beacon and ring the harbor bell. | Two locks, a return trip up and down the tower stairs and a saved victory flag.       |
| `grove`           | Borrow a jar, cross the brook and return a firefly to the keeper.    | A dialogue reward, a pickup that requires the jar and a conversation after reloading. |
| `summit`          | Jump the ravine, light the summit fire and walk home through a mine. | A checkpoint, a held jump with movement input and two cave mouths joined by a tunnel. |

Each starter shows the pieces a natural place is built from, so copy from it. The ground was made with [`shape`](cli.md#shaping-the-ground). Lanterns hang from the eaves, a beam or a branch, or are fixed to a wall clear of its windows. A tower door leads to a stair, a cottage door to a kitchen with the woods in its windows, and a cave mouth into the hill. Something the player repairs stays changed: the lighthouse, the keeper's lantern or the summit fire is dark until its flag is granted, through `states` in the entity's [authored data](authoring.md).

Each game owns its copy of `world.json` and `route.json`. In the game directory, use `npm run dev` to play or `npm run edit` to change the world. Run `npm test` to validate the map strictly and replay the [route](cli.md#route-format). Keep a check for the final reward when extending a quest.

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
