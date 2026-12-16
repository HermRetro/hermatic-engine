# Hermatic Engine

- Discuss proposed changes with the owner before editing. A question alone does not authorize changes.
- Base development and pull requests on the latest `origin/main`. Normal pushes run checks only.
- Preview with `npm run release`. Only publish with explicit approval using `npm run release -- --publish`. Use the next `0.0.x` tag unless the owner requests an override. Website releases require separate approval.
- Keep the runtime, editor toolkit and web exporter independent of game data and website code. World 4-04 and its editor integration live in the sibling `hermatic-world-404` repository.
- Test exporter changes with a standalone fixture. Keep the editor and project write endpoint development-only.
- Use `npm ci` on a fresh checkout. Run `npm run lint` and `npm test` before pushing. Review any changed capture in `tests/golden/` before accepting it. Do not commit generated builds, credentials or local state.

## Working on a library game

- Start with `library_list` and `library_context`, or use `npm run library -- list` and `npm run library -- context <name>`. Check the selected game's instructions before editing.
- Locate the checkout with `npm run library -- path <name>`. Keep each game's assets, memory, tests, Git operations and releases in its own repository. Use the common engine only for reusable changes.
- Create requested games with `npm run library -- create <name> --template <id>`. Use `npm run library -- test <name>` for one game and `npm run library -- test --all` for shared changes. Preview engine updates before applying them. Publishing any game requires explicit approval.
