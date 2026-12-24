# Edit an entity in Hermatic Studio

Open [Studio](editor.md), select an entity in the explorer, then choose **Pixel art**, **Light** or **Dialogue** below Kind. Mint buttons indicate settings already stored on the entity. Try the **Firefly** and **Guide** placement templates if you want examples.

Each editor opens a working copy of one property in `data.hermatic`. Its undo and redo buttons keep the last 100 changes while the editor is open. Outside form fields, use Ctrl/Cmd+Z to undo and Ctrl/Cmd+Shift+Z to redo.

**Cancel** discards the working copy immediately. Escape closes an unchanged editor. If you have edits, Escape offers **Keep editing** or **Discard changes**. Pressing Escape again keeps your work. Finish a brush stroke before closing the editor.

**Apply** validates the whole world and updates the draft in one undo step. **Remove** clears only the selected property and returns to the draft. Use **Save** to write the project. Apply before reloading the page to include your work in Studio's local draft recovery.

## Draw and animate

1. Open **Pixel art**. A new sprite starts with a transparent 16 × 16 frame. Applying a sprite replaces the entity's built-in drawing and default glow. A blank sprite makes it invisible. You can restore the original artist with **Remove pixel art**.
2. Pick a swatch, then draw with a mouse, pen or touch. Each stroke is one edit. If you leave the canvas and come back, the brush skips the gap. **Fill** changes a connected area of the same color key. **Pick** samples a key or selects the eraser on transparency. Right-click erases. **Flip** mirrors the current frame horizontally. **Clear** empties it.
3. For keyboard drawing, focus the canvas. Use arrows to move and Space or Enter to apply the selected tool. B selects Pencil, E Eraser, F Fill and I Pick. Delete or Backspace clears a cell. The readout gives the column and row starting at 1, followed by the color key or a dot for transparency.
4. Change a swatch with the color picker, enter a six-digit RGB hex value, or link it to a theme color such as `sunlit`. The swatch uses the effective palette of this region, including world and project overrides. Editing a key recolors every occurrence across every frame. The picker previews changes live, and one undo restores the previous color. The plus button adds a new key. Only unused colors can be removed. Keep 1–16 colors.
5. Set width and height between 1 and 32. Changes crop or pad all frames around the bottom center, where the sprite meets the ground. Undo a crop to restore clipped pixels.
6. **Duplicate** copies the selected frame. **+ Frame** inserts an empty one. Use the arrows to reorder frames and **Onion skin** to see the previous frame behind your drawing, wrapping from the first to the last. A sprite has 1–8 frames.
7. Set **Ticks per frame** from 1 to 1200. At 120 simulation ticks per second, 12 ticks gives 10 frames per second. Choose **Play animation** to loop the frames against the actual scene. The preview freezes other actors and hides the player. The main map holds the first frame. Use **Playtest** to see the animation in motion with the player.

## Adjust light

Open **Light** to set a glow without changing the sprite. Choose a color, a radius of 1–128 pixels and a height of 0–120 pixels above the entity's feet. **Flicker** runs from 0 for a steady lamp to 3 for a fire and defaults to 1. **Embers** sets how many sparks rise from it, 0–16. Leave either empty for its default. Move **Preview time** to check daylight and night independently of the map clock. The glow stays with a roaming actor.

## Write conditional dialogue

The first matching line supplies the prompt. Each line can require flags, inventory items and a time window. The start hour is included and the end is excluded. For example, 18 to 6 covers dusk through the night. Leave both hours empty for any time.

Enter one flag or item name per line in each list. Studio trims spaces around each name and skips blank lines. **Grant flags** and **Give items** take effect on successful use. Giving an item also adds its flag. A **Locked reason** prevents use and displays that explanation instead of the prompt.

Use **Add line** to insert a line before an unconditional fallback. **Up** and **Down** change priority. Only the final line may have no conditions. **Try the dialogue** lets you set a test hour and simulate having the required flags or items. To test the real requirements, pickups, rewards and travel, apply and choose **Play here** or **Playtest**.

The editors preserve unrelated data, including custom project fields and the spawn palette. A project hook keyed to an entity can override its authored drawing, light or behavior in the game. See [authored data](authoring.md) for precedence, limits and the underlying format.
