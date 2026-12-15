# Drawing a world

The Canvas 2D renderer uses local pixel art and reads the [simulation](simulation.md) on demand. The browser player creates a renderer for you. Pass the options below as the player's `art` option, or draw a single frame yourself.

```ts
import { createRenderer } from '@hermretro/hermatic-engine/art'

canvas.width = 480
canvas.height = 270
canvas.style.imageRendering = 'pixelated'

const renderer = createRenderer(canvas, {
  quality: 'high',
  reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
  palette: { sunlit: '#ffe376' },
})
renderer.draw(sim)
```

Keep the canvas at game resolution. Scale its CSS box while preserving the aspect ratio. The starter uses 280 × 270 in portrait. Changing the canvas dimensions takes effect on the next draw.

## Art direction in world data

Set an outdoor region's `theme` to `coast` (default), `forest`, `dusk` or `alpine`. The renderer exports these colors as `palettes`. The `palette` option overrides individual colors across all regions. The world seed controls the mountains, trees, clouds and ground detail. Pass a renderer `seed` to change the scenery independently of simulation weather.

- A `ground` surface fills the space below its contour. Use `deck` or `stone` for narrow platforms that leave a route visible underneath.
- In outdoor regions, leave roughly 70 pixels from the ground to the bottom of the region. The near waterline rises from 35 to 59 pixels above the bottom with the tide. A gap or suspended deck reveals the water. This layer is decorative. Use the `low-tide` condition to gate an action.
- An `interior` region gets timber walls, bookshelves, windows and lamps. Set the main floor near 70 pixels above the bottom. Rain stays outdoors.

| Entity kind                                         | Default drawing                                        |
| --------------------------------------------------- | ------------------------------------------------------ |
| `spawn`                                             | Invisible                                              |
| `pickup`, `crystal`, unknown kinds                  | Floating gemstone                                      |
| `tower`, `beacon`                                   | Striped lighthouse with pennant, about 165 pixels tall |
| `door`, `house`                                     | Cottage outside, wooden door inside                    |
| `npc`, `wildlife`                                   | Sailor and rabbit, respectively                        |
| `checkpoint`, `flag`                                | Waving pennant                                         |
| `portal`, `sign`, `lamp`, `chest`, `boat`, `bridge` | Landmark or prop                                       |
| `tree`, `flower`, `rock`                            | Vegetation or stone                                    |

Drawings use the entity's surface anchor. A bridge prop needs a walkable surface. Set up behavior and links in the [world](world.md). Gold arrows mark authored interactions. The current action shows an exclamation or lock. Set `markers: false` for a custom prompt.

## Add your own sprites

A sprite is an array of text rows. Unmapped characters are transparent. Supply an artist for any entity kind, including an existing one. This example paints a two-frame moth centered six pixels above its anchor.

```ts
import { createRenderer, frameAt } from '@hermretro/hermatic-engine/art'

const wings = [
  ['o...o', 'ooXoo', '..X..'],
  ['..X..', '.oXo.', 'o...o'],
]
const renderer = createRenderer(canvas, {
  artists: {
    moth({ pixels, time }, entity) {
      const rows = frameAt(wings, time * 120, 12)
      pixels.sprite(rows, { o: '#ffbc48', X: '#53345d' }, entity.x - 2, entity.y - 7)
    },
  },
})
```

All hooks draw in world pixels with positive y pointing down. Each receives an `ArtFrame` with `pixels`, `sim`, `region`, `camera`, `palette`, `quality` and `time`. Treat simulation and camera data as read-only. Use `time` for ambient animation. It tracks simulation seconds and stays at zero in reduced motion. For gameplay timing, use `sim.tick`.

1. `background(frame)` draws over the sky or room, behind terrain.
2. `entityArtists[id](frame, entity)` takes priority over `artists[kind](frame, entity)`. The selected function replaces that entity's art and receives scene lighting. The renderer queries nearby actors with 70 pixels of horizontal overscan and up to 170 pixels of vertical space above their feet.
3. `entityLights[id](frame, entity)` paints a custom light after the night overlay. Default lights fade at dawn. Custom lights have control over their own timing.
4. `hero(frame)` replaces the player after lighting.
5. `foreground(frame)` draws above the player and near foliage, before rain and markers.

For a variation on a built-in, import `landmark`, `hero`, `marker`, `villager` or `wildlife` from the art module. For instance, a custom keeper can call `villager(frame.pixels, entity.x, entity.y, frame.time, entity.dir)` before drawing an accessory. For data-only projects, see [authored sprites and lighting](authoring.md).

Use `pixels.rect(color, x, y, width, height)`, `line(color, x, y, endX, endY)`, `oval(color, x, y, rx, ry)`. The raw `pixels.ctx` uses canvas coordinates. Subtract `camera.x` and `camera.y` from world positions before calling it directly. Pass `true` as the last argument to `sprite(rows, colors, x, y, flip)` to mirror horizontally. `frameAt(frames, tick, ticksPerFrame, false)` holds the last frame. `noise(integer, seed)` returns a repeatable sample in [0, 1).

## Camera and performance

Call `renderer.setView({ x, y, region })` to position the top-left corner within ±2 billion pixels on each axis. Omit `region` to follow the player's current region. Call `setView(null)` to restore tracking. After drawing, `renderer.camera` reports the rendered origin. `worldToScreen(x, y)` and `screenToWorld(x, y)` return points in canvas and world units. For pointer events on a borderless canvas, convert CSS positions first.

```js
const box = canvas.getBoundingClientRect()
const point = renderer.screenToWorld(
  ((event.clientX - box.left) * canvas.width) / box.width,
  ((event.clientY - box.top) * canvas.height) / box.height,
)
```

The optional `camera` hook receives the default target, the previous rendered origin, ticks since the last draw, simulation and region. Explicit views bypass the hook. This example eases vertical motion at up to six pixels per simulation tick.

```js
function camera({ target, previous, elapsedTicks }) {
  if (!previous) return target
  const limit = elapsedTicks * 6
  return {
    x: target.x,
    y: previous.y + Math.max(-limit, Math.min(limit, target.y - previous.y)),
  }
}
```

The cache sizes itself to the viewport, up to 32 moving scenery strips at 480 × 270 on high quality. Larger pixel canvases need more memory. The renderer can also draw into an `OffscreenCanvas` in a worker. `stats()` returns the current strip `count`, number of cached landmark and glow `sprites`, estimated total RGBA `bytes` and cumulative `hits` and `misses`. Driver overhead and the visible canvas are excluded. `setQuality('low')` skips clouds, birds, close foliage and fine ground accents and uses fewer raindrops and ripples. `setReducedMotion(true)` freezes decorative motion and sprite cycles. Both settings preserve simulation updates.

A new compiled map, region or canvas size clears cached art automatically. Quality changes keep shared imagery and invalidate only effect-dependent strips. Call `invalidate()` after editing an existing palette override in place. Call `dispose()` to release cached canvases.

## Optional sound

Create or resume an `AudioContext` in a user gesture, then pass it to `createAudio` from the same module. For example, call `audio.play('pickup', { offset: sourceX - sim.player.x, range: 240, volume: 0.7 })` after collecting an item. Positive offsets pan right. The range defaults to 240 pixels. Volume defaults to 1 and falls linearly with distance.

Cues are `pickup`, `jump`, `step`, `door` and `locked`. Use `audio.play([440, 660, 880])` for a custom melody of up to 64 frequencies in Hz. Call `const stop = audio.loop(decodedBuffer, { volume: 0.15 })` to start ambience and `stop?.()` when leaving the area. All sounds share eight voice slots. A new cue can replace a footstep. An inactive context, an inaudible sound, a full channel list or a disposed helper makes `play` return false or `loop` return null. Devices without stereo panning still get distance attenuation. `audio.dispose()` stops voices and disconnects their nodes. The caller owns the context and closes it when finished.
