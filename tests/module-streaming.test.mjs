import assert from 'node:assert/strict'
import { test } from 'node:test'
import { setImmediate } from 'node:timers/promises'
import { createModuleStream } from '../lib/streaming/index.js'

function fixture(options = {}) {
  const requests = []
  const errors = []
  const loaders = {}
  for (const id of ['bay', 'loft', 'pier', 'hill', 'inn']) {
    loaders[id] = () => new Promise((resolve, reject) => requests.push({ id, resolve, reject }))
  }
  const stream = createModuleStream(loaders, {
    onError: (error, id) => errors.push([id, error.message]),
    ...options,
  })
  return { stream, requests, errors }
}

test('a dormant module stream needs no browser or timer APIs', async (t) => {
  const timer = t.mock.method(globalThis, 'setTimeout')
  const { stream, requests } = fixture()
  stream.warm([])
  await stream.require([])
  assert.equal(stream.get('bay'), undefined)
  assert.deepEqual(stream.stats(), { resident: 0, pending: 0, queued: 0, loads: 0, errors: 0 })
  stream.dispose()
  assert.equal(timer.mock.callCount(), 0)
  assert.deepEqual(requests, [])
})

test('required IDs jump the warm queue and share in-flight and resident imports', async () => {
  const { stream, requests } = fixture()
  stream.warm(['bay', 'bay', 'loft', 'pier', 'hill'])
  stream.warm(['loft', 'pier'])
  assert.deepEqual(
    requests.map((r) => r.id),
    ['bay'],
  )
  const first = stream.require(['bay', 'hill', 'hill'])
  const second = stream.require(['hill', 'inn'])
  stream.warm(['inn', 'hill'])
  assert.deepEqual(stream.stats(), { resident: 0, pending: 2, queued: 3, loads: 2, errors: 0 })
  assert.deepEqual(
    requests.map((r) => r.id),
    ['bay', 'hill'],
  )
  requests[1].resolve('hill')
  await setImmediate()
  assert.equal(requests[2].id, 'inn')
  requests[2].resolve('inn')
  await setImmediate()
  assert.equal(requests[3].id, 'loft')
  requests[3].resolve('loft')
  await second
  await setImmediate()
  assert.equal(requests[4].id, 'pier')
  assert.equal(stream.get('bay'), undefined)
  requests[0].resolve('bay')
  await first
  assert.equal(stream.get('bay'), 'bay')
  requests[4].resolve(undefined)
  await stream.require(['pier'])
  await stream.require(['pier', 'bay', 'hill'])
  stream.warm(['loft', 'inn'])
  assert.deepEqual(stream.stats(), { resident: 5, pending: 0, queued: 0, loads: 5, errors: 0 })
  stream.dispose()
})

test('failed warm imports and broken diagnostics cannot stall later imports', async () => {
  const calls = []
  let attempts = 0
  const stream = createModuleStream(
    {
      bay() {
        if (++attempts === 1) throw new Error('sync')
        return Promise.resolve('bay')
      },
      pier: () => Promise.reject(new Error('async')),
      loft: async () => 'loft',
    },
    {
      concurrency: 1,
      onError(error, id) {
        calls.push([id, error.message])
        if (id === 'bay') throw new Error('bad callback')
        return Promise.reject(new Error('bad callback'))
      },
    },
  )
  stream.warm(['bay', 'pier', 'loft'])
  await setImmediate()
  assert.deepEqual(calls, [
    ['bay', 'sync'],
    ['pier', 'async'],
  ])
  assert.equal(stream.get('loft'), 'loft')
  await stream.require(['bay'])
  assert.equal(stream.get('bay'), 'bay')
  assert.equal(stream.stats().errors, 2)
  stream.dispose()
})

test('a shared failure rejects all waiters and permits immediate retry from onError', async () => {
  let retries = 1
  const { stream, requests } = fixture({
    onError: (_, id) => {
      if (retries-- > 0) stream.warm([id])
    },
  })
  stream.warm(['bay'])
  const first = stream.require(['bay', 'pier'])
  const second = stream.require(['bay'])
  const error = new Error('offline')
  requests[0].reject(error)
  await Promise.all([assert.rejects(first, error), assert.rejects(second, error)])
  assert.equal(requests[2].id, 'bay')
  requests[2].resolve('restored')
  requests[1].resolve('pier')
  await stream.require(['bay', 'pier'])
  assert.equal(stream.get('bay'), 'restored')
  assert.equal(stream.stats().errors, 1)
  stream.dispose()
})

test('timeouts free slots, start each deadline on dispatch and ignore stale settlements', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const { stream, requests, errors } = fixture({ concurrency: 1, timeoutMs: 10 })
  stream.warm(['bay', 'pier'])
  const travel = stream.require(['bay'])
  t.mock.timers.tick(10)
  await assert.rejects(travel, /Timed out.*bay/)
  assert.equal(requests[1].id, 'pier')
  const retry = stream.require(['bay'])
  t.mock.timers.tick(9)
  assert.equal(requests.length, 2)
  t.mock.timers.tick(1)
  assert.equal(requests[2].id, 'bay')
  requests[0].resolve('stale')
  requests[1].reject(new Error('late'))
  await setImmediate()
  assert.equal(stream.get('bay'), undefined)
  assert.equal(stream.stats().pending, 1)
  requests[2].resolve('fresh')
  await retry
  t.mock.timers.tick(10)
  assert.equal(stream.get('bay'), 'fresh')
  assert.deepEqual(
    errors.map(([id]) => id),
    ['bay', 'pier'],
  )
  assert.deepEqual(stream.stats(), { resident: 1, pending: 0, queued: 0, loads: 3, errors: 2 })
  stream.dispose()
})

test('dispose settles queued and running waiters, drops cached values and ignores late results', async () => {
  const { stream, requests, errors } = fixture()
  stream.warm(['loft', 'pier', 'bay', 'hill'])
  requests[0].resolve('loft')
  await setImmediate()
  const running = stream.require(['bay'])
  const queued = stream.require(['inn'])
  stream.dispose()
  stream.dispose()
  stream.warm(['loft'])
  await Promise.all([assert.rejects(running, /disposed/), assert.rejects(queued, /disposed/)])
  await assert.rejects(stream.require(['loft']), /disposed/)
  requests[1].reject(new Error('late'))
  requests[2].resolve('late')
  await setImmediate()
  assert.deepEqual(errors, [])
  assert.equal(stream.get('bay'), undefined)
  assert.equal(stream.get('loft'), undefined)
  assert.deepEqual(stream.stats(), { resident: 0, pending: 0, queued: 0, loads: 3, errors: 0 })
})

test('invalid limits and inherited IDs cannot start imports', async () => {
  for (const value of [0, -1, 0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => fixture({ concurrency: value }), /concurrency/)
    assert.throws(() => fixture({ timeoutMs: value }), /timeoutMs/)
  }
  assert.throws(() => fixture({ timeoutMs: 2 ** 31 }), /timeoutMs/)
  const { stream, requests, errors } = fixture()
  await assert.rejects(stream.require(['bay', 'constructor']), /Unknown module/)
  assert.equal(stream.stats().queued, 0)
  stream.warm(['toString', 'loft'])
  assert.deepEqual(errors, [['toString', 'Unknown module toString']])
  assert.deepEqual(
    requests.map((r) => r.id),
    ['loft'],
  )
  stream.dispose()
})
