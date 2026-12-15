# Hermatic Engine

- Discuss proposed changes with the owner before editing. A question alone does not authorize changes.
- Base development on the latest `origin/dev`. Target `dev` for all ordinary pull requests, fixes, tooling, documentation and dependency updates.
- Only an explicitly approved new engine version may create or update `main`. Release from tested `dev`. Never push ordinary work to `main`. Website promotion is a separate decision.
- Keep the runtime, editor toolkit and web exporter independent of game data and website code. World 4-04 and its editor integration live in the sibling `hermatic-world-404` repository.
- Test exporter changes with a standalone fixture. Keep the editor and project write endpoint development-only.
- Use `npm ci` on a fresh checkout. Run `npm test` before pushing. Do not commit generated builds, credentials or local state.
