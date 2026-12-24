# Author art and quests in world JSON

Put any of the fields below in `entity.data.hermatic`. Each is optional. Existing worlds and other keys under `data` keep their behavior. Everything is inline JSON. No images, URLs, imports or scripts are loaded.

## Try a two-step quest

Add this `data` to a stationary NPC on a reachable surface. Take oil in daylight, return after 18:00 to light the lamp, then talk again. The final line depends on the saved `lit` flag. The sprite and glow are decorative throughout the quest.

```json
{
  "data": {
    "hermatic": {
      "sprite": {
        "colors": { "w": "#ffc448", "s": "stone", "h": "sunlit" },
        "frames": [
          ["..w..", ".whw.", "..w..", ".sss.", "..s..", "..s..", "sssss"],
          ["...w.", ".www.", "..h..", ".sss.", "..s..", "..s..", "sssss"]
        ],
        "ticks": 15
      },
      "light": { "color": "#ffc448", "radius": 14, "height": 5 },
      "dialogue": [
        { "flags": ["lit"], "label": "The hill is bright again." },
        { "items": ["oil"], "hours": [18, 6], "label": "Light the lamp", "grants": ["lit"] },
        { "items": ["oil"], "label": "Light the lamp", "reason": "Come back after dusk." },
        { "label": "Take oil", "gives": ["oil"] }
      ]
    }
  }
}
```

## Drawing

- Use [region themes](art.md) for local colors. To change selected colors across all themes put e.g. `"palette": { "sunlit": "#ffdf89", "sky": "#539dd0" }` under `data.hermatic` **on the entity identified by world.spawn**. Palette keys are `sky`, `haze`, `far`, `ridge`, `shadow`, `shore`, `sea`, `foam`, `leaf`, `moss`, `grass`, `sunlit`, `stone`, `soil` and `deep`. Colors use six-digit RGB hex.
- Each sprite maps 1–16 single ASCII letters or digits to RGB hex or a palette key. Use `.` for transparency. Frames share a rectangle of 1–32 columns and 1–32 rows, centered over the entity's feet. Use 1–8 frames. Each lasts 1–1200 simulation ticks (default 12 at 120 Hz). Reduced motion holds the first frame.
- A sprite replaces the actor and its default light. A light alone replaces the glow and keeps the original drawing. Use a hex color, radius of 1–128 pixels and optional height of 0–120 pixels above the feet (default 0). The light clears a stepped pool in the night and glows in its color. At night it lights the hero and anything else near it. Outdoors it glows only after dusk. Indoors it always glows.
- Set `flicker` from 0 to 3, fractions included, for how strongly the light breathes. Use 0 for a steady light, 1 for a lamp (default) and 2 or 3 for a fire. Set `embers` to 0–16 for sparks rising from it. A bonfire might be `{ "color": "#ff9a51", "radius": 110, "height": 10, "flicker": 2.5, "embers": 10 }`. Low quality draws a single glow and at most four embers.
- A world can contain 512 entities with this extension, 64 custom lights and 262,144 sprite cells including transparent cells across all frames. Only visible actors and nearby interactions need work each frame.

## Dialogue and rewards

The first matching line supplies the action prompt. A line needs every listed `flags` and inventory `items` entry. Optional `hours` includes the starting hour and excludes the end. Start at 0–23 and end at 0–24, in whole hours. A smaller end crosses midnight. Put any unconditional line last. No match hides the action.

A `reason` locks the action. On successful use, `grants` adds flags and `gives` adds inventory entries and their flags. Rewards persist in [simulation saves](simulation.md). Normal entity requirements, time gates, rewards, pickup behavior and travel still apply. Use a stationary NPC without an outgoing link for conversations that stay in place. For repeatable dialogue avoid pickup kinds and unlabeled entity-level grants.

Use 1–16 lines, each with a `label` and optional `reason` of up to 160 characters each. Each list takes 1–8 unique names of up to 64 characters. A world can have up to 65,536 dialogue characters, including names, measured in UTF-16 code units. The analyzer counts possible dialogue rewards, including items, unless the line has a locking reason. It cannot prove that a line is reachable. Test dialogue-dependent routes in simulation, especially when a base gate depends on a dialogue reward.

## States

A state changes what an entity looks like and says as the world changes. List 1–8 entries under `states`. Each has a `when` and a `set`. The first entry that holds wins. While none holds the entity stays as authored. This beacon is dark until the player grants `relit`, and burns from then on.

```json
{
  "id": "beacon",
  "surface": "hill",
  "x": 620,
  "kind": "beacon",
  "label": "Fit the lens",
  "requires": ["lens"],
  "grants": ["relit"],
  "data": {
    "hermatic": {
      "states": [
        { "when": { "flags": ["relit"] }, "set": { "lit": true } },
        { "when": {}, "set": { "lit": false } }
      ]
    }
  }
}
```

`when` is a condition. Every key given must hold.

| Key              | Holds when                                                                                                                                                                                      |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `flags`          | Every flag is set. World grants, story flags and held items all count.                                                                                                                          |
| `without`        | None of the flags is set.                                                                                                                                                                       |
| `items`          | The player carries at least one of each item.                                                                                                                                                   |
| `restored`       | Every named [story location](story.md) or degraded [habitat](ecology.md) has been restored.                                                                                                     |
| `hours`          | The hour is in `[start, end]`, start included and end excluded. A smaller end crosses midnight. Use whole hours.                                                                                |
| `weather`        | The weather is any one of those listed, such as `["rain", "snow"]`.                                                                                                                             |
| `night`          | It is night (`true`) or day (`false`).                                                                                                                                                          |
| `season`, `snow` | The season is any one of those listed, and snow lies on the ground (`true`) or not (`false`). Both read the [ecology](ecology.md). Without one no season holds, and `snow` follows the weather. |

An empty `when` always holds, so it goes last. Each list takes 1–8 names.

| `set` field | Effect                                                                                                                      |
| ----------- | --------------------------------------------------------------------------------------------------------------------------- |
| `hidden`    | The entity is not drawn or lit and offers no action. Anything mounted `on` it hides too, as it does when a pickup is taken. |
| `lit`       | Lamps, windows and fires burn (`true`) or are out (`false`). An authored `light` goes out with `false`.                     |
| `variant`   | Pick a named look of the entity's kind, from the engine's own or from [kind art](#kind-art).                                |
| `label`     | Replace the entity's own prompt, up to 160 characters. Dialogue, story commands and behaviors still supply their own.       |

States never move an entity or change the ground. They follow from progress, the hour and the weather, so a save holds nothing extra and older saves show the right state at once. A state that can never hold, because it needs and rules out the same flag or an earlier entry always covers it, is the error `state-never`. A `variant` no art provides is the warning `state-variant`. A `restored` place or a `season` comes from the game's story and ecology, so [validate with `--config`](cli.md) to check those. An entity with a prompt that every state hides is the warning `never-shown`.

## Mounts

Use `mount` for art that does not stand on the path. The entity still belongs to a surface and its prompt stays there.

```json
{ "data": { "hermatic": { "mount": { "as": "hang", "lift": 44, "on": "tavern" } } } }
```

- `as` is `wall` for art fixed to a wall or a building, `hang` for art on a chain, rope or bracket, or `stand` for art resting on something.
- `lift` is how many whole pixels the foot of the art is above the surface, 0–160. Use 0 for art that stands on the ground.
- `on` names the entity that holds it, in the same region. Give one whenever something is lifted, unless a wall, beam or roof is already there. A lamp in mid-air looks wrong. The holder must stay put: one that walks is the error `mount-roams`.
- `depth` from 0.2 to 1 sets the parallax. Below 1 the entity is scenery on a distant ridge. It scrolls more slowly and passes its own `x` when that is in the middle of the view. It offers no action, so it cannot have a label, requirements, rewards, dialogue, story commands or links. Something mounted `on` it needs the same depth.

## A place to rest

Let the player pass the time on a bed or a bench with `rest`. Give it `hours`, more than 0 and up to 24, or `until`, an hour of the day.

```json
{
  "id": "bed",
  "surface": "attic",
  "x": 260,
  "kind": "bed",
  "data": { "hermatic": { "rest": { "until": 7 } } }
}
```

The prompt reads Sleep at a bed and Rest elsewhere, unless the entity has a `label`. It is locked while people have taken every [place](world.md#furniture) there. A rest cannot share an entity with `dialogue` or `story`.

## Looks

Dress an `npc` with `look`. A person bound to a [story](story.md#people-with-a-day) should have one, so that no two villagers look the same.

```json
{
  "data": {
    "hermatic": {
      "look": {
        "body": "elder",
        "hair": "bun",
        "outfit": "apron",
        "hat": "straw",
        "prop": "basket",
        "palette": { "top": "#c2483f", "accent": "#efa855" }
      }
    }
  }
}
```

| Field     | Choices                                                                                                          |
| --------- | ---------------------------------------------------------------------------------------------------------------- |
| `body`    | `slim`, `stout`, `tall`, `child`, `elder`                                                                        |
| `hair`    | `short`, `bob`, `long`, `curly`, `bun`, `tail`, `beard`, `bald`                                                  |
| `outfit`  | `tunic`, `vest`, `coat`, `dress`, `apron`, `robe`, `overalls`, `cloak`                                           |
| `hat`     | Optional. `cap`, `straw`, `brim`, `hood`, `knit`, `kerchief`, `tophat`                                           |
| `prop`    | Optional. `lantern`, `staff`, `basket`, `broom`, `rod`, `hammer`, `axe`, `book`, `mug`, `bucket`, `sack`, `lute` |
| `palette` | Optional `#RRGGBB` colors for any of `skin`, `hair`, `top`, `bottom` and `accent`                                |

Or write `"look": { "seed": 4 }` to have one picked. Seeds next to each other differ in build and outfit, and mostly in hat. The same look always draws the same person. An unknown choice is the error `look-choice`. A `look` on anything but an `npc` is the warning `look-kind`, and one beside a `sprite` is `look-sprite`, since the sprite wins.

## Kind art

Draw a whole kind once with the optional `art` object at the top level of `world.json`. Every entity of that kind uses it, and it replaces the engine's drawing of a built-in kind. An entity's own `sprite` still wins.

```json
{
  "art": {
    "shrine": {
      "recipe": {
        "width": 48,
        "height": 56,
        "layers": [
          {
            "id": "stone",
            "pieces": [
              {
                "kind": "block",
                "x": 4,
                "y": 16,
                "width": 40,
                "height": 40,
                "color": "stone",
                "texture": "brick"
              }
            ]
          }
        ]
      },
      "variants": {
        "ruined": {
          "recipe": {
            "width": 48,
            "height": 56,
            "layers": [
              {
                "id": "stone",
                "pieces": [
                  {
                    "kind": "block",
                    "x": 4,
                    "y": 28,
                    "width": 14,
                    "height": 28,
                    "color": "stone",
                    "texture": "brick"
                  },
                  {
                    "kind": "block",
                    "x": 18,
                    "y": 42,
                    "width": 26,
                    "height": 14,
                    "color": "stone",
                    "texture": "brick"
                  }
                ]
              }
            ]
          }
        }
      }
    }
  }
}
```

Each picture is either an [atelier recipe](atelier.md) or a `sprite` with the same `colors`, `frames` and `ticks` as above, up to 96 by 96 pixels. The bottom row stands on the ground, so draw each picture at the size it has beside the player, who is about 20 pixels tall. A picture with nothing painted is the error `kind-blank`. An optional `lit` picture shows while a state sets `lit` to true. `variants` holds 1–8 named pictures, each with an optional `lit` picture of its own. `rest` is the height in pixels of a seat, a mattress or the top of a counter, for a kind that people [use](art.md#people). A world can draw 64 kinds and 1,048,576 pixels across all their frames.

## The hero

Put `hero` on the spawn entity to draw the player. `sprites` maps the poses `idle`, `run`, `jump`, `fall`, `land`, `reach`, `swim` and `climb` to sprites of up to 32 by 32 pixels, facing right. Only `idle` is required and stands in for any missing pose. `climb` plays on ladders, ropes and vines, and its frames move on with the height, so they stop when the player does. Stairs use `run` and a lift `idle`. `outline` is the `#RRGGBB` color of the one pixel outline, or false for none. Without a `hero` the built-in one plays.

```json
{
  "data": {
    "hermatic": {
      "hero": {
        "sprites": {
          "idle": {
            "colors": { "c": "#d22e3e", "f": "#ffcd8d", "k": "#241e3a" },
            "frames": [[".cc.", ".ff.", "cccc", ".kk."]]
          }
        },
        "outline": "#fff4b7"
      }
    }
  }
}
```

## Story commands

Give a game a [story](story.md) and an entity can offer its conversations, actions, recipes and repairs. List 1–8 commands with a `type` of `talk`, `action`, `craft` or `restore` and the story `id`. The first command the story allows supplies the prompt.

```json
{ "data": { "hermatic": { "story": [{ "type": "talk", "id": "request" }] } } }
```

Use either `dialogue` lines or `story` commands on one entity. Without a story the entity is plain scenery. An ID the story does not define stops the game from starting, with the entity named in the error.

## Animals

A world lists its [species and its ecology](ecology.md) in JSON. `validateAuthored` reports the names in them that lead nowhere, under `$.species` and `$.ecology`:

| Code                                 | What to correct                                                                                |
| ------------------------------------ | ---------------------------------------------------------------------------------------------- |
| `species-hours`                      | `hours` start and end at the same hour.                                                        |
| `unknown-species`                    | Nothing describes that name, so the animal is a hare. A warning, for games with their own art. |
| `unknown-habitat`, `distant-habitat` | A habitat needs an entity of the same ID, on the path itself.                                  |
| `unknown-home`                       | `home` or `migration` names a habitat that is not listed.                                      |
| `duplicate-id`                       | Habitats, plants and animals share one set of IDs.                                             |
| `shared-id`                          | A plant or an animal is called like an entity, so tools find only one of them. A warning.      |
| `unknown-call`                       | No animal sounds like that `call`, so the species is silent. Use `none` on purpose. A warning. |
| `plant-outside`                      | A plant stands beyond the radius of its habitat, or past the end of its ground.                |
| `unknown-perch`, `unknown-burrow`    | Create that entity or correct its name.                                                        |
| `unfit-perch`                        | Nothing can stand on that kind of entity. A warning.                                           |
| `burrow-out-of-reach`                | An animal on foot never gets to its burrow. A warning.                                         |
| `ignored-perches`, `ignored-burrow`  | That body has no use for it. A warning.                                                        |
| `ignored-migration`                  | A cat with a house stays there all year. A warning.                                            |
| `cat-outdoors`                       | The habitat of a cat is outdoors, so it lives in the open without a house. A warning.          |

A body that does not exist is an error of `validateWorld`, `invalid-value`, which names it. A `wildlife` entity takes its species from `data.species`, by default `hare`.

## SDK

```ts
import { compileWorld } from '@hermretro/hermatic-engine/world'
import { authoredOptions } from '@hermretro/hermatic-engine/authoring'
import { createSimulation } from '@hermretro/hermatic-engine/simulation'
import { createRenderer } from '@hermretro/hermatic-engine/art'

const map = compileWorld(world)
const { art, simulation } = authoredOptions(world)
const sim = createSimulation(map, simulation)
createRenderer(canvas, art).draw(sim)
```

Run `validateRoutines(world, story, { daySeconds })` on a valid world and story to check that its people [can live their days](story.md#people-with-a-day). Paths into the story start with `story:`.

Run `validateWorld` first. If it reports no errors, `validateAuthored(world)` returns errors and warnings with stable codes and JSON paths, e.g. `sprite-pixel` at `$.entities[1].data.hermatic.sprite.frames[0][2]`. Unknown fields inside the extension are errors. `authoredOptions` throws on the first extension error. For prevalidated exports, `buildAuthoredOptions` skips these checks. Rebuild options when editing the world.

TypeScript types include `AuthoredData`, `PixelSprite`, `Glow`, `DialogueLine`, `StateEntry`, `Mount`, `Rest` and `HeroArt`. The world package adds `KindArt` and `EntityState`, and the simulation package `Condition`. The renderer reads mounts, kind art and the hero straight from the world. Pass a story definition as `projectOptions(world, { story })` to check the bound commands and hand the story to the simulation. To combine options with game code, merge the keyed maps. Renderer `entityArtists[id]` takes precedence over `artists[kind]`. Renderer `entityLights[id]` runs as the scene is drawn and adds lights with `frame.light`. Use `projectOptions(world, { art, simulation })` to merge trusted hooks with validated authored data. Explicit keyed hooks take precedence. Dialogue uses `entityBehaviors[id]` so other characters of the same kind keep their behavior.
