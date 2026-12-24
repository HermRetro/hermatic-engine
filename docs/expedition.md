# Analyze a world and test player journeys

Use `analyze` to choose places to test, then `journey` to collect a route from spawn. Both commands work on a compiled SDK world. Run `validate` first if the document has invalid geometry or references. Both accept `--world draft.json`, `--story draft.json` and a trusted `--config game.mjs`. The findings about people are explained in [reading analyze](cli.md#reading-analyze).

```sh
npx hermatic analyze --gap 320
npx hermatic analyze --checks checks.json
npx hermatic analyze previous-world.json --world draft.json
npx hermatic journey
npx hermatic journey signal --ticks 60000 --attempts 96
```

For MCP, call `world_analyze` with optional `gap`, `baseline` and `checks` or `game_journey` with optional `target`, `ticks` and `attempts`. Both tools are read-only. In a workspace, include the game `name`. Omit it for a single project. Supply a full candidate document as `world` to work in memory. The baseline is also a full world document. The host supplies trusted hooks.

## Reading a static report

`counts` groups findings by code. Look at `findings.items` for IDs and evidence.

- `validator` carries the SDK's [route diagnostics](world.md#reading-diagnostics), including isolated regions and surfaces, missing grants, cycles and keys behind gates. The validator assumes environmental conditions eventually occur and can miss jumps or drops. A `diagnostic-limit` means validation stopped listing warnings early.
- `authored` identifies differences or facts in the documents. A duplicate link repeats a directed edge. A nondefault link needs a behavior to select it over the first destination. A `shared-grant` names two entities that can supply the same flag. Alternate sources can be intentional. The default simulation filters out flags already held.
- `heuristic` marks leads to investigate. A one-way trap has no path back to the departure surface through directed links and exact seams, even allowing all gates to open. A jump or an intended one-way ending can explain it. Check gates on inert entities, dialogue conditions without authored item or flag sources, and repeated scenery of the same kind anchored at the same position. Custom hooks may change these conclusions.
- Doorway findings are also heuristic, and each carries a `message` naming both ends and their regions. `unreturning-link` means the door you arrive at leads somewhere other than where you came from, which can be a deliberate one-way drop. `same-side-link` means a link between outdoor regions leaves by one edge and arrives at the same edge; an end counts as on a side 120 pixels of it, or a third of a narrower region's width. `crowded-doorways` names two linked doors closer than their two radii plus 16 pixels, so their prompts compete.

`gaps.items` lists the longest horizontal stretches outside potential interaction radii on each surface, including its edges. The threshold defaults to 480 world pixels. These estimates use fixed anchors and count gated actions. They ignore patrol motion, neighboring surfaces and the actual length of sloped paths.

With a previous world, review changes to ID or seed and removed checkpoints first. The default loader rejects a mismatched family and sends a save with a missing checkpoint back to spawn. Spawn and link destinations can become checkpoints. Moving one changes where the player may return. A changed terrain stamp allows recovery at a checkpoint when old ground contact is invalid. Removed grants may strand returning players. Test representative old saves with the game's actual migration hook before release.

## Checking scenery against the terrain

Use these placement findings to choose what to inspect with `game_capture` or Studio. They are visual hints and never block a build.

- `floating-object`, called `unsupported-footprint` before, counts the bearing columns without terrain in `unsupported`. Move the anchor away from the edge or join another surface at the exact endpoint. Sampling uses the same integer columns as the renderer, including the left endpoint and excluding the right. At a fork it follows the first matching continuation in document order. A lower floor or an unrelated overlapping path cannot hold up the scenery. For built-in art, `contacts` lists the missing world columns under the doorway or either outer bridge post when affected. A house corner can overhang while the doorway stays supported. The same code covers a [mount](authoring.md#mounts) with nothing to hold it, which the renderer would draw on a post of its own.
- `floating-deck` names a `deck` or `stone` surface with no bank, block or region side to join, directly or through the decks it meets, and nothing within reach below it for a post to stand on. `floating-solid` is the same for a solid block.
- `buried-object` names an object inside a block or under the ground of another surface.
- `steep-footing`, called `steep-footprint` before, reports maximum uphill rise (`cut`) and downhill drop (`fill`) relative to the drawn anchor when either exceeds 16 pixels. Inspect both sides of the base and consider leveling the site. An `entrance` is cut into the hill, so the rise behind it counts only where it reaches the opening.
- `furniture-overlap`, `blocked-door`, `blocked-stairs`, `off-the-floor` and `wall-item-without-wall` measure furniture by the size it is drawn at and doors and stairs by the space a person needs. A chair under a table, a stool at a counter and a rug under a bed are meant to share their space. Each names the nearest free place on the same floor. `crossed-stairs` finds flights that run through each other or through a floor. `hearth-off-chimney` and `floor-without-walls` find a fire and a floor that the building leaves out. `interior-mismatch` compares a `room` with the building its door stands in, by its floors, their length and what it is made of.
- `steep-segment` names a surface segment that rises or falls more than 16 pixels at over two pixels per horizontal pixel while `movement.maxSlope` is unset. The player walks up it like a step. Flatten the segment, split the path into a ledge that needs a jump, or set a slope limit.
- `sprite-padding` reports the most transparent rows below the art in any nonempty animation frame. Check whether the visible sprite should be lower. The bearing test uses the union of opaque bottom-row pixels across all frames, preserving deliberate openings between posts.
- `open-platform-end` lists the ends of a `deck` or `stone` surface with no opposite endpoint in the same region and no region boundary. An end over water counts as intentional, like the end of a pier. The upper floors of an interior with a `room` end at its walls. Confirm any other. A built-in bridge checks only its two outer posts for unsupported columns. Its deck follows the path, so the rise and drop limits for a level sill do not apply.

These checks use built-in landmark dimensions or authored sprite pixels. Every state an entity can take is checked, and so is whatever holds its mount. Boats are skipped while afloat, NPC and wildlife poses always, and a pickup may leave empty rows below its sprite. Check custom artists in the actual scene. [The CLI guide](cli.md#reading-analyze) lists each code with its fix, and `ladder-first`, the hint for worlds that connect mostly by ladders.

## Checking a design

By default, `density.items` shows the busiest 480-pixel horizontal window on each surface for houses, doors, taverns, towers, beacons and NPCs. Scenery in the distance does not count. Both edges count. Ties favor the leftmost group. Each result includes the first and last anchor x, the total count and up to eight IDs. This measures authored anchors, even on slopes. It ignores motion and keeps stacked surfaces separate.

To set your own limit or check geometry and puzzle rules outside the world schema, pass a separate JSON file with `--checks` or send its contents as the `checks` object to `world_analyze`. All four sections are optional. This example uses the starter's tower and two independent designs.

```json
{
  "density": { "kinds": ["house", "npc"], "width": 320, "max": 3 },
  "supports": [
    {
      "id": "tower",
      "points": [
        [380, 172],
        [400, 172]
      ],
      "tolerance": 1
    }
  ],
  "water": [
    {
      "id": "brook",
      "source": [
        [10, 8],
        [40, 10]
      ],
      "fall": [
        [40, 10],
        [42, 80]
      ],
      "pool": [
        [30, 80],
        [70, 80]
      ],
      "drain": [
        [70, 80],
        [120, 84]
      ]
    }
  ],
  "puzzles": [
    {
      "id": "dial",
      "start": "off",
      "minMoves": 2,
      "states": [
        { "id": "off", "moves": [{ "to": "armed" }] },
        { "id": "armed", "moves": [{ "to": "off" }, { "to": "on", "reward": true }] },
        { "id": "on", "success": true, "moves": [] }
      ]
    }
  ]
}
```

- Set `density.max` to flag `crowded-surface` above that many anchors per window. Use zero to flag any occurrence. Without a limit, the analyzer only measures density.
- Each `supports` entry uses an entity ID and absolute world positions for contact points. Put samples at the ends of a sill or the feet of bridge posts. Only those points are checked against that entity's terrain and its seams. A missing column yields `missing-support`. Beyond the given tolerance (default zero), `floating-support` and `buried-support` include the measured ground height. Supply up to 4,096 samples in total.
- Each `water` entry describes a surface-fed waterfall. Order the paths downstream, with positive y down. Source, fall and drain need at least two points each. The source must meet the lip exactly. The fall must descend and land on the level pool segment. Drainage starts at either end of the pool. The analyzer identifies missing parts, breaks, uphill segments and invalid pools. It checks the supplied paths independently of terrain and rendered art. Omit features with other conventions, such as closed ponds.
- A puzzle is a finite graph of complete game states. List all legal moves, including resets, mistakes and re-entry after a win. Use `moves: []` for a terminal state. Mark winning states with `success: true` and moves that actually pay the puzzle's one-time reward with `reward: true`. Include any persistent claimed bit in the state ID if it changes future moves. Separate solutions can each pay once.
- `early-success` shows a shortest win below an explicit `minMoves`. `unreachable-success` means no win from the start. `puzzle-dead-end` shows a shortest route to a state that cannot reach any win, including a losing loop. Exits after a win are allowed. `duplicate-reward` shows two payouts on one walk, including after success. Trace entries give source, zero-based move index and destination. Generate graphs from actual game logic when possible and replay findings in the game. Results cover only the graph supplied.

Custom games can import `inspectSupports(entry, ground)`, `inspectWater(entry)`, `inspectPuzzle(entry)` and `inspectDensity(entities, { kinds, width })` from `@hermretro/hermatic-engine/core/diagnostics`. Pass one entry from the corresponding list above. The ground callback takes x and returns a height or `undefined` for a gap. Density takes an iterable of objects with `id`, `kind`, `surface` and `x`, and returns peak windows. The other helpers return arrays of findings. They need no SDK world, DOM or simulation.

## Reading a journey

With a target, look for `found: true` and the matching entity ID in `routes.items`. Without one, the search samples interactions throughout the world. `used` means the player got the expected unlocked prompt and activated it. `visited` means the player stopped on the requested scenery's surface within four horizontal pixels. Both include a JSON save loaded into a fresh simulation. The runner compares save fields, environment and prompt after loading.

Copy one item's complete `steps` array into a route file and run `npx hermatic playtest route.json`, or pass that array as `steps` to `game_playtest`. Use the same world and hooks. To inspect the scene, send those steps to `game_capture`. The starter's `signal` route collects the lens, uses the tower and lights the signal in the loft.

`failures.items` records attempts, including expected locked doors that may open on a later route. Replay a lock to see its reason. A missed anchor or missing prompt records the inputs leading up to the observation. For `reload-changed`, inspect `changed` and compare playtest results with and without the final reload. A reload puts every animal back where the hour has it, so a changed prompt to feed one does not count. A throwing hook stops the search without exposing host error text.

The search replays branches from spawn, tries a single held jump per approach, and can rest in hourly increments for up to a day at authored time gates. It merges states with matching region, surface, rounded x, inventory, flags and checkpoint. Exact timing, roaming actors, custom behavior, alternate dialogue and multi-jump routes can require a [handwritten scenario](cli.md#route-format). `frontier-empty` only means this strategy ran out of candidates. A miss or a budget stop leaves reachability open.

## Limits

- Default search budgets are 96 attempts and 60,000 simulation ticks. Maximums are 256 and 180,000. Replaying earlier inputs costs ticks too. Movement toward one anchor gets up to 30 simulated seconds. A trace stops at 512 commands.
- Reports sample up to 64 findings, 12 density windows, 12 gaps, 16 successful routes and 16 attempts with problems. Each list has a byte limit too. Check `omitted` for skipped entries. Long traces are omitted whole so a partial result cannot masquerade as a complete reproduction.
