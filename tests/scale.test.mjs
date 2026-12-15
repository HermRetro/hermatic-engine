import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildWorld, compileWorld, validateWorld } from '@hermretro/hermatic-engine/world'
import { streamRing, traverse, valleyRing } from '../tools/scale.mjs'

test('A connected 8,192-surface world keeps queries local and reproduces travel after a save', async () => {
  const world = valleyRing()
  assert.deepEqual(validateWorld(world), [])
  const map = compileWorld(world)
  assert.equal(map.regions.size, 32)
  assert.equal(map.surfaces.size, 8192)
  assert.equal(map.entities.size, 16448)

  // Probe every segment, including the distant parts outside the door route.
  const bounds = { left: 0, right: 0, top: 0, bottom: 270 }
  for (const { id, points, region } of map.surfaces.values()) {
    bounds.left = bounds.right = points[0][0] + 52
    const hit = map.query(region, bounds)
    assert.equal(hit.surfaces.length, 1)
    assert.equal(hit.surfaces[0].id, id)
    assert.equal(hit.entities.length, 1)
    assert.equal(hit.entities[0].id, 'tree-' + id)
  }

  const baseline = traverse(map)
  const resumed = traverse(buildWorld(world), true)
  assert.equal(baseline.transitions, map.regions.size)
  assert.equal(baseline.regionsVisited, map.regions.size)
  assert.equal(baseline.end, 'valley-0')
  assert.ok(baseline.maxActors >= 8 && baseline.maxActors <= 12)
  assert.equal(baseline.maxSurfaces, 5)
  assert.equal(resumed.ticks, baseline.ticks)
  assert.equal(resumed.digest, baseline.digest)

  const cache = await streamRing(map)
  assert.equal(cache.maxBytes, 384 * 1024)
  assert.equal(cache.peakBytes, cache.maxBytes)
  // The previously accepted cache may still be live while a new buffer arrives.
  assert.ok(cache.peakBuffers <= 4)
  assert.equal(cache.warmEntries, map.regions.size)
  assert.equal(cache.releases, cache.loads)
  assert.equal(cache.outstanding, 0)
  assert.equal(cache.errors, 0)
})
