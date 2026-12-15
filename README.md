# Hermatic Engine

Hermatic is the browser runtime, shared editor toolkit and web exporter for pixel-art games. [World 4-04](https://github.com/HermRetro/hermatic-world-404) is a separate game project. Work on the game and its visual editor in that checkout.

## Development

Use Node.js 22.18 or newer and npm. Run `npm ci` and `npm test`. The tests exercise physics, rendering, editor history and a standalone web export without a game checkout.

- `engine/core/` contains pixel drawing, math, geometry and scenery streaming.
- `engine/physics/` contains collisions, movement, terrain, spatial indexing, mechanisms and door transitions.
- `engine/rendering/` contains the drawing batch, WebGL2 renderer and Canvas fallback.
- `editor/` provides project-specific instances of draft history, undo, redo, preview and playtest frames. Use `editorServer` from `@hermretro/hermatic-engine/editor/server` with the project's document path and validator module for localhost saves.
- `tools/web.mjs` exports a web game. Consumers supply Vite as a peer dependency.

## Web export

Call the exporter from the game project root. Use an HTML entry with a module script, a stylesheet and imported artwork. Vite follows those references, removes unused code and gives assets content-based filenames. Put files referenced by HTML or CSS in the source tree. The exporter ignores public directories and development server configuration.

```js
import { exportWeb } from '@hermretro/hermatic-engine/export/web'

await exportWeb({ id: 'coast', entry: 'index.html' })
```

The exporter owns the project's `dist/` directory. A build replaces its contents. Serve the HTML and `assets/coast/` from a web root. URLs are root-relative so a missing-page game runs on nested paths. Keep `manifest.json` for installation checks. It records SHA-256 digests and optional game and engine revisions supplied by the project. The host needs only the finished files.

## Distribution

Base ordinary development and pull requests on `dev`. Only an explicitly approved engine version release creates or changes `main`. From World 4-04, run `npm run pin-engine -- <full-engine-commit-id>` and test the project before adopting a revision. The game exports separately from the engine. A website update requires its own review.

This engine originated in HermRetro/hermretro-site at `4e4f7e0e1d085e8b519521a18dc37116e7576e01`. World 4-04 moved to its own repository after `ae5aee2ef6cd22b294f6998369a6b223a22f2cad`.
