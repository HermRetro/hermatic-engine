import { createHash } from 'node:crypto'
import { setImmediate } from 'node:timers/promises'
import { buildWorld, compileWorld } from '@hermretro/hermatic-engine/world'
import { createSimulation, HZ } from '@hermretro/hermatic-engine/simulation'
import { createStreamer } from '@hermretro/hermatic-engine/streaming'

const span = 128
const surfacesPerRegion = 256
const regions = 32
const assetBytes = 128 * 1024

// Keep local density fixed as the map grows. The route crosses three seams,
// then takes a bidirectional door to the next valley, including the last to first.
export function valleyRing() {
  const world = {
    version: 1,
    id: 'valley-ring',
    seed: 730,
    spawn: 'in-0',
    regions: [],
    surfaces: [],
    entities: [],
    links: [],
  }
  const elevation = (i) => 180 + 14 * (i % 3)
  for (let i = 0; i < regions; i++) {
    const region = 'valley-' + i
    world.regions.push({
      id: region,
      kind: 'outdoor',
      name: region,
      bounds: { left: 0, top: -120, right: span * surfacesPerRegion, bottom: 300 },
    })
    for (let j = 0; j < surfacesPerRegion; j++) {
      const surface = region + '-' + j
      const x = j * span
      world.surfaces.push({
        id: surface,
        region,
        points: [
          [x, elevation(j)],
          [x + span, elevation(j + 1)],
        ],
      })
      world.entities.push(
        { id: 'tree-' + surface, kind: 'tree', x: x + 52, surface },
        { id: 'hare-' + surface, kind: 'wildlife', data: { roam: 24 }, x: x + 92, surface },
      )
    }
    world.entities.push(
      { id: 'in-' + i, surface: region + '-0', kind: 'portal', x: 24 },
      { id: 'out-' + i, surface: region + '-3', kind: 'portal', x: 24 + 3 * span },
    )
    world.links.push({
      id: 'pass-' + i,
      from: 'out-' + i,
      to: 'in-' + ((i + 1) % regions),
      bidirectional: true,
    })
  }
  return world
}

function elapsed(start) {
  return performance.now() - start
}

// Use actual buffers and track ownership independently of the streamer's stats.
// The simulation and index stay resident. Only the separate payloads are paged.
export async function streamRing(map) {
  const live = new Set()
  const maxBytes = 3 * assetBytes
  let peakBytes = 0,
    peakBuffers = 0,
    releases = 0,
    warmEntries = 0
  const stream = createStreamer(map, {
    maxBytes,
    preload: 2,
    concurrency: 2,
    async load() {
      const value = new Uint8Array(assetBytes)
      value.fill(1)
      live.add(value)
      peakBuffers = Math.max(peakBuffers, live.size)
      return { value, bytes: value.byteLength }
    },
    release(value) {
      if (!live.delete(value)) throw Error('Released a buffer twice')
      releases++
    },
  })
  const start = performance.now()
  const trip = [...map.regions.keys(), map.entities.get(map.world.spawn).region]
  let stats
  try {
    for (const id of trip) {
      if (stream.get(id)) warmEntries++
      stream.focus(id)
      // All loads resolve as microtasks. One event-loop turn drains the queue.
      await setImmediate()
      stats = stream.stats()
      if (!live.has(stream.get(id)) || stats.pending || stats.queued || stats.errors)
        throw Error('Failed to prepare ' + id)
      if (stats.resident !== live.size || stats.bytes !== live.size * assetBytes)
        throw Error('Asset ownership disagrees with the reported cache size')
      peakBytes = Math.max(peakBytes, stats.bytes)
    }
  } finally {
    stream.dispose()
  }
  return {
    elapsedMs: elapsed(start),
    maxBytes,
    peakBytes,
    peakBuffers,
    warmEntries,
    loads: stats.loads,
    releases,
    outstanding: live.size,
    errors: stream.stats().errors,
  }
}

export function traverse(map, reload = false) {
  const boot = performance.now()
  let sim = createSimulation(map)
  const simulationInitMs = elapsed(boot)
  const digest = createHash('sha256')
  const samples = []
  const visited = new Set()
  const walk = { right: true },
    enter = { use: true }
  let transitions = 0,
    maxActors = 0,
    maxSurfaces = 0
  const view = { left: 0, top: 0, right: 480, bottom: 270 }
  while (transitions < map.regions.size) {
    if (sim.tick > HZ * map.regions.size * 5) throw Error('Could not complete the valley ring')
    const start = performance.now()
    const before = sim.player.region
    const prompt = sim.action()
    sim.step(prompt?.id.startsWith('out-') ? enter : walk)
    sim.step(walk)
    view.left = sim.player.x - 240
    view.right = view.left + 480
    const actors = sim.actors(view)
    const visible = map.surfacesIn(sim.player.region, view)
    samples.push(elapsed(start))
    maxActors = Math.max(maxActors, actors.length)
    maxSurfaces = Math.max(maxSurfaces, visible.length)
    if (before !== sim.player.region) {
      transitions++
      visited.add(sim.player.region)
      digest.update(JSON.stringify([sim.tick, sim.player, sim.environment, actors]))
    }
    if (reload && samples.length === 100) {
      const saved = JSON.parse(JSON.stringify(sim.save()))
      sim = createSimulation(map)
      sim.load(saved)
    }
  }
  samples.sort((a, b) => a - b)
  return {
    simulationInitMs,
    frames: samples.length,
    ticks: sim.tick,
    transitions,
    regionsVisited: visited.size,
    end: sim.player.region,
    maxActors,
    maxSurfaces,
    digest: digest.digest('hex'),
    medianMs: samples[Math.floor(samples.length * 0.5)],
    p95Ms: samples[Math.floor(samples.length * 0.95)],
    p99Ms: samples[Math.floor(samples.length * 0.99)],
    maxMs: samples.at(-1),
  }
}

if (import.meta.main) {
  const world = valleyRing()
  const start = performance.now()
  compileWorld(world)
  const compileMs = elapsed(start)
  const build = performance.now()
  const map = buildWorld(world)
  const buildMs = elapsed(build)
  const simulation = traverse(map)
  const resumed = traverse(map, true)
  const streaming = await streamRing(map)
  console.log(
    JSON.stringify(
      {
        node: process.version,
        workload: 'Two physics ticks, a prompt, visible actors and terrain per sample. No rendering.',
        world: { regions: map.regions.size, surfaces: map.surfaces.size, entities: map.entities.size },
        compileMs,
        buildMs,
        simulation,
        replayMatches: simulation.digest === resumed.digest,
        streaming,
      },
      null,
      2,
    ),
  )
}
