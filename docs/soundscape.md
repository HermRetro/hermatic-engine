# Adaptive soundscape

The [game shell](shell.md) and the [native standard player](native.md) already play a soundscape driven by the simulation, as described [below](#games-on-the-shell). Import `createSoundscape` from `@hermretro/hermatic-engine/core/soundscape` when a game wants its own synthesized music and sound. The module needs no assets, timers or network access. Importing it starts no audio. The [art SDK's cue and buffer helper](art.md#optional-sound) also remains available.

## Start and update

On the web, create or resume an `AudioContext` inside a user gesture and pass it as `context`. The caller owns the context. In the native player, omit the context to use the host's audio bridge. Use one soundscape per native game.

```js
import { createSoundscape } from '@hermretro/hermatic-engine/core/soundscape'

// Pass the running context on the web, or call startSound() on native.
function startSound(context) {
  const sound = createSoundscape({ context, bpm: 84 })

  function frame(seconds, player, climate, indoors, stream) {
    sound.update(seconds, {
      x: player.x,
      y: player.y,
      intensity: Math.min(1, Math.abs(player.vx) / 150),
      night: climate.night,
      rain: climate.rainIntensity,
      wind: climate.wind,
      interior: indoors,
      water: stream ? { x: stream.x, y: stream.y, range: 360, volume: 0.75 } : 0,
    })
  }

  return { sound, frame }
}
```

Call `update(elapsedSeconds, changes)` once per presented frame. It retains omitted fields. Use `update(0, initialState)` to start immediately. Music starts immediately and schedules up to 75 ms ahead. Web Audio uses the context clock. The native player uses its monotonic clock to submit notes and counts rendered samples to keep their spacing. After a gap longer than 250 ms the score advances by at most 100 ms, skipping catch-up playback. Continuous ambience and mix controls refresh roughly every 50 ms. If frames stop arriving, weather and water begin fading after 600 ms without a refresh. Call `stop()` for immediate silence.

| Field                          | Meaning                                                      | Default |
| ------------------------------ | ------------------------------------------------------------ | ------- |
| `x`, `y`                       | Listener position in world pixels                            | 0, 0    |
| `intensity`                    | Brings in a pulsing bass drum and a filtered arpeggio        | 0       |
| `night`                        | Softens the melody and lifts it an octave above 0.5          | 0       |
| `wind`, `rain`                 | Gusts and rain with scattered drops                          | 0       |
| `water`                        | Flow and bubbles, either a level or a spatial source         | 0       |
| `interior`                     | Dampens and filters exterior sound, from open air to indoors | 0       |
| `music`, `ambience`, `effects` | Independent mix levels                                       | 1       |
| `volume`                       | Overall level                                                | 1       |

Levels run from 0 to 1. The example accepts the [ecology](ecology.md) climate directly. Signed wind runs from −1 to 1 with positive gusts to the right. The night and interior fields also accept booleans. Set `score: null` when creating a soundscape to use only ambience and effects. Use `sound.stop()` to silence all voices and rewind the score, for example when entering a pause menu. Resume with `update`. Call `sound.dispose()` when leaving the game. It permanently stops this instance and disconnects its nodes. The game can then close its web context.

## World sounds

```js
sound.step('wood') // Call once per footfall.
sound.play('door', { x: 140, y: 96, outside: true })
sound.note({ wave: 'triangle', hz: 330, to: 495, duration: 0.3 }, { x: 120 })
```

The optional second argument takes `x`, `y`, `range` (240 pixels), `volume` (1) and `outside` (false). Missing coordinates use the listener's position. Horizontal offset pans left or right, and level falls linearly with two-dimensional distance. A one-shot uses the position when triggered. Water follows listener movement and always counts as outside. Music stays clear indoors.

- `step(surface, options)` layers an alternating impact with filtered noise. Surfaces are `grass`, `dirt`, `mud`, `ice`, `stone`, `wood`, `metal`, `sand`, `snow` and `water`. Unrecognized surfaces use dirt.
- `play(cue, options)` accepts `pickup`, `jump`, `land`, `door`, `locked` or `talk`.
- `note(tone, options)` plays a custom tone on the effects channel.
- `call(animal, options)` plays the voice of an `owl`, `gull`, `songbird`, `frog`, `fox`, `deer`, `cat` or `hare` on the ambience channel. It counts as outside and carries 420 pixels unless the options say otherwise. The notes belong to the chord of the bar and come in on the next eighth, so an animal sings with the score instead of over it. With a score of your own, calls stay on one steady chord. A call that would sound over another one returns false, and so does a name without a voice.

These calls return true when a command was submitted. Missing output, a suspended web context, a muted effect, an invalid tone or a source out of range returns false. The native bridge is one-way, so submission cannot confirm hardware playback.

## Games on the shell

Both players import one mapping from the simulation, so a world sounds the same in the browser and on the desktop. Each presented frame sets these fields.

| Field       | Source                                                                                                  |
| ----------- | ------------------------------------------------------------------------------------------------------- |
| `night`     | The hour, ramping through dusk and dawn as the sky does. A climate that overrides night holds it        |
| `rain`      | `rainIntensity` while the weather is `rain`                                                             |
| `wind`      | The [ecology](ecology.md) climate's signed wind, or a light breeze that strengthens in rain             |
| `interior`  | 1 in an interior region, 0.6 in one with the `cave` backdrop, 0 outdoors                                |
| `water`     | The nearest water volume within 360 pixels, the player's own while swimming, or surf by an `ocean` view |
| `intensity` | Running speed, easing in quickly and out slowly                                                         |

The backdrop scales the wind: `peaks`, `ocean` and `dunes` blow harder, `woods` less and rooms very little. A footfall sounds every 44 pixels walked on the ground and every 64 swum, and a landing strikes harder. A door, a load or a region change starts the count again.

| Ground                                           | Footstep |
| ------------------------------------------------ | -------- |
| A surface with `style: "deck"`                   | `wood`   |
| `style: "stone"` or a solid volume               | `stone`  |
| Any other floor in an interior region            | `wood`   |
| Any other floor in a `cave` interior             | `stone`  |
| Outdoor ground under ecology snow cover over 0.4 | `snow`   |
| Outdoor ground with ecology wetness over 0.5     | `mud`    |
| Other outdoor ground                             | `dirt`   |
| Water                                            | `water`  |

Animals of the [ecology](ecology.md) are heard at the place where they are, quieter with distance and to their own side. Every three seconds at most one of those within 420 pixels gets a chance, so calls are seldom and never on top of one another. An animal that is asleep, on its guard or running away is silent, and all of them are while somebody talks to the player.

| Voice                 | When it is likely                                                  |
| --------------------- | ------------------------------------------------------------------ |
| `owl`                 | Whenever it is awake, which is at night                            |
| `gull`                | By day, and less in rain                                           |
| `songbird`            | Most of all in the first three hours it is up, and never in rain   |
| `frog`                | In rain and while the ground is still wet, and now and then if not |
| `fox`                 | A little after it gets up, then hardly ever                        |
| `cat`, `deer`, `hare` | Hardly ever                                                        |

A species sounds like its body unless its `call` names another voice. `"call": "none"` keeps it silent, and so does a name that is none of the eight, with a warning. Wings clap when a bird is put to flight.

Jumps play `jump`. A splash plays a water step with a burst of spray on the way in. Bobbing back under within 1.2 seconds makes only the step. A prompt plays `locked`, `door` or `pickup`, and a conversation plays `talk` when it opens and on each reply. The shell starts sound with the press that starts the game and stops it on pause, when the page is hidden and with its sound switch. A browser may hold sound silent when a controller starts the game. The switch shows it as off, and one press turns it on. The native player stops it on pause, when the window loses focus and with M, which it remembers.

A custom game can reuse the mapping. `soundtrack(simulation, context)` from `@hermretro/hermatic-engine/shell` returns `update()` for each frame, `event(event)` for the simulation's `onEvent`, `action(action)` for each used prompt, `stop()` and `dispose()`. Omit the context in the native player. A native entry can import them from `@hermretro/hermatic-engine/shell/sound`, which loads no DOM code. `groundAt(simulation)` returns the footstep material under the player.

## Write a score

The default eight-bar score combines a bass line, sustained fifths, a melody and movement layers. Supply a function to replace it, or call the exported `defaultScore` and add notes. The function receives the zero-based eighth-note index, current state and seconds per eighth note. Treat state as read-only. Custom fields passed to `update` are available here. The tempo is fixed at creation, from 30 to 240 BPM.

```js
function score(tick, state, eighth) {
  if (tick % 2) return []
  const hz = [220, 330, 392, 294][(tick / 2) % 4]
  const notes = [{ hz, wave: 'triangle', duration: 1.8 * eighth, gain: 0.07 }]
  if (state.intensity > 0.4) {
    notes.push({ hz: hz / 2, wave: 'square', cutoff: 750, duration: eighth, gain: 0.03 })
  }
  return notes
}

const sound = createSoundscape({ context, bpm: 96, score })
```

Return an array of up to 16 tones per tick. Other return values count as rests. The same fields work with `sound.note`.

| Tone field | Meaning                                             | Default            |
| ---------- | --------------------------------------------------- | ------------------ |
| `wave`     | `sine`, `triangle`, `square`, `sawtooth` or `noise` | `sine`             |
| `hz`, `to` | Start and end pitch in Hz, above 0 through 20000    | 440, same as start |
| `duration` | Total length in seconds, 0.01 to 8                  | 0.25               |
| `attack`   | Seconds to peak, then a linear fade to silence      | 0.008              |
| `delay`    | Seconds before onset, up to 2 including lookahead   | 0                  |
| `gain`     | Peak level from 0 to 1                              | 0.08               |
| `pan`      | Stereo offset from −1 to 1                          | 0                  |
| `cutoff`   | Low-pass cutoff in Hz                               | 18000              |

Both outputs cap playback at 32 scheduled or active tones plus three continuous ambience sources. New tones replace the oldest first. Use modest gains for chords. Web Audio and native filters and oscillators differ slightly.

## Native host

Keep one `hermatic_audio::Audio::new()` for the game. Install `globalThis.__hermaticAudio` before evaluating game code and pass its single JSON string to `Audio::play(&mut self, json: &str)`. The first mix or note starts a worker that opens the default CPAL device. It requests 512 frames within advertised limits and falls back to the device default. Missing or lost output retries after 250 ms, doubling up to 8 seconds. Parsing happens on the game thread and a bounded queue feeds the audio callback. The player drops notes queued for more than 250 ms to avoid replaying old sounds after recovery. Dropping `Audio` signals the worker to release the stream and exit.
