# Hermatic Studio

Run `npm run edit` in a generated project, or `npx hermatic edit` in a project with the engine installed. Open the printed loopback URL. The editor reads the project's [world.json](world.md). It checks the file at startup, so fix structural errors with `npx hermatic validate` before opening Studio.

Select the project name in the header to edit the world ID, seed, spawn, **Art by kind**, **Species** and **Ecology**. The last two hold the animals of the world and the seasons they live by, as described in [seasons and habitats](ecology.md). Changing the world ID or seed can invalidate existing game saves.

Studio runs the same support and furniture checks as [world analysis](cli.md#reading-analyze). A warning names whatever floats, sinks, hangs from nothing or stands inside the earth, furniture that overlaps or blocks a door or the stairs, rooms with no light or no way out, and habitats that suit nobody or stretches with no life. Each gives the smallest move that fixes it. These warnings are advisory. Look at the place in Playtest.

## Build a short quest without JSON

Start in the generated island game. Select a surface or an entity on it, then use **Place from template** in the explorer. Each template creates new records near the center of the preview, leaving existing entities intact. Pick another surface in **Place on** if needed.

1. Choose **Guide**. Write a clue for the first meeting and a different reply for return visits. Press **Place**, then **Play here** and interact with E to try both lines.
2. Choose **Firefly**. Set the prompt, glow color and a new reward name such as `ember`. Collecting the animated firefly adds the reward to inventory. If a reward name is taken, choose another to keep the firefly collectible.
3. Choose **Passage** and a different destination surface. Under **Unlock with**, select `ember`. Studio adds a door on each surface and connects them. Returning through the far door is free. **Play here** at the new entrance tests the locked prompt. Start a full **Playtest** to collect the firefly and enter.
4. Try **Wildlife** to place a wandering rabbit. Set the distance it can move to either side of its starting point, up to 128 pixels. The rabbit stays on its own surface.
5. In an interior with two floors, choose **Stairs** and the **Other floor**. Studio finds the free place nearest the middle of the view, clear of furniture and doors on both floors, and joins the two with a flight. Move either end afterwards by dragging it.

Drag a new marker to adjust placement. If a surface has no free space, move existing markers apart or choose another surface. **Cancel** or Escape closes the dialog without changing the draft. One **Undo** removes an entire placement, including both doors or both ends of the stairs and their connection. The templates produce regular world records. You can refine them with the inspector or edit the [authored data](authoring.md) directly.

## Make a route

1. Choose a **Region**, or use its plus button to add one. The pencil opens the region name, kind, theme, backdrop and bounds. An interior also has a **Room** field for its [shell](world.md#rooms), such as `{"material":"timber","roof":"gable","chimney":140}`. A new region starts empty.
2. Use the plus beside **Terrain** to create a floor. Select it and drag a point, or double-click between endpoints to insert a point. For touch or keyboard editing, select a **Point** and choose **Insert after** or **Remove point**. Only interior points can be removed. Edit the JSON array for exact coordinates. Keep x increasing. Choose ground, deck or stone for its appearance.
3. Use the plus beside **Blocks and water** for a wall, ceiling or pool. Choose solid or water and edit its bounds. The preview outlines the selected volume.
4. Select the intended floor and add an **Entity**. The editor places it near the center of the view. Drag the entity at its feet along the floor, or enter x directly. Change the Surface field to move between floors or regions. Select **Set spawn** to start here.
5. Set Kind and Label. Kind suggests built-in and configured behaviors and artists, and also accepts new names. Use JSON arrays like `["key"]` in Requires and Grants. Leave optional fields empty to clear them. Custom data accepts a JSON object. The inspector commits when you leave a field and shows validation errors next to it. If JSON is invalid, correct the text or press Escape in the field to restore its previous value before saving or playing.
6. To change how an entity looks as the game goes on, or how it is held up, fill in **States** and **Mount**. Both take the JSON described in [authored data](authoring.md), such as `[{"when":{"flags":["lit"]},"set":{"lit":true}}]` and `{"as":"wall","lift":30,"on":"cottage"}`. The spawn entity also has a **Hero** field. Clear a field to remove it. Renaming an entity updates the mounts it holds. An `npc` also has a **Look** field for its [body, hair and clothes](authoring.md#looks), such as `{"body":"tall","hair":"bun","outfit":"apron"}`. If a [story](story.md#people-with-a-day) gives the person a day, the inspector lists it below. Edit the day in `story.json`. Studio turns down a change that would leave the story without the person, such as a new ID or a removal, and names what the story still expects. When the two already disagree, Studio opens the map without its people and lists what is missing, so you can add it an edit at a time. A `habitat` lists the animals that live there and the hours they are up. Renaming it, a perch or a burrow updates the ecology, and Studio turns down a removal that would leave an animal without its place.
7. Place the destination. Select the starting entity, add a **Connection**, choose From and To, and enable Two-way if you want a return path. Set **By** to stairs, steps, ladder, rope, vine or lift to climb between two floors of one region in place. The preview outlines both ends of the selected connection. Connections are listed across regions. Edit the action requirements on the departing entity.
8. Expand any warnings below the preview. **Playtest** starts at the draft's spawn in a separate simulation with the preview hour. For any other entity, **Play here** starts a temporary run at that entity. Move with A/D or the arrow keys, jump with Space, climb with W and S, and interact with E. Touch controls also work. Pause and resume to examine a scene. Stop or press Escape to return without changing the draft.

The playtest overlay measures the actual render rate and average time between draws over half-second samples. This includes time waiting for the display. It measures a different workload from the simulation-only CLI benchmark.

Use the explorer to select an entity even if it has no visible sprite. Drag empty space to pan. The zoom buttons change the viewport from 50% to 300%. **Center** returns to the selection. Drag the sun slider to preview other times without changing the project.

Renaming an ID updates references to its region, surface, spawn or link endpoints. Review any custom hooks, implicit pickup flags and external playtest routes that still use the old name. Move or remove dependents before deleting a referenced item.

## Save and recover

- An asterisk marks unsaved changes. Use Undo and Redo for up to 100 edits. Large drafts keep fewer steps to limit memory use. Outside text controls, Ctrl/Cmd+Z undoes and Ctrl/Cmd+Shift+Z redoes.
- **Save** or Ctrl/Cmd+S validates and replaces the root `world.json`. Check the result with `npm test` in a generated project.
- Drafts use browser local storage for the running editor session. A page reload can restore an unfinished draft. A server restart starts a new session even on the same port. Save or **Download draft** before closing the server. If the stored draft cannot be read, download the raw recovery file before discarding it. Large drafts may exceed browser storage quotas.
- If an MCP agent or another editor has changed the file, Studio blocks the stale save. **Download draft** as `design.json` before undoing to the disk version. This clears the conflicting redo history. Compare your copy with the newer file and reapply the intended edits. If the disk version cannot be read, reload after the file is repaired. If a writer is still busy, retry Save after it finishes.

## Development boundary

The editor listens on 127.0.0.1 and serves a fixed set of bundled assets and the root world file. It accepts same-origin JSON saves for that regular file only, with a 4 MiB limit on the formatted map. The editor and its save endpoint stay out of the game export.

Studio reads the `story.json` beside the world, so the view and every playtest have its people on their rounds at the preview hour. Restart Studio after editing it. For custom art or behavior, run `npx hermatic edit --config ./game.mjs` with a **trusted browser-compatible module** exporting `art` and/or `simulation` options and optional `story` and `ecology` definitions. In a playtest, number keys answer a conversation and 0 leaves it. The module runs in the editor page. Restart Studio to rebuild it after editing the module. Project Vite configuration and environment files are ignored.

For example, save the following in `game.mjs` and open Studio with the command above. Set an entity's Kind to `guide` and Custom data to `{"hint":"Follow the path"}`. Select **Play here** to see its prompt. Import the same options in your game to use that behavior outside Studio.

```js
export const simulation = {
  behaviors: {
    guide: ({ entity }) => ({ label: entity.data?.hint ?? 'Ask for directions' }),
  },
}
```
