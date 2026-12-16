# Engine versions for library games

Each game keeps its own engine pin. From a built engine checkout, preview the change for a registered game, install the selected version, or restore the preceding installation.

```sh
npm run library -- update coast
npm run library -- upgrade coast --version 0.0.1
npm run library -- rollback coast
```

The version above is an example. Omit `--version` or use `latest` to select GitHub's latest stable release. An explicit numeric tag can select an older release. Use the version returned by the preview to request that tag again. The upgrade rechecks GitHub each time. No version operation commits, pushes or publishes.

## Interface

Import the following functions from `tools/library/versions.mjs`. Supply the game directory as `root`. The caller handles game registration, trust and exclusive access during changes.

- `engineInfo(root)` is synchronous and offline. It returns `{ mode, version, revision? }`. The mode is `linked` for a generated `file:.hermatic/engine` dependency, `vendored` for a commit-named archive, `installed` for another local installation, or `missing`. The version is null when unavailable. A vendored pin supplies the 40-character revision even for older archives without embedded revision metadata. Only the release checks below establish provenance.
- `await planUpgrade(root, { version } = {})` returns `{ from, to, changed, digest, steps }`. Both endpoints use the info shape above. The digest is a `sha256:` string. The steps describe the package migration. Planning downloads and verifies the asset in memory without writing project files, running npm or executing game code.
- `await upgrade(root, { version } = {})` returns the same fields plus `tested`. An already matching archive, dependency, lock entry and installed manifest yield `changed: false` and `tested: false`. This preserves the existing rollback.
- `await rollback(root)` returns `{ from, to, changed: true }` and consumes the rollback. It requires no network, installation or test run.

Operations report failures as `ProjectError` with code `ENGINE_VERSION`. Results and messages omit host paths and subprocess output.

## Verification and migration

Use a signed-in GitHub CLI, tar and npm. Only a published, stable `X.Y.Z` release of `HermRetro/hermatic-engine` is accepted. The manager resolves the tag to a commit, checks the uploaded `hermatic-engine.tgz` size (at most 32 MiB) and GitHub SHA-256 digest, then compares its package name, version and `hermaticRevision` with the release. No stable release means no upgrade.

The game must be a standalone npm project with a test script and no npm workspaces or shrinkwrap. The engine dependency becomes `file:vendor/hermatic-engine-<40sha>.tgz`. The ignored development link stays in place. A local `0.0.0-local.<40sha>` package for the same commit can be replaced in place. Other conflicting archives at the destination stop the operation.

The manager refreshes the engine entry in the npm lockfile, installs dependencies with lifecycle scripts disabled, verifies the lockfile integrity and installed manifest, runs `npm test`, and verifies again. Dependency installation may require registry access. Only upgrade trusted games. Their test scripts run as the local user.

## Recovery limits

Keep `.hermatic/` ignored. A successful change retains one local backup in `.hermatic/engine-rollback/`, including the exact previous package files, affected archives and entire prior `node_modules` directory if present. Allow disk space for both installations. An install, verification or test failure restores the previous state and keeps the earlier rollback available.

Rollback rejects changed package files or affected archives. It swaps whole dependency directories without checking individual installed files. Avoid editing those directories. Game code, world data, exports and other test side effects are outside the backup. If an upgrade is interrupted, stop any surviving installer for that game before running `npm run library -- rollback coast` with its name. Recovery verifies the originals against the journal in `.hermatic/engine-pending/`, restores them offline and preserves displaced installation files in `.hermatic/engine-displaced-*`. For an unexpected file or digest mismatch, inspect the affected directory before proceeding. Preserve later edits separately and restore matching package files before retrying a rollback. Move a damaged backup out of `.hermatic/engine-rollback/` if starting a new history.

Run `node --test tests/library-versions.test.mjs` for isolated tests using a fixture GitHub CLI and real offline npm installs.
