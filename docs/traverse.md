# Traversal physics

Call `traverse(mode, body, controls)` once per 1/120 second simulation tick. It returns a fresh `{ x, y, vx, vy }` and leaves its arguments unchanged. Coordinates are pixels, velocities are pixels per second, and positive y points down. A body needs x and y. Both velocities default to zero.

```js
import { traverse } from '@hermretro/hermatic-engine/physics/traverse'

let body = { x: 80, y: 160, vx: 196, vy: -35 }

function tick(input, wind) {
  body = traverse('glider', body, {
    drive: Number(!!input.right) - Number(!!input.left),
    pitch: Number(!!input.up) - Number(!!input.down),
    brake: Number(!!input.brake),
    windX: wind.x,
    windY: wind.y,
  })
  return body
}
```

Use the engine's fixed clock or simulation tick. Sample the controls and local environment each tick, even while a button stays held. Pass the previous result back in to continue moving. The game chooses when to attach, release, collide with terrain or switch modes. Keep the returned velocity when detaching for a momentum-preserving jump.

The `rope` mode swings. To climb a rope, a vine or a ladder between two floors, use a [link with `via`](world.md#stairs-ladders-and-lifts), which the simulation climbs by itself.

## Controls

`drive` is a signed axis from -1 (left) to 1 (right). `brake` runs from 0 to 1. Both default to zero and clamp to their ranges. Use numeric values for buttons and apply a controller dead zone before calling. Environment values and pitch default to zero except for the geometry listed below.

| Mode     | Required geometry              | Behavior                                                                                                                                                                                                                                                  |
| -------- | ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `glider` | None                           | Steering sets airspeed. With no steering the glider coasts. Use `pitch` from -1 for a dive to 1 for a flare. Flaring spends airspeed for lift. Braking stalls the wing. Air velocity comes from `windX` and `windY`, with negative y for updrafts.        |
| `boat`   | `left`, `right`, `surfaceY`    | The hull settles toward the sampled waterline with a damped spring. Feed changing wave heights into `surfaceY`. The boat drifts with horizontal `current` and part of `windX`. Full braking holds horizontal position once stopped.                       |
| `train`  | `left`, `right`                | Accelerate gradually, coast with low rolling resistance, brake or reverse. Tracks are horizontal. The train keeps its y and clears vy.                                                                                                                    |
| `rope`   | `anchorX`, `anchorY`, `length` | Gravity, horizontal pumping and wind act along the swing. Drive in the direction of travel to build speed. Braking damps the swing. `windX` acts as a horizontal acceleration here. The constraint removes radial velocity, leaving a tangent on release. |

Boat and train endpoints are inclusive x coordinates of the body center. Both slow down automatically before reaching an endpoint, stop exactly there under continued drive and can reverse immediately. Supply `left <= right`. A rope needs at least 8 pixels of length. Starting at the anchor places the body below it. Pass only finite numbers with absolute value at most `1e100`. The JavaScript API throws on invalid geometry, mode or body data.

## Native and browser hosts

The JavaScript implementation runs when `globalThis.__traverse` is absent. The native players bind the Rust function directly, like this on QuickJS.

```rust
global.set("__traverse", rquickjs::function::Func::from(hermatic_traverse::step))?;
```

Build the browser module from the same crate at the workspace root.

```sh
rustup target add wasm32-unknown-unknown
cargo build --locked --release -p hermatic-traverse --target wasm32-unknown-unknown
```

Serve `target/wasm32-unknown-unknown/release/hermatic_traverse.wasm` with the game, or pass the exported bytes to the same initializer. A host can install it before the first tick.

```js
import { traverseWasm } from '@hermretro/hermatic-engine/physics/traverse'

const response = await fetch('./hermatic_traverse.wasm')
if (!response.ok) throw Error('Traversal module failed to load')
const { instance } = await WebAssembly.instantiate(await response.arrayBuffer())
globalThis.__traverse = traverseWasm(instance)
```

The module has no imports. The adapter owns a synchronous 11-double buffer per instance. It writes state then controls, calls `traverse_step(mode, inputLength)`, and copies out the first four slots. Keep one instance per worker. To use the JS fallback, leave the hook unset.

Both bridges implement `__traverse(mode, state, input)`. Rust exposes `pub fn step(mode: u32, state: Vec<f64>, input: Vec<f64>) -> Vec<f64>`. State and result use the order `[x, y, vx, vy]`. A malformed native request returns an empty vector.

| Mode     | Packed input                                            |
| -------- | ------------------------------------------------------- |
| 0 glider | `[drive, brake, windX, windY, pitch]`                   |
| 1 boat   | `[drive, brake, left, right, surfaceY, current, windX]` |
| 2 train  | `[drive, brake, left, right]`                           |
| 3 rope   | `[drive, brake, anchorX, anchorY, length, windX]`       |

## Verification

Run `cargo test --locked -p hermatic-traverse` and `node --test tests/traverse.test.mjs`. The Node replay builds the native runner and WASM offline in a temporary directory and checks every output component against the JS implementation for 1,440 ticks per mode. It reports a skip if Rust or the WASM target is missing. Use the same Rust toolchain, build flags and lockfile for reproducible release binaries.

For a smooth rope attachment, set length to the current distance from the anchor, at least eight pixels. The constraint projects the body to that circle on the first tick and removes radial velocity. To reel in, shorten the length gradually.
