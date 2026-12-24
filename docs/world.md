# Authoring a world

In a generated project, edit `world.json`. Start by tracing one route. In the starter, the pickup grants `lens`, the tower requires it, and the entrance links the tower to the door of the loft.

```sh
npx hermatic inspect tower
npx hermatic query island --x 150 --y 200 --radius 200
npx hermatic validate --strict
npx hermatic playtest route.json
```

For completion in a JSON editor, set the optional root field `"$schema"` to `"./node_modules/@hermretro/hermatic-engine/lib/world/schema.json"`. The [version 1 schema](../sdk/world/schema.json) describes structural constraints. Run validation to check geometry, references and progression.

## A small playable map

```json
{
  "version": 1,
  "id": "pier",
  "seed": 7,
  "spawn": "arrival",
  "regions": [
    {
      "id": "bay",
      "name": "The Bay",
      "kind": "outdoor",
      "bounds": { "left": -240, "top": -40, "right": 480, "bottom": 260 }
    }
  ],
  "surfaces": [
    {
      "id": "beach",
      "region": "bay",
      "points": [
        [-240, 210],
        [0, 180],
        [240, 180]
      ]
    },
    {
      "id": "dock",
      "region": "bay",
      "style": "deck",
      "points": [
        [240, 180],
        [480, 180]
      ]
    }
  ],
  "entities": [
    { "id": "arrival", "surface": "beach", "x": -40, "kind": "spawn" },
    { "id": "oil", "surface": "beach", "x": 100, "kind": "pickup" },
    {
      "id": "lantern",
      "surface": "dock",
      "x": 340,
      "kind": "lamp",
      "label": "Light",
      "when": "night",
      "requires": ["oil"],
      "grants": ["lit"]
    }
  ],
  "links": []
}
```

- Use a lowercase game ID starting with a letter and containing only letters, digits or hyphens. Keep IDs stable and unique within each collection. Use an unsigned 32-bit integer seed from 0 to 4,294,967,295. Spawn names an entity.
- Each outdoor or interior region has its own coordinates. An optional `theme` and `backdrop` choose its [colors and scenery](art.md). An interior takes the backdrop `cabin` or `cave`, an outdoor region one of the others. A mismatch is the error `backdrop-kind`. Positive x runs right and positive y runs down. Negative coordinates and fractions are allowed. Keep positions within ±1,000,000,000.
- Define a surface with at least two `[x, y]` points inside its region, strictly increasing in x. Join two surfaces by matching the end of one to the start of the next. Stack separate surfaces for bridges. Optional styles are `ground`, `deck` and `stone`.
- Add an optional `volumes` array for walls, ceilings and pools. Each has an `id`, a `region`, a `kind` of `solid` or `water` and `bounds` inside the region, such as `{"id":"lintel","region":"island","kind":"solid","bounds":{"left":200,"top":150,"right":260,"bottom":170}}`. A solid blocks from every side and its top is footing. Water is swum through. Volume IDs are unique among volumes and surfaces. Entities still anchor to surfaces, so put a surface along the top of a block that should carry one.
- Anchor every entity to a surface and set x between its endpoints. Height follows the slope. Use a custom `kind` and a `data` object for project-specific properties. Data must be acyclic JSON, at most 64 containers deep.
- Use `label` for a prompt, `requires` for flags the player needs, and `grants` for flags awarded by the action. An unconfigured pickup grants its own ID. Time and weather gates use `when` with `day`, `night`, `rain` or `low-tide`.
- To [join two places](#joining-places) that no path connects, put an entity at each end. Add a link such as `{"id":"crossing","from":"west","to":"east","bidirectional":true}`. Requirements apply at the departing entity in each direction. Omit `bidirectional` for one-way travel.
- Give an interior a `room` to draw it as a [building cut open](#rooms).
- Add an optional `art` object to draw your own [entity kinds](authoring.md#kind-art).

## Joining places

Ask how a person would get from one place to the other, and build that. The player should see the way in before reaching it.

| Between                           | Use                                                                                                                                                                           |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A path and slightly higher ground | A slope, or stairs. Give a `ground` surface a run of points that rises in steps, such as `[0,180],[10,180],[11,172],[21,172],[22,164]`. The player walks up without a prompt. |
| Two banks                         | A bridge or a boardwalk. Give a `deck` surface the exact end points of both banks. A wide crossing is a boat: a `boat` at each shore, joined by a link.                       |
| Two places in the open            | A path that runs off the edge. Put a `sign` near the edge of each region, on the ground, and link the two both ways.                                                          |
| Outside and inside                | A door. Put a `house`, `door` or `tower` outside and a `door` inside, on the ground at both ends, and link them both ways.                                                    |
| A hillside and what is in it      | A cave mouth or a cellar door at the foot of a rise, with a few level pixels in front, linked to the matching opening inside.                                                 |
| Floors of one building            | [Stairs](#stairs-ladders-and-lifts) in sight, with a link `via` `stairs`. A stair door on each floor when there is no room for the flight.                                    |
| A cliff foot and its top          | A path that climbs in stages, a stair cut into the rock, or a lift with a landing at each end.                                                                                |

- People with a [day of their own](story.md#people-with-a-day) use the same paths and links, so link a door both ways or nobody comes home through it.
- Match the two ends. A door in a cottage leads into a room of that cottage, and the way out returns to the same door.
- Prefer a walkable surface to a link. Links suit doors, boats and lifts, where the scene changes or something carries the player.
- Use a ladder only where a real place has one, such as a treehouse, a ship's hold or a loft over a barn. Everywhere else stairs, steps or a door read better.
- Keep `portal` for real magic.

## Stairs, ladders and lifts

Say how a person gets across a link with `via`. When both ends are on floors of one region, every kind but `door` is climbed in place, in full view. [Up and down](controls.md) climb it, and people with a day of their own use it too.

```json
{ "id": "flight", "from": "foot", "to": "head", "bidirectional": true, "via": "stairs" }
```

| `via`                    | Where                                                                        |
| ------------------------ | ---------------------------------------------------------------------------- |
| `stairs`                 | Between two floors of a building. The usual choice.                          |
| `steps`                  | Out of doors, up a bank or a terrace.                                        |
| `lift`                   | A mine, a mill or a tower. It carries on by itself once it moves.            |
| `ladder`, `rope`, `vine` | A treehouse, a ship, a shaft or a cliff that nobody would build stairs on.   |
| `door`, or no `via`      | Used with a prompt, and the scene changes. So is any link to another region. |

- Put one entity at the foot on the lower floor and one at the head on the upper floor. The kind `spawn` suits both, since it draws nothing. The flight runs in a straight line between them.
- Stairs and steps rise at most 1.5 times as far as they run. For floors 100 pixels apart, put the ends at least 67 pixels apart along x. The other kinds go straight up, with both ends within 16 pixels of one x.
- The upper floor has an opening over the top of the flight, on the side it comes up from. Keep the flight and the opening clear of furniture and of other entities.
- `requires` and `when` on an end lock the climb from there for the player, and a [state](authoring.md#states) that hides either end takes the climb away. The `label` of an end replaces the words beside the key. Neither end offers a prompt of its own, unless it also grants something.
- People with a [routine](story.md#people-with-a-day) take a locked flight as they take a locked door. They have keys, and `requires` and `when` stop neither. A [cat](ecology.md#animals) is let through neither.
- Without `bidirectional`, the climb is entered at `from` only. Anyone on it can still turn back.

| Error or warning | What to do                                                                                   |
| ---------------- | -------------------------------------------------------------------------------------------- |
| `climb-floor`    | Both ends are at one height, so no upper floor is there to reach. Move one to another floor. |
| `climb-steep`    | The stairs rise too fast. Move the ends further apart.                                       |
| `climb-lean`     | A ladder, rope, vine or lift is out of line. Line up its ends, or use stairs.                |
| `climb-blocked`  | A solid block lies across the flight.                                                        |
| `climb-hidden`   | Two flights leave one point in the same direction, so only one can be climbed.               |

## Rooms

An interior with a `room` is drawn as a building cut open, with walls, a roof and foundations, and with the hour and the weather around it. Without one it keeps the plain wall of its `backdrop`.

```json
{
  "id": "inn",
  "name": "The Lantern Inn",
  "kind": "interior",
  "bounds": { "left": 0, "top": -80, "right": 480, "bottom": 260 },
  "room": { "material": "timber", "roof": "gable", "chimney": 400 }
}
```

| Field       | Use                                                                                                                                                                                                                             |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `material`  | `timber`, `stone`, `plaster`, `brick`, `cave`, `ship` or `tree`                                                                                                                                                                 |
| `roof`      | `gable`, `flat`, `dome` or `none`                                                                                                                                                                                               |
| `chimney`   | The x where a chimney leaves the roof, inside the region. It rises through every floor from the fire under it, so put a hearth or stove there and no window above. A campfire in a `cave` gets none unless you give this field. |
| `wallpaper` | `rose`, `sage`, `navy`, `gold` or `plum`, on walls of `timber` or `plaster`. Any other name, or paper on another material, is the warning `room-wallpaper`                                                                      |
| `cellar`    | `true` for a room dug into the earth, with no daylight                                                                                                                                                                          |

The floors are the region's own surfaces, so a second surface above the first is an upper storey. Keep them level, since a sloping floor gets no walls. A room on an outdoor region is the error `room-kind`, and a chimney outside the region or over no roof is `room-chimney`.

## Furniture

Give an entity one of these kinds to furnish a room. `furniture` in `@hermretro/hermatic-engine/world` lists each with its `width` and `height`, its `place` on the `floor`, `wall` or `ceiling`, and its `anchors`, the places where people use it. The renderer, the people and the tools read the same table, and `furnishing(kind, world.art)` looks up one kind.

| Use                | Kinds                                                                                                                                                                     |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sit                | `chair`, `bench` for two, `stool`                                                                                                                                         |
| Sleep              | `bed`, `bunk` for two                                                                                                                                                     |
| Serve              | `bar` for two, and the `stall` out of doors                                                                                                                               |
| Cook and keep warm | `hearth`, `stove`, and the `campfire` out of doors                                                                                                                        |
| Work               | `bookcase`, `cupboard`, `sink`, `workbench`, `loom`, `desk`, `piano`, `washing-line`                                                                                      |
| Fill the room      | `table`, `shelf`, `chest`, `wardrobe`, `rug`, `clock`, `mirror`, `painting`, `hanging-herbs`, `hanging-pots`, `barrel`, `crate`, `sacks`, `plant`, `cradle`, `coat-hooks` |

Windows are cut into the wall and show the land outside: `window` (40 by 43 pixels with its frame and sill), `tall-window` (34 by 57), `round-window` (36 by 37), `porthole` (24 by 25) and, in a roof, `skylight` (42 by 19).

A person who comes to `sit`, `sleep`, `serve` or `cook` takes a free place within 48 pixels of their [spot](story.md#people-with-a-day), one person to each. When none is free they do without, on the floor beside it.

## Animals

Name kinds of animals of your own under `species`, and give the world `ecology` with habitats and the animals that live there. Both are optional fields at the top of `world.json`. [Seasons and habitats](ecology.md) describes them.

## Reading diagnostics

Each diagnostic has a severity, code, path and message. Correct structural errors first, then references and positions. Each validation pass returns up to 100 diagnostics. A final `diagnostic-limit` entry means there are more to check after making fixes. The CLI's `--strict` also fails on warnings.

| Warning                                     | What to check                                                                                                                                                                                                                                                             |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `overlapping-actions`                       | Two prompts can be active on the same surface. Space their centers farther apart than their combined radii (default 16 each). Touching counts. Day and night are mutually exclusive, and so are two entities whose states never show both. Rain can coincide with either. |
| `self-link`                                 | Change the destination to a different entity. Travel to the same endpoint resets the checkpoint in place.                                                                                                                                                                 |
| `missing-grant`                             | No entity grants a flag in `requires`, or a flag or item a [state](authoring.md#states) waits for. Check for a typo, also under `without`, or confirm that a custom behavior supplies it.                                                                                 |
| `requirement-cycle`                         | At least one prerequisite depends on a circular chain, even with access to every surface. Provide another way to earn a flag.                                                                                                                                             |
| `unreachable-grant`                         | A provider exists but the route from spawn may require the very key it unlocks.                                                                                                                                                                                           |
| `never-shown`                               | Every state hides an entity with a prompt, or what it is mounted on. Give the hiding state a condition.                                                                                                                                                                   |
| `unreachable-region`, `unreachable-surface` | Check seams, link direction, destinations and gates.                                                                                                                                                                                                                      |

The route analysis follows matching seams and directed links, assumes each environmental condition may eventually occur, and treats unprovided flags as external. An entity that states hide counts from the moment they let it show. It checks static placements and counts possible [dialogue rewards](authoring.md) without simulating choice order, inventory or time. Playtest jumps, drops, moving actors and scripted behavior separately.

## Using the SDK

```ts
import { compileWorld, validateWorld } from '@hermretro/hermatic-engine/world'

const input: unknown = JSON.parse(source)
const diagnostics = validateWorld(input)
if (!diagnostics.some((d) => d.severity === 'error')) {
  const map = compileWorld(input)
  const spawn = map.entities.get(map.world.spawn)!
  const nearby = map.query(spawn.region, {
    left: spawn.x - 160,
    right: spawn.x + 160,
    top: spawn.y - 90,
    bottom: spawn.y + 90,
  })
}
```

`defineWorld(world)` gives TypeScript literals contextual types and returns the input unchanged. `compileWorld(input)` validates and throws a `WorldValidationError` with `.diagnostics` on errors. A successful compile snapshots the source, so later edits to an input document leave its previous index intact. For already validated, bundled assets, `buildWorld(world)` skips validation and copying. Treat the input to `buildWorld` and all returned maps as immutable. Recompile after edits.

`heightAt(surface, x)` interpolates linearly, clamping outside the endpoints. Queries return surfaces and volumes intersecting a closed rectangle and entities whose radius boxes intersect it, once each in authored order. Use `map.surfacesIn(regionId, bounds)`, `map.volumesIn(regionId, bounds)` or `map.entitiesIn(regionId, bounds)` to query one index independently. The index stores geometry per region, so large empty spans need no extra cells. `connections(entityId)` returns a frozen array of outgoing destination IDs in link order, including reverse links, before runtime gates are applied.
