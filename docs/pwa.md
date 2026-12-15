# Installable games with offline play

Run `npx hermatic export pwa` in a game project. This replaces `dist/` with a static, installable web app. An MCP client can pass `"target": "pwa"` to `game_export` with the current project revision. For a custom export script, use the same target with the web exporter.

```js
import { exportWeb } from '@hermretro/hermatic-engine/export/web'

const manifest = await exportWeb({ id: 'coast', target: 'pwa' })
```

The HTML title supplies the app name. The exporter generates a web app manifest, launch icons, a registration script and a service worker. The separate `manifest.json` records SHA-256 hashes for all exported files, including the modified HTML.

## Name, colors and icons

Set a title and theme in the HTML head. Use literal Unicode, numeric character references or common HTML escapes like `&amp;` in the title. The first theme color, when written in six-digit hexadecimal, supplies the manifest theme and background. To override the default pixel-art beacon, import local, square PNG icons at their exact sizes.

```html
<title>Moon &amp; Tide</title>
<meta name="theme-color" content="#224466" />
<link rel="icon" type="image/png" sizes="180x180" href="./art/home.png" />
<link rel="icon" type="image/png" sizes="192x192" href="./art/small.png" />
<link rel="icon" type="image/png" sizes="512x512" href="./art/large.png" />
```

The exporter uses only icons bundled by Vite. Each missing size uses the default artwork. An explicit Apple touch icon takes precedence over the generated 180-pixel icon. Use a separate directory for each game's icons.

## Hosting

Serve the full export over HTTPS at its own directory, such as `/games/coast/`. Use the trailing slash or the entry filename. Each game needs a distinct directory. Use a dedicated origin if you serve a game at the site root. Serve JavaScript files as JavaScript, and `game.webmanifest` as `application/manifest+json`. Allow revalidation of `sw.js`, `register.js` and the entry page. The host may redirect the entry filename to the game directory. The final URL must stay in the same scope and serve a complete 200 response. Keep the exported bytes intact so integrity checks succeed. Localhost and loopback HTTP work for testing.

Open the game online first. The worker registers after page load and revalidates the files using the browser cache. Once the service worker finishes caching, reopen the game offline to test it. Where supported, players can use the browser's Install or Add to Home Screen command. Browser support, storage quotas and eviction policies vary. This target does not generate native app-store packages.

## Offline coverage and updates

The worker caches every file listed by the build except the worker itself and deployment metadata. It serves the entry URL, the game directory and exact asset URLs. External requests, byte ranges, dynamically downloaded content and game saves need their own handling. Use local imports for offline art and sound. Test on target devices when the game uses large assets.

An update installs into a separate cache. If the build is incomplete or a file fails its integrity check, the previous worker stays active. Once the new worker has installed, close all open windows of the old game and reopen it to use the update. Cleanup only removes older versions in that game's scope.

An installed update sends a `hermatic:update-ready` event on `window`. A game can listen from its main script and show a message at the next checkpoint. An open game also checks for updates on returning to the foreground after an hour. The worker never forces a reload.

Run `npm run test:browser` in the engine checkout to verify an exported starter under a subdirectory in headless Chromium. The test checks icon decoding, file hashes, offline navigation and gameplay, version changes, update events, clean URL redirects, failed installs and preservation of another game's cache.
