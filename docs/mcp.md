# Hermatic MCP

One host holds the engine, projects, optional browser and build tools. Each agent connects to the same host. A client can operate the editor's document, test the game and see screenshots without installing the engine locally. The HTTP process holds no selected-project state. Each workspace request names its own game.

## Multiple independent games

Use the [game library](library.md) for named repositories with different engine pins, configs or custom adapters. After `npm run library -- init`, start `node tools/cli/main.mjs mcp --library ../Hermatic` and call `library_list` followed by `library_context`. Add `--manage` only for trusted operators who may create games, run their npm tests, check performance, and install or roll back engine releases. Use `--read-only` for inspection. For a simple directory of standard world documents, `--workspace` remains available.

## Start locally

Install Node 22.18 or newer and npm. From a downloaded or cloned engine checkout, run `npm ci` and `npm run setup`. Run `node tools/cli/main.mjs create ../first-light` for a first project. Select one trusted game or an existing directory dedicated to games.

```sh
node tools/cli/main.mjs mcp --project ../first-light
node tools/cli/main.mjs mcp --workspace ../games
```

Choose one command. For an MCP client with the engine root as working directory, an example stdio entry is

```json
{
  "mcpServers": {
    "hermatic": {
      "command": "node",
      "args": ["tools/cli/main.mjs", "mcp", "--project", "../first-light", "--read-only"]
    }
  }
}
```

Keep client settings outside version control. If the working directory differs, set the two paths in private client settings. Use direct Node execution to keep stdout reserved for MCP. Remove `--read-only` to allow edits, snapshots and web export. Workspace access also permits project creation. The remote client cannot request arbitrary files, JavaScript, deployment, git operations or host commands.

## Use the same host from another computer

With SSH already configured, add an SSH alias such as `game-host` in your private client settings. Use SSH stdio to launch one process for each connection. This example assumes sibling checkouts relative to the remote login directory. Choose your own working directory on the host.

```json
{
  "mcpServers": {
    "hermatic": {
      "command": "ssh",
      "args": [
        "-T",
        "game-host",
        "cd hermatic-engine && exec node tools/cli/main.mjs mcp --workspace ../games"
      ]
    }
  }
}
```

Confirm Node is on the remote noninteractive PATH and that login scripts print nothing to stdout. SSH handles authentication and transport. A general-purpose SSH login also grants the account's normal shell access. Use only trusted machines and accounts.

For a shared Streamable HTTP process, supply a random secret of at least 32 non-whitespace characters through the host's private environment as `HERMATIC_MCP_TOKEN`. No secret is generated or persisted by Hermatic. Start on the host and keep the session open.

```sh
node tools/cli/main.mjs mcp --workspace ../games --http 8787
```

From each other machine, forward a local port through SSH.

```sh
ssh -N -L 127.0.0.1:8787:127.0.0.1:8787 game-host
```

Connect a native MCP client to `http://127.0.0.1:8787/mcp` with its Authorization header set to Bearer followed by the same secret from a private store. The server binds IPv4 loopback, checks Host and the bearer value, and rejects browser Origin headers. All clients sharing that token have the same access. For different scopes launch separate processes with different ports and secrets. Close the forward when finished. No public listener, router changes or service installation are needed.

## Author a game

- Call `project_list`, then `project_open`. In workspace mode include `name` on every project call. Use `project_create` with a new simple name to start a game. Single-project mode needs no name.
- Use `world_inspect` for region, terrain and dependency context. Use `world_query` for a small coordinate range. Get schema and examples through `engine_help` or resources under `hermatic://guide/`.
- Take a `project_snapshot`. Send `world_edit` with the last saved revision and either a full world or an ordered batch of add, patch, replace and remove operations on `regions`, `surfaces`, `volumes`, `entities` and `links`. Patch changes top-level fields of one item. Set an optional property to null to remove it. A metadata operation such as `{"op":"set","value":{"spawn":"arrival","seed":7}}` updates id, spawn, seed, `art`, the world's [art by kind](authoring.md), `species` or `ecology`, its [animals, seasons and weather](ecology.md). The last three are each replaced as a whole and null removes them. Include the whole data field when changing nested content. For example, use the following operations with the revision returned by project_open.

```json
[
  {
    "op": "add",
    "collection": "entities",
    "id": "guide",
    "value": {
      "kind": "npc",
      "surface": "shore",
      "x": 300,
      "data": {
        "hermatic": {
          "dialogue": [
            { "flags": ["lens"], "label": "The beacon is ready." },
            { "label": "Look west for the missing lens." }
          ]
        }
      }
    }
  }
]
```

- Use `dryRun: true` first. Review the resulting candidate and diagnostics. Pass the candidate as `world` to game_playtest, game_simulate, game_explore, game_benchmark, game_profile or game_capture to try it without writing. To save, repeat with the original disk revision and omit dryRun. On conflict reopen and reconcile. The editor and MCP check the disk version under a shared per-document lock. Up to 256 distinct snapshots persist under the ignored project folder. The newest appears first with its ID, time and size. Use `project_snapshots` and `project_restore` with the current revision to recover. A restore first stores the world it replaces and returns that snapshot ID as `replaced`. The value is null when the replaced world was invalid or the snapshot limit was reached.
- Call `world_validate`, `game_explore`, `game_playtest`, `game_simulate`, `game_capture`, `game_benchmark` and `game_profile` before `game_export`. For game_export set target to web, portable, pwa or webview. The last command replaces the selected game's dist directory after a revision check. Inspect the file hashes and byte counts. It never deploys.

## Trust boundary

Choose only host-owned projects with trusted source, build inputs and dependencies. The map is editable data. The host builds HTML and module graphs from existing game code. This is a development tool for trusted collaborators. It is unsuitable for public hosting or serving untrusted game checkouts. Keep credentials outside the workspace and never put sensitive material in project data. SDK map files are limited to 4 MiB formatted. The legacy editor uses 256 KiB. For large projects use `project_open` with `includeWorld: false` and page through `world_slice` with the same revision, collection, offset and count. Saved edits return a compact summary unless you request `includeWorld: true`. Keep all writers on one host with a local filesystem. A retry reclaims the ticket of a process that exited. A live writer or a reused process ID blocks reclamation. For a persistent BUSY response, inspect the tickets in `world.json.hermatic-lock/` and the owner processes. After confirming no writer is active, move the stale lock directory outside the project and retry.

A game's `story.json` is plain data, so every mode reads it beside `world.json`. For a trusted game's own hooks and `ecology`, or a `story` built in code, use `--project ../first-light --config game.mjs`. Playtest steps answer a conversation with `{"choose":"help"}` and `{"leave":true}`, and `game_explore` and `game_journey` take the first open reply. For a different game format use `--project ../game --adapter tools/agent.mjs`. Paths resolve relative to the selected game. An adapter exports `register(tool, { z, readOnly })` and registers its own tools via `tool(name, description, zodFields, handler, mode)`. Return a JSON object or a base64 PNG as `{png}`. Mode defaults to `read`. Mark writers `create` or `replace`. The host omits writers in read-only mode. Adapters run with host privileges and are responsible for enforcing their own document scope. Workspace mode never auto-loads adapters or hooks.

## Creative and native tools

The standard project server also exposes the following operations. All except export are available in read-only sessions.

- Request art_examples, edit a recipe and use art_capture to inspect the transparent PNG. art_compile returns pixel rows. Use world_edit to apply compatible sprites (up to 32 × 32 per frame) to an entity's data.hermatic.sprite, preserving other fields.
- story_rehearse runs the game's `story.json`, or the [story](story.md) definition you pass, from an optional save through a list of steps. Each step has a command and optional context with hour and weather. It stops at the first blocked choice and returns the reason. List `hours` to see [where each person is](cli.md#following-people) at those times after the steps, what they do and which way they walk, with their whole day in `day`. Set `who` to follow one person, and pass a `world` to try the day on a candidate map.
- story_open reads `story.json` with a revision, and story_edit writes the whole of it with that revision. It refuses a story the saved world cannot play, so first use world_edit to add the people and places it names. The revision for a game without a story comes from story_open too. Set `dryRun` to check a draft. A story that a `--config` supplies is edited in its own module.
- climate_forecast lists every spell of rain and snow over `days` from `day` on, exactly as the game has them, and when each comes `next`. Add `hours` for the temperature, wind, wetness and snow cover at those hours of each day, or `times` for exact pairs of day and hour. Pass a `world` to look ahead in a candidate. To try a climate without a game, give a `seed`, an optional `seasonDays` and `times`. [Weather ahead](cli.md#weather-ahead) shows the result.
- world_inspect and world_query list under `wildlife` the animals of the [ecology](ecology.md) that live there, with the hours they are seen and up in each season and what they do. Inspect an animal by its ID to see only its year. [Following animals](cli.md#following-animals) explains the fields.
- world_validate runs one pass over the world, its authored data, the `story.json` beside it and, with a `--config`, the game's ecology and art hooks. An entity that offers an undefined story command is an error, because the game would refuse to start, and game_simulate, game_playtest, game_capture and the searches return the same diagnostic. It walks through the day of each [person on the map](story.md#people-with-a-day) and warns about a scheduled character with nobody to walk it, a `roam` that is ignored or capped at 128 pixels, and an entity kind that would draw as a gem in a ring of stones, and a state that waits for a repair, season or weather the game never has. Kinds with an artist, an entity artist, a sprite or an entry in the world's `art` count as drawn. A door that requires a story flag or item is accepted. world_edit returns these warnings with each change and refuses only structural errors.
- game_capture takes `hours`, a list of up to 12 hours, and returns one labelled grid of the same view at each hour. Or set `frames` (2–24) and `every` (ticks between frames, default 30) for a labelled sheet that shows motion. `every` goes with `frames` only. Both work after `steps`, with a free camera, `panorama` and `phone`. Set `whole` to show all of a `region` in one picture, such as every floor of a house. Set `follow` to a character, entity or animal ID to keep them in view in every cell, in whichever region their day has taken them. Set `startle` to an animal ID for a burst that shows it calm, taking fright and coming back.
- world_analyze checks terrain support, density, doorways and routes. Findings about what a player would see carry a `message` with the object, the place and the smallest fix: `floating-object`, `floating-deck`, `floating-solid`, `steep-footing`, `buried-object`, `unreturning-link`, `same-side-link`, `crowded-doorways`, `ladder-first` and `stairs-would-fit`. Furniture has `furniture-overlap`, `blocked-door`, `blocked-stairs`, `crossed-stairs`, `off-the-floor` and `wall-item-without-wall`, and interiors have `room-without-light`, `room-without-exit`, `hearth-off-chimney`, `floor-without-walls` and `interior-mismatch`. Wildlife has `habitat-without-cover`, `perch-out-of-reach`, `crowded-habitat` and `silent-region`. With a story they also cover the people of a place: `empty-hour`, `crowd`, `spot-in-furniture`, `never-met` and `quest-hours`. [Reading analyze](cli.md#reading-analyze) explains each. Pass optional [design checks](expedition.md#checking-a-design) for custom contacts, water paths and puzzle graphs. Use game_journey to test discovery routes.
- world_shape rewrites the points of one `surface` as `rolling`, `dune`, `terrace` or `cliff-edge` ground, with an optional `amplitude`, `wavelength` and `seed`. It keeps the ends, the shelves under buildings and linked entrances, the flights of steps cut into it, and the ground where a deck, block or pool meets it. [Shaping the ground](cli.md#shaping-the-ground) describes the profiles and limits. It previews by default: read `points`, `kept`, `steepest` and `findings`, and set `includeWorld: true` to get a candidate for game_capture. Repeat the call with `save: true` and the `revision` to write the points. A read-only session can only preview.
- world_furnish fills an interior `region` for a `purpose`: home, tavern, shop, workshop, kitchen, bedroom, study, storeroom, chapel or ship-cabin. Set `density` to sparse, lived-in or full, `seed` for another arrangement and `surface` for one floor only. It returns plain `entities` with IDs that repeat for the same settings, keeps doors, stairs and stairwells clear, and hangs things only on walls the region's `room` gives it. Run it again to replace what it placed before. Your own pieces stay, and so does any of its own that the game has come to use. It previews by default like world_shape: read `storeys` and `findings`, look at the candidate from `includeWorld: true` with game_capture, then repeat with `save: true` and the `revision`. [Furnishing a room](cli.md#furnishing-a-room) has the details.
- Steps for game_playtest climb as well. `{"walk":"attic-chest"}` takes the stairs of its region on the way, `{"climb":"landing"}` climbs one flight, and `{"input":["up"],"ticks":60}` holds the control. game_explore and game_journey use every stair, ladder, rope, vine and lift they can enter.
- After [native setup](native.md), native_capture and native_profile drive the same packaged runtime with a fresh save. game_export accepts native as well as the browser targets. A bundle that fails returns code `BUILD` with the bundler's message about the game's own files. Set wasm to true on web exports to embed Rust traversal in games that import it.

A project-specific adapter defines its own tool list. Call engine_help to see the formats supported by the host.

Set `streaming: true` in `game_export` for [startup and deferred file sizes](web-streaming.md) in the returned `stats`. Put scene imports behind functions to defer their downloads.
