/** The root of the bar an eighth note falls in, as a MIDI pitch, and the semitones up to its third. */
export const chordAt = (step) => [
  [50, 46, 53, 48, 50, 46, 43, 45][(step >> 3) & 7],
  [3, 4, 4, 4, 3, 4, 3, 4][(step >> 3) & 7],
]

// Eight bars. Bass and sustained fifths carry the harmony even at rest.
// The answering voice moves up an octave at night. Motion opens the arpeggio.
export function defaultScore(step, { intensity, night }, eighth) {
  const [root, minor] = chordAt(step)
  const beat = step % 8
  const hz = (interval) => 440 * 2 ** ((root + interval - 69) / 12)
  const notes = []
  if (!beat) {
    notes.push(
      { hz: hz(-12), duration: eighth * 7.8, attack: 0.08, gain: 0.105 },
      {
        hz: hz(7),
        duration: Math.min(8, eighth * 8.6),
        attack: 0.28,
        gain: 0.045,
        pan: -0.25,
        wave: 'triangle',
      },
    )
  }
  if (beat === 2 || beat === 5 || (beat === 6 && step & 8)) {
    const interval = [12, 12 + minor, 19, 14, 19, 12, 7, 12 + minor][(step >> 2) & 7]
    notes.push({
      hz: hz(interval + (night > 0.5 ? 12 : 0)),
      wave: 'triangle',
      duration: eighth * 3,
      gain: 0.065 - 0.025 * night,
      pan: 0.28,
    })
  }
  if (intensity > 0) {
    const interval = [0, 7, 12, 7, minor, 7, 12 + minor, 7][beat]
    notes.push({
      hz: hz(interval),
      duration: eighth * 0.9,
      wave: 'square',
      cutoff: 850 + intensity * 1200,
      gain: 0.028 * intensity,
      pan: beat % 2 ? -0.35 : 0.35,
    })
    if (beat % 2 === 0) notes.push({ hz: 135, to: 44, duration: 0.15, gain: 0.1 * intensity })
  }
  return notes
}

export const cues = {
  pickup: [659, 988, 1319],
  jump: [260, 392, 523],
  door: [220, 165],
  locked: [145, 109],
  land: [116, 73],
  talk: [523, 659],
}

// Impact pitch, texture cutoff, decay in seconds and texture level.
export const surfaces = {
  stone: [165, 5100, 0.065, 0.085],
  wood: [118, 1800, 0.105, 0.06],
  grass: [82, 3600, 0.14, 0.12],
  dirt: [94, 1400, 0.11, 0.13],
  mud: [76, 800, 0.18, 0.16],
  ice: [455, 6800, 0.08, 0.11],
  sand: [71, 2400, 0.19, 0.14],
  snow: [66, 950, 0.21, 0.18],
  metal: [370, 7300, 0.16, 0.07],
  water: [215, 4400, 0.2, 0.16],
}
