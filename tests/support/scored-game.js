import { createSoundscape, defaultScore } from '@hermretro/hermatic-engine/core/soundscape'

function score(tick, { theme, night, ride }, eighth) {
  return [...theme.notes, ...(ride ? ride.notes : []), night, tick * eighth]
}

const sound = createSoundscape({ bpm: 82, score })
sound.update(1 / 60, { theme: { notes: [440] }, ride: null, night: 0.5 })
createSoundscape({ score: defaultScore }).update(1 / 60, { wind: 0.2 })
