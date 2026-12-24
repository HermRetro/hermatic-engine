import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createSoundscape, defaultScore } from '@hermretro/hermatic-engine/core/soundscape'

function native(t, options) {
  const messages = []
  globalThis.__hermaticAudio = (json) => messages.push(JSON.parse(json))
  t.after(() => delete globalThis.__hermaticAudio)
  return { sound: createSoundscape(options), messages }
}

test('Sound is opt-in and missing outputs stay silent', (t) => {
  const silent = createSoundscape()
  silent.update(1)
  assert.equal(silent.play('pickup'), false)
  assert.equal(silent.step(), false)
  assert.equal(silent.note({ hz: 440 }), false)
  const { sound, messages } = native(t)
  sound.dispose()
  assert.deepEqual(messages, [])
  assert.throws(() => createSoundscape({ bpm: 0 }), /beats/)
})

test('The score adds motion layers and lifts the answering phrase at night', () => {
  const still = { intensity: 0, night: 0 }
  const base = defaultScore(0, still, 0.3)
  const moving = defaultScore(0, { ...still, intensity: 1 }, 0.3)
  assert.deepEqual(moving.slice(0, base.length), base)
  assert.ok(moving.length > base.length)
  const [day] = defaultScore(2, still, 0.3)
  const [night] = defaultScore(2, { ...still, night: 1 }, 0.3)
  assert.equal(night.hz, day.hz * 2)
})

test('Custom scores use eighth notes and bounded lookahead across frame rates and suspension', (t) => {
  const calls = []
  const { sound, messages } = native(t, {
    bpm: 120,
    score(tick, state, eighth) {
      calls.push([tick, state.intensity, eighth])
      return [{ wave: 'sawtooth', hz: 220, to: 110, duration: eighth, cutoff: 1200 }]
    },
  })
  for (const fps of [30, 60, 120]) {
    calls.length = 0
    sound.update(0, { intensity: 3 })
    for (let frame = 0; frame < fps; frame++) sound.update(1 / fps)
    assert.deepEqual(
      calls,
      [0, 1, 2, 3, 4].map((i) => [i, 1, 0.25]),
    )
    sound.update(60)
    assert.equal(calls.length, 5)
    sound.stop()
  }
  const notes = messages.filter((m) => m.type === 'note')
  assert.equal(notes.length, 15)
  assert.ok(
    notes.every((n) => n.bus === 'music' && n.cutoff === 1200 && n.to === 110 && n.delay <= 0.075),
  )
  assert.equal(messages.filter((m) => m.type === 'mix').length, 3)
})

test('Native host clock keeps the beat through frame jitter and ignores invalid scores', (t) => {
  let milliseconds = 100
  globalThis.__now = () => milliseconds
  t.after(() => delete globalThis.__now)
  const { sound, messages } = native(t, {
    bpm: 120,
    score: (tick) => (tick === 1 ? { hz: 440 } : [{ hz: 220 }]),
  })
  sound.update(0)
  for (const now of [201, 303, 388, 544]) {
    milliseconds = now
    sound.update(0.016)
  }
  const notes = messages.filter((m) => m.type === 'note')
  assert.deepEqual(
    notes.map((m) => m.scoreAt),
    [0, 0.5],
  )
  assert.ok(Math.abs(notes[1].delay - 0.056) < 1e-8)
})

test('A slow frame skips missed eighths without leaving a backlog at high tempo', (t) => {
  let milliseconds = 0
  globalThis.__now = () => milliseconds
  t.after(() => delete globalThis.__now)
  const ticks = []
  const { sound } = native(t, {
    bpm: 240,
    score(tick) {
      ticks.push(tick)
      return []
    },
  })
  sound.update(0)
  for (milliseconds = 250; milliseconds <= 1000; milliseconds += 250) sound.update(0.25)
  milliseconds = 1010
  sound.update(0.01)
  assert.deepEqual(ticks, [0, 2, 4, 6, 8])
})

test('Constant rain refreshes before the pause fade and stop cancels it', (t) => {
  const { sound, messages } = native(t, { score: null })
  sound.update(0, { rain: 1 })
  for (let i = 0; i < 7; i++) sound.update(0.05)
  const mixes = messages.filter((m) => m.type === 'mix')
  assert.equal(mixes.length, 2)
  assert.deepEqual(mixes[1], mixes[0])
  sound.stop()
  assert.equal(messages.at(-1).type, 'stop')
})

test('Weather tracks the listener, fades with range and is muffled indoors', (t) => {
  const { sound, messages } = native(t, { score: null })
  sound.update(0, { x: 100, y: 100, rain: 1, wind: 1, water: { x: 160, y: 180, range: 200 } })
  sound.update(0.1, { interior: true, wind: -1 })
  sound.update(0.1, { x: 400 })
  const [outside, inside, far] = messages.filter((m) => m.type === 'mix')
  assert.ok(outside.beds[0].pan > 0 && inside.beds[0].pan < 0)
  assert.equal(outside.beds[2].pan, 0.3)
  assert.equal(outside.beds[2].gain, 0.125 * 0.5)
  for (const [i, bed] of inside.beds.entries()) {
    assert.ok(bed.gain > 0 && bed.gain < outside.beds[i].gain)
    assert.ok(bed.cutoff < outside.beds[i].cutoff)
  }
  assert.equal(far.beds[2].gain, 0)
  assert.equal(sound.play('door', { x: 160 }), false)
  assert.equal(sound.note({ hz: 220 }, { x: 280, outside: true }), true)
  assert.equal(messages.at(-1).pan, -0.5)
  assert.equal(messages.at(-1).cutoff, 650)
})

test('Footsteps alternate pitch and combine a surface impact with filtered noise', (t) => {
  const { sound, messages } = native(t)
  assert.equal(sound.step('stone'), true)
  sound.step('stone')
  sound.step('grass')
  assert.notEqual(messages[0].hz, messages[2].hz)
  assert.equal(messages[1].wave, 'noise')
  assert.notEqual(messages[1].cutoff, messages[5].cutoff)
  assert.equal(sound.play('pickup'), true)
  assert.deepEqual(
    messages.slice(6).map((m) => m.delay),
    [0, 0.075, 0.15],
  )
  assert.equal(sound.play('constructor'), false)
  assert.equal(sound.note({ wave: 'bad' }), false)
  assert.equal(sound.note({ hz: NaN }), false)
  sound.update(0, { volume: 0 })
  assert.equal(sound.play('door'), false)
  sound.dispose()
  sound.dispose()
  sound.update(1)
  assert.equal(sound.step(), false)
  assert.equal(messages.filter((m) => m.type === 'stop').length, 1)
  assert.equal(messages.at(-1).type, 'stop')
})

test('Web Audio borrows a running context, limits voices and releases the graph', () => {
  const nodes = [],
    sources = []
  const param = () => ({
    cancelScheduledValues(at) {
      this.cancelledAt = at
    },
    setValueAtTime(value) {
      this.value = value
    },
    setTargetAtTime(value, at) {
      this.targetAt = at
      this.value = value
    },
    linearRampToValueAtTime(value) {
      this.value = value
    },
  })
  const node = () => {
    const output = {
      connect() {
        this.connected = true
      },
      disconnect() {
        this.connected = false
      },
    }
    nodes.push(output)
    return output
  }
  const source = () => {
    const result = Object.assign(node(), {
      frequency: param(),
      start(at) {
        this.startTime = at
      },
      stop(at) {
        this.endTime = at
      },
    })
    sources.push(result)
    return result
  }
  const context = {
    state: 'suspended',
    currentTime: 1,
    sampleRate: 48000,
    destination: {},
    createBuffer: (_, size) => ({ getChannelData: () => new Float32Array(size) }),
    createBufferSource: source,
    createOscillator: source,
    createGain: () => Object.assign(node(), { gain: param() }),
    createStereoPanner: () => Object.assign(node(), { pan: param() }),
    createBiquadFilter: () => Object.assign(node(), { frequency: param(), Q: param() }),
  }
  const sound = createSoundscape({ context, score: null })
  assert.equal(sound.play('door'), false)
  assert.equal(nodes.length, 0)
  context.state = 'running'
  sound.update(0, { wind: 1 })
  assert.equal(sources[0].loop, true)
  assert.ok(nodes.some((n) => n.gain?.targetAt === 1.6 && n.gain.cancelledAt === 1))
  for (let i = 0; i < 33; i++) sound.note({ hz: 440, delay: 0.25, duration: 1 })
  assert.equal(sources[1].connected, false)
  assert.equal(sources[2].startTime, 1.25)
  assert.equal(sources[2].endTime, 2.25)
  sources[2].onended()
  assert.equal(sources[2].connected, false)
  sound.dispose()
  assert.ok(nodes.every((n) => !n.connected))
  assert.equal(context.state, 'running')

  const music = createSoundscape({ context, bpm: 120, score: () => [{ hz: 330 }] })
  music.update(0)
  context.currentTime = 1.21
  music.update(0.016)
  assert.equal(sources.at(-1).startTime, 1.25)
  context.currentTime = 1.45
  music.update(0.016)
  assert.equal(sources.at(-1).startTime, 1.5)
  music.dispose()
})

const voices = ['owl', 'gull', 'songbird', 'frog', 'fox', 'deer', 'cat', 'hare']

test('Every animal calls in tune with the bar, softly and in a voice of its own', (t) => {
  const { sound, messages } = native(t)
  sound.update(0)
  const heard = new Set()
  // The chord of each bar, as the score itself plays it. Pitch classes count from C.
  const pitch = (hz) => ((Math.round(12 * Math.log2(hz / 440)) % 12) + 21) % 12
  for (const [i, animal] of voices.entries()) {
    for (let t = 0; t < 40 + i * 7; t++) sound.update(0.1)
    messages.length = 0
    assert.equal(sound.call(animal), true, animal)
    assert.ok(messages.length >= 1 && messages.every(({ bus }) => bus === 'ambience'), animal)
    for (const { hz, gain } of messages) {
      const cents = 1200 * Math.log2(hz / 440)
      assert.ok(Math.abs(cents - Math.round(cents / 100) * 100) < 1, animal + ' sings a true note')
      assert.ok(gain <= 0.08, animal + ' is soft')
    }
    const scale = new Set(
      Array.from({ length: 64 }, (_, tick) => defaultScore(tick, { intensity: 1, night: 0 }, 0.35))
        .flat()
        .filter(({ wave }) => wave !== 'noise')
        .map(({ hz }) => pitch(hz)),
    )
    assert.ok(
      messages.every(({ hz }) => scale.has(pitch(hz))),
      animal + ' keeps to the key',
    )
    heard.add(JSON.stringify(messages.map(({ wave, hz, duration }) => [wave, hz, duration])))
  }
  assert.equal(heard.size, voices.length)
  assert.equal(sound.call('dragon'), false)
  assert.equal(sound.call('constructor'), false)
})

test('Calls come in on the beat and never on top of one another', (t) => {
  let milliseconds = 0
  globalThis.__now = () => milliseconds
  t.after(() => delete globalThis.__now)
  const { sound, messages } = native(t)
  const spans = []
  const eighth = 30 / 84
  sound.update(0)
  for (let frame = 1; frame < 60 * 30; frame++) {
    milliseconds = (frame * 1000) / 60
    sound.update(1 / 60)
    messages.length = 0
    if (!sound.call(voices[frame % voices.length])) continue
    const now = milliseconds / 1000
    const [first] = messages
    const beat = (now + first.delay) / eighth
    assert.ok(Math.abs(beat - Math.round(beat)) < 0.06, 'enters on an eighth')
    spans.push([now + first.delay, now + Math.max(...messages.map((m) => m.delay + m.duration))])
  }
  assert.ok(spans.length > 8)
  for (const [i, [from]] of spans.slice(1).entries()) assert.ok(from >= spans[i][1] + 0.4)
})

test('A call fades with distance, pans to its side and is muffled indoors', (t) => {
  const from = (place, state = {}) => {
    const { sound, messages } = native(t)
    sound.update(0, { x: 0, y: 0, ...state })
    messages.length = 0
    return { sent: sound.call('owl', place), first: messages[0] }
  }
  const here = from({ x: 0, y: 0 }).first
  const right = from({ x: 200, y: 0 }).first
  const left = from({ x: -200, y: 0 }).first
  assert.equal(here.pan, 0)
  assert.ok(right.pan > 0.3 && left.pan === -right.pan)
  assert.ok(right.gain < here.gain && right.gain > 0)
  assert.equal(from({ x: 600, y: 0 }).sent, false)
  const inside = from({ x: 200, y: 0 }, { interior: true }).first
  assert.ok(inside.cutoff < right.cutoff && inside.gain < right.gain)
})

test('A score of its own hears calls on one steady chord', (t) => {
  const { sound, messages } = native(t, { score: () => [] })
  sound.update(0)
  const sung = [0, 1].map(() => {
    messages.length = 0
    assert.equal(sound.call('owl'), true)
    const notes = messages.filter(({ type }) => type === 'note').map(({ hz }) => hz)
    for (let i = 0; i < 90; i++) sound.update(0.1)
    return notes
  })
  assert.deepEqual(sung[0], sung[1])
})
