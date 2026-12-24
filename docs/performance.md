# Performance checks

Measure development costs, runtime work and actual presentation separately. Use the same revision, route, browser, power settings and display mode for comparisons. Save benchmark reports outside the checkout. Compare at least five runs and include the slower samples when investigating stutters.

## Reproduce the valley ring

After `npm ci` and `npm run build`, run `node tools/scale.mjs` from the engine root. Its JSON report identifies the Node version and workload. Use `node --test tests/scale.test.mjs` to check the invariants.

- A fixed seed generates 32 connected regions, 8,192 sloping surfaces and 16,448 entities. Half the non-door entities patrol. The test probes every segment and checks that the index only returns the expected local geometry and tree.
- `compileMs` includes validation, a defensive copy and spatial indexing. `buildMs` measures indexing of already validated data. `simulationInitMs` covers initial collision and actor setup. Measure them separately from frame work.
- The player crosses three seams in each valley, walks through the doors and returns to the first valley. Each sample measures two 120 Hz simulation ticks, a prompt and local actor and surface lookups for a 480 × 270 viewport. The report includes median, p95, p99 and maximum times in milliseconds. This excludes rendering, audio, network requests and screen presentation.
- A second run saves and reloads mid-walk. `replayMatches` compares a digest of player, clock, environment and visible actors at each transition. The regression test compares the checked and fast build paths.
- The [streaming](streaming.md) trial walks the same ring with 128 KiB in-memory payloads and a 384 KiB resident cache. Each entry after spawn should be warm. One arriving buffer can briefly bring the live total to four here. The trial checks release ownership and cache accounting independently. It does not model network delays, image decoding, browser memory overhead or garbage collection.
- The synthetic world is just under the SDK's 4 MiB formatted document limit. All simulation geometry remains resident. Large projects can use a region directory for heavy assets. This test does not establish a bound on total process memory.

CI checks reproducibility, spatial locality and resource counts. Shared runners can vary considerably in speed. Use timings for comparisons on a stable target machine.

## Profile a real export

1. In a generated project, run `npx hermatic benchmark --seconds 60`, then `npx hermatic profile --low --phone`. Repeat with a route that finishes in a dense area using `--route route.json`. Repeat without `--low` to compare decoration costs. The headless profile includes a canvas readback and reports estimated cache bytes. Check first-frame cost separately from warmed frames.
2. Run `npm run build` and serve only the resulting `dist` contents from a local web root. On the intended lower-end machine, measure a cold load with a fresh browser profile. Repeat with warm caches and normal battery settings. Check keyboard and touch, fast traversal, backtracking, entering interiors, night lighting and rain. Keep a fixed input route for before-and-after comparisons.
3. Record at least a minute in the browser performance panel. Inspect frame intervals, long tasks, CPU scripting, drawing and memory trends across repeated loops. Recheck without profiling tools attached. CPU throttling on a development machine is useful for triage. Confirm release targets on actual hardware.
4. As initial targets, aim for p95 game work below 12 ms at 60 Hz or 24 ms at 30 Hz. Those leave some of each 16.7 or 33.3 ms frame for browser and display work. Investigate stalls above 50 ms separately and look for a memory plateau on repeated visits. Adjust these suggested budgets after measuring target devices.

The air has a [budget](art.md#life-in-the-air) of its own for each kind of small thing, so more lamps, trees or pools in view never add more than that. Low quality keeps some snow, a few fireflies and rings in the water, and draws nothing else in the air. An animal is worked out once for each frame of a pose on each shape of ground, then kept as a tile no larger than its body in the same 12 MiB as lights and distance. Its stride moves in whole pixels, so a walk over level ground repeats a few tiles.

If drawing is the bottleneck, keep the internal canvas small, scale it with CSS and cache static art. Reduce effects before reducing simulation frequency. If memory grows on repeated trips, inspect resource releases, audio voices, detached canvases and lingering callbacks. The starter's web export test also enforces a 145,000-byte estimated compressed download budget. An export keeps only the engine code that a game's imports reach, so a game with its own renderer can take one helper from the art module without the rest.
