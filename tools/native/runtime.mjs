import { PixelCanvas } from './canvas.mjs'

// Native games share the script-level drawing API with browser games. There is
// no document, CSS or event loop here. A game creates only the layers it needs.
globalThis.OffscreenCanvas = PixelCanvas
globalThis.performance = { now: __now }
globalThis.structuredClone ??= (json) => JSON.parse(JSON.stringify(json))
// QuickJS brings these three along, V8 leaves them to its host.
globalThis.queueMicrotask ??= (job) => void Promise.resolve().then(job)
globalThis.atob ??= (text) =>
  Array.from(Uint8Array.fromBase64(String(text)), (byte) => String.fromCharCode(byte)).join('')
globalThis.btoa ??= (text) => Uint8Array.from(String(text), latin).toBase64()
globalThis.localStorage = {
  getItem: (key) => __get(String(key)) ?? null,
  setItem: (key, value) => __set(String(key), String(value)),
  removeItem: (key) => __set(String(key), null),
}

function latin(letter) {
  const code = letter.charCodeAt(0)
  if (letter.length > 1 || code > 255) throw new RangeError('btoa() takes characters up to 255')
  return code
}

export function start(create, width, height) {
  const canvas = new PixelCanvas()
  canvas.width = width
  canvas.height = height
  const game = create({
    canvas,
    createCanvas(w, h) {
      const layer = new PixelCanvas()
      layer.width = w
      layer.height = h
      return layer
    },
  })
  let last = 0,
    pending = 0,
    remainder = 0
  const names = [
    'left',
    'right',
    'jump',
    'up',
    'down',
    'use',
    'reset',
    'map',
    'pause',
    'time',
    'enter',
    'blur',
  ]
  const unpack = (value) => Object.fromEntries(names.map((name, i) => [name, !!(value & (1 << i))]))
  globalThis.__frame = (elapsed, keys) => {
    const dt = Math.min(0.1, Math.max(0, elapsed))
    remainder += dt * 120
    pending |= keys & ~last
    last = keys
    const held = unpack(keys)
    // Deliver focus loss immediately, including a host frame with zero delta.
    if (held.blur) {
      pending = 1 << 11
      remainder = 1
    }
    const steps = Math.floor(remainder + 1e-7)
    remainder = Math.max(0, remainder - steps)
    for (let i = 0; i < steps; i++) {
      game.step(held, unpack(pending))
      pending = 0
    }
    game.draw(dt, remainder)
    return canvas.id
  }
  globalThis.__inspect = () => game.inspect?.()
}
