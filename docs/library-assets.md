# Share Hermatic art between games

A shared asset is a small JSON file with one [authored art field](authoring.md). Put a new file such as `assets/evening.json` in the source game.

```json
{ "palette": { "sky": "#ff6688", "sunlit": "#ffee99" } }
```

For a sprite, wrap the pixel rows and colors in `sprite`.

```json
{
  "sprite": {
    "colors": { "w": "foam", "b": "deep", "g": "sunlit" },
    "frames": [
      ["..w.w..", "..wbw..", "...g...", ".......", "......."],
      [".......", ".......", ".wwbww.", "...g...", "......."]
    ],
    "ticks": 18
  }
}
```

The starter library has two palettes, `lagoon.json` and `twilight.json`, and the animated `firefly.json` above. Its wings, body and glow use the current palette.

## Apply a shared asset

Copying an asset into a game leaves its world unchanged. For a standard game, read the shared asset and merge its `data` into the target entity's `data.hermatic`. Put a palette on the entity named by `world.spawn`. Put a sprite on the entity it should draw.

For example, after `project_open`, use the following helper to prepare a [world_edit](mcp.md) operation. Here `asset` is the result of `readAsset`. A patch replaces the entire `data` field, so keep existing keys such as movement settings, lights and dialogue.

```js
const firefly = readAsset(library, 'firefly.json')
const twilight = readAsset(library, 'twilight.json')

function applyArt(world, asset, entityId) {
  const id = asset.kind === 'palette' ? world.spawn : entityId
  const entity = world.entities.find((item) => item.id === id)
  if (!entity) throw Error('Unknown art target')
  const data = entity.data ?? {}
  const hermatic = { ...data.hermatic, ...asset.data }
  return { op: 'patch', collection: 'entities', id, value: { data: { ...data, hermatic } } }
}
```

For the starter world, try `applyArt(world, firefly, 'daisies')` and `applyArt(world, twilight)` together in `operations`. Supply the selected game and current revision to `world_edit` with `dryRun: true`. Check the candidate with `game_capture`, then repeat with the original revision to save. The world now contains the art and can ship independently of the library. A later library addition has no effect on saved worlds.

## Host API

Import these synchronous functions from `tools/library/assets.mjs` in the engine checkout. Pass the absolute library directory and select `root` on the host through the game registry. A game can live directly under `games/` or have an explicit registration elsewhere.

| Call                                                                                | Result                                                                                                              |
| ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `seedAssets(library)`                                                               | Creates missing starter assets and returns metadata for the starter names. Existing verified entries are preserved. |
| `listAssets(library)`                                                               | Returns verified metadata sorted by filename. An empty library returns `[]`.                                        |
| `shareAsset(library, root, { name: 'sunset.json', source: 'assets/evening.json' })` | Copies a game asset into the library and returns its metadata.                                                      |
| `readAsset(library, 'sunset.json')`                                                 | Returns metadata plus `data`, the parsed object shown above.                                                        |
| `useAsset(library, root, { name: 'sunset.json' })`                                  | Copies the verified bytes into the game and returns metadata plus `path: 'assets/sunset.json'`.                     |

Metadata contains `name`, `kind` (`sprite` or `palette`), `bytes` and `sha256` (64 lowercase hex digits). Each published file in `shared/assets/` has an adjacent `.sha256` file. Keep both together. Verification detects accidental changes. Anyone with host write access to both files can replace them, so use a trusted local library.

## File rules

- Use a plain `.json` filename with a 1–64 character stem starting with an ASCII letter or digit. Further characters may include underscores and hyphens. Avoid private names such as `credentials.json` and `client-secret.json`.
- Share only public art from the top level of a game's `assets/` directory. Files must be regular, non-executable and at most 64 KiB. Linked files, linked directories, duplicate JSON fields, arbitrary JSON, scripts and other formats are rejected.
- Publishing and copying require unused destinations. Give revisions new names. The catalog skips damaged entries. Direct reads and copies fail verification. Restore the original pair from a trusted copy before retrying.
