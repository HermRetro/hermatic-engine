import { clamp } from './math.js'
import { voiceOf } from './sound/calls.js'
import { cues, defaultScore, surfaces } from './sound/score.js'
import { webOutput } from './sound/web.js'

export { defaultScore }

const unit = (n) => (Number.isFinite(n) ? clamp(n, 0, 1) : 0)
const levels = ['intensity', 'night', 'interior', 'rain', 'music', 'effects', 'ambience', 'volume']
// The air left after a call before anything else may answer it.
const hush = 0.5
const waves = ['sine', 'triangle', 'square', 'sawtooth', 'noise']

// A single scene owns the native output. The browser borrows an activated context.
export function createSoundscape({ context = undefined, bpm = 84, score = defaultScore } = {}) {
  if (!Number.isFinite(bpm) || bpm < 30 || bpm > 240) throw Error('Expected 30 to 240 beats per minute')
  const bridge = globalThis.__hermaticAudio
  const send = context
    ? webOutput(context)
    : typeof bridge === 'function' && ((command, json) => bridge(json ?? JSON.stringify(command)))
  const ready = () => !disposed && send && (!context || context.state === 'running')
  const state = {
    x: 0,
    y: 0,
    water: 0,
    wind: 0,
    rain: 0,
    night: 0,
    intensity: 0,
    interior: 0,
    music: 1,
    ambience: 1,
    effects: 1,
    volume: 1,
  }
  const eighth = 30 / bpm
  let time = 0,
    tick = 0,
    untilNote = 0,
    untilMix = 0,
    foot = 0,
    quiet = 0
  let seed = 3871
  let disposed = false,
    started = false,
    lastMix,
    lastClock,
    lastBedTime = 0

  function spatial({ x = state.x, y = state.y, range = 240, volume = 1, outside = false } = {}) {
    const dx = (x - state.x) / range
    const distance = Math.hypot(dx, (y - state.y) / range)
    if (!(range > 0 && distance < 1 && unit(volume))) return
    const wall = outside ? state.interior : 0
    return {
      gain: unit(volume) * (1 - distance) * (1 - 0.78 * wall),
      pan: dx,
      cutoff: 18000 * (1 - wall) + 650 * wall,
    }
  }

  function emit(note, place, bus = 'effects', ahead = 0) {
    if (!place || !note || typeof note !== 'object' || !state.volume || !state[bus]) return false
    const {
      wave = 'sine',
      hz = 440,
      to = hz,
      duration = 0.25,
      attack = 0.008,
      gain = 0.08,
      pan = 0,
      delay = 0,
      cutoff = 18000,
    } = note
    if (
      !waves.includes(wave) ||
      !(hz > 0 && hz <= 20000 && to > 0 && to <= 20000) ||
      !(duration >= 0.01 && duration <= 8 && cutoff > 0) ||
      ![hz, to, duration, attack, pan, delay, cutoff].every(Number.isFinite)
    )
      return false
    const level = unit(gain) * place.gain
    if (!level) return false
    const onset = clamp(delay + ahead, 0, 2)
    send({
      type: 'note',
      wave,
      bus,
      hz,
      to,
      duration,
      attack: clamp(attack, 0.001, duration - 0.001),
      delay: onset,
      // Keep a chord on one clock even if making its nodes takes several milliseconds.
      ...(bus === 'music' &&
        (context ? { at: lastClock + onset } : { scoreAt: tick * eighth + onset - ahead })),
      gain: level,
      pan: clamp(pan + place.pan, -1, 1),
      cutoff: clamp(cutoff, 20, place.cutoff),
    })
    started = true
    return true
  }

  // Local randomness keeps rain patter out of the game's random sequence.
  function random() {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return seed / 4294967296
  }

  // Independent noise sources. Filter weather at the wall, leaving the score clear.
  function mix(advance) {
    const { water, rain, wind, volume, ambience, interior } = state
    const stream = typeof water === 'number' ? { volume: water } : water
    const river = stream && spatial({ ...stream, outside: true })
    const air = spatial({ outside: true })
    const gust = 0.77 + 0.15 * Math.sin(time * 0.7) + 0.08 * Math.sin(time * 2.3)
    const bed = (place, gain, cutoff, pan = place?.pan ?? 0) => ({
      pan,
      gain: (place?.gain ?? 0) * gain,
      cutoff: cutoff * (1 - 0.92 * interior),
    })
    const message = {
      type: 'mix',
      music: volume * state.music,
      ambience: volume * ambience,
      effects: volume * state.effects,
      beds: [
        bed(air, 0.22 * Math.abs(wind) * gust, wind ? 240 + 480 * gust : 240, wind * 0.4),
        bed(air, 0.063 * rain, 10500),
        bed(river, 0.125, river ? 1650 + 400 * Math.sin(time * 3.2) : 1650),
      ],
    }
    const key = JSON.stringify(message)
    // Renew audible beds even when the weather is constant. Both outputs fade
    // them if the game stops presenting frames without calling stop().
    if (key !== lastMix || (time - lastBedTime >= 0.25 && message.beds.some((bed) => bed.gain))) {
      lastBedTime = time
      send(message, key)
      started = true
      lastMix = key
    }
    if (!advance || !ambience || !volume) return
    if (rain && random() < rain * 0.35) {
      const hz = 1100 + random() * 2300
      emit(
        { hz, to: hz * 0.66, pan: random() * 2 - 1, duration: 0.045, gain: 0.023, attack: 0.002 },
        air,
        'ambience',
      )
    }
    if (river && random() < 0.12) {
      const hz = 290 + random() * 410
      emit({ hz, to: hz * 1.65, duration: 0.085, gain: 0.034 }, river, 'ambience')
    }
  }

  function update(seconds, changes = {}) {
    if (disposed || !Number.isFinite(seconds) || seconds < 0) return
    Object.assign(state, changes)
    state.wind = Number.isFinite(state.wind) ? clamp(state.wind, -1, 1) : 0
    for (const key of levels) state[key] = state[key] === true ? 1 : unit(state[key])
    if (!ready()) {
      lastClock = undefined
      return
    }
    const now =
      context?.currentTime ??
      (typeof globalThis.__now === 'function' ? globalThis.__now() / 1000 : undefined)
    const elapsed = now - lastClock
    lastClock = now
    const delta = started ? Math.min(seconds, 0.1) : 0
    time += delta
    quiet -= delta
    untilMix -= delta
    if (untilMix < 1e-8 || seconds === 0) {
      mix(delta > 0)
      untilMix = seconds === 0 ? 0.05 : Math.max(0, untilMix + 0.05)
    }
    // Schedule up to 75 ms ahead. Suspension never generates catch-up bars.
    // The native host exposes monotonic milliseconds. Hosts without a clock
    // can still drive the transport with elapsed frame time.
    untilNote -= elapsed >= 0 && elapsed <= 0.25 ? elapsed : delta
    if (untilNote <= -eighth) {
      const missed = Math.floor(-untilNote / eighth)
      tick += missed
      untilNote += missed * eighth
    }
    if (untilNote <= 0.075) {
      if (typeof score === 'function' && state.music && state.volume) {
        const notes = score(tick, state, eighth)
        if (Array.isArray(notes)) {
          const place = spatial()
          for (const note of notes.slice(0, 16)) emit(note, place, 'music', Math.max(0, untilNote))
        }
      }
      tick++
      untilNote += eighth
    }
  }

  function stop() {
    if (started) send({ type: 'stop' })
    started = false
    lastClock = lastMix = undefined
    lastBedTime = 0
    untilMix = untilNote = tick = time = foot = quiet = 0
    seed = 3871
  }

  return {
    update,
    note(note, options) {
      return !!(ready() && emit(note, spatial(options)))
    },
    play(cue, options) {
      if (!ready() || !state.volume || !state.effects || !Object.hasOwn(cues, cue)) return false
      const place = spatial(options)
      if (!place) return false
      const wave = cue === 'pickup' || cue === 'jump' ? 'square' : 'triangle'
      cues[cue].forEach((hz, i) =>
        emit({ wave, hz, gain: 0.065, duration: 0.14, delay: i * 0.075 }, place),
      )
      return true
    },
    step(surface = 'dirt', options) {
      if (!ready() || !state.volume || !state.effects) return false
      const place = spatial(options)
      if (!place) return false
      const [pitch, cutoff, duration, gain] = Object.hasOwn(surfaces, surface)
        ? surfaces[surface]
        : surfaces.dirt
      const hz = pitch * (foot++ % 2 ? 0.94 : 1.04)
      emit(
        { hz, to: hz * (surface === 'water' ? 1.65 : 0.65), attack: 0.003, duration, gain: 0.085 },
        place,
      )
      return emit({ wave: 'noise', duration, cutoff, gain, attack: 0.003 }, place)
    },
    call(animal, options) {
      if (!ready() || quiet > 0) return false
      const place = spatial({ range: 420, outside: true, ...options })
      // It comes in on the next eighth. A score of the game's own keeps its own harmony, so stay on the first chord.
      const known = score === defaultScore || !score
      const notes = place && voiceOf(animal, known ? tick : 0, known ? eighth : Infinity)
      if (!notes) return false
      const ahead = Math.max(0, untilNote)
      const heard = notes.filter((note) => emit(note, place, 'ambience', ahead))
      if (!heard.length) return false
      const { delay, duration } = notes.at(-1)
      quiet = ahead + delay + duration + hush
      return true
    },
    stop,
    dispose() {
      stop()
      disposed = true
    },
  }
}
