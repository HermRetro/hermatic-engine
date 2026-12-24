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

## Story commands

Give a game a [story](story.md) and an entity can offer its conversations, actions, recipes and repairs. List 1–8 commands with a `type` of `talk`, `action`, `craft` or `restore` and the story `id`. The first command the story allows supplies the prompt.

```json
{ "data": { "hermatic": { "story": [{ "type": "talk", "id": "request" }] } } }
```

Use either `dialogue` lines or `story` commands on one entity. Without a story the entity is plain scenery. An ID the story does not define stops the game from starting, with the entity named in the error.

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

Run `validateWorld` first. If it reports no errors, `validateAuthored(world)` returns extension diagnostics with stable codes and JSON paths, e.g. `sprite-pixel` at `$.entities[1].data.hermatic.sprite.frames[0][2]`. Unknown fields inside the extension are errors. `authoredOptions` throws on the first extension error. For prevalidated exports, `buildAuthoredOptions` skips these checks. Rebuild options when editing the world.

TypeScript types include `AuthoredData`, `PixelSprite`, `Glow` and `DialogueLine`. Pass a story definition as `projectOptions(world, { story })` to check the bound commands and hand the story to the simulation. To combine options with game code, merge the keyed maps. Renderer `entityArtists[id]` takes precedence over `artists[kind]`. Renderer `entityLights[id]` runs as the scene is drawn and adds lights with `frame.light`. Use `projectOptions(world, { art, simulation })` to merge trusted hooks with validated authored data. Explicit keyed hooks take precedence. Dialogue uses `entityBehaviors[id]` so other characters of the same kind keep their behavior.
