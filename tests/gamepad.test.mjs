import assert from 'node:assert/strict'
import { test } from 'node:test'
import { controls } from '../lib/player/input.js'

function controller(index = 0) {
  return {
    index,
    connected: true,
    mapping: 'standard',
    axes: [0, 0, 0, 0],
    buttons: Array.from({ length: 16 }, () => ({ pressed: false })),
  }
}

function fixture(t, options) {
  const lifetime = new AbortController()
  const target = new EventTarget()
  const button = Object.assign(new EventTarget(), {
    dataset: { control: 'right' },
    setPointerCapture() {},
  })
  const pads = []
  let polls = 0
  const nav = {
    getGamepads() {
      polls++
      return pads
    },
  }
  for (const [key, value] of Object.entries({ window: target, navigator: nav, HTMLElement: class {} })) {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, key)
    Object.defineProperty(globalThis, key, { value, configurable: true })
    t.after(() => {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor)
      else delete globalThis[key]
    })
  }
  t.after(() => lifetime.abort())
  const input = controls({ querySelectorAll: () => [button] }, lifetime.signal, options)
  function emit(type, properties = {}, source = target) {
    source.dispatchEvent(Object.assign(new Event(type), properties))
  }
  function sample() {
    input.poll()
    return { ...input.read() }
  }
  return {
    pads,
    input,
    button,
    nav,
    emit,
    sample,
    get polls() {
      return polls
    },
  }
}

const idle = {
  left: false,
  right: false,
  jump: false,
  held: false,
  up: false,
  down: false,
  use: false,
}

test('Empty slots and unsupported pads stop polling until a controller connects', (t) => {
  const f = fixture(t)
  f.pads.push(null, { ...controller(1), mapping: '' })
  assert.deepEqual(f.sample(), idle)
  assert.deepEqual(f.sample(), idle)
  assert.equal(f.polls, 1)
  const pad = controller(2)
  f.pads.push(pad)
  f.emit('gamepadconnected', { gamepad: pad })
  pad.axes[0] = 0.3
  assert.deepEqual(f.sample(), idle)
  pad.axes[0] = 0.31
  assert.equal(f.sample().right, true)
  pad.axes[0] = -0.8
  assert.deepEqual(f.sample(), { ...idle, left: true })
  pad.axes[0] = 0
  pad.buttons[15].pressed = true
  assert.deepEqual(f.sample(), { ...idle, right: true })
  // The stick or the directional pad dives, and the S key does as well.
  pad.buttons[15].pressed = false
  pad.axes[1] = 0.5
  assert.deepEqual(f.sample(), { ...idle, down: true })
  pad.axes[1] = 0
  pad.buttons[13].pressed = true
  assert.deepEqual(f.sample(), { ...idle, down: true })
  pad.buttons[13].pressed = false
  f.emit('keydown', { code: 'KeyS' })
  assert.deepEqual(f.sample(), { ...idle, down: true })
  f.emit('keyup', { code: 'KeyS' })
  assert.deepEqual(f.sample(), idle)
})

test('Catch-up ticks and frames with no tick each consume a button press once', (t) => {
  const { pads, input, sample } = fixture(t)
  const pad = controller()
  pads.push(pad)
  pad.buttons[0].pressed = pad.buttons[2].pressed = true
  assert.deepEqual(sample(), { ...idle, jump: true, held: true, use: true })
  for (let i = 0; i < 11; i++) assert.deepEqual(input.read(), { ...idle, held: true })
  assert.deepEqual(sample(), { ...idle, held: true })
  pad.buttons[0].pressed = pad.buttons[2].pressed = false
  input.poll()
  pad.buttons[0].pressed = pad.buttons[2].pressed = true
  input.poll()
  pad.buttons[0].pressed = pad.buttons[2].pressed = false
  assert.deepEqual(sample(), { ...idle, jump: true, use: true })
  assert.deepEqual(sample(), idle)
})

test('A disconnect releases only controller inputs, leaving keys and touches active', (t) => {
  const { pads, button, emit, sample } = fixture(t)
  const pad = controller()
  pads.push(pad)
  emit('keydown', { code: 'KeyD' })
  emit('pointerdown', { button: 0, pointerId: 3 }, button)
  pad.buttons[0].pressed = true
  assert.deepEqual(sample(), { ...idle, right: true, jump: true, held: true })
  pad.connected = false
  emit('gamepaddisconnected', { gamepad: pad })
  assert.deepEqual(sample(), { ...idle, right: true })
  emit('keyup', { code: 'KeyD' })
  assert.deepEqual(sample(), { ...idle, right: true })
  emit('pointercancel', { pointerId: 3 }, button)
  assert.deepEqual(sample(), idle)
})

test('Blur, pause and visibility resets require release before reactivation', (t) => {
  const { pads, input, emit, sample } = fixture(t)
  const pad = controller()
  pads.push(pad)
  pad.buttons[2].pressed = true
  assert.equal(sample().use, true)
  input.clear()
  assert.deepEqual(sample(), idle)
  emit('blur')
  pad.buttons[2].pressed = false
  pad.buttons[14].pressed = true
  assert.deepEqual(sample(), idle)
  emit('focus')
  assert.deepEqual(sample(), idle)
  pad.buttons[2].pressed = true
  assert.deepEqual(sample(), { ...idle, use: true })
  pad.buttons[14].pressed = false
  assert.deepEqual(sample(), idle)
  pad.buttons[14].pressed = true
  assert.deepEqual(sample(), { ...idle, left: true })
})

test('Controller selection, stick sensitivity and button mapping are configurable', (t) => {
  const { pads, sample } = fixture(t, {
    index: 1,
    axis: 2,
    deadZone: 0.6,
    jumpButton: 4,
    useButton: 5,
    leftButton: 6,
  })
  const pad = controller(1)
  pads.push(controller(), pad)
  pad.buttons[0].pressed = true
  pad.axes[2] = 0.5
  assert.deepEqual(sample(), idle)
  pad.buttons[4].pressed = pad.buttons[5].pressed = true
  pad.axes[2] = 0.7
  assert.deepEqual(sample(), { ...idle, jump: true, held: true, use: true, right: true })
  pad.axes[2] = 0
  pad.buttons[6].pressed = true
  assert.deepEqual(sample(), { ...idle, left: true, held: true })
  for (const options of [{ axis: -1 }, { deadZone: 1 }, { index: 0.5 }, { jumpButton: NaN }])
    assert.throws(() => controls({}, new AbortController().signal, options), RangeError)
})

test('Inaccessible controller access preserves normal controls', (t) => {
  const f = fixture(t)
  f.nav.getGamepads = () => {
    throw Error('Access denied')
  }
  f.emit('keydown', { code: 'KeyE' })
  assert.deepEqual(f.sample(), { ...idle, use: true })
  f.nav.getGamepads = undefined
  f.input.clear()
  assert.deepEqual(f.sample(), idle)
})

test('Disabling controller input prevents polling', (t) => {
  const disabled = fixture(t, false)
  disabled.emit('keydown', { code: 'Space' })
  assert.deepEqual(disabled.sample(), { ...idle, jump: true, held: true })
  assert.equal(disabled.polls, 0)
})
