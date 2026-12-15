import assert from 'node:assert/strict'
import { setImmediate } from 'node:timers/promises'
import { test } from 'node:test'
import { compileWorld } from '../lib/world/index.js'
import { createStreamer } from '../lib/streaming/index.js'

const ids = ['bay', 'loft', 'hill', 'pier']
const regions = ids.map((id) => ({
  id,
  name: id,
  kind: 'outdoor',
  bounds: { left: 0, top: 0, right: 100, bottom: 100 },
}))
const map = compileWorld({
  version: 1,
  id: 'ports',
  seed: 42,
  spawn: 'bay-door',
  regions,
  surfaces: ids.map((region) => ({
    id: region,
    region,
    points: [
      [0, 80],
      [100, 80],
    ],
  })),
  entities: ids.map((surface) => ({ id: surface + '-door', surface, x: 10, kind: 'door' })),
  links: [
    { id: 'loop', from: 'bay-door', to: 'bay-door' },
    { id: 'return', from: 'loft-door', to: 'bay-door', bidirectional: true },
    { id: 'duplicate', from: 'bay-door', to: 'loft-door' },
    { id: 'walk', from: 'bay-door', to: 'hill-door' },
    { id: 'ferry', from: 'bay-door', to: 'pier-door' },
  ],
})

function fixture(options = {}, directory = map) {
  const requests = []
  const released = []
  const errors = []
  const stream = createStreamer(directory, {
    maxBytes: 30,
    load({ id }, signal) {
      return new Promise((resolve, reject) => {
        requests.push({
          id,
          signal,
          finish: (value = id, bytes = 10) => resolve({ value, bytes }),
          reject,
        })
      })
    },
    release(value) {
      released.push(value)
    },
    onError(error, region) {
      errors.push([region.id, error.message])
    },
    ...options,
  })
  return { stream, requests, released, errors }
}

test('active comes first, then distinct outgoing destinations in authored order', async () => {
  const { stream, requests } = fixture()
  stream.focus('bay')
  stream.focus('bay')
  assert.deepEqual(
    requests.map((r) => r.id),
    ['bay'],
  )
  assert.equal(stream.get('bay'), undefined)
  requests[0].finish()
  await setImmediate()
  assert.equal(stream.get('bay'), 'bay')
  assert.deepEqual(
    requests.map((r) => r.id),
    ['bay', 'loft', 'hill'],
  )
  stream.focus('hill')
  assert.ok(requests[1].signal.aborted)
  assert.ok(!requests[2].signal.aborted)
  requests[1].reject(new Error('aborted'))
  requests[2].finish()
  await setImmediate()
  assert.equal(stream.get('hill'), 'hill')
  assert.equal(stream.stats().loads, 3)
  assert.equal(stream.stats().errors, 0)
  assert.equal(stream.stats().queued, 0)
})

test('out-of-order preloads yield to earlier destinations and never displace active', async () => {
  const { stream, requests, released } = fixture({ maxBytes: 20 })
  stream.focus('bay')
  requests[0].finish()
  await setImmediate()
  requests[2].finish()
  await setImmediate()
  assert.equal(stream.get('hill'), 'hill')
  requests[1].finish()
  await setImmediate()
  assert.equal(stream.get('hill'), undefined)
  assert.equal(stream.get('loft'), 'loft')
  assert.equal(stream.get('bay'), 'bay')
  assert.deepEqual(released, ['hill'])
  stream.focus('bay')
  assert.deepEqual(stream.stats(), {
    active: 'bay',
    resident: 2,
    bytes: 20,
    loads: 3,
    pending: 0,
    queued: 0,
    evictions: 1,
    errors: 0,
  })
})

test('rapid travel bounds unsettled work and ignores even a stale completion for the same ID', async () => {
  const { stream, requests, released } = fixture({ preload: 0 })
  stream.focus('bay')
  stream.focus('pier')
  stream.focus('bay')
  assert.equal(stream.stats().pending, 2)
  assert.equal(stream.stats().queued, 1)
  assert.ok(requests.every((r) => r.signal.aborted))
  requests[1].reject(new Error('aborted'))
  await setImmediate()
  assert.equal(requests[2].id, 'bay')
  requests[2].finish('new')
  await setImmediate()
  requests[0].finish('old')
  await setImmediate()
  assert.equal(stream.get('bay'), 'new')
  assert.deepEqual(released, ['old'])
  stream.dispose()
  assert.deepEqual(released, ['old', 'new'])
})

test('a sparse directory can supply only the next few exits and cache warm return trips', async () => {
  const directory = {
    regions: map.regions,
    *neighbors(id) {
      if (id === 'bay') {
        yield 'loft'
        throw new Error('read beyond preload limit')
      }
    },
  }
  const { stream, requests, released } = fixture({ preload: 1 }, directory)
  stream.focus('bay')
  requests[0].finish()
  await setImmediate()
  requests[1].finish()
  await setImmediate()
  stream.focus('loft')
  stream.focus('bay')
  assert.equal(stream.stats().loads, 2)
  assert.equal(stream.stats().resident, 2)
  stream.focus('pier')
  assert.deepEqual(released, ['loft', 'bay'])
  assert.equal(stream.stats().bytes, 0)
  requests[2].finish()
  await setImmediate()
  assert.equal(stream.get('pier'), 'pier')
  assert.equal(stream.stats().resident, 1)
  assert.equal(stream.stats().loads, 3)
})

test('active failure drops speculative work, retry succeeds, failed preload frees its slot', async () => {
  const { stream, requests, errors } = fixture({ concurrency: 1 })
  stream.focus('bay')
  requests[0].reject(new Error('offline'))
  await setImmediate()
  assert.equal(stream.stats().queued, 0)
  stream.focus('bay')
  requests[1].finish()
  await setImmediate()
  assert.equal(requests.length, 3)
  requests[2].reject(new Error('decode'))
  await setImmediate()
  requests[3].finish()
  await setImmediate()
  assert.deepEqual(errors, [
    ['bay', 'offline'],
    ['loft', 'decode'],
  ])
  assert.equal(stream.get('hill'), 'hill')
  assert.equal(stream.stats().errors, 2)
})

test('invalid sizes release ownership without evicting wanted content', async () => {
  const { stream, requests, released, errors } = fixture(
    { preload: 1 },
    {
      regions: map.regions,
      neighbors: (id) => (id === 'loft' ? ['hill'] : []),
    },
  )
  stream.focus('hill')
  requests[0].finish()
  await setImmediate()
  const sizes = [31, -1, 1.2, 0, NaN, Infinity]
  for (const size of sizes) {
    stream.focus('loft')
    requests.at(-1).finish(size, size)
    await setImmediate()
    assert.equal(stream.stats().bytes, 10)
  }
  assert.deepEqual(released, sizes)
  assert.equal(errors.length, sizes.length)
  assert.equal(stream.get('hill'), 'hill')
})

test('dispose releases owned and late results once and cancels queued and running work', async () => {
  const { stream, requests, released } = fixture({ concurrency: 1 })
  stream.focus('bay')
  requests[0].finish()
  await setImmediate()
  stream.dispose()
  stream.dispose()
  assert.deepEqual(released, ['bay'])
  assert.equal(stream.get('bay'), undefined)
  assert.ok(requests[1].signal.aborted)
  requests[1].finish()
  await setImmediate()
  assert.deepEqual(released, ['bay', 'loft'])
  assert.equal(requests.length, 2)
  assert.equal(stream.stats().pending, 0)
  assert.equal(stream.stats().bytes, 0)
  assert.throws(() => stream.focus('bay'), /disposed/)
})

test('invalid options and unknown destinations fail before disturbing active work', () => {
  for (const options of [{ maxBytes: 0 }, { maxBytes: Infinity }, { preload: -1 }, { concurrency: 0.5 }])
    assert.throws(() => fixture(options), RangeError)
  const { stream, requests } = fixture(
    {},
    {
      regions: map.regions,
      neighbors: (id) => (id === 'pier' ? ['missing'] : []),
    },
  )
  stream.focus('bay')
  assert.throws(() => stream.focus('missing'), /Unknown region/)
  assert.throws(() => stream.focus('pier'), /Unknown region/)
  assert.equal(stream.stats().active, 'bay')
  assert.ok(!requests[0].signal.aborted)
  stream.dispose()
  requests[0].reject(new Error('aborted'))
})

test('a full-size active asset leaves no room to speculate', async () => {
  const { stream, requests } = fixture({ maxBytes: 10 })
  stream.focus('bay')
  requests[0].finish()
  await setImmediate()
  assert.equal(stream.stats().queued, 0)
  assert.equal(stream.stats().loads, 1)
  assert.equal(stream.get('bay'), 'bay')
})

test('synchronous loader and release exceptions do not block remaining work', async () => {
  const freed = []
  const { stream, errors } = fixture({
    concurrency: 1,
    load({ id }) {
      if (id === 'loft') throw new Error('unavailable')
      return Promise.resolve({ value: id, bytes: 1 })
    },
    release(value) {
      freed.push(value)
      if (value === 'bay') throw new Error('cleanup')
    },
  })
  stream.focus('bay')
  await setImmediate()
  assert.equal(stream.get('hill'), 'hill')
  stream.dispose()
  assert.deepEqual(freed, ['bay', 'hill'])
  assert.deepEqual(errors, [
    ['loft', 'unavailable'],
    ['bay', 'cleanup'],
  ])
})

test('a cold transition keeps a useful pending preload and releases only obsolete work', async () => {
  const { stream, requests, released } = fixture(
    {},
    {
      regions: map.regions,
      neighbors: (id) => (id === 'bay' ? ['loft', 'hill'] : ['loft']),
    },
  )
  stream.focus('bay')
  requests[0].finish()
  await setImmediate()
  stream.focus('pier')
  assert.equal(requests[1].signal.aborted, false)
  assert.equal(requests[2].signal.aborted, true)
  assert.deepEqual(released, ['bay'])
  requests[2].reject(new Error('cancelled'))
  await setImmediate()
  assert.equal(requests[3].id, 'pier')
  requests[1].finish()
  requests[3].finish()
  await setImmediate()
  assert.deepEqual(
    requests.map((item) => item.id),
    ['bay', 'loft', 'hill', 'pier'],
  )
  assert.equal(stream.get('loft'), 'loft')
  assert.equal(stream.get('pier'), 'pier')
  stream.dispose()
})

test('known sizes prevent repeated over-budget preloads without blocking direct travel', async () => {
  const { stream, requests, released } = fixture(
    { maxBytes: 15, preload: 1 },
    {
      regions: map.regions,
      neighbors: (id) => (id === 'bay' || id === 'pier' ? ['loft'] : []),
    },
  )
  stream.focus('bay')
  requests[0].finish()
  await setImmediate()
  requests[1].finish()
  await setImmediate()
  assert.deepEqual(released, ['loft'])
  stream.focus('pier')
  requests[2].finish()
  await setImmediate()
  assert.deepEqual(
    requests.map((item) => item.id),
    ['bay', 'loft', 'pier'],
  )
  stream.focus('loft')
  requests[3].finish()
  await setImmediate()
  assert.equal(stream.get('loft'), 'loft')
  stream.dispose()
})

test('malformed loader results and throwing notification hooks cannot stall or leak the queue', async () => {
  const arrived = []
  const dropped = []
  const { stream } = fixture({
    concurrency: 1,
    async load({ id }) {
      if (id === 'loft') return null
      return { value: id, bytes: 1 }
    },
    onLoad({ id }) {
      arrived.push(id)
      if (id === 'bay') throw Error('display')
    },
    onError() {
      throw Error('log failed')
    },
    release(value) {
      dropped.push(value)
      if (value === 'bay') throw Error('failed to free')
    },
  })
  stream.focus('bay')
  await setImmediate()
  assert.deepEqual(arrived, ['bay', 'hill'])
  assert.equal(stream.stats().pending, 0)
  assert.equal(stream.stats().queued, 0)
  assert.equal(stream.stats().errors, 2)
  stream.dispose()
  assert.deepEqual(dropped, ['bay', 'hill'])
  assert.equal(stream.stats().errors, 3)
})
