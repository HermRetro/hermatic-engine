# Hermatic Engine

- Discuss proposed changes with the owner before editing. A question alone does not authorize changes.
- Base development on the latest `origin/dev`. Target `dev` for all ordinary pull requests, fixes, tooling, documentation and dependency updates.
- Only an explicitly approved new engine version may create or update `main`. Release from tested `dev`. Never push ordinary work to `main`. Website promotion is a separate decision.
- Keep reusable code in `engine/` independent of game data, editor and website code. World 4-04 lives in `games/world-404/`. Keep the editor and write endpoint development-only.
- Preserve the hidden 404 entrance, pixel art, movement, touch controls, reduced motion and existing campfire saves. Do not add supporting UI copy without a request.
- Use `npm ci` on a fresh checkout. Run `npm test` before pushing. Do not commit generated builds, credentials or local state.
