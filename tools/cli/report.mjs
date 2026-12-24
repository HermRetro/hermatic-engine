import { ProjectError } from '../problem.mjs'
import { potentialRewards } from '../../lib/world/traits.js'
import { gzipSync } from 'node:zlib'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createSimulation, HZ } from '../../lib/simulation/index.js'
import { habitatsIn, residentsOf, wildlife } from './wildlife.mjs'

export function inspect(map, id, options = {}) {
  const { world, regions, surfaces, entities, volumes } = map
  if (!id)
    return {
      id: world.id,
      spawn: world.spawn,
      regions: [...regions.values()],
      counts: {
        surfaces: surfaces.size,
        entities: entities.size,
        links: world.links.length,
        volumes: volumes.size,
      },
      ...living(wildlife(map, options)),
    }
  if (entities.has(id)) {
    const entity = entities.get(id)
    const flags = new Set(potentialRewards(entity))
    return {
      entity,
      destinations: map.connections(id),
      links: world.links.filter((link) => link.from === id || link.to === id),
      dependents: world.entities
        .filter((e) => e.requires?.some((flag) => flags.has(flag)))
        .map((e) => e.id),
      ...living(residentsOf(map, options, new Set([id]))),
    }
  }
  if (surfaces.has(id))
    return { surface: surfaces.get(id), entities: world.entities.filter((e) => e.surface === id) }
  if (volumes.has(id)) return { volume: volumes.get(id) }
  const region = regions.get(id)
  const animal = wildlife(map, options).find((animal) => animal.id === id)
  if (animal && !region) return { animal }
  if (!region) throw new ProjectError('Unknown region, surface, volume, entity or animal ' + id)
  const area = map.query(id, region.bounds)
  return {
    region,
    ...area,
    links: world.links.filter((link) =>
      [link.from, link.to].some((key) => entities.get(key).region === id),
    ),
    ...living(residentsOf(map, options, habitatsIn(map, options, id))),
  }
}

// A world without animals reads as it always has.
const living = (animals) => (animals.length ? { wildlife: animals } : {})

export function nearby(map, region, { x, y, radius = '240' }, options = {}) {
  const size = Number(radius)
  if (!map.regions.has(region) || ![Number(x), Number(y), size].every(Number.isFinite) || size < 0)
    throw new ProjectError('Provide a known region, finite x and y and a nonnegative radius')
  const bounds = { left: +x - size, top: +y - size, right: +x + size, bottom: +y + size }
  return {
    region,
    bounds,
    ...map.query(region, bounds),
    ...living(residentsOf(map, options, habitatsIn(map, options, region, bounds))),
  }
}

export function measure(map, options, seconds = 30) {
  if (!Number.isInteger(seconds) || seconds < 1 || seconds > 600)
    throw new ProjectError('Expected 1–600 seconds')
  const sim = createSimulation(map, options)
  const samples = []
  const right = { right: true },
    left = { left: true }
  const start = performance.now()
  for (let i = 0; i < seconds * HZ; i += 2) {
    const input = i % (HZ * 10) < HZ * 5 ? right : left
    const begin = performance.now()
    sim.step(input)
    sim.step(input)
    samples.push(performance.now() - begin)
  }
  const elapsed = performance.now() - start
  samples.sort((a, b) => a - b)
  return {
    workload: 'CPU simulation only, alternating direction every five seconds',
    ticks: sim.tick,
    seconds,
    elapsedMs: elapsed,
    p99MsPerTwoSteps: samples[Math.floor(samples.length * 0.99)],
    maxMsPerTwoSteps: samples.at(-1),
  }
}

export function payload(files, root = '.', target = 'web') {
  let rawBytes = 0,
    compressedBytes = 0
  for (const name of Object.keys(files)) {
    const data = readFileSync(join(root, 'dist', name))
    rawBytes += data.length
    compressedBytes += Math.min(data.length, gzipSync(data).length)
  }
  if (target === 'portable' && rawBytes > 8 * 1024 * 1024)
    return {
      rawBytes,
      compressedBytes,
      warning: 'Large portable HTML file. Consider web or PWA delivery to cache media separately.',
    }
  return { rawBytes, compressedBytes }
}
