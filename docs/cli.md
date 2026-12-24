# Hermatic CLI

Use the `hermatic` executable installed by npm in a game or run `node tools/cli/main.mjs` from the engine checkout after building. Use `--help` to enumerate commands. Reports use JSON on stdout, failures use stderr and a nonzero exit code.

From a generated game, `npx hermatic inspect` lists regions, the starting entity and counts. Use `npx hermatic inspect tower` for destinations and dependencies, or `npx hermatic query island --x 150 --y 200 --radius 200` for the area around the player.

## Game library

Run `npm run library -- help` in the engine checkout. The [library guide](library.md) covers game creation, registration, running checks across games, managing pins, sharing art and previewing releases.

## A working loop for agents

1. Run `node tools/cli/main.mjs create ../first-light` from the engine checkout. In the new project, run `npm install` once. For copies made without local state, run `node tools/cli/main.mjs link ../first-light` from the engine, then `npm ci` in the game.
2. Run `npx hermatic validate --strict`. Resolve each diagnostic by its JSON path. Omit `--strict` to permit warnings. Try a candidate map with `--world draft.json`. Add `--config game.mjs` so one pass also checks the game's story, ecology and art hooks: a door may then require a story flag or item, and paths into the story start with `story:` and into the ecology with `ecology:`. An entity offering an undefined story command (`unknown-story-command`) is an error, because the game would refuse to start. Warnings cover a scheduled character without an entity of the same ID (`unshown-schedule`), a `roam` on a kind that does not walk or that is not a number from 0 up (`ignored-roam`) or over 128 pixels (`capped-roam`), and a kind that would draw as a floating crystal (`unknown-kind`). Kinds with an artist, an entity artist or a sprite count as drawn. `--strict` counts `unknown-kind` only with `--config`, since the artists live there.
3. Use `npx hermatic explore signal` to search for a replayable route through the locked tower. Search tries up to 256 walking choices and 180,000 simulated ticks. It considers pickups, doors and authored interactions. A failed search is inconclusive, especially for jumps and time gates.
4. Put the returned steps in a JSON array. Add checks for a blocked entrance, a reward and a reload. Run `npx hermatic playtest route.json`. A failure includes a zero-based index, state, visible prompt and offending command.
5. Run `npx hermatic capture dusk.png --route route.json --hour 19 --phone` or `npx hermatic capture shore.png --region island --x 0 --y 0 --panorama`. Captures use an offline browser and require a new filename. The game viewport is 480 × 270, phone 280 × 270 and panorama 1920 × 270. A free camera uses the top left corner, and negative coordinates work as `--x -480` or `--x -.5`. Add `--hours 6,12,18,22` for one labelled grid of the same view at each hour, or `--frames 8 --every 60` for a labelled sheet of 8 frames 60 ticks apart that shows motion. `--every` goes with `--frames`, not `--hours`. The report lists each cell's label, tick and hour. Up to 12 hours or 24 frames fit in a strip.
6. Run `npx hermatic benchmark --seconds 60` for CPU physics and `npx hermatic profile --low` for 180 browser frames with two simulation ticks and a canvas readback per frame. Add `--route route.json` to start profiling after a journey. Compare cold time, median, p95 and cache bytes on the same device. Headless timings do not measure display latency.
7. Run `npm run edit` for human adjustments, `npm test` to check the route, then `npm run build` to replace the local web export. The export reports raw and estimated gzip sizes. Use `npx hermatic export portable` for one HTML file, `npx hermatic export pwa` for an installable website or `npx hermatic export webview` for relative assets. No command publishes a game.

## Route format

```json
[
  { "walk": "tower" },
  { "locked": "tower" },
  { "walk": "key" },
  { "use": "key" },
  { "has": "lens" },
  { "walk": "tower" },
  { "use": "tower" },
  { "at": "loft" },
  { "walk": "signal" },
  { "use": "signal" },
  { "reload": true },
  { "has": "lit" }
]
```

Each step has one command. Walk moves on foot to a stationary entity and checks its floor. Use requires the named prompt to be available. Locked tries it and expects refusal. After a use opens a [conversation](story.md), `{"choose":"help"}` picks a reply by its choice ID and `{"leave":true}` ends it. At checks a region, has checks a discovery, and reload round-trips a JSON save. Use `{"hour":20}` to set time or `{"wait":120}` for one simulated second. Use `{"rest":3}` to fast-forward the world clock by three hours in one physics tick. For direct controls use `{"input":["right","jump","held"],"ticks":36}`. Available buttons are left, right, jump, held, down and use. Jump and use fire on the first tick only. Limits are 4,096 commands and one hour of simulation at 120 Hz.

For a trusted browser-compatible JavaScript module exporting `simulation` and `art` hooks and optional `story` and `ecology` definitions, pass `--config game.mjs` to simulate, playtest, capture, profile and editor commands. Import the same hooks in the game's own entry point. Web export builds that entry directly. See [authored data](authoring.md) for creative changes that work without JavaScript.

The [expedition commands](expedition.md) analyze and journey check map structure and simulate playable routes. `analyze` also judges doorways and gives each finding a `message` naming both ends: `unreturning-link` when the door you arrive at leads back somewhere else, `same-side-link` when a link between outdoor regions leaves by one edge and arrives at the same edge, `floating-doorway` for a linked door, house, tower or beacon on a deck that nothing holds up, and `crowded-doorways` for two linked doors whose prompts compete. Use [export native](native.md) after building the engine's Rust player. Browser exports can take --wasm for the optional Rust traversal module.

Pass `--streaming` to `hermatic export web` for [startup and deferred file sizes](web-streaming.md) in the returned `stats`. Put scene imports behind functions to defer their downloads.
