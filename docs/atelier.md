# Pixel art atelier

Build a scene from editable, ordered brushes. Compilation is deterministic, runs without a browser and returns indexed pixels. Preserve the recipe with the game so a future edit can change a roof, move a tree or replace a single stamp. Each scene is independent of terrain collision and game logic.

## Paint a scene

```js
import { artExamples, bakeArt, compileArt, validateArt } from '@hermretro/hermatic-engine/atelier'
import { canvas } from '@hermretro/hermatic-engine/core/pixels'

const recipe = structuredClone(artExamples.lodge)
recipe.style = 'frost'
recipe.palette = { trim: '#fab480', leaf: '#305372' }
recipe.layers[1].pieces[0].roof = 'gable'
const diagnostics = validateArt(recipe)
if (diagnostics.length) throw Error(JSON.stringify(diagnostics))

const art = compileArt(recipe)
const draw = bakeArt(art, canvas)
export function paint(ctx, x, ground, tick, reducedMotion) {
  draw(ctx, x - 80, ground - 89, reducedMotion ? 0 : tick)
}
```

Compile after edits or when loading an asset. `bakeArt` takes a function that returns a new canvas of the requested width and height. The returned painter makes one image blit per call. Shared instances can use different ticks. Re-bake after changing the source art. The original layers may be released once the painter is ready.

For direct editing, call `drawArt(ctx, art, x, y, tick)`. Both painters place the upper left at rounded coordinates. `tick` defaults to zero. Use the simulation tick to synchronize animation with pause and playback. Omit the tick or pass zero for reduced motion.

## A complete small recipe

```json
{
  "width": 32,
  "height": 32,
  "frames": 4,
  "ticks": 12,
  "style": "dusk",
  "layers": [
    {
      "id": "signal",
      "pieces": [
        { "kind": "lantern", "x": 15, "y": 28, "height": 20, "radius": 12 },
        {
          "kind": "block",
          "x": 9,
          "y": 27,
          "width": 13,
          "height": 5,
          "color": "slate",
          "texture": "brick"
        }
      ]
    },
    {
      "id": "spark",
      "pieces": [{ "kind": "stamp", "x": 22, "y": 3, "rows": [".f.", "flf", ".f."], "frame": 2 }]
    }
  ]
}
```

`validateArt(input)` returns diagnostics with paths into the recipe. `compileArt(input)` rejects an invalid recipe with the first error. Start with `artExamples.beacon`, `artExamples.grove` or `artExamples.lodge` to see a compact sprite, an autumn grove or a cabin with a smoking chimney. Copy an example before changing it.

## Recipe fields

- `width` and `height` each accept 1–512 pixels. Coordinates start at the top left. Positive y runs down. Pieces clip to the canvas.
- `style` selects `dusk` (default), `frost` or `ember`. Override any role in `palette` with a six-digit hex color. `artPalettes` exports the complete role maps.
- `frames` runs from 1 to 8, default 1. `ticks` gives 1–1200 simulation steps per frame, default 12. All layers share the same animation loop.
- `seed` selects a 32-bit unsigned variation, default 1. Each piece derives its own seed from this value, layer ID, kind and position. Set a piece's own `seed` to keep it identical when moving it.
- `layers` contains 1–16 layers in back-to-front order. Each needs a unique `id` of 1–64 letters, digits, hyphens or underscores starting with a letter or digit, and a `pieces` array in paint order. Set `visible` to false to exclude a layer from the preview and final sprite while preserving its pixels.

Each piece requires a `kind` and integer `x` and `y` between −1024 and 1024. These mark the bottom center for scenery or the upper left for stamps and blocks. Add an optional zero-based `frame` to paint only at that frame. Heights describe the brush body. Allow space above for smoke, flower heads and lights.

| Kind      | Required fields                                              | Options                                                                                                                                         |
| --------- | ------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `tree`    | `height` 12–384                                              | `species` pine, oak or birch. `lean` −0.5 to 0.5. `density`, `snow`, `wind`.                                                                    |
| `cabin`   | `width` 40–384 and `height` 32–256                           | `roof` gable, gambrel or shed. `floors` 1–3. Allow at least 22 pixels per floor plus 10 for the roof. `lit` and `chimney` default true. `snow`. |
| `meadow`  | `width` 1–512 and `height` 2–32                              | `density`, `wind` and the color role `flower`.                                                                                                  |
| `cliff`   | `width` 8–512 and `height` 4–512                             | `moss` and `snow`.                                                                                                                              |
| `lantern` | `height` 10–128                                              | `lit` defaults true. `radius` 0–48 sets the dithered halo.                                                                                      |
| `block`   | `width` and `height` 1–512, `color` role                     | `texture` flat, boards, brick or dither. `detail` sets the second color role. Set `color` to `clear` on a flat block to erase only its layer.   |
| `stamp`   | `rows` of equal-width pixel strings, 1–512 in each dimension | `flipX` and `flipY`. Transparent dots leave earlier pieces intact.                                                                              |

Density, moss and snow accept fractions from 0 to 1. Wind displacement accepts 0–5 whole pixels. Brush dimensions, ticks, frames, radii and floor counts are integers.

## Use a recipe in world data

A world can carry recipes for its own [kinds](art.md#art-for-a-kind), up to 96 × 96, without any code. Keep a separate recipe for the lit version. The renderer compiles each once.

```json
{
  "art": {
    "lodge": {
      "recipe": {
        "width": 96,
        "height": 80,
        "layers": [
          {
            "id": "walls",
            "pieces": [{ "kind": "cabin", "x": 48, "y": 80, "width": 84, "height": 60, "lit": false }]
          }
        ]
      }
    }
  }
}
```

## Working with indexed pixels

`artKeys` maps roles to the one-character codes below. A dot means transparent.

| Role  | Key | Role  | Key | Role  | Key | Role  | Key |
| ----- | --- | ----- | --- | ----- | --- | ----- | --- |
| ink   | i   | shade | s   | slate | v   | stone | r   |
| bark  | b   | wood  | w   | tile  | t   | trim  | p   |
| flame | f   | light | l   | pine  | d   | leaf  | g   |
| moss  | m   | bloom | a   | haze  | h   | snow  | n   |

Each `art.layers[i].frames[j]` is an array of row strings. Replace a row with a same-width row to retouch individual pixels. To preserve a retouch through recompilation, put a small stamp at the end of the original layer. Create a frame-specific clear block first if you need to remove underlying pixels from that layer.

`flattenArt(art)` composites visible layers and returns `{ colors, frames, ticks }`. For scenes within 32 × 32 pixels the result can be assigned to [an authored sprite](authoring.md) subject to the world's sprite budget. Use the cached painter in a custom artist for larger scenery.

The compiler allows 256 pieces, 1,048,576 layer pixels across all frames and a brush work budget of 4,194,304 cells including repetitions. Hidden layers and offscreen pieces still count. Keep large static scenery separate from small moving elements such as a chimney plume or lantern.

Assign a stable seed to each piece that should keep its silhouette when moved. Without one, the brush includes its position in the seed to distinguish repeated vegetation. For identical pixels on every player, compile to indexed rows once and ship the rows.
