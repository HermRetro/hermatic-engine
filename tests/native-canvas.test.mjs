import test from 'node:test'
import assert from 'node:assert/strict'
import { PixelCanvas } from '../tools/native/canvas.mjs'
import { pixels, outlined } from '../engine/core/pixels.js'
import { Batch } from '../engine/rendering/batch.js'
import { software } from '../engine/rendering/canvas.js'

// The same six synchronous globals are installed by both desktop players.
function host(t) {
  const calls = []
  const canvases = []
  function canvas(w, h) {
    const node = new PixelCanvas(w, h)
    canvases.push(node)
    return node
  }
  for (const name of ['resize', 'remove', 'fill', 'blit', 'read', 'write']) {
    globalThis['__' + name] = (...args) => {
      calls.push([name, ...args])
      if (name === 'read') return new Uint8Array(args[3] * args[4] * 4)
    }
  }
  globalThis.document = { createElement: () => canvas() }
  t.after(() => {
    for (const node of canvases) node.dispose()
    for (const name of ['resize', 'remove', 'fill', 'blit', 'read', 'write'])
      delete globalThis['__' + name]
    delete globalThis.document
  })
  return { canvas, calls }
}

test('canvas lifetime, failed resize and resetting an existing context', (t) => {
  const { calls, canvas } = host(t)
  const node = canvas()
  const { id } = node
  assert.equal(typeof id, 'number')
  assert.equal(node.width, 0)
  assert.equal(node.height, 0)
  assert.equal(node.hidden, false)
  assert.deepEqual(node.style, {})
  assert.equal(node.getContext('webgl2'), null)
  const ctx = node.getContext('2d')
  node.width = 10
  node.height = 6
  ctx.translate(3, 2)
  ctx.globalAlpha = 0.5
  ctx.save()
  const resize = globalThis.__resize
  globalThis.__resize = () => {
    throw new RangeError('out of memory')
  }
  assert.throws(() => {
    node.width = 150
  }, /out of memory/)
  assert.equal(node.width, 10)
  assert.equal(ctx.getTransform().e, 3)
  globalThis.__resize = resize
  node.width = 10
  ctx.restore()
  assert.equal(node.getContext('2d'), ctx)
  assert.equal(ctx.canvas, node)
  assert.equal(ctx.globalAlpha, 1)
  ctx.fillRect(0, 0, 1, 1)
  node.dispose()
  node.dispose()
  ctx.fillRect(0, 0, 1, 1)
  assert.deepEqual(calls, [
    ['resize', id, 10, 0],
    ['resize', id, 10, 6],
    ['resize', id, 10, 6],
    ['fill', id, 0, 0, 1, 1, 0x000000ff, 0],
    ['remove', id],
  ])
})

test('the finalizer token does not retain the canvas and disposal unregisters it', (t) => {
  const { canvas } = host(t)
  const register = t.mock.method(FinalizationRegistry.prototype, 'register')
  const unregister = t.mock.method(FinalizationRegistry.prototype, 'unregister')
  const node = canvas(1, 1)
  const [target, id, token] = register.mock.calls[0].arguments
  assert.equal(target, node)
  assert.equal(id, node.id)
  assert.notEqual(token, node)
  node.dispose()
  assert.equal(unregister.mock.calls[0].arguments[0], token)
  assert.equal(unregister.mock.calls[0].result, true)
})

test('pixel colors are unsigned RGBA and composite state survives nested draws', (t) => {
  const { calls, canvas } = host(t)
  const node = canvas(10, 10)
  const ctx = node.getContext('2d')
  const dot = pixels(ctx)
  const id = node.id
  ctx.globalAlpha = 0.5
  ctx.globalCompositeOperation = 'source-atop'
  dot('#Fa07', 1, 1)
  ctx.save()
  ctx.globalCompositeOperation = 'source-in'
  dot('#fedcba80', 1, 2)
  ctx.globalAlpha = 1
  ctx.globalCompositeOperation = 'lighter'
  dot('rgba(250, 5, 64, 0.5)', 1, 3)
  ctx.globalCompositeOperation = 'destination-out'
  dot('rgb(255, 0, 3)', 1, 4)
  ctx.globalCompositeOperation = 'multiply'
  dot('white', 1, 5)
  ctx.restore()
  ctx.globalAlpha = NaN
  ctx.globalCompositeOperation = 'invalid'
  dot('invalid', 1, 6)
  ctx.globalCompositeOperation = 'copy'
  dot('transparent', 1, 7)
  assert.deepEqual(calls.slice(1), [
    ['fill', id, 1, 1, 1, 1, 0xffaa003c, 3],
    ['fill', id, 1, 2, 1, 1, 0xfedcba40, 5],
    ['fill', id, 1, 3, 1, 1, 0xfa054080, 2],
    ['fill', id, 1, 4, 1, 1, 0xff0003ff, 4],
    ['fill', id, 1, 5, 1, 1, 0xffffffff, 6],
    ['fill', id, 1, 6, 1, 1, 0xffaa003c, 3],
    ['fill', id, 1, 7, 1, 1, 0, 1],
  ])
})

test('clipping captures transformed rectangles and unions overlapping scanlines', (t) => {
  const { calls, canvas } = host(t)
  const node = canvas(10, 10)
  const ctx = node.getContext('2d')
  const id = node.id
  ctx.translate(8, 1)
  ctx.scale(-1, 1)
  ctx.translate(1, 1)
  assert.deepEqual(ctx.getTransform(), { a: -1, b: 0, c: 0, d: 1, e: 7, f: 2 })
  ctx.rect(0, 0, 6, 6)
  ctx.clip()
  ctx.save()
  ctx.beginPath()
  ctx.rect(1, 0, 4, 1)
  ctx.rect(0, 1, 3, 1)
  ctx.rect(2, 1, 5, 1)
  ctx.clip()
  ctx.resetTransform()
  ctx.fillRect(0, 0, 10, 10)
  ctx.restore()
  ctx.globalAlpha = 0
  ctx.globalCompositeOperation = 'multiply'
  ctx.clearRect(4, 4, -7, -8)
  ctx.fillRect(-100, 0, 2, 2)
  assert.deepEqual(calls.slice(1), [
    ['fill', id, 2, 2, 4, 1, 255, 0],
    ['fill', id, 1, 3, 6, 1, 255, 0],
    ['fill', id, 3, 2, 4, 4, 0, 1],
  ])
})

test('drawImage keeps the source grid when clipped, scaled or reflected', (t) => {
  const { calls, canvas } = host(t)
  const dst = canvas(48, 32)
  const src = canvas(10, 20)
  const ctx = dst.getContext('2d')
  ctx.drawImage(src, 2, 4)
  ctx.setTransform(-1, 0, 0, 1, 20, 0)
  ctx.drawImage(src, 1, 2, 15, 16)
  ctx.resetTransform()
  ctx.rect(2, 8, 46, 30)
  ctx.clip()
  ctx.translate(5, 16)
  ctx.scale(1, -0.6)
  ctx.globalAlpha = 0.4
  ctx.globalCompositeOperation = 'lighter'
  ctx.drawImage(src, 1, 2, 3, 8, -6, -2, 15, 10)
  assert.deepEqual(calls.slice(2), [
    ['blit', dst.id, src.id, 0, 0, 10, 20, 2, 4, 10, 20, 255, 0, 0, 0, 48, 32],
    ['blit', dst.id, src.id, 0, 0, 10, 20, 19, 2, -15, 16, 255, 0, 0, 0, 48, 32],
    ['blit', dst.id, src.id, 1, 2, 3, 8, -1, 17, 15, -6, 102, 2, 2, 8, 46, 24],
  ])
})

test('image data uses clamped byte views and ignores current drawing state', (t) => {
  const { calls, canvas } = host(t)
  const node = canvas(3, 1)
  const ctx = node.getContext('2d')
  const bytes = new Uint8Array(16)
  bytes[7] = 255
  globalThis.__read = () => bytes.subarray(0, 12)
  outlined(node, '#fff')
  assert.deepEqual(calls.slice(1), [
    ['fill', node.id, 0, 0, 1, 1, 0xffffffff, 0],
    ['fill', node.id, 2, 0, 1, 1, 0xffffffff, 0],
  ])
  ctx.scale(2, 2)
  ctx.clip()
  const data = ctx.getImageData(0, 0, 3, 1)
  assert.ok(data.data instanceof Uint8ClampedArray)
  data.data[0] = 300
  data.data[1] = -10
  ctx.putImageData(data, 1, 0)
  assert.deepEqual(calls.at(-1), [
    'write',
    node.id,
    1,
    0,
    3,
    1,
    Uint8Array.of(255, 0, 0, 0, 0, 0, 0, 255, 0, 0, 0, 0),
  ])
})

test('software light batches create reusable image data and restore the clip', (t) => {
  const { canvas, calls } = host(t)
  const dst = canvas(20, 20)
  const draw = software(dst)
  const batch = new Batch()
  batch.reset(20, 20)
  batch.glow(10, 10, 8, 8, 0xff8040, 1)
  draw(batch, dst, { x: 2, y: 4, w: 10, h: 6 })
  draw(batch, dst)
  const writes = calls.filter(([op]) => op === 'write')
  assert.equal(writes.length, 1)
  const [, tile, , , width, height, bytes] = writes[0]
  assert.deepEqual([width, height], [128, 128])
  assert.ok(bytes instanceof Uint8Array)
  const center = (64 * width + 64) * 4
  assert.deepEqual([...bytes.subarray(center, center + 4)], [255, 128, 64, 255])
  assert.deepEqual(
    calls.filter(([op]) => op === 'blit'),
    [
      ['blit', dst.id, tile, 0, 0, 128, 128, 2, 2, 16, 16, 255, 0, 2, 4, 10, 6],
      ['blit', dst.id, tile, 0, 0, 128, 128, 2, 2, 16, 16, 255, 0, 0, 0, 20, 20],
    ],
  )
})

test('sky gradients batch rows and light stamps sample concentric stops at pixel centers', (t) => {
  const { canvas, calls } = host(t)
  const node = canvas(8, 4)
  const ctx = node.getContext('2d')
  const sky = ctx.createLinearGradient(0, 0, 0, 2)
  sky.addColorStop(1, '#ffffff')
  sky.addColorStop(0, '#000')
  ctx.fillStyle = sky
  ctx.globalAlpha = 0.5
  ctx.fillRect(0, 0, 8, 2)
  const light = ctx.createRadialGradient(0.5, 0.5, 0, 0.5, 0.5, 2)
  light.addColorStop(0, '#ffff00')
  light.addColorStop(0.5, '#ff000080')
  light.addColorStop(1, '#ff000000')
  ctx.translate(2, 2)
  ctx.fillStyle = light
  ctx.fillRect(0, 0, 3, 1)
  assert.deepEqual(calls.slice(1), [
    ['fill', node.id, 0, 0, 8, 1, 0x40404080, 0],
    ['fill', node.id, 0, 1, 8, 1, 0xbfbfbf80, 0],
    ['fill', node.id, 2, 2, 1, 1, 0xffff0080, 0],
    ['fill', node.id, 3, 2, 1, 1, 0xff000040, 0],
  ])
})

test('map label text fits the requested width and honors alignment and baseline', (t) => {
  const { canvas, calls } = host(t)
  const ctx = canvas(64, 24).getContext('2d')
  ctx.font = '15px Retro, monospace'
  ctx.textAlign = 'center'
  ctx.fillStyle = '#fff'
  assert.equal(ctx.measureText('A?').width, 22)
  ctx.fillText('A?', 32, 17, 12)
  const dots = calls.slice(1)
  assert.ok(dots.length > 10)
  assert.ok(
    dots.every(
      ([op, , x, y, w, h, rgba]) =>
        op === 'fill' && x >= 26 && x + w <= 38 && y >= 3 && y + h <= 17 && rgba === 0xffffffff,
    ),
  )
})

test('a clip of many rows paints whole boxes and knows holes', (t) => {
  const { canvas, calls } = host(t)
  const node = canvas(20, 20)
  const ctx = node.getContext('2d')
  const id = node.id
  // Sixteen rows in the shape of a T, given one by one.
  for (let y = 0; y < 16; y++) ctx.rect(y < 4 ? 0 : 6, y, y < 4 ? 16 : 4, 1)
  ctx.clip()
  ctx.fillRect(0, 2, 20, 18)
  ctx.beginPath()
  ctx.rect(4, 0, 8, 8)
  ctx.rect(8, 2, -2, 10)
  ctx.fill()
  ctx.beginPath()
  ctx.rect(6, 4, 4, 4)
  ctx.rect(7, 5, 2, 2)
  ctx.fill('evenodd')
  assert.deepEqual(
    calls.slice(1).map(([, , ...box]) => box.slice(0, 4)),
    [
      [0, 2, 16, 2],
      [6, 4, 4, 12],
      // The second rectangle turns the other way and leaves a hole.
      [4, 0, 8, 2],
      [4, 2, 2, 2],
      [8, 2, 4, 2],
      [8, 4, 2, 4],
      [6, 8, 2, 4],
      [6, 4, 4, 1],
      [6, 5, 1, 2],
      [9, 5, 1, 2],
      [6, 7, 4, 1],
    ],
  )
  assert.ok(calls.slice(1).every(([op, node]) => op === 'fill' && node === id))
})

test('reset clears the canvas and everything about the context', (t) => {
  const { canvas, calls } = host(t)
  const node = canvas(6, 4)
  const ctx = node.getContext('2d')
  ctx.save()
  ctx.translate(2, 2)
  ctx.globalCompositeOperation = 'hue'
  ctx.font = '20px serif'
  ctx.rect(0, 0, 1, 1)
  ctx.clip()
  ctx.reset()
  ctx.fill()
  ctx.fillRect(0, 0, 6, 4)
  assert.equal(ctx.font, '10px sans-serif')
  assert.equal(ctx.globalCompositeOperation, 'source-over')
  assert.deepEqual(calls.slice(1), [
    ['resize', node.id, 6, 4],
    ['fill', node.id, 0, 0, 6, 4, 255, 0],
  ])
})

test('what the desktop canvas has not says its name', (t) => {
  const { canvas } = host(t)
  const ctx = canvas(4, 4).getContext('2d')
  for (const image of [null, { width: 4, height: 4 }])
    assert.throws(() => ctx.drawImage(image, 0, 0), /draws canvases only/)
  for (const name of ['arc', 'lineTo', 'stroke', 'rotate', 'roundRect', 'createPattern'])
    assert.throws(() => ctx[name](1, 2, 3), new TypeError(`The desktop canvas has no ${name}()`))
})
