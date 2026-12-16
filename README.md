# Hermatic Engine

Build open-world pixel-art exploration games with one world document, a deterministic simulation and native desktop and browser players. An agent can inspect, change, play and render the game through [MCP](docs/mcp.md) or the [JSON CLI](docs/cli.md). A designer can open the same project in [Studio](docs/editor.md). Neither workflow requires a game repository or a web service.

## Manage several games in one project

Open the engine once in T3 and use the [game library](docs/library.md). After setup, run `npm run library -- init` followed by `npm run library -- studio`. Create a game, register an existing checkout, or give an agent access with `node tools/cli/main.mjs mcp --library ../Hermatic --manage`. Each game keeps its own repository, engine version and release schedule. The single-game quick start below uses a development link instead.

## Get started

Use **macOS or Linux** with Node.js 22.18 or newer and npm. Node 24 is the CI baseline. Clone the main branch or download and extract it. Run these commands in the engine root.

```sh
npm ci
npm run setup
node tools/cli/main.mjs create ../first-light
cd ../first-light
npm install
npm test
npx hermatic explore signal
npm run dev
```

Setup builds the TypeScript SDK and installs the Chromium headless shell for captures and profiling. For engine development without browser tools use `npm run build`. Open the printed URL to play. Run `npm run edit` for Studio. The sample lets you find a lens, unlock a tower, light a signal and return to the shore.

For an MCP client use the engine directory as its working directory and run `node tools/cli/main.mjs mcp --project ../first-light`. Call `engine_help` to get started. See [local and shared host configuration](docs/mcp.md) for workspaces, snapshots, SSH and authenticated HTTP. No listener starts during installation.

After moving or cloning a generated game, run `node tools/cli/main.mjs link ../first-light` from the new engine checkout before running `npm ci` in the game. The link stays in the game's ignored local state. Never commit private paths, service configuration or tokens.

## Choose an output

Engine tools run on macOS and Linux. Players need only the exported application or a compatible browser. No Node.js, editor or MCP server runs on their device. For desktop games, follow the [native setup](docs/native.md) before exporting.

| Game command             | Output                                     | Distribution                                                          |
| ------------------------ | ------------------------------------------ | --------------------------------------------------------------------- |
| `npm run export:native`  | Native desktop game                        | Linux executable and game.hpk or macOS application bundle             |
| `npm run build`          | Web page and hashed assets                 | Host at a web root, including nested missing-page URLs                |
| `npm run build:pwa`      | [Installable offline web app](docs/pwa.md) | Serve at a dedicated HTTPS directory on desktop and mobile            |
| `npm run build:portable` | Single local HTML file                     | Share the exported HTML with desktop browser users, including Windows |
| `npm run build:webview`  | HTML and relative assets                   | Bundle the dist directory in a platform-specific shell                |

Each command replaces the game's `dist/`. Portable builds inline bundled assets. Keep runtime fetches, external fonts and remote services out of a truly offline game. Use game-specific save keys. Local HTML storage can be shared or lost when moving the file. A hosted game or PWA is preferable for persistent saves. Webview output needs a shell that serves modules over an app origin such as an embedded HTTPS handler. Opening its HTML with a file URL can block module loading. Platform SDKs, signing, store submission and console certification are separate. [Keyboard, touch, gamepad and input recording](docs/controls.md) work through the same player.

## Creative tools

- [Hand-authored pixel brushes](docs/atelier.md) and [Studio pixel animation](docs/studio-art.md) share editable indexed frames.
- [Seasons and habitats](docs/ecology.md), [lighting and climate](docs/climate.md) and [adaptive sound](docs/soundscape.md) bring regions to life. A game's ecology runs inside its simulation and the renderer draws its snow, plants and animals.
- [Story and settlement](docs/story.md) handles dialogue, quests, crafting, relationships and repairs. Bind its commands to map entities and the shell shows the conversations.
- [Traversal](docs/traverse.md) shares boat, rail, glider and rope motion across Rust, WebAssembly and JavaScript.
- [Expeditions](docs/expedition.md) inspect the map, look for progression issues and return replayable routes.

## Extend the engine

- [World model](docs/world.md) covers regions, terrain, solid blocks, water, actors, links, gates and validation. [Streaming](docs/streaming.md) handles region assets with a resident memory budget.
- [Game shell](docs/shell.md) mounts the start card, prompts, messages, pause menu, saves, sound and touch controls around a world.
- [Simulation](docs/simulation.md) covers fixed ticks, movement, swimming, interactions, stories, ecology, climate and saves. [Authored data](docs/authoring.md) adds animated pixel sprites, lights, palettes and conditional dialogue with no code execution.
- [Art and audio](docs/art.md) covers procedural scenery, custom artists, music and effects. [Performance](docs/performance.md) gives reproducible stress workloads and device profiling guidance.
- `sdk/` contains strict TypeScript modules. `lib/` contains generated JavaScript and declarations. Use the Vite exporter to bundle the SDK and its JSON schema imports. `tools/cli/` and `tools/mcp/` use the same validators, route runner and exporter. `editor/studio/` contains the visual tools.
- [World 4-04](https://github.com/HermRetro/hermatic-world-404) keeps its existing game-specific artwork, rules, MCP adapter and editor in a separate repository.

## Development

Run `npm run lint`, `npm test`, `npm run test:browser` and `node tools/scale.mjs` from the engine root. Tests use independent fixtures. The browser suite requires Chromium. It compares the starter, the templates, each backdrop, a pool, a meadow through the seasons and a gallery of every built-in landmark with the accepted captures in `tests/golden/`. A mismatch writes `<scene>.actual.png` beside the accepted image. After reviewing an intended change, accept it with `HERMATIC_UPDATE_GOLDEN=1 node --test tests/browser/golden.test.mjs`. `npm run test:native` also compares native and browser frames. Browser tool dependencies are optional for projects consuming the built package. Use the engine checkout for the full toolchain.

- `engine/core/` contains pixel drawing, math, geometry and scenery streaming.
- `engine/physics/` contains collisions, movement, terrain, spatial indexing, mechanisms and door transitions.
- `engine/rendering/` contains the drawing batch, WebGL2 renderer and Canvas fallback.
- `editor/` provides project-specific instances of draft history, undo, redo, preview and playtest frames. Use `editorServer` from `@hermretro/hermatic-engine/editor/server` with the project's document path and validator module for localhost saves.
- `tools/web.mjs` exports a web game. Consumers supply Vite as a peer dependency.

## Web export

Call the exporter from the game project root. Use an HTML entry with a module script, a stylesheet and imported artwork. Vite follows those references, removes unused code and gives assets content-based filenames. Put files referenced by HTML or CSS in the source tree. The exporter ignores public directories and development server configuration.

```js
import { exportWeb } from '@hermretro/hermatic-engine/export/web'

await exportWeb({ id: 'coast', entry: 'index.html' })
```

The exporter owns the project's `dist/` directory. A build replaces its contents. Serve the HTML and `assets/coast/` from a web root. URLs are root-relative so a missing-page game runs on nested paths. Keep `manifest.json` for installation checks. It records SHA-256 digests and optional game and engine revisions supplied by the project. The host needs only the finished files.

## Distribution

Develop and target pull requests on `main`. Pushes run checks only. With the GitHub CLI signed in, `npm run release` previews the next stable tag. Tags start at `0.0.1` and increment the highest `0.0.x` patch. The source package uses `0.0.0` for development. Only override the tag when requested with `--version 1.0.0`.

When explicitly approved, run `npm run release -- --publish` on clean, current `main`. The release command verifies the exact Linux, macOS and compatibility checks and reruns local tests. It builds `hermatic-engine.tgz` from the committed source, stamping the tag and commit into the package. Publishing leaves games and the website untouched. World 4-04 pins that package during its own release preparation.

This engine originated in HermRetro/hermretro-site at `4e4f7e0e1d085e8b519521a18dc37116e7576e01`. World 4-04 moved to its own repository after `ae5aee2ef6cd22b294f6998369a6b223a22f2cad`.
