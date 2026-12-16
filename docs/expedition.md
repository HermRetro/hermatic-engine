# Analyze a world and test player journeys

Use `analyze` to choose places to test, then `journey` to collect a route from spawn. Both commands work on a compiled SDK world. Run `validate` first if the document has invalid geometry or references. Both accept `--world draft.json` and a trusted `--config game.mjs`.

```sh
npx hermatic analyze --gap 320
npx hermatic analyze previous-world.json --world draft.json
npx hermatic journey
npx hermatic journey signal --ticks 60000 --attempts 96
```

For MCP, call `world_analyze` with optional `gap` and `baseline` or `game_journey` with optional `target`, `ticks` and `attempts`. Both tools are read-only. In a workspace, include the game `name`. Omit it for a single project. Supply a full candidate document as `world` to work in memory. The baseline is also a full world document. The host supplies trusted hooks.

## Reading a static report

`counts` groups findings by code. Look at `findings.items` for IDs and evidence.

- `validator` carries the SDK's [route diagnostics](world.md#reading-diagnostics), including isolated regions and surfaces, missing grants, cycles and keys behind gates. The validator assumes environmental conditions eventually occur and can miss jumps or drops. A `diagnostic-limit` means validation stopped listing warnings early.
- `authored` identifies differences or facts in the documents. A duplicate link repeats a directed edge. A nondefault link needs a behavior to select it over the first destination.
- `heuristic` marks leads to investigate. A one-way trap has no path back to the departure surface through directed links and exact seams, even allowing all gates to open. A jump or an intended one-way ending can explain it. Check gates on inert entities, dialogue conditions without authored item or flag sources, and repeated scenery of the same kind anchored at the same position. Custom hooks may change these conclusions.

`gaps.items` lists the longest horizontal stretches outside potential interaction radii on each surface, including its edges. The threshold defaults to 480 world pixels. These estimates use fixed anchors and count gated actions. They ignore patrol motion, neighboring surfaces and the actual length of sloped paths.

With a previous world, review changes to ID or seed and removed checkpoints first. The default loader rejects a mismatched family or missing checkpoint. Spawn and link destinations can become checkpoints. Moving one changes where the player may return. A changed terrain stamp allows recovery at a checkpoint when old ground contact is invalid. Removed grants may strand returning players. Test representative old saves with the game's actual migration hook before release.

## Checking scenery against the terrain

Use these placement findings to choose what to inspect with `game_capture` or Studio. They are visual hints and never block a build.

- `unsupported-footprint` counts the bearing columns without terrain in `unsupported`. Move the anchor away from the edge or join another surface at the exact endpoint. Sampling uses the same integer columns as the renderer, including the left endpoint and excluding the right. At a fork it follows the first matching continuation in document order. A lower floor or an unrelated overlapping path cannot hold up the scenery.
- `steep-footprint` reports maximum uphill rise (`cut`) and downhill drop (`fill`) relative to the drawn anchor when either exceeds 16 pixels. Inspect both sides of the base and consider leveling the site.
- `sprite-padding` reports the most transparent rows below the art in any nonempty animation frame. Check whether the visible sprite should be lower. The bearing test uses the union of opaque bottom-row pixels across all frames, preserving deliberate openings between posts.
- `open-platform-end` lists the ends of a `deck` or `stone` surface with no opposite endpoint in the same region and no region boundary. Confirm that an open end is intentional, for example a diving board. Space beneath the span stays clear. A built-in bridge checks only its two outer posts for unsupported columns. Its deck follows the path, so the rise and drop limits for a level sill do not apply.

These checks use built-in landmark dimensions or authored sprite pixels. They skip pickup, crystal, boat, spawn, NPC and wildlife poses. Check custom artists and intentionally floating art in the actual scene.

## Reading a journey

With a target, look for `found: true` and the matching entity ID in `routes.items`. Without one, the search samples interactions throughout the world. `used` means the player got the expected unlocked prompt and activated it. `visited` means the player stopped on the requested scenery's surface within four horizontal pixels. Both include a JSON save loaded into a fresh simulation. The runner compares save fields, environment and prompt after loading.

Copy one item's complete `steps` array into a route file and run `npx hermatic playtest route.json`, or pass that array as `steps` to `game_playtest`. Use the same world and hooks. To inspect the scene, send those steps to `game_capture`. The starter's `signal` route collects the lens, uses the tower and lights the signal in the loft.

`failures.items` records attempts, including expected locked doors that may open on a later route. Replay a lock to see its reason. A missed anchor or missing prompt records the inputs leading up to the observation. For `reload-changed`, inspect `changed` and compare playtest results with and without the final reload. A throwing hook stops the search without exposing host error text.

The search replays branches from spawn, tries a single held jump per approach, and can rest in hourly increments for up to a day at authored time gates. It merges states with matching region, surface, rounded x, inventory, flags and checkpoint. Exact timing, roaming actors, custom behavior, alternate dialogue and multi-jump routes can require a [handwritten scenario](cli.md#route-format). `frontier-empty` only means this strategy ran out of candidates. A miss or a budget stop leaves reachability open.

## Limits

- Default search budgets are 96 attempts and 60,000 simulation ticks. Maximums are 256 and 180,000. Replaying earlier inputs costs ticks too. Movement toward one anchor gets up to 30 simulated seconds. A trace stops at 512 commands.
- Reports sample up to 64 findings, 12 gaps, 16 successful routes and 16 attempts with problems. Each list has a byte limit too. Check `omitted` for skipped entries. Long traces are omitted whole so a partial result cannot masquerade as a complete reproduction.
