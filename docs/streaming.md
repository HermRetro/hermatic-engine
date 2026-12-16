# Streaming region assets

Use `@hermretro/hermatic-engine/streaming` to load heavy resources as the player travels. The optional module works with any owned payload, such as a decoded backdrop, audio bank or terrain chunk. A directory of region headers and outgoing IDs is sufficient. Passing a [compiled world](world.md) instead indexes its links once and keeps the existing simulation data in memory.

## Two-room browser example

Place `bay.png` and `loft.png` beside the served HTML page. Run this TypeScript module through your project's bundler. Click the canvas to travel. The solid backdrop stays visible while an image loads.

```ts
import { createStreamer, type RegionDirectory } from '@hermretro/hermatic-engine/streaming'

const bounds = { left: 0, top: 0, right: 320, bottom: 180 }
const directory: RegionDirectory = {
  regions: new Map([
    ['bay', { id: 'bay', name: 'Bay', kind: 'outdoor', bounds }],
    ['loft', { id: 'loft', name: 'Loft', kind: 'interior', bounds }],
  ]),
  neighbors: (id) => (id === 'bay' ? ['loft'] : ['bay']),
}
const art = createStreamer<ImageBitmap>(directory, {
  maxBytes: 4 * 1024 * 1024,
  preload: 1,
  concurrency: 1,
  async load(region, signal) {
    const response = await fetch(`./${encodeURIComponent(region.id)}.png`, { signal })
    if (!response.ok) throw new Error(`Image request failed (${response.status})`)
    const value = await createImageBitmap(await response.blob())
    return { value, bytes: value.width * value.height * 4 }
  },
  release: (bitmap) => bitmap.close(),
  onError: (error, region) => console.warn(region.id, error),
})

const canvas = document.createElement('canvas')
canvas.width = 320
canvas.height = 180
document.body.append(canvas)
const ctx = canvas.getContext('2d')!
ctx.imageSmoothingEnabled = false
let room = 'bay'
art.focus(room)
canvas.onclick = () => {
  room = room === 'bay' ? 'loft' : 'bay'
  art.focus(room)
}

let request = 0
function draw() {
  ctx.fillStyle = '#24374a'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  const image = art.get(room)
  if (image) ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
  request = requestAnimationFrame(draw)
}
draw()

export function unmount() {
  cancelAnimationFrame(request)
  canvas.remove()
  art.dispose()
}
```

In a game, pass the compiled map to `createStreamer`, call `focus(sim.player.region)` at spawn and whenever the region changes, including after loading a save. Use `get(region.id)` in a renderer background hook. Borrow the value only during the draw. Keep collision, progression and simulation ticks independent of load timing.

## Budgets and ownership

- `focus(id)` schedules the active region first. Once resident, its first `preload` distinct outgoing regions are eligible, in authored link order. Reverse travel requires a bidirectional link. Gates do not affect preloading. Set `preload` to zero to disable it. The default is two.
- The cache holds at most `1 + preload` values within `maxBytes`. Active wins, then earlier destinations. A switch to an uncached region releases idle entries before starting its load. A switch to a cached region retains recent idle entries that fit. The streamer remembers decoded sizes and skips speculative requests that would exceed the remaining budget. Focusing a region directly always allows its loader to run. Supply a positive safe integer size in decoded bytes. An oversized asset is released and reported. This budget excludes in-flight buffers, decoding scratch space and browser overhead.
- `concurrency` defaults to two. Travel preserves any in-flight load still wanted by the new region. Even cancelled requests occupy a slot until settled. Forward the signal to cancellable operations and clean up partially acquired resources if the loader throws. Each successful load transfers one independently owned value. The streamer calls `release` once when dropping it, including late results after travel or disposal.
- `get(id)` returns `undefined` on a miss. Use an optional synchronous `onLoad(region)` callback for newly loaded assets admitted to the cache, including preloads. Handle loading, release and callback errors in a synchronous `onError` callback. Exceptions in that handler are contained so the other loads and releases continue. The default logs them. Retry a failed active load with another `focus(id)`. A failed preload can retry when it becomes active.
- `stats()` reports the active ID, resident count, resident bytes, pending requests and queued regions. The cumulative `loads`, `errors` and `evictions` counters include speculative work. `dispose()` cancels outstanding work, clears the cache and safely tolerates repeat calls.

## Loading JavaScript modules on demand

Use `createModuleStream` for a web build that serves separate JavaScript chunks. Keep the loader table small and use literal dynamic imports so the bundler can find each chunk. A static import of the same code from the entry point can bring it into the initial download.

This example expects each room module to export a `draw` function. The caller can continue drawing the current room while waiting for travel and handle a rejected travel promise by offering a retry.

```ts
import { createModuleStream } from '@hermretro/hermatic-engine/streaming'

type Room = { draw(ctx: CanvasRenderingContext2D): void }
const rooms = createModuleStream<Room>({
  bay: () => import('./bay.js'),
  loft: () => import('./loft.js'),
})

let current = 'bay'
await rooms.require([current])
rooms.warm(['loft'])

let latest = 0
export async function travel(id: string) {
  const request = ++latest
  await rooms.require([id])
  if (request === latest) current = id
}

export function draw(ctx: CanvasRenderingContext2D) {
  rooms.get(current)?.draw(ctx)
}

export function unmount() {
  rooms.dispose()
}
```

- `warm(ids)` queues speculative work. `require(ids)` promotes queued work ahead of speculative imports and resolves once every requested ID is cached. Both share work for the same ID. Running imports keep their slots. With concurrency above one, speculative imports alone cannot fill the last slot. Each queue preserves request order.
- `require` rejects on an unknown ID or the first failed attempt. Other imports can still succeed. A failed attempt calls `onError(error, id)` once, including for background work. The default logs the error. An unknown ID in `warm` also goes to this handler. A later call can retry a failed loader, though the browser may cache module failures. Bound and delay automatic retries to avoid looping on a cached rejection.
- Pass `{ concurrency: 2, timeoutMs: 15_000, onError }` as the second argument to customize the defaults. The timer starts when a loader runs. A timeout frees its slot and the stream ignores any later result. JavaScript imports cannot be cancelled, so the browser may still fetch and evaluate timed-out code. A retry can join that same fetch. Loads count attempts, even when the network request is shared. Keep module initialization free of game state changes.
- `stats()` counts cached IDs (`resident`), active attempts (`pending`), waiting IDs (`queued`), total attempts (`loads`) and reported failures (`errors`). `get(id)` returns the cached value or `undefined`. `dispose()` rejects outstanding requests, ignores future warm calls and drops cached references. The browser can retain evaluated modules for the page lifetime. Use `createStreamer` for resources that need eviction or a byte budget.

Creating an idle stream touches no browser or timer APIs. Starting imports needs timers and a host that supports the loaders. Keep native and standalone offline builds self-contained by including their code at build time.
