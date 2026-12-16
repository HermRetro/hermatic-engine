# First Light

Run `npm install`, then `npm test` and `npm run dev`. Use `npm run edit` to change terrain, place actors or try the game from any landmark. Walk with A/D or arrow keys, jump with Space, and interact with E. The touch controls work on phones.

`main.js` mounts the engine's game shell, which supplies the start card, prompts, pause menu, saves and sound. Pass it an `objective`, a `hint` or an `onAction` hook to add your own copy, and set its colours in `game.css`.

The game uses a local Hermatic Engine checkout. After copying or cloning the game to another machine, run these commands in the engine checkout, replacing the last argument with your game directory.

```sh
npm ci
npm run setup
node tools/cli/main.mjs link ../first-light
```

Then run `npm ci` in the game if you have its lockfile. Only the ignored local link depends on the checkout location.

Agents can read `world.json` and play through `route.json` using `npx hermatic playtest route.json`. Use `npx hermatic inspect`, `npx hermatic capture scene.png` and `npx hermatic profile --low` to verify a change. A production build uses `npm run build` and replaces `dist/`. Publish only the built web assets.
