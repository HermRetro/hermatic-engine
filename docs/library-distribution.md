# Git and releases for library games

Each new library game starts on its own local `main` branch with an empty index, no commits and no remote. Creating or registering a game never publishes it. Registering an existing game leaves its Git configuration, workflow and npm scripts intact.

## Make a game reproducible

Run these examples from an engine checkout with dependencies installed and the SDK built. Choose one creation command for a new game.

```sh
npm run library -- create coast
npm run library -- create meadow --version latest
```

The first command packages the engine's committed Git `HEAD` in a temporary directory. It builds a fresh SDK there, omits local edits and labels the package `0.0.0-local.<revision>`. This works before the first engine release. The second command requests the latest stable release using the signed-in GitHub CLI. A specific stable version also works. When running outside a Git checkout, specify a published version.

Commit the game's `vendor/hermatic-engine-<revision>.tgz`, `package.json` and `package-lock.json` together with the source, tests, release script and workflow. The ignored `.hermatic/engine` link is unnecessary on other machines. A fresh clone runs `npm ci`, `npm test` and `npm run build` without access to the engine repository. Keep the vendored engine in a repository where it may be shared.

## Connect GitHub

After reviewing the game and making the first local commit, you can explicitly create a private repository and add it as `origin`. Substitute your owner and repository.

```sh
npm run library -- remote coast OWNER/coast
```

This command requires an authenticated GitHub CLI and refuses to replace an existing origin. Push the reviewed branch separately from the game directory with `git push -u origin main`. GitHub runs the read-only `Game checks` workflow on pushes to `main` and pull requests targeting it. It installs the locked dependencies, runs the game's tests and builds the hosted browser version. Pushes do not publish releases.

## Preview and publish

From the engine checkout, use `npm run library -- release coast`. From the game directory, use `npm run release`. A game without an origin previews the next local tag. With a GitHub origin, the preview reads remote tags and the current `main` revision through `gh`. It does not build, tag, push or upload. Versions start at `0.0.1` and advance numerically past the highest stable `0.0.x` tag. To preview an override, run `npm run release -- --version 0.1.0` in the game directory.

Only with explicit publication approval, run **one** of the following commands from the indicated directory. Include the same `--version` override if approved.

```sh
# In the game
npm run release -- --publish

# In the engine
npm run library -- release coast --publish
```

The generated helper requires a clean local `main` at the exact remote commit and a successful `test` job in its `checks.yml` push run. It repeats the workflow commands against a temporary Git archive and rechecks the branch, checks and tags before publishing. GitHub receives two release assets, `<game-id>-web.tar.gz` and `manifest.json`. The archive includes only the verified HTML entry and its listed browser assets. The manifest records both versions, both Git revisions, file hashes and the archive SHA-256. Hosting or deploying those files is a separate action.

The library calls the selected game's own npm release script in its directory. Existing games such as World 4-04 retain their own preview, engine preparation and publication rules. Review those scripts before registering a game as trusted.
