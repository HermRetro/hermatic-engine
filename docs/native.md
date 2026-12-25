# Native desktop games

The player opens a native window with winit. Rust owns input, the pixel buffers, blending, save files and audio device. wgpu presents with nearest-neighbor sampling and falls back to software. QuickJS runs the bundled game logic and art scripts, or V8 in the [fast player](#the-fast-player). A game ships with no Node, browser, server or engine checkout. The player accepts trusted scripts. Treat a game package like an executable.

## Setup

Develop on Linux or macOS with a recent stable Rust toolchain, Cargo and a C compiler. Linux needs pkg-config, the ALSA and udev development files and a graphical desktop. Debian packages include build-essential, pkg-config, libasound2-dev and libudev-dev. On Arch-based systems install base-devel, alsa-lib and systemd-libs. On macOS use the Xcode command line tools.

From an engine checkout with npm dependencies installed, run the following once and again when the runtime changes.

```sh
npm run build
npm run build:native
```

Run `npm run export:native` inside a new generated game to package it. In existing games use `npx hermatic export native`. A successful export replaces dist. On Linux run the executable named after the world ID, keeping game.hpk beside it. On macOS open the unsigned application bundle. A distribution build needs signing and testing on each target. The JavaScript export API also accepts a host-selected player binary for a specified target platform (linux, darwin or win32). Supplying a compatible compiled binary is the caller's responsibility. The build writes the licenses of everything in a player into a file beside it, such as target/release/hermatic-player.licenses.txt. The export puts that file beside game.hpk as LICENSES.txt. Keep it there when you give the game to others. A binary from elsewhere without such a file leaves that to the caller. Build on the oldest Linux distribution you support, using portable CPU flags. The executable needs compatible glibc, ALSA and udev libraries. Native mobile app packages require their own host.

The standard player uses world.json, the `story.json` beside it, optional trusted --config hooks and the built-in renderer. Browser DOM overlays and arbitrary main.js code do not transfer. A `story` exported by the config module plays in place of `story.json`. Up and down move between replies and E or Enter answers. It saves after successful interactions and plays the same [soundscape](soundscape.md#games-on-the-shell) as the browser shell, silenced while paused or out of focus. The sound choice is kept with the saves. Press R to reload, N to change time, M or a controller's Select to turn sound off or on, Escape to pause and F11 to toggle fullscreen. See the [controller mapping](../native/display/README.md). The data directory is per user and game ID. Choose a unique ID. Saves share a 4 MiB game budget. If the save file cannot be parsed, the player keeps it beside the original as `saves.damaged.json` and starts a new one. It never replaces an earlier damaged copy or an unreadable file, and reports saving as unavailable instead.

## The fast player

The standard player interprets the scripts with QuickJS. That keeps a game small, about 11 MB, and is enough for worlds like the starter. A game with much more art and simulation can ask for the fast player instead. It compiles the scripts with V8, the engine of Chromium, and takes about 60 MB. Build it once in the engine checkout, beside the standard one.

```sh
npm run build:fast
```

Then pass `--fast` to `npx hermatic export native`, or `fast: true` to `exportNative`. The native_capture, native_profile and game_export MCP tools take `fast` as well. Everything else stays the same. Both players give the scripts the same functions, keep the same saves, read the same game.hpk and paint with the same code.

The first build downloads V8 as a ready-made static library from the releases of [rusty_v8](https://github.com/denoland/rusty_v8), which exist for Linux with glibc, macOS and Windows, each on x64 and ARM64. It needs Python 3 or curl for that. See the variables `RUSTY_V8_MIRROR` and `RUSTY_V8_ARCHIVE` there for a build without a network. On a Mac the game then needs macOS 13 or later, and an application signed for the hardened runtime needs the entitlement `com.apple.security.cs.allow-jit`.

Both players stop scripts that take longer than 15 seconds to start or 5 seconds for a frame, and scripts that keep more than 512 MB. V8 leaves out buffers with a `maxByteLength`. Canvases have 384 MB of their own and are collected when nobody holds them any more. An error ends the game and names its message and the place in the bundled script, also when a microtask or a finalizer throws it. A rejected promise nobody handles passes without a word. There is no module loader, network, file access or WebAssembly.

The players differ where the script engines do. V8 brings `Intl` and sorts `localeCompare` by language like a browser, while QuickJS compares code points. The last digit of `Math.sin`, `Math.exp`, `Math.hypot` and their kin can differ, as it does between browsers. Round such a number before a decision hangs on it.

## Custom game entry

```js
import { exportNative } from '@hermretro/hermatic-engine/export/native'
await exportNative({ id: 'dawn', title: 'Dawn', entry: 'native.mjs', width: 480, height: 270 })
```

The entry module exports a synchronous factory. Share simulation and art modules with the web player. Keep browser UI code in the browser entry.

```js
export default function create({ canvas, createCanvas }) {
  const ctx = canvas.getContext('2d')
  let x = 16
  return {
    step(held, pressed) {
      if (pressed.reset) x = 16
      x = Math.max(0, Math.min(canvas.width - 8, x + Number(held.right) - Number(held.left)))
    },
    draw(seconds, alpha) {
      ctx.fillStyle = '#151630'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      ctx.fillStyle = '#ffcc87'
      ctx.fillRect(x, 180, 8, 12)
    },
    inspect() {
      return { x }
    },
  }
}
```

The host calls step at 120 Hz and draw once per frame, with fractional interpolation alpha. Input fields are left, right, jump, up, down, use, reset, map, pause, time, enter and blur. The game owns pause behavior. Use createCanvas for cached layers. Drawing supports axis-aligned pixel transforms, fills, paths and clips made of rectangles, sprites, gradients, bitmap labels, pixel buffers, `reset()` and every `globalCompositeOperation` of a browser. `fill` and `clip` take `nonzero` and `evenodd`. `copy` and `source-in` change only what a shape covers, where a browser also clears the rest of the clip. Give such a shape the size of the clip. Curves, lines, strokes, rotations and patterns do not exist, and calling one throws an error with its name. Shadows and `filter` have no effect. Colors accept hex, CSS names, `rgb()` and `hsl()`. Keep effects aligned to the pixel grid. For audio see [soundscapes](soundscape.md). The localStorage subset handles string getItem, setItem and removeItem. The structuredClone fallback is for JSON documents.

## Repeatable verification

Pass `--replay route.json` or `--capture frame.png` to a packaged executable. These run offscreen without sound or disk saves. Captures require a fresh filename. Each replay segment holds a bitmask for a number of frames at 60 fps. The JSON report includes a snapshot after every segment, pixel buffer memory and CPU timings including rasterization, with `startMs` for running the game's script before the first frame. Display latency is excluded.

```json
[{ "frames": 26, "keys": 2 }, { "frames": 1, "keys": 32 }, { "frames": 12 }]
```

Bits in order from least significant are left, right, jump, up, down, use, reset, map, pause, time, enter and blur. Up to 4096 segments and 216000 total frames are accepted locally. The native_capture and native_profile MCP tools allow 64 segments and 3600 frames on validated SDK worlds. They never accept client-supplied script paths. Only writable sessions can request game_export with target native.

## WebAssembly

Install the Rust target with `rustup target add wasm32-unknown-unknown`, then run `npm run build:wasm` in the engine. Pass `--wasm` on web exports or `wasm: true` to exportWeb. Only games importing the [traversal module](traverse.md) embed its Rust implementation. The rest of the game remains JavaScript. Environments blocking WebAssembly use the matching JavaScript physics. Standard web exports keep working without Rust.

For the full native test suite install Chromium through npm run setup and the Rust wasm target, then run `npm run test:native`. The checks of the fast player are skipped until `npm run build:fast` has built it.
