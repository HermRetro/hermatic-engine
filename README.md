# Hermatic Engine

A browser engine for hand-drawn pixel worlds. World 4-04 is the first game. Its visual editor runs locally.

## Development

Use Node.js 22.18 or newer and npm.

```sh
npm ci
npx playwright-core install chromium --only-shell
npm test
npm run dev
```

Open [World 4-04](http://localhost:5174/404.html) or the [editor](http://localhost:5174/editor/). The standalone server also handles missing routes. The production build contains the game and its assets. Only the development server supports editing.

- `engine/core/` contains pixel drawing, math, route geometry and scenery streaming.
- `engine/physics/` contains collision detection, movement, terrain, spatial indexing, mechanisms and door transitions. Each game supplies its own terrain and interiors.
- `engine/rendering/` contains the drawing batch, WebGL2 renderer and Canvas fallback.
- `games/world-404/` owns the atlas, art, climate, wildlife, puzzles, controls and saves.
- `editor/` and `tools/` own authoring, playtesting and validated map writes.

The package exports reusable modules by path, for example `@hermretro/hermatic-engine/physics/terrain`. The browser tests run against the built game. For another browser, install it with Playwright and run `BROWSER=firefox node --test tests/browser.test.mjs tests/editor.test.mjs` or use `BROWSER=webkit`.

## Branches and distribution

Base development on `dev` and target it for pull requests. Reserve `main` exclusively for owner-approved engine version releases from tested `dev`. The first release will create `main`.

[HermRetro’s site](https://github.com/HermRetro/hermretro-site) pins a tested revision by full commit ID. To update it, run `npm run pin-engine -- <full-commit-id>` in the site checkout with both repositories side by side, then run the site tests and review the pin on the site’s `dev` branch. Pinning is independent of an engine release or a website deployment.

The game and editor were extracted from HermRetro/hermretro-site at `4e4f7e0e1d085e8b519521a18dc37116e7576e01`. Earlier history is filtered to the relevant files.

## World 4-04

Open `/404.html` or a missing path to play. Travel left into the pines or right toward the Observatory. Follow the rope bridge into the woods or visit the cabin behind you. Eight side routes connect the central trail to the canopy, caves, submerged wharf and sky gardens. Waterfall passages link distant areas.

Walk with A and D or the on-screen arrows. Hold Space for higher jumps, use S to descend and W to climb. E activates the current action, including entering the cabin, ringing bells and restoring the Observatory. On touchscreens, nearby actions appear in place of the down arrow. In Lantern Hollow, hold S to dive and Space to swim up. M opens the map, Esc pauses and R returns to the last camp. The on-screen buttons support simultaneous touches.

Collect any three cartridges and interact at the summit to finish. Keep exploring for all 100 coins, five cartridges and 14 campfires, then return to the Observatory for the secret ending. Switching tabs pauses the game.

Reaching any campfire, including a previously lit one, saves discoveries in this browser. Every visit starts at Sunset Lake with the coins, cartridges, map, lit fires, bells and Observatory progress from the last save. Leaving before reaching another fire loses discoveries made since that save. During a visit, R returns to the last checkpoint without saving. Confirming New game clears the save. If browser storage is unavailable, checkpoints still work for the current visit.

Vite builds `404.html` as the game entry point. The dev and preview servers return it with status 404 for missing page requests. The page includes a static landscape and home link if JavaScript is unavailable.

### Living world

The clock starts at 17:30 when play begins. A day takes 30 minutes of active play. A map, pause or hidden tab stops the simulation. The moon and sun button jumps to 23:30 or sunset, then time continues. Weather fronts move east, turning to snow at altitude. The current time, forecast and animal positions are local to this visit.

Seven optional entrances respond to the time, weather or a celestial event. Entering one keeps it open even after conditions change. Climb to its upper floor to awaken a shrine. The map marks discovered entrances with a star, which brightens when the shrine is awake. These discoveries follow the existing campfire rules and leave the original completion requirements unchanged.

The fixed-step loop updates nearby wildlife at 30 Hz and distant habitats at 1 Hz. `games/world-404/nature/` owns the clock, forecast sampling, habitats, sky, weather and optional rooms. Use `forecastAt` for location-specific conditions so a door, its artwork and the weather use the same front. Run `node --test tests/nature.test.mjs` to exercise the cycles and play through each optional route.

### Rendering World 4-04

The landscape and interiors use Canvas pixel art. The character keeps a separate 104 × 104 sprite layer. `games/world-404/lighting/` draws lights, mist, reflections and particles on the game’s pixel grid. WebGL2 draws one batch per visible space. Canvas handles the editor map, devices without WebGL2 and graphics context loss. Inspect the `data-renderer` attribute of `#game` in the browser to see which renderer is active.

Call `emit` while painting a visible, active fixture. The light follows the current camera translation. Add a reflective surface in `water.js` using its left edge, right edge, waterline, depth and opacity in local pixels. Keep animated particles in world coordinates and use the scene clock so they pause with gameplay. The batch holds 12,288 primitives and culls offscreen work. Run `npm test` to check both renderers, locked rooms, water masks, reduced motion and the editor playtest.

### Visual world editor

Open Living world in the inspector to preview a time, weather or event on the map and in Play. Preview choices stay out of the saved document. Regional cycle sets a preferred front for every second weather interval and an extra daily event for the selected zone. Auto restores the natural schedule. Use Place to add wildlife habitats on the main trail. Nocturnal animals, frogs and butterflies appear under their preferred conditions.

Run `npm run dev` and open `/editor/` on the Vite development server. Only the checked-in map is part of the game build. The editor, playtest frame and save endpoint are development tools.

- Pick a location, a trail or a spot on the overview. Drag empty space to pan, use the wheel or zoom buttons to scale, and toggle the grid, geometry or moonlight. On narrow screens, the two panel buttons open Locations and Inspector.
- Drag a round terrain point to reshape a slope. Square points follow the hand-painted shore, bridge joins or fixed puzzle floors. Select an object, vine or machine to adjust its position. Terrain mode also outlines the cavern collision boxes.
- Choose Trail, set Above or Below and select two unused main path points. The inspector edits the new trail’s name, rise and artwork. Passage links a main point to an interior point of a side trail. Select either endpoint to jump to the other end. Deleting an added trail removes its dependent objects and passages in the same undo step.
- Place scenery on a nearby path. Wildlife and campfires use the main trail. Coins and campfires snap to discovery points. Play from here starts on the selected path. Start sets a temporary marker for Play. Each playtest runs the game with a private in-memory save.
- Use Ctrl/Cmd Z to undo, Ctrl/Cmd Shift Z to redo, Delete to remove a selected prop, G for grid, H for geometry and P to play. A browser draft survives reloads on the same origin. Import validates a JSON copy before replacing the draft.

On localhost, Save validates and replaces only `games/world-404/design.json`. If the file has changed elsewhere, export the draft before reloading. On a network address, Save copy downloads the map. Import that file into the localhost editor and save, or run `npm run apply-world -- /path/to/design.json` from this repository. Review the diff, play the edited routes and run `npm test` before committing. The editor never pushes changes.

### Expanding the hidden game

Keep World 4-04 on the missing-page response. The homepage and sitemap omit it. The build needs no separate game route.

- Edit a region in `games/world-404/regions/`. Register new regions west to east in `index.js`. Each profile row spans 440 world pixels with four elevation samples. Column `i` is centered at `110 * i + 55`. Regions must join without gaps. The original lake has a hand-drawn floor curve in `sunset-lake.js`.
- Give each side trail a permanent lowercase ID, a display name, two unused main-trail columns (`from`, `to`), a signed `rise` and one elevation offset per interior column. Negative rises lead up. The optional `style` can reuse an existing trail's artwork, such as `pine-crown`. A pair of `stops` sets the number of discovery points on the two ladders. Passage destinations use a trail ID and a world column.
- Preserve existing main-trail column numbers, trail IDs and point order. Save keys use main columns, offsets from the start of a side trail, and ladder side and stop numbers. Runtime array indices may change. The original save order is frozen in `legacy.js`. Loading is read-only until the next campfire.
- `build-atlas.js` checks links, geometry and collectibles. `engine/core/stream.js` indexes locations by strip and caches nearby scenery. Keep rendering in world coordinates so returning to a trail lines up with its neighbors.
- For stacked paths, see `games/world-404/regions/lantern-hollow.js`. Define slopes, boxes, water and connections in world coordinates. Give each persistent discovery a permanent ID. Rebuild latched mechanisms from those IDs when loading a campfire save. Motion restarts on each visit.
- The shared physics in `engine/physics/` runs at 120 steps per second. `hollow/play.js` queries nearby terrain and actors. `hollow/stone.js` paints static scenery into 256 × 192 cells as the camera approaches, and `hollow/life.js` draws the moving parts each frame.

Run `node --test tests/atlas.test.mjs tests/explore.test.mjs tests/engine.test.mjs` for map editing checks, then `npm test` for the full engine and game suite. The atlas tests include a temporary trail that never ships in the game.
