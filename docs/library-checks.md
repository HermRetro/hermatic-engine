# Test and benchmark library games

Run checks from the engine checkout after registering the games locally and installing each game's dependencies. Set `HERMATIC_LIBRARY` or pass `--library <directory>` to select a library.

```sh
npm run library -- test --all
npm run library -- benchmark harbor --seconds 30
npm run library -- benchmark harbor --seconds 30 --record
npm run library -- benchmark --all --seconds 30 --threshold 20
npm run library -- history harbor
```

Compare several runs under the same conditions before recording a representative baseline. A single `--record` run replaces that game's baseline with the new measurement, even if it is slower. Failed executions leave the saved baseline intact. A batch reports each game's outcome and continues after failures.

## Reading a result

`ms` measures the entire check, including process startup. For a benchmark, compare `msPerTick`, calculated as `elapsedMs / ticks`. Both workloads alternate right and left every five simulated seconds at 120 ticks per second.

- **simulation** uses the standard game's installed Hermatic CLI benchmark with its registered config. The engine times the simulation loop after loading the world and creating the simulation.
- **adapter** times one read-only playtest call after adapter registration. This includes any map validation, worker startup and reporting inside the call. For example, World 4-04 starts a fresh worker for each route.

Compare the same game, workload and tick count on the same machine. These timings exclude drawing and screen presentation. See [Performance checks](performance.md) for frame profiling.

The reference is the matching saved baseline, falling back to the most recent matching measurement. An increase **above** the threshold sets `regression: true`. Against a saved baseline this fails the check unless recording a replacement. Against a previous measurement it is advisory. For example, a rise from 0.10 to 0.13 ms per tick is a 30% slowdown and exceeds the default 20% threshold. With no match, `comparison`, `baselineMsPerTick` and `changePercent` are all null.

## Host API

Import from `tools/library/checks.mjs`. Pass the absolute library directory and a trusted registry entry with `name`, absolute `root`, `kind` (`standard` or `custom`), optional absolute `config` or `adapter`, and `engine` metadata. The caller holds the per-game lock while checking.

- `await checkGame(library, game, 'test', options)` runs `npm test` in the game directory.
- `await checkGame(library, game, 'benchmark', options)` runs the selected workload in a separate Node process.
- `lastCheck(library, name)` synchronously returns the latest report or `null`.
- `history(library, name)` synchronously returns up to 50 reports, newest first.

| Option      | Default                                  | Range                                             |
| ----------- | ---------------------------------------- | ------------------------------------------------- |
| `seconds`   | 30                                       | 1–360 whole simulated seconds, up to 43,200 ticks |
| `threshold` | 20                                       | 0–1,000 percent slowdown                          |
| `record`    | false                                    | Boolean, enable only for a benchmark              |
| `timeoutMs` | 300,000 for tests, 60,000 for benchmarks | 1–900,000 whole milliseconds, host API only       |

Each completed check reports `{ action, ok, at, ms, engine }` with a UTC completion timestamp and the registry's engine metadata. Execution failures include a fixed `error` message. Invalid options, untrusted games and history access failures return `{ ok: false, ms: 0, error }` without a new history entry. Measurements add `workload`, `ticks`, `elapsedMs`, `msPerTick`, `comparison` (`baseline`, `previous` or null), `baselineMsPerTick`, `changePercent`, `threshold`, `regression` and `recorded`.

### Custom games

An explicitly registered adapter exports `register(tool, { z, readOnly })`. The host supplies Zod and sets `readOnly: true`. Register exactly one read tool ending in `_playtest`, such as `world404_playtest`. Its handler receives `{ route: [{ ticks: 600, right: true }, { ticks: 600, left: true }] }` for ten seconds and must return the completed tick count in `final.tick` or `ticks`. A missing or partial count fails the check. Only the measured time returns from the worker.

### Trust and storage

Use trusted games only. A child process isolates crashes and has a timeout, but runs with the host account's permissions and environment. Test scripts can build or write files in the game. For diagnostics, rerun the failing command locally. The library discards stdout, stderr, exception text and game payloads.

Each game has one host-local file at `workspace/checks/<name>.json`, limited to 64 KiB, containing its history and one independent baseline. Files are replaced atomically with owner-only access. Linked directories, linked files and invalid history are rejected. Readers show empty history if unavailable, and checks refuse to overwrite damaged state. History follows the registered name, so use a fresh name for a different game.
