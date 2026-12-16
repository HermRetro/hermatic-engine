# Pixel lighting and weather

Use `paintClimate` with a browser or native 2D canvas context. Draw the scene first so the water has something to reflect. Each layer is optional, so a game that already paints its sky and rain can add only the lamp or pool. The painter saves and restores the context, including when a terrain or mask callback throws.

```js
import { paintClimate } from '@hermretro/hermatic-engine/rendering/climate'
import { createClimate } from '@hermretro/hermatic-engine/ecology'

const forecast = createClimate(73)
const pier = { left: 195, right: 205, top: 133, bottom: 227 }
const channel = [65, pier.left, pier.right, 330]
const layers = {
  shade: { color: '#11172f', opacity: 0.26 },
  rays: [{ x: 142, y: 8, width: 27, height: 155, drift: 54, sway: 4 }],
  lamps: [{ x: 185, y: 88, width: 8, height: 98, spread: 51 }],
  blockers: [pier],
  pools: [{ left: 65, right: 330, y: 178, depth: 49, mask: () => channel, tint: '#235977' }],
  ledges: [{ left: 114, right: 254, y: 133, maxDepth: 4 }],
  weather: { density: 0.8 },
}

function drawEffects({ pixels, sim, camera, time, quality }, reducedMotion) {
  const climate = forecast(sim.environment)
  paintClimate(pixels.ctx, { camera, time, climate, quality, reducedMotion, seed: 73 }, layers)
}
```

Pass a context in screen coordinates and geometry in world pixels. The camera is the top-left world point. Positions snap to whole pixels and rectangles exclude the right and bottom edges. Call `drawEffects(frame, reducedMotion)` from an art hook, or use `paintClimate` directly in a custom renderer. Set `time` to elapsed simulation seconds. Drawing never advances simulation. For an ecology frame, pass `ecologyFrame.climate` directly. The legacy region forecast with `rain`, `snow`, `cover`, `wet`, `wind` and fractional `night` also works.

Layer order is shade, rays, lamps, pools, ledges, then weather. Use separate calls to draw scenery between layers. The SDK player already paints a darkness overlay and outdoor rain. Omit `shade` and `weather` when retaining those effects.

## Shafts and lanterns

- `shade: true` adds a navy night wash. Override `color` and `opacity` with an object.
- Each ray or lamp starts at the center of its top edge `{ x, y }` and extends down by `height`. Set `width` at the top, `spread` for the number of pixels added to **each** side at the foot and signed `drift` for the horizontal offset of the foot. `sway` sets optional side-to-side motion in pixels.
- `color` and `opacity` tune the light. Rays favor daylight and lamps favor darkness. Use `always: true` for an indoor light. A sky forecast with fractional darkness produces a crossfade.
- `bands` contains strips of `[left, right, opacity]` across the light from −1 at the left edge to 1 at the right. For example, `[[-1, -0.2, 0.35], [0.1, 1, 0.8]]` leaves a gap. Overlapping bands brighten the core.
- `blockers` are opaque rectangles like the pier. They cast shadows down the beam even if the obstacle itself sits above the viewport. Each light may override the common list. Use `blockers: []` to ignore it.

## Pools and ripples

A pool occupies `[left, right)` from its waterline `y` down by `depth`. Adjust `opacity`, vertical reflection `scale`, horizontal wave `amplitude`, `tint` and `tintOpacity`. The painter reads horizontal strips above the waterline from the current canvas. An optional `source` canvas must align with the same camera. No pixel readback is required.

- Supply `mask(worldY)` for a shaped shoreline or gaps around pilings. Return sorted non-overlapping world intervals as `[left, right, left, right, ...]`, or an empty array for a dry row. Reuse one array for regular spans. Reflections, tint, ice and glints all respect the mask.
- Add short-lived disturbances to `ripples` as `{ x, y, start, duration, radius }`, using seconds for start and duration and an absolute world position on the water. The defaults are 0.9 seconds and 12 pixels. Remove expired events from the game's list. `glintColor` changes highlights.
- Set `frozen` explicitly or let the climate freeze pools at an ice value of 0.65. Frozen water uses `iceColor` and suppresses ripples. Gameplay collision remains the simulation's responsibility.

## Snow and rain

A ledge takes `left`, `right`, and either a fixed `y` or a function of world x that returns its height. Pass a terrain function shared with collision for sloping banks. Snow piles grow up to `maxDepth` (default 5 pixels, limit 32). Tune `snowColor`, `shadowColor`, `wetColor`, `glintColor` and `seed` per ledge. Wet and frozen ground come from the forecast, so skipping time and replaying a frame give the same result.

Use `weather: true` or specify `density` (0–4), `rainColor`, `flakeColor` and `shelters` as rectangular dry areas. Positive wind blows right. Keep shelter, blocker, light and ripple lists local to the current scene.

## Cost and accessibility

On high quality, each precipitation type uses at most 248 particles. Low quality caps it at 56, simplifies beams and deposits, drops ambient rain rings and coarsens suitable water strips. Authored masks and shadow edges still resolve individual rows. With `reducedMotion: true`, the weather and beams hold a fixed pose, reflections stay still and no transient rings play. Changes in the underlying climate still affect visible conditions.
