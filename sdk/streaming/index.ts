import type { CompiledWorld, Region } from '../world/types.ts'
export { createModuleStream, type ModuleStreamOptions } from './modules.ts'

/** A small directory is sufficient when the region payloads live in separate files. */
export interface RegionDirectory {
  regions: ReadonlyMap<string, Region>
  neighbors(id: string): Iterable<string>
}

export interface StreamOptions<T> {
  maxBytes: number
  /** Maximum outgoing destinations to warm, in authored order. Defaults to two. */
  preload?: number
  /** Maximum unsettled loads, including aborted ones. Defaults to two. */
  concurrency?: number
  load(region: Region, signal: AbortSignal): Promise<{ value: T; bytes: number }>
  release?(value: T, region: Region): void
  onLoad?(region: Region): void
  onError?(error: unknown, region: Region): void
}

function destinations(map: CompiledWorld, limit: number) {
  const links = new Map<string, Set<string>>()
  function add(from: string, to: string) {
    if (from === to) return
    if (!links.has(from)) links.set(from, new Set())
    const outgoing = links.get(from)!
    if (outgoing.size < limit) outgoing.add(to)
  }
  if (limit) {
    for (const link of map.world.links) {
      const from = map.entities.get(link.from)!.region
      const to = map.entities.get(link.to)!.region
      add(from, to)
      if (link.bidirectional) add(to, from)
    }
  }
  return (id: string) => links.get(id) ?? []
}

/** Stream owned resources independently of simulation and drawing. */
export function createStreamer<T>(map: CompiledWorld | RegionDirectory, options: StreamOptions<T>) {
  const {
    maxBytes,
    preload = 2,
    concurrency = 2,
    load,
    release,
    onLoad,
    onError = console.error,
  } = options
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1)
    throw new RangeError('maxBytes must be a positive safe integer')
  if (!Number.isSafeInteger(preload) || preload < 0)
    throw new RangeError('preload must be a nonnegative safe integer')
  if (!Number.isSafeInteger(concurrency) || concurrency < 1)
    throw new RangeError('concurrency must be a positive safe integer')

  const neighbors = 'neighbors' in map ? map.neighbors.bind(map) : destinations(map, preload)
  const cache = new Map<string, { value: T; bytes: number }>()
  const sizes = new Map<string, number>()
  const running = new Map<AbortController, string>()
  let active: string | null = null
  let wanted = new Set<string>()
  let queue: string[] = []
  let closed = false
  let bytes = 0
  let loads = 0
  let errors = 0
  let evictions = 0

  function report(error: unknown, region: Region) {
    errors++
    // Errors in diagnostics must not interrupt cancellation, eviction or queue draining.
    try {
      onError(error, region)
    } catch {
      // The failure is still visible through stats().
    }
  }

  function free(id: string, value: T) {
    const region = map.regions.get(id)!
    try {
      release?.(value, region)
    } catch (error) {
      report(error, region)
    }
  }

  // Rank by authored priority, independent of completion order. Fill spare
  // slots with the most recently used idle entries for quick return trips.
  function trim() {
    const keep = new Set<string>()
    bytes = 0
    // Release stale assets before starting a cold transition. A warm return
    // trip can still keep idle assets if there is room after the wanted set.
    const idle = active && cache.has(active) ? Array.from(cache.keys()).reverse() : []
    for (const id of [...wanted, ...idle]) {
      if (keep.size > preload) break
      const asset = cache.get(id)
      if (!asset || keep.has(id) || asset.bytes > maxBytes - bytes) continue
      keep.add(id)
      bytes += asset.bytes
    }
    const removed = []
    for (const [id, asset] of cache) {
      if (keep.has(id)) continue
      cache.delete(id)
      evictions++
      removed.push({ id, value: asset.value })
    }
    for (const { id, value } of removed) free(id, value)
  }

  function failed(error: unknown, region: Region) {
    if (active === region.id) queue = []
    report(error, region)
  }

  async function start(id: string) {
    const controller = new AbortController()
    const region = map.regions.get(id)!
    running.set(controller, id)
    loads++
    try {
      const asset = await load(region, controller.signal)
      if (!asset || typeof asset !== 'object' || !Object.hasOwn(asset, 'value'))
        throw new TypeError('Expected a loaded asset with value and bytes')
      const { value, bytes } = asset
      if (controller.signal.aborted) return free(id, value)
      if (Number.isSafeInteger(bytes) && bytes > 0) sizes.set(id, bytes)
      if (!Number.isSafeInteger(bytes) || bytes < 1 || bytes > maxBytes) {
        free(id, value)
        throw new RangeError('Asset bytes must be a positive safe integer within maxBytes')
      }
      cache.set(id, { value, bytes })
      trim()
      if (cache.has(id)) {
        try {
          onLoad?.(region)
        } catch (error) {
          report(error, region)
        }
      }
    } catch (error) {
      // A failure callback can immediately retry the active load.
      running.delete(controller)
      if (!controller.signal.aborted) failed(error, region)
    } finally {
      running.delete(controller)
    }
  }

  function fits(id: string) {
    let remaining = maxBytes
    for (const key of wanted) {
      const estimate = sizes.get(key)
      if (key === id) return (estimate ?? 1) <= remaining
      if (estimate && estimate <= remaining) remaining -= estimate
    }
    return false
  }

  function pump() {
    while (active !== null && running.size < concurrency && queue.length) {
      const current = cache.get(active)
      if (queue.at(-1) !== active && !current) return
      const id = queue.pop()!
      // A previously evicted preload is unlikely to have changed size. Give
      // earlier destinations priority, but always allow a real focus to retry.
      if (id !== active && !fits(id)) continue
      void start(id).finally(pump)
    }
  }

  return {
    /** Focus on entry or teleport. Call again to retry a failed active load. */
    focus(id: string) {
      if (closed) throw new Error('Streamer is disposed')
      if (!map.regions.has(id)) throw new Error('Unknown region ' + id)
      if (active === id && cache.has(id)) return
      const next = new Set([id])
      if (preload) {
        for (const target of neighbors(id)) {
          if (!map.regions.has(target)) throw new Error('Unknown region ' + target)
          next.add(target)
          if (next.size > preload) break
        }
      }

      active = id
      wanted = next
      const resident = cache.get(id)
      if (resident) {
        cache.delete(id)
        cache.set(id, resident)
      }
      const needed = new Set([...next].filter((key) => !cache.has(key)))
      const stale = []
      for (const [controller, key] of running) {
        if (controller.signal.aborted) continue
        if (next.has(key)) needed.delete(key)
        else stale.push(controller)
      }
      queue = [...needed].reverse()
      trim()
      for (const controller of stale) controller.abort()
      pump()
    },
    /** Borrow for the current draw only. The streamer owns disposal. */
    get(id: string) {
      return cache.get(id)?.value
    },
    stats() {
      return {
        active,
        bytes,
        resident: cache.size,
        pending: running.size,
        queued: queue.length,
        loads,
        errors,
        evictions,
      }
    },
    dispose() {
      if (closed) return
      closed = true
      active = null
      queue = []
      for (const controller of running.keys()) controller.abort()
      const remaining = [...cache]
      cache.clear()
      sizes.clear()
      wanted.clear()
      bytes = 0
      for (const [id, asset] of remaining) free(id, asset.value)
    },
  }
}
