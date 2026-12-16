# One library for independent games

Open the engine checkout as your T3 project. Give T3 the library folder as a tracked folder, plus any existing game checkouts that live elsewhere. New games go under the same library folder. Each game owns its own source, Git history, engine dependency, tests and releases.

## First run

Use Git, tar, Node.js 22.18+ and npm on macOS or Linux. From an engine clone run the following commands.

```sh
npm ci
npm run setup
npm run library -- init
npm run library -- create mothlight --template grove
npm run library -- studio
```

Open the printed loopback URL. Studio keeps up to six Vite sessions. Reopen an older game from the library if its session was evicted. To make a T3 shortcut, use `npm run library -- studio --port 5188` and open `http://127.0.0.1:5188`. Choose a game to play, edit, test, benchmark, refresh a screenshot, preview an engine update or read its instructions. **Shared assets** copies a selected palette or sprite into the selected registered game. **New game** offers three [playable templates](library-templates.md) with tested routes.

The default folder is `../Hermatic` relative to the working directory. Set `HERMATIC_LIBRARY` or pass `--library <directory>` to select another. Use a dedicated local directory. Initialization is repeatable and creates the following folders.

- `games/` holds independent game repositories.
- `shared/assets/` holds verified [sprite and palette files](library-assets.md). Each game gets a copy, so later changes to the library cannot change its build.
- `workspace/` holds the host registry, screenshots, checks and local locks. Keep it private and outside source control.

Creation stages a project, pins an engine archive, installs dependencies, runs the route tests and initializes an uncommitted Git repository on main. The default pin comes from the engine clone's current **committed HEAD**. It excludes uncommitted engine edits. A source download without Git history needs an available stable release and `--version latest` or a specific numeric version. Use a signed-in GitHub CLI for releases. No remote is created during setup.

## Bring an existing game

```sh
npm run library -- add orchard ../orchard --title "The Orchard" --config game.mjs
npm run library -- add valley ../valley --adapter tools/agent.mjs --entry /play.html --editor /editor/
npm run library -- preview --all
npm run library -- list
npm run library -- path orchard
```

Run the game's normal installation first. A standard game has a world.json and may use a trusted config. A custom game supplies an [MCP adapter](mcp.md) and may specify its Vite play and editor URLs. Registration leaves game files and remotes alone. Only register code you trust to run on the host. Never store private material in a game or its notes.

A standard game placed directly under games/ appears as **Discovered**. Register it with `add` to enable writes and execution. Only local CLI commands can select a directory or a hook. Repeat `add` with the options you want to change. Omitted options are preserved. Remove and register again to clear a hook. `remove orchard` forgets the registration and preserves the files. A game inside games/ may still be discovered. Removing a registration moves its checks and preview into private retired folders. Reusing the name starts a fresh history.

## Agent workflow

Configure a single stdio MCP entry with the engine checkout as working directory. Run the following command directly without an npm wrapper.

```sh
node tools/cli/main.mjs mcp --library ../Hermatic --manage
```

For other machines use the same command via [SSH or loopback HTTP](mcp.md). The library argument is a directory on the host. Grant management only to trusted agents. No library tool creates a remote, pushes, deploys, publishes a release, or accepts arbitrary host commands.

1. Call `library_list`, choose a name, then read `library_context`. Include the game name on each operation. Concurrent clients never switch one another's game.
2. For a standard game call `project_open`, then inspect, snapshot, edit and playtest with the usual world tools. For a custom game call `library_adapter_tools`, then send the operation and validated input through `library_adapter_call` or `library_adapter_write`.
3. Read shared art with `library_asset`. Use `library_use` to copy it or `library_share` to contribute a validated file. Save concise design notes with `library_memory` using the revision from `library_context`. On conflict read again and reconcile.
4. With management enabled, use `library_check` for tests, benchmarks or screenshot refreshes. Choose an array of game names or explicitly request `"all"`. Read `library_history` for recent results. Use the local CLI's `path` command for source edits, then work inside that repository.

Omit `--manage` to keep authoring tools without game creation, batch checks or engine changes. Use `--read-only` instead to omit all writers. Trusted adapters and configuration modules still run on the host. Library calls load registered hooks in fresh workers so edits and engine upgrades take effect on the next request.

## Check and update games

```sh
npm run library -- test --all
npm run library -- benchmark mothlight --record
npm run library -- benchmark --all --threshold 20
npm run library -- history mothlight
npm run library -- update --all
npm run library -- upgrade mothlight --version 0.0.1
npm run library -- rollback mothlight
npm run library -- release mothlight
```

Batches with `--all` select registered games. Check batches run sequentially and report failures per game. A failure sets a nonzero exit status. Record a [performance baseline](library-checks.md) deliberately on the same host and workload. SDK simulations and adapter routes measure different work. Validate the shipped pin with the game's own tests and build. The host's SDK powers the common world tools.

**Update** only previews. **Upgrade** verifies the published archive, changes one pin and runs the game's tests. The version above is an example. An upgrade needs an existing release. Failed installs or tests trigger restoration. Each game keeps one [offline rollback](library-versions.md) of package files and dependencies. Protect game content with Git before running migrations. Batch upgrades are independent per game.

**Release** previews the game's own release script. New games default to the next 0.0.x tag. Publishing requires explicit approval. See [independent repositories and browser releases](library-distribution.md). Run `npm run library -- help` for all commands.
