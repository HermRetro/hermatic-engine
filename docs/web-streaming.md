# Streaming web exports

Put the first playable scene in the entry module and use dynamic imports for later scenes. Keep the imports inside functions so that loading a directory of scenes does not request their code.

```js
// regions.js
export const regions = {
  harbor: () => import('./harbor.js'),
  cave: () => import('./cave.js'),
}
```

Call `await regions.cave()` when the player approaches the cave. Import the cave's CSS and artwork from `cave.js` to keep those assets with the scene. A static import from the entry point makes the same resource part of startup. For managing the lifetime of decoded assets, see [region streaming](streaming.md).

In a project's export script, enable streaming explicitly.

```js
import { exportWeb } from '@hermretro/hermatic-engine/export/web'

const { stats } = await exportWeb({
  id: 'coast',
  entry: '404.html',
  streaming: true,
})
console.log(stats.startupBytes, stats.deferredBytes)
console.table(stats.deferred)
```

The default web target writes hashed chunks under `dist/assets/coast/` and preloads shared startup dependencies. Deferred modules request their dependencies on demand. Code that several scenes share lies in files of its own, small pieces together, so a scene may fetch a little more than it uses. If two of these files need each other, the exporter keeps the order in which the source runs, which makes them slightly larger. Serve the entire asset directory at `/assets/coast/`. The HTML can be returned for a missing page at any depth with HTTP status 404. Serve the assets themselves with a success status and their correct content types. The webview target uses relative URLs for a packaged app.

## Reading the report

The returned object has the usual manifest fields plus `stats`. The format 1 manifest in `dist/manifest.json` still lists the SHA-256 digest of every game file, including deferred files. The report is never written to the manifest. Omitting `streaming` preserves the existing export options and return shape.

- `stats.startup` maps sorted file paths to bytes for the HTML, its resources, entry chunks, recursive static imports, and their CSS and media.
- `stats.deferred` maps the remaining file paths to bytes. A shared file counts once, in startup if reachable statically.
- `stats.startupBytes` and `stats.deferredBytes` sum the two groups. Both use uncompressed file sizes and exclude `manifest.json`.

These are build-time estimates. Calling a dynamic import during initialization can still request a deferred chunk immediately. Browser caching, network compression, conditional CSS and game-controlled fetches also affect actual transfers. Check the browser network log while entering a scene.

A game without split points reports zero deferred bytes. The portable target inlines dynamic imports, scripts and assets in a single HTML file that works offline. The [PWA](pwa.md) worker precaches the whole game, so its report counts the full installation as startup. Both targets accept `streaming: true` for reporting. Existing `alias` resolution and optional embedded [WASM traversal](traverse.md) work with streaming.
