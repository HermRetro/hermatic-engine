import { createSoundscape, defaultScore } from '@hermretro/hermatic-engine/core/soundscape'

function score(tick, { theme, night, ride }, eighth) {
  return [...theme.notes, ...(ride ? ride.notes : []), night, tick * eighth]
}

const sound = createSoundscape({ bpm: 82, score })
sound.update(1 / 60, { theme: { notes: [440] }, ride: null, night: 0.5 })
createSoundscape({ score: defaultScore }).update(1 / 60, { wind: 0.2 })

// A game written before the declarations keeps its notes, cues and footing in tables of its own.
const bell = { wave: 'sine', hz: 440 }
const signs = [{ cue: 'door', ground: 'wood' }]
for (const { cue, ground } of signs) {
  sound.note(bell)
  sound.play(cue)
  sound.step(ground)
}
export const louder = defaultScore(0, { wind: 0.2 }, 0.3).map((tone) => ({
  ...tone,
  gain: (tone.gain ?? 0) * 2,
}))
