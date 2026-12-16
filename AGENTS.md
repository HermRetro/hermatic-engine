# Hermatic Engine

- Discuss proposed changes with the owner before editing. A question alone does not authorize changes.
- Base development and pull requests on the latest `origin/main`. Normal pushes run checks only.
- Preview with `npm run release`. Only publish with explicit approval using `npm run release -- --publish`. Use the next `0.0.x` tag unless the owner requests an override. Website releases require separate approval.
- Keep the runtime, editor toolkit and web exporter independent of game data and website code. World 4-04 and its editor integration live in the sibling `hermatic-world-404` repository.
- Test exporter changes with a standalone fixture. Keep the editor and project write endpoint development-only.
- Use `npm ci` on a fresh checkout. Run `npm test` before pushing. Do not commit generated builds, credentials or local state.
