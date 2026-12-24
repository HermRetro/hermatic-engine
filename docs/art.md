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

Set a region's `theme` to `coast` (default), `forest`, `dusk`, `alpine` or `desert`. The renderer exports these colors as `palettes`. Set its `backdrop` to choose the scenery behind the terrain. Any theme works with any backdrop, so a `desert` theme over a `lake` gives a canyon reservoir.

| Backdrop | Region   | Scenery                                                                    |
| -------- | -------- | -------------------------------------------------------------------------- |
| `lake`   | Outdoor  | Default. Two mountain ranges across the water and a wooded far shore       |
| `ocean`  | Outdoor  | Open sea to the horizon, low islands and sea stacks in the near water      |
| `woods`  | Outdoor  | Three ranks of conifers with mist between them                             |
| `peaks`  | Outdoor  | Snow summits over a darker spur, valley mist and a conifer slope           |
| `dunes`  | Outdoor  | Stepped buttes behind two ranks of wind-shaped dunes                       |
| `cabin`  | Interior | Default. A timber room with its own furniture, windows and lamps           |
| `cave`   | Interior | A cavern with depth: crystals, pools, ferns, mushrooms and cracks of light |

The windows of a cabin show the land its doors lead to, at the hour it is there: the `backdrop` and theme of the nearest outdoor region by way of links. Every room is furnished in its own way, chosen by its ID and the seed, and its posts, shelves and lamps leave room for the doors and other tall things you put in front of the wall. The pillars and crystals of a cave do the same.

The exported `backdrops` and `interiors` list these names. The `palette` option overrides individual colors across all regions. Write them as `#RRGGBB`. Other CSS colors such as `red` or `#f00` are converted, and one the canvas cannot read throws an error naming the key. An override of `sky` or `haze` takes most of the weight over the hour by day, so a green sky stays green, and yields to the night after dark. The world seed controls the mountains, trees, clouds and ground detail. Pass a renderer `seed` to change the scenery independently of simulation weather.

- A `ground` surface fills the space below its contour. Use `deck` or `stone` for narrow platforms that leave a route visible underneath.
- Everything raised is held up. A `deck` stands on timber posts and a `stone` walk on arched piers, spaced along its length and reaching the ground, the bed of the water or the bottom of the region. An end that meets land is braced into the bank. A deck or walk cut into steps is one piece, with its string under every riser. The broken end of a `ground` surface is a cliff with ledges.
- A `solid` volume is drawn as masonry in the region's theme. One with air under it stands on pillars, or hangs on chains when a roof or beam is closer. A `water` volume tints everything in it down to the first `ground` surface, so the banks of a pool stay dry, and its top ripples. Its bed is silt with stones and weed, without the grass and flowers of the bank. Dig the pool into the terrain and let the water volume span the hollow.
- In outdoor regions, leave roughly 70 pixels from the ground to the bottom of the region. The near waterline rises from 35 to 59 pixels above the bottom with the tide, and a gap or suspended deck reveals the water. The dry backdrops `peaks` and `dunes` show the slope beyond, sinking into mist. This layer is decorative. Use the `low-tide` condition to gate an action.
- In an `interior` region set the main floor near 70 pixels above the bottom. A cave hangs its roof 150 pixels above that floor. Rain stays outdoors. Its pillars, falls, pools and light cracks fill the wall for themselves, so a cave needs no props to be more than bare rock.
- Keep every region at least as wide as the widest view, 480 pixels in the default player. A narrower region shows scenery past its bounds.

| Entity kind                                         | Default drawing                                                                                                                                                                                                                                                |
| --------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `spawn`, `habitat`                                  | Invisible. A habitat anchors an [ecology](ecology.md)                                                                                                                                                                                                          |
| `pickup`, `crystal`, unknown kinds                  | Gemstone in a ring of stones. The `coin` variant bobs                                                                                                                                                                                                          |
| `tower`, `beacon`                                   | Striped lighthouse with pennant, about 165 pixels tall                                                                                                                                                                                                         |
| `door`, `house`                                     | One of three houses outside, an arched door inside                                                                                                                                                                                                             |
| `tavern`                                            | Two storeys, a long roof and a hanging sign                                                                                                                                                                                                                    |
| `stall`, `mooring`                                  | Market stall with an awning, mooring post with a rope                                                                                                                                                                                                          |
| `lantern`                                           | Small lantern, made to be mounted                                                                                                                                                                                                                              |
| `entrance`                                          | Way into a hillside, a cellar or a stair. On a slope it is cut into the rising side                                                                                                                                                                            |
| `npc`, `wildlife`                                   | [Person](#people), and [animal](#animals) of `data.species` or a hare                                                                                                                                                                                          |
| `checkpoint`, `flag`                                | Waving pennant                                                                                                                                                                                                                                                 |
| `portal`, `sign`, `lamp`, `chest`, `boat`, `bridge` | Landmark or prop. A sign near the edge of its region points out of it                                                                                                                                                                                          |
| `tree`                                              | `oak`, `orchard`, `pine` and `poplar`. The theme and the place of the tree pick one by default. `hollow` has a door and windows, and a tree whose link leads into a `tree` room is hollow by itself. `snag` is a dead, broken trunk, where an owl likes to sit |
| `rock`, `flower`                                    | A mossy boulder, and a single flower that leaves its seed head in winter                                                                                                                                                                                       |
| `cactus`, `mushroom`                                | Saguaro and a pair of toadstools                                                                                                                                                                                                                               |
| `windmill`                                          | Stone mill with turning sails, about 90 pixels tall                                                                                                                                                                                                            |
| `well`, `ruin`, `statue`, `tent`                    | Roofed well, broken colonnade, robed figure, camp tent                                                                                                                                                                                                         |
| `campfire`                                          | Flickering fire that throws embers and lights the dark                                                                                                                                                                                                         |
| `barrel`, `fence`                                   | Small props for yards and docks                                                                                                                                                                                                                                |
| `bed`, `bench`                                      | A made bed, and a bench for two or three                                                                                                                                                                                                                       |
| `hearth`                                            | Brick fireplace with a clock on its mantel                                                                                                                                                                                                                     |
| `table`, `plant`                                    | A table laid for a meal, and a bush in a clay pot                                                                                                                                                                                                              |
| [Furniture](#rooms-and-furniture) and windows       | Everything else a room holds                                                                                                                                                                                                                                   |

Bushes are plants: put them in the `flora` of an [ecology](ecology.md), where they flower, fruit and wither with the year. Any kind missing here needs [art of its own](#art-for-a-kind).

Use `entrance` or `door` for a way in that a person built. The violet `portal` is for magic.

Drawings use the entity's surface anchor. A bridge prop needs a walkable surface. Set up behavior and links in the [world](world.md). Gold arrows mark authored interactions. The current action shows an exclamation or lock. Set `markers: false` for a custom prompt.

### Variants, states and light

A `variant` in an [entity state](authoring.md#states) picks a look by name. `landmarkVariants` lists them. An unknown name keeps the usual look.

| Kind            | Variants                                                                                                          |
| --------------- | ----------------------------------------------------------------------------------------------------------------- |
| `house`, `door` | `cottage`, `barn` and `gabled` outdoors. The place of the house picks one by default                              |
| `entrance`      | `hillside` (default outdoors and in a cave), `stairwell` (default in a room), `cellar` and `stair`                |
| `tree`          | `oak`, `orchard`, `pine` and `poplar`. The theme and the place of the tree pick one by default                    |
| `pickup`        | `crystal` (default) and `coin`                                                                                    |
| `bed`, `bunk`   | Quilts in `teal`, `red`, `gold` and `blue`. The place of the bed picks one by default                             |
| `chair`         | `left` and `right`, the way it faces. By default it turns to the nearest table, desk or fire                      |
| `sign`          | `right` and `left`, the way it points. Within 160 pixels of the left edge of its region it points left by default |
| `hearth`        | `brick` and `stone`. Stone rooms and caves get `stone` by default                                                 |
| `table`         | `meal` (default), `desk` with a scroll and quill, and `bare`                                                      |
| `painting`      | `sea`, `hills` and `portrait`. The place of the painting picks one by default                                     |

```json
{ "data": { "hermatic": { "states": [{ "when": {}, "set": { "variant": "cellar" } }] } } }
```

Towers, beacons, houses, taverns, hollow trees, campfires and hearths are lit unless their state sets `lit` to false. So are lamps and lanterns in a room. Outdoors those burn from dusk to dawn. A state that sets `lit` to true or false decides instead, by day too. Unlit glass turns to slate, a fire goes to ash, a chimney stops smoking and the light goes out.

A tree left to choose suits the theme of its region: only pines in `alpine`, mostly pines in `forest`, poplars and orchard trees in `desert`, and any of the four elsewhere. The ground does the same. Meadow flowers grow in `coast`, `forest` and `dusk`, fir seedlings and bare twigs with red berries stand in the snow of `alpine`, and `desert` sand has low tufts and dry stalks.

### Art for a kind

The world's top-level `art` gives a kind its own picture up to 96 × 96, as a sprite or an [atelier recipe](atelier.md). It may add a `lit` picture and named `variants`. It replaces a built-in kind of the same name, and a sprite on the entity itself still wins. The renderer trims empty rows under it, sets it on the same footing as built-in art and paints each frame once. A `lit` picture changes only the pixels, so add a `light` to the entity for the glow.

### What holds a thing up

A [mount](authoring.md) draws whatever connects the art to its support.

| `as`    | Drawn support                                                                                                                 |
| ------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `wall`  | A short arm for a lantern, lamp or sign and a strutted shelf for other art. A lantern too high for a wall hangs from its eave |
| `hang`  | A chain up to the branch, eave, deck, block or roof beam overhead                                                             |
| `stand` | Nothing on a flat top that fits, a board where the top is narrow or uneven and a trestle when `lift` raises it off the ground |

A wall mount with no wall behind it gets a post, and a hanging one with nothing overhead gets a gallows. Light comes from the lifted height.

A `depth` below 1 puts built-in or kind art in the middle distance, smaller and in the colors of the air there. It stands on an islet in open water and on a spur of the hill elsewhere, which scrolls with it. From 0.46 up it passes in front of the near shore. Sails and flames hold still at that distance and smoke still rises.

### The hero

Every hero wears one pixel of light around the head and sides, drawn after the night so it reads in the dark. The body still takes the light it stands in. `data.hermatic.hero` on the spawn entity replaces the sprites, and its `outline` sets another color or `false` for none. A missing pose uses `idle`. `reach` shows while the player stands still beside something to use.

## People

An `npc` without art of its own is a person, dressed by the [`look`](authoring.md#looks) in its data. Without one it wears the brimmed hat and blue coat of a sailor. The module exports the lists as `bodies`, `hairs`, `outfits`, `hats`, `props` and `activities`. `lookFrom(seed)` returns the look a seed stands for, to print or to change by hand.

At dusk people are silhouettes, so tell neighbours apart by body, hat and outfit before color.

The simulation says what a person is doing, from the [schedule](story.md#people-with-a-day) of their character, and the renderer draws it. Someone on the way somewhere walks, planting each foot on the ground under it, and brings along what the work needs. At a stop to light a lamp or do another job they reach up to it. Someone the player comes up to turns and waves if their hands are free, and one in the open conversation talks. Unknown activities stand.

| Activity                          | Drawn                                                                                                      |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `stand`, `wave`                   | Breathing or waving, with the prop of the look in hand                                                     |
| `sit`, `mend`, `play-music`       | Seated, with nothing, a net and needle, or a lute                                                          |
| `fish`                            | Seated with a rod, facing water within a gentle throw. On a bridge the line goes over the side             |
| `sleep`                           | Lying under a blanket                                                                                      |
| `cook`, `chop`, `tend`, `paint`   | A pot on embers, a chopping block, seedlings in a watered bed and an easel, each on the ground beside them |
| `lean`                            | Elbow on a rail with its post in the ground                                                                |
| `sweep`, `serve`, `carry`, `read` | A broom, a tray, a crate or a book                                                                         |

A seat or bed at the spot is used: a `bench`, `chair`, `stool`, `seat` or `sofa` for sitting and a `bed`, `cot` or `bunk` for sleeping. `bed`, `bunk`, `bench`, `chair` and `stool` are built in. Draw the others, or your own bed, as [kind art](#art-for-a-kind), and make a bed 40 pixels wide or more. Someone sits anywhere along a seat and lies along the middle of a bed, so draw its head on the left. People sit, lie and serve at the top of the picture. When a chair has a back or a counter has things on it, give the height of the seat or top as [`rest`](authoring.md#kind-art). Without a seat or bed the person has a small stool or unrolls a mat. Someone who serves at a `stall`, `counter` or `bar` stands behind it and walks round its end to get there. A cook turns to a `campfire`, `hearth`, `stove` or `oven` within 26 pixels and hangs the pot over it. Anywhere else the pot has coals of its own, in a pan where there is a floor to keep them off. Someone fishing with no water in reach stands with the rod in hand.

The things people work at belong to the place: the pot, block, box of seedlings, easel, rail and stool stay where they are used while their owner is elsewhere. They stand on the side of the person that has ground under it and no furniture in the way, and a second kind of work at the same spot goes on the other side. At the tip of a ledge, where nothing fits, the person just stands. Leave 24 pixels of level ground to one side of a spot where someone works.

A `lantern` prop is a light from dusk on. A frame holds up to `lanternLimit` of those whose light it shows, on top of `lightLimit`.

What a person says in passing appears in a bubble whose tail ends at their head. It stays inside the view, takes the place of the arrow over the speaker, covers nothing of the prompt over the player's action and is left out when there is no room. The letters are drawn as pixels by the engine, with accents dropped, and any character they lack is shown as a question mark.

Each frame of each look is composed once and kept in the sprite cache. Reduced motion holds one still pose per activity.

## Rooms and furniture

Give an interior region a [`room`](world.md#rooms) and it is drawn as a building cut open. The narrow side of a room never ends in black: the land its doors lead to stands on both sides, under the same sky and weather. Without a `room` the region keeps the plain wall of its `backdrop`.

| Material  | Walls                                                                  | Default roof | Wall height |
| --------- | ---------------------------------------------------------------------- | ------------ | ----------- |
| `timber`  | Level boards with knots and joints, posts with knees                   | `gable`      | 100         |
| `stone`   | Dressed courses, columns and a blind arch over each bay                | `flat`       | 112         |
| `plaster` | Lime plaster between dark studs, crossed braces over a rail, panelling | `gable`      | 100         |
| `brick`   | Small bond over relieving arches, iron columns under a riveted girder  | `flat`       | 108         |
| `cave`    | A hollow with depth, dripstone and crystals in living rock             | Rock         | 132         |
| `ship`    | Strakes on curved frames, a deck rail over it and a hull in the water  | `flat`       | 92          |
| `tree`    | Wandering grain, old rings and fungus under a crown, roots below       | Leaves       | 112         |

- Every level surface at least 96 pixels wide is a floor. One within 56 pixels of the floor under it is a platform, which gets no walls. The walls of a storey reach up to the floor over it, or to the height in the table under the roof.
- A storey that the one above leaves uncovered gets a lean-to. An upper storey that stands out rests on knees, and on posts when it reaches further than 40 pixels.
- A `dome` is glass over a full storey, for an observatory. `none` leaves the walls open to the sky under a course of capping stones.
- With `cellar` the lowest storey lies in the earth behind rough stone.
- The chimney rises from the `hearth` or `stove` nearest to `chimney`, or from the first one in the room when the field is left out. It passes through every floor on the way and smokes while the fire burns.
- `wallpaper` covers the wall of a `timber` or `plaster` room over its panelling.
- In a `cave` the rock comes forward behind doors, shelves and the fire. The chimney of a hearth or stove is laid dry up to the vault, and a campfire burns in the open without one.
- Posts stand about every 96 pixels and step aside for doors, windows, stairs and tall furniture.

A link climbed [`via`](world.md#stairs-ladders-and-lifts) stairs, steps, a ladder, a rope, a vine or a lift is drawn from floor to floor. The opening over it is cut out of the boards and trimmed. Stairs run in front of the windows and pictures on the wall behind them. Out of doors, `steps` are built of stone from each tread down to the ground, on a slope too.

[Furniture](world.md#furniture) is sized for people 24 pixels tall. Place each piece on the floor where it stands. Things that hang take a mount of their own when the entity has none, measured from that floor:

| Kind                                                | Default mount               | Held by                  |
| --------------------------------------------------- | --------------------------- | ------------------------ |
| `shelf`, `mirror`, `painting`, `coat-hooks`         | `wall` at 40, 22, 36 and 26 | Its own brackets or nail |
| `window`, `tall-window`, `round-window`, `porthole` | `wall` at 26, 16, 36 and 34 | The wall it is cut into  |
| `skylight`                                          | Right under the roof        | The roof                 |
| `hanging-herbs`, `hanging-pots`, `washing-line`     | `hang` at 62, 62 and 56     | Chains up to the beam    |

`shelf`, `bookcase` and `cupboard` are stocked differently in each place. The `clock` and the one on the mantel of a `hearth` show the hour. Put a small thing on a table with a `stand` mount.

A window shows the land outside at this hour, with its rain or snow, and stands dark at night. Leave the windows out of a cellar. A `skylight` opens the roof itself, so it belongs on the top floor.

```json
[
  { "id": "fire", "surface": "floor", "x": 400, "kind": "hearth" },
  { "id": "pane", "surface": "floor", "x": 300, "kind": "window" },
  {
    "id": "lamp",
    "surface": "floor",
    "x": 220,
    "kind": "lantern",
    "data": { "hermatic": { "mount": { "as": "hang", "lift": 60 } } }
  }
]
```

A `house`, `door`, `tavern` or hollow `tree` outside looks as lived in as the rooms its doors lead to. Its windows glow while someone there is awake or a fire burns, and the chimney smokes only over a fire. A tavern is bright at 20:00 and dark at 3:00, with everyone in bed. When no room behind the door has people or a hearth, or the state of the house sets `lit`, it looks as it always did.

## Set scenery on slopes

Built-in structures and authored static props sample the terrain under their whole base. A sill can rise up to 16 pixels above its anchor. The visible foundation follows the slope below it. The simulation, interaction distance and collision surfaces keep their original coordinates. Trees, rocks and flowers stay rooted at the anchor. Bridge decks and rails follow the walkable path and stop at an unconnected end.

Keep opaque pixels at the bottom of a grounded sprite. Animation frames share one sill based on the union of those columns. Leave the space between legs transparent in every frame to keep an arch open. Check [placement warnings](expedition.md) in Studio, CLI analysis or MCP before exporting, especially for steep terrain and overhangs.

For a custom artist, sample the support once per static placement. This example adds a stone base below a 25-pixel-wide wall drawn at the anchor.

```ts
import { foundation, groundFor, sampleFooting } from '@hermretro/hermatic-engine/art'

const x = Math.round(entity.x)
const ground = groundFor(frame.sim.map, entity)
const profile = sampleFooting(x - 12, x + 12, ground)
foundation(frame.pixels, profile, Math.round(entity.y), frame.palette)
```

Both endpoints are included. A footprint spans up to 4,096 integer columns. A ground sampler returns a height or `undefined` for air. Only exact endpoint joins on the same region count as continuations. At forks the first matching surface in authored order wins. Missing columns count toward `profile.unsupported` and stay empty. To cut a silhouette into a hillside, paint a private transparent layer in world coordinates and call `trimFooting(ctx, profile, bottom)` before compositing. It clears pixels from each ground contact down to the exclusive bottom and must stay off the main scene.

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

All hooks draw in world pixels with positive y pointing down. Each receives an `ArtFrame` with `pixels`, `sim`, `region`, `camera`, `palette`, `quality`, `time`, `wind` and `light`. Treat simulation and camera data as read-only. Use `time` for ambient animation. It tracks simulation seconds and stays at zero in reduced motion. For gameplay timing, use `sim.tick`. `wind` runs from -1 to 1, positive to the right, and bends the grass and the falling leaves of the same frame.

1. `background(frame)` draws over the sky or room, behind terrain.
2. `entityArtists[id](frame, entity)` takes priority over `artists[kind](frame, entity)`. The selected function replaces that entity's art and its default light. The renderer queries nearby actors with 70 pixels of horizontal overscan and 170 pixels of vertical space above their feet, or more where a mount raises its art higher. Entities further out still add their built-in, authored or `entityLights` light, so a glow never pops into view. An artist that calls `frame.light` itself only runs once its entity is this close, so give a wide light to `entityLights` instead.
3. `entityLights[id](frame, entity)` runs after the entity is drawn and replaces its default light. Call `frame.light` to add lights.
4. `hero(frame)` replaces the player and any hero in world data. It draws its own outline.
5. `foreground(frame)` draws above the player and near foliage, and under the rain and markers.

What `background` and the artists draw outdoors sits under the night, so a figure is dark until it steps into light. What `entityLights`, `hero` and `foreground` draw goes over the night and keeps its own colors, so a glow painted there shines. The built-in hero carries a small light that clears the dark without a glow. After dark the land, the actors and their artists share a transparent layer, which keeps the night off the sky and open water, and the three hooks over the night share another. A hook that reads pixels back or uses a blend mode there sees its layer, not the sky.

For a variation on a built-in, import `landmark`, `hero`, `marker`, `villager`, `wildlife` or [`creature`](#animals) from the art module. For instance, a custom keeper can call `villager(frame.pixels, entity.x, entity.y, frame.time, entity.dir)` before drawing an accessory. For data-only projects, see [authored sprites and lighting](authoring.md).

Use `pixels.rect(color, x, y, width, height)`, `line(color, x, y, endX, endY)`, `oval(color, x, y, rx, ry)`. The raw `pixels.ctx` uses canvas coordinates. Subtract `camera.x` and `camera.y` from world positions before calling it directly. Pass `true` as the last argument to `sprite(rows, colors, x, y, flip)` to mirror horizontally. `frameAt(frames, tick, ticksPerFrame, false)` holds the last frame. `noise(integer, seed)` returns a repeatable sample in [0, 1).

## Light and sky

Each frame keeps one list of lights. Lamps, towers, beacons, the windows of houses and outdoor doors, campfires, hearths, pickups, the wall lamps of a cabin, the crystals, pools, mushrooms and light cracks of a cave and authored `data.hermatic.light` add to it as they are drawn. Any hook can add one with `frame.light({ x, y, radius, color, power, glow, flicker, embers })` in world pixels.

| Field     | Meaning                                                                             |
| --------- | ----------------------------------------------------------------------------------- |
| `radius`  | Reach of the glow, up to `lightRadius`, 128 pixels. The pool in the dark is wider   |
| `color`   | `#RRGGBB`, lamplight `#ff9a51` by default. `candle` and `crystal` are also exported |
| `power`   | Brightness, 1 for a lamp                                                            |
| `glow`    | Strength of the colored glow, 1 by default. 0 only clears the dark                  |
| `flicker` | How strongly it breathes, 0 steady, 1 a lamp (default) and 2 a fire                 |
| `embers`  | Sparks rising from it                                                               |

At night the renderer lays a navy layer over the land with a steady, stepped hole for every light, then draws banded glows in each light's color. Dusk and dawn also wash the land in the color low in the sky. Lights breathe at two frequencies offset by their position, as in World 4-04, and hold still under reduced motion. Outdoors the glows appear from dusk. Indoors lamps always glow and the room stays dim. A frame holds up to `lightLimit` lights in view and ignores one whose place or size is not a number. Low quality draws one glow band per light at a steady size, breathing in brightness only, and at most four embers.

Indoors light stops at solid ground, a few pixels under the floor that lies on it. It still falls through an upper floor and into a cellar below. A lamp or lantern in a building where people live goes out when the last of them is asleep and no fire burns. One whose `states` set `lit` keeps those hours instead, and a building without people leaves its lanterns alone.

The sky is eight flat bands joined by a checkered dither, six pixels deep outdoors and two in a window. Their colors follow the hour, tinted toward the region's `sky` and `haze` so each theme keeps its hue. A large sun crosses by day and a moon by night, each with a lower half in a second color and lines of cloud across it. Stars come out at dusk, twinkle and a few flare into crosses. Open water carries a broken reflection in the color of whichever is up. Rain and falling snow close the sky over in grey and hide the sun. A wet night stays navy, with a dimmed moon and fewer stars. Mist, open water, the tide line and cabin windows take the same hour colors, so a window shows dusk at dusk and stars at night. Distant ridges and forests turn plum and then navy in eight steps as night falls. A climate that holds `night` on or off holds the whole sky with it. `skyColors(palette, { hour, night, storm })` returns the eight band colors as RGB numbers for custom art.

## Seasons and wildlife

A game with an [ecology](ecology.md) is drawn with it. Settled snow lies along every surface outdoors, patchy when thin, and snow falls with the wind. Each plant is a shrub that blossoms, carries berries, stands bare of fruit, drops its leaves for winter or wilts in a degraded habitat. Trees turn red in autumn. In winter their crowns thin out to twigs with a few leaves, without fruit, and carry the snow that lies. So do roofs, props and the conifers of the backdrop, by the shape of their tops. A sprite or [kind art](#art-for-a-kind) of your own stays as you drew it, so give it a snowy `variant` where it stands out in winter. Pines stay green all year. The grass goes dry in autumn and pale in winter, and flowers open in spring and summer only. The ground of `desert` and `alpine` keeps its color. Each animal is drawn from its [body](#animals) and shows a heart to a friend. Footprints fade in snow and mud. The prompt marker points at whatever the action would tend.

Draw a species your own way with `flora` and `fauna`, keyed by the species name. Each receives the frame and the plant or animal sampled for it.

```js
const art = {
  flora: {
    reed: ({ pixels, palette, time }, { x, y, stage }) => {
      const sway = Math.round(Math.sin(time * 2 + x))
      pixels.rect(stage === 'dormant' ? palette.soil : palette.leaf, x + sway, y - 12, 1, 12)
    },
  },
  fauna: {
    heron: ({ pixels }, { x, y, dir }) => pixels.rect('#dfe6ee', x - 2, y - 14, 4, 14),
  },
}
```

`frame.ecology` holds the sampled season, climate, habitats, plants, animals and tracks for `background` and `foreground` hooks, for example to tint a pond that has frozen.

### Animals

There is art for eight bodies: `fox`, `frog`, `owl`, `gull`, `songbird`, `hare`, `deer` and `cat`. The [species](ecology.md) of an animal picks its body, `size` and `palette`, and its activity picks the pose. Animals stand on the ground under each foot, so they lean with a slope, and birds close their claws on the top of whatever holds them. Cats, foxes, deer and owls show bright eyes in the dark where a lamp reaches them.

A map can hold a single animal without an ecology. Give an entity the kind `wildlife` and name its species in `data`.

```json
{ "id": "vixen", "kind": "wildlife", "surface": "path", "x": 220, "data": { "species": "fox" } }
```

Draw one yourself with `creature(pixels, options, tick, ground)`. It returns the places of its open eyes.

```js
import { creature } from '@hermretro/hermatic-engine/art'

const art = {
  foreground: ({ pixels, sim }) =>
    creature(
      pixels,
      { body: 'fox', pose: 'sit', x: 220, y: 180, palette: { coat: '#c9d6e2' } },
      sim.tick,
    ),
}
```

- `pose` is one of `creaturePoses`: `idle`, `walk`, `run`, `sit`, `rest`, `sleep`, `eat`, `drink`, `look`, `perch`, `swim`, and for birds `takeoff`, `flap`, `glide` and `land`.
- An animal of the ecology takes its pose from what it is doing. A bird in the air leaves with `takeoff`, beats and glides along its flight, and comes down with `land`. It is drawn at the height the simulation gives.
- `y` is the ground under its feet, or the water it swims on. `ground` gives the ground at each `x` on a slope, or undefined where there is none.
- `dir` is 1 or -1, `size` runs from 0.75 to 1.5, and `seed` keeps two of a kind from breathing together.
- `palette` can change `coat`, `shade`, `light`, `belly` and `mark`.
- Steps follow `x`, so an animal that moves plants its feet and one that stands still never marches.

### Life in the air

Small things move in the air and the water. Each comes from something in the world, so a scene gets them by having the source.

| Kind        | Where it comes from                                                                                                                   |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `moths`     | Lit lamps outdoors, on dry nights outside winter                                                                                      |
| `fireflies` | Grass on dry summer nights                                                                                                            |
| `leaves`    | Trees in autumn. They fall to the ground below the tree and lie there                                                                 |
| `mist`      | Hollows and water in a `forest` or before `woods`, from 4:00 to 8:30. Its long soft wisps lie behind the ground and what stands on it |
| `dust`      | Daylight through a window                                                                                                             |
| `pollen`    | Grass on dry days in spring and summer                                                                                                |
| `breath`    | People and animals outdoors in freezing air                                                                                           |
| `snow`      | Falling snow                                                                                                                          |
| `fish`      | Pools deep enough to hide them, until they freeze                                                                                     |
| `rings`     | Pools, from fish, rain, swimmers and divers                                                                                           |
| `grass`     | Bare ground outdoors. Tufts lean in the wind and part for whoever runs by                                                             |

A game without an ecology has the season its theme looks like: autumn in `dusk`, winter in `alpine` and summer elsewhere. Its wind picks up with the rain. `ambientBudget` holds the most of each kind that a view of 480 by 270 pixels shows at `high` and `low` quality. A larger view gets more by its area, so a wide capture snows as thickly as the game. What a foot or a take-off throws up takes the color of that place: grass or sand, snow, or the foam of the water. Reduced motion holds all of it still.

## Camera and performance

Call `renderer.setView({ x, y, region })` to position the top-left corner within ±2 billion pixels on each axis. Omit `region` to follow the player's current region. Call `setView(null)` to restore tracking. After drawing, `renderer.camera` reports the rendered origin. `worldToScreen(x, y)` and `screenToWorld(x, y)` return points in canvas and world units. For pointer events on a borderless canvas, convert CSS positions first.

```js
const box = canvas.getBoundingClientRect()
const point = renderer.screenToWorld(
  ((event.clientX - box.left) * canvas.width) / box.width,
  ((event.clientY - box.top) * canvas.height) / box.height,
)
```

By default the camera eases toward the player at World 4-04's rates and looks ahead of the player's motion. It keeps the player on screen and snaps on the first frame, in a new region, after a door, respawn or load, after more than 30 ticks between draws and under reduced motion, so a single capture shows the settled view.

A host that interpolates the player's pose between ticks passes how much of the latest tick it shows, as `renderer.draw(sim, alpha)`. The camera then moves by the same fraction and holds the player steady at any display rate. The browser player does this. `elapsedTicks` can be fractional for that reason.

The optional `camera` hook replaces that easing. It receives the default target, the previous rendered origin, ticks since the last draw, simulation and region. Explicit views bypass the hook. This example limits vertical motion to six pixels per simulation tick.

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

The cache sizes itself to the viewport, up to 28 moving scenery strips at 480 × 270 on high quality. The sky, the night and the land after dark add one canvas each. Light tiles for each color and size count as sprites and keep to 12 MiB, dropping the oldest. Larger pixel canvases need more memory. The renderer can also draw into an `OffscreenCanvas` in a worker. `stats()` returns the current strip `count`, number of cached landmark and glow `sprites`, estimated total RGBA `bytes` and cumulative `hits` and `misses`. Driver overhead and the visible canvas are excluded. `setQuality('low')` skips birds, close foliage and fine ground accents and uses fewer cloud lines, twinkling stars, glow bands, embers, raindrops and ripples. `setReducedMotion(true)` freezes decorative motion and sprite cycles. Both settings preserve simulation updates.

A new compiled map, region or canvas size clears cached art automatically. Quality changes keep shared imagery and invalidate only effect-dependent strips. Call `invalidate()` after editing an existing palette override in place. Call `dispose()` to release cached canvases.

## Optional sound

Create or resume an `AudioContext` in a user gesture, then pass it to `createAudio` from the same module. For example, call `audio.play('pickup', { offset: sourceX - sim.player.x, range: 240, volume: 0.7 })` after collecting an item. Positive offsets pan right. The range defaults to 240 pixels. Volume defaults to 1 and falls linearly with distance.

Cues are `pickup`, `jump`, `step`, `door` and `locked`. Use `audio.play([440, 660, 880])` for a custom melody of up to 64 frequencies in Hz. Call `const stop = audio.loop(decodedBuffer, { volume: 0.15 })` to start ambience and `stop?.()` when leaving the area. All sounds share eight voice slots. A new cue can replace a footstep. An inactive context, an inaudible sound, a full channel list or a disposed helper makes `play` return false or `loop` return null. Devices without stereo panning still get distance attenuation. `audio.dispose()` stops voices and disconnects their nodes. The caller owns the context and closes it when finished.

### Travel through a doorway

A link to another region plays a short passage: `cave` with an `entrance` at either end, `waterfall` with `falls` or a `waterfall`, and `door` for the rest. A link within one region plays none. Give a `passage` hook to choose for yourself, from the source entity, the destination or game state. It serves keyboard, gamepad and touch alike. Return an effect only for links that should animate, or use `passage: () => undefined` for none at all.

```js
play(canvas, sim, {
  art: {
    passage(action, game) {
      const kind = game.map.entities.get(action.id)?.kind
      if (kind === 'door') return { style: 'door', ticks: 64 }
      if (kind === 'tunnel') return { style: 'cave', ticks: 82 }
      if (kind === 'falls') return { style: 'waterfall', color: '#285573' }
      return { style: 'mist' }
    },
  },
})
```

The standalone renderer has no passage of its own. It accepts `renderer.travel(sim, action)` immediately after a successful step, before the destination draw. The player does this automatically. One temporary pixel buffer holds the departing frame. It is released on completion, resize, free-camera selection, reduced motion or invalidation. Call `invalidate()` after an external save restore. No animation runs without a buffer or with reduced motion enabled. Travel commits immediately and gameplay continues.

For custom art supply `paint({ pixels, action, progress, cover, departing, x, y })` on the effect. Paint in screen pixels around the supplied departure or arrival point. Cover is zero at the ends and one at the change of scene. Keep the painter free of game-state mutations. The duration defaults to 60 ticks at 120 Hz.
