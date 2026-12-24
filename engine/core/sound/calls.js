import { chordAt } from './score.js'

// Animals sing on the chord of the bar, each in its own octave and never loudly.
// A note is its place in the chord, its slide in semitones, its onset and its length in seconds.
const calls = {
  owl: {
    wave: 'sine',
    octave: 1,
    gain: 0.07,
    attack: 0.07,
    notes: [
      [2, -0.6, 0, 0.34],
      [2, -0.4, 0.66, 0.2],
      [2, -0.4, 0.92, 0.2],
      [2, -1.6, 1.2, 0.72],
    ],
  },
  gull: {
    wave: 'triangle',
    octave: 2,
    gain: 0.036,
    attack: 0.05,
    cutoff: 2600,
    notes: [
      [4, -5, 0, 0.36],
      [4, -5, 0.46, 0.27],
      [3, -5, 0.8, 0.25],
      [3, -6, 1.12, 0.3],
    ],
  },
  songbird: {
    wave: 'sine',
    octave: 3,
    gain: 0.03,
    attack: 0.012,
    notes: [
      [2, 2, 0, 0.09],
      [4, -3, 0.15, 0.11],
      [3, 2, 0.34, 0.07],
      [3, 2, 0.45, 0.07],
      [5, -4, 0.58, 0.2],
    ],
  },
  frog: {
    wave: 'square',
    octave: 0,
    gain: 0.05,
    attack: 0.006,
    cutoff: 640,
    notes: [
      [0, 1, 0, 0.045],
      [0, 1, 0.06, 0.045],
      [0, 2, 0.12, 0.05],
      [2, 2, 0.24, 0.045],
      [2, 3, 0.3, 0.07],
    ],
  },
  fox: {
    wave: 'triangle',
    octave: 1,
    gain: 0.04,
    attack: 0.02,
    cutoff: 1500,
    notes: [
      [3, -5, 0, 0.12],
      [3, -5, 0.24, 0.12],
      [4, -7, 0.5, 0.26],
    ],
  },
  deer: {
    wave: 'sawtooth',
    octave: 0,
    gain: 0.034,
    attack: 0.09,
    cutoff: 620,
    notes: [[2, -3, 0, 0.6]],
  },
  cat: {
    wave: 'triangle',
    octave: 1,
    gain: 0.034,
    attack: 0.05,
    cutoff: 1900,
    notes: [
      [2, 4, 0, 0.16],
      [3, -4, 0.15, 0.32],
    ],
  },
  hare: {
    wave: 'sine',
    octave: -1,
    gain: 0.08,
    attack: 0.004,
    notes: [
      [2, -7, 0, 0.06],
      [2, -7, 0.13, 0.06],
    ],
  },
}

/** The tones of a call that starts `step` eighths into the score, or undefined for a name nobody has. */
export function voiceOf(name, step, eighth) {
  if (!Object.hasOwn(calls, name)) return
  const { octave, notes, ...voice } = calls[name]
  return notes.map(([degree, slide, delay, duration]) => {
    const [root, third] = chordAt(step + Math.floor(delay / eighth))
    const pitch = root + 12 * (octave + Math.floor(degree / 3)) + [0, third, 7][degree % 3]
    const hz = 440 * 2 ** ((pitch - 69) / 12)
    return { ...voice, hz, to: hz * 2 ** (slide / 12), delay, duration }
  })
}
