# Authoring a world

In a generated project, edit `world.json`. Start by tracing one route. In the starter, the pickup grants `lens`, the tower requires it, and the entrance links the tower to the stairs in the loft.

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
- For a door, ladder or crossing, put an entity at each end. Add a link such as `{"id":"crossing","from":"west","to":"east","bidirectional":true}`. Requirements apply at the departing entity in each direction. Omit `bidirectional` for one-way travel.

## Reading diagnostics

Each diagnostic has a severity, code, path and message. Correct structural errors first, then references and positions. Each validation pass returns up to 100 diagnostics. A final `diagnostic-limit` entry means there are more to check after making fixes. The CLI's `--strict` also fails on warnings.

| Warning                                     | What to check                                                                                                                                                                                                       |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `overlapping-actions`                       | Two prompts can be active on the same surface. Space their centers farther apart than their combined radii (default 16 each). Touching counts. Day and night are mutually exclusive. Rain can coincide with either. |
| `self-link`                                 | Change the destination to a different entity. Travel to the same endpoint resets the checkpoint in place.                                                                                                           |
| `missing-grant`                             | Check for a typo or confirm that a custom behavior supplies the flag.                                                                                                                                               |
| `requirement-cycle`                         | At least one prerequisite depends on a circular chain, even with access to every surface. Provide another way to earn a flag.                                                                                       |
| `unreachable-grant`                         | A provider exists but the route from spawn may require the very key it unlocks.                                                                                                                                     |
| `unreachable-region`, `unreachable-surface` | Check seams, link direction, destinations and gates.                                                                                                                                                                |

The route analysis follows matching seams and directed links, assumes each environmental condition may eventually occur, and treats unprovided flags as external. It checks static placements and counts possible [dialogue rewards](authoring.md) without simulating choice order, inventory or time. Playtest jumps, drops, moving actors and scripted behavior separately.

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
