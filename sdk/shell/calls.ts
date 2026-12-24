import type { Call, Soundscape } from '../../engine/core/soundscape.js'
import { seedOf } from '../ecology/life.ts'
import type { Animal, EcologyFrame } from '../ecology/types.ts'
import { mix } from '../simulation/environment.ts'
import { HZ, type Simulation } from '../simulation/types.ts'
import { natures, speciesOf } from '../world/species.ts'

/** How far an animal carries. */
const earshot = 420
/** Seconds between one chance to be heard and the next. */
const turn = 3
const quiet = new Set<Animal['activity']>(['rest', 'flee', 'alert', 'approach'])

interface Moment {
  /** Hours since the animal got up. */
  up: number
  raining: boolean
  wetness: number
}

// How likely each voice is to be heard in one turn, from an animal that is up and at ease.
const moods: Record<Call, (at: Moment) => number> = {
  owl: () => 0.3,
  gull: ({ raining }) => (raining ? 0.08 : 0.25),
  songbird: ({ up, raining }) => (raining ? 0 : up < 3 ? 0.75 : 0.12),
  frog: ({ raining, wetness }) => (raining || wetness > 0.25 ? 0.6 : 0.12),
  fox: ({ up }) => (up < 2 ? 0.1 : 0.03),
  deer: () => 0.04,
  cat: () => 0.05,
  hare: () => 0.02,
}

/** The animal heard in one turn of the clock and its voice, or undefined for a moment of quiet. */
export function callerIn(sim: Simulation, life: EcologyFrame, slot: number) {
  const { environment, map } = sim
  const { hour } = environment
  let best: { animal: Animal; call: Call } | undefined
  let luck = 1
  for (const animal of life.fauna) {
    if (quiet.has(animal.activity)) continue
    const { call, hours } = speciesOf(map.world, animal.species)
    if (!Object.hasOwn(moods, call)) continue
    const chance = moods[call as Call]({
      up: (hour - hours[0] + 24) % 24,
      raining: environment.weather === 'rain',
      wetness: life.climate.wetness,
    })
    const roll = mix(seedOf(map.world.seed, animal.id), slot) / 0x100000000 / chance
    if (roll < luck) [luck, best] = [roll, { animal, call: call as Call }]
  }
  return best
}

/** Lets the animals within earshot be heard, one at a time and seldom. */
export function chorus(sim: Simulation, sound: Soundscape) {
  let heard = -1
  let seen = sim.tick

  // Wings clap as a bird breaks from cover.
  function startle(life: () => EcologyFrame) {
    for (const { kind, id, x, y, tick } of sim.disturbances) {
      if (kind !== 'flush' || tick <= seen) continue
      const bird = life().fauna.find((animal) => animal.id === id)
      if (!bird || !natures[bird.body].flies) continue
      for (const delay of [0, 0.09, 0.17, 0.24])
        sound.note(
          { wave: 'noise', cutoff: 900, attack: 0.02, duration: 0.06, gain: 0.05, delay },
          { x, y, range: earshot },
        )
    }
    seen = sim.tick
  }

  return function listen() {
    if (!sim.ecology) return
    const { x, y, region } = sim.player
    let frame: EcologyFrame | undefined
    const life = () =>
      (frame ??= sim.ecology!.sample(
        { left: x - earshot, top: y - earshot, right: x + earshot, bottom: y + earshot },
        region,
      ))
    startle(life)
    const slot = Math.floor(sim.tick / (turn * HZ))
    if (slot === heard) return
    heard = slot
    // Nobody talks over the player's conversation, animals included.
    const caller = sim.speaker ? undefined : callerIn(sim, life(), slot)
    if (caller) sound.call(caller.call, { x: caller.animal.x, y: caller.animal.y, range: earshot })
  }
}
