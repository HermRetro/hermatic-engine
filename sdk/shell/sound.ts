import {
  createSoundscape,
  type Cue,
  type Place,
  type Surface as Material,
} from '../../engine/core/soundscape.js'
import { speed } from '../../engine/physics/collision.js'
import { HZ, type Action, type Simulation, type SimulationEvent } from '../simulation/index.ts'
import { flightsOf, walked as walks } from '../world/flights.ts'
import type { Region } from '../world/types.ts'
import { chorus } from './calls.ts'

export type { Material }

// Feet fall every 44 pixels walked and every 64 swum. A larger jump is a load or door.
const stride = 44
const stroke = 64
// Hands and feet land every few rungs, and each foot on every other tread.
const rung = 18
const hearing = 360
const teleport = 64
// A swimmer bobbing at the surface sprays once, on the way in.
const spray = 1.2 * HZ
const unit = (n: number) => Math.min(1, Math.max(0, n))

// Open air carries more wind on a coast or a summit than in a wood.
const exposure: Record<NonNullable<Region['backdrop']>, number> = {
  lake: 1,
  ocean: 1.35,
  woods: 0.8,
  peaks: 1.55,
  dunes: 1.25,
  cabin: 0.3,
  cave: 0.2,
}

/** The material underfoot: deck is wood, stone and solids are stone, and other ground is earth. */
export function groundAt(sim: Simulation): Material {
  const { map, player } = sim
  if (player.water) return 'water'
  const region = map.regions.get(player.region)!
  const climb = player.climb && flightsOf(map).get(player.climb.link)
  if (climb) return climb.via === 'steps' ? 'stone' : 'wood'
  const surface = player.ground === null ? undefined : map.surfaces.get(player.ground)
  if (surface?.style === 'deck') return 'wood'
  if (surface?.style === 'stone' || (player.ground !== null && !surface)) return 'stone'
  if (region.kind === 'interior') return region.backdrop === 'cave' ? 'stone' : 'wood'
  const sky = climateAt(sim)
  if (sky && sky.snow > 0.4) return 'snow'
  if (sky && sky.wetness > 0.5) return 'mud'
  return 'dirt'
}

function climateAt(sim: Simulation) {
  const { x, y, region } = sim.player
  return sim.ecology?.sample({ left: x, right: x, top: y, bottom: y }, region).climate
}

// The nearest water volume in hearing, or the one the player swims in.
function waterAt(sim: Simulation, region: Region): number | Place {
  const { x, y } = sim.player
  if (sim.player.water) return { x, y, range: hearing, volume: 0.9 }
  let best: Place | undefined
  let distance = hearing
  const near = { left: x - hearing, right: x + hearing, top: y - hearing, bottom: y + hearing }
  for (const { kind, bounds } of sim.map.volumesIn(region.id, near)) {
    if (kind !== 'water') continue
    const wx = Math.min(bounds.right, Math.max(bounds.left, x))
    const d = Math.hypot(wx - x, bounds.top - y)
    if (d >= distance) continue
    distance = d
    best = { x: wx, y: bounds.top, range: hearing, volume: 0.75 }
  }
  return best ?? (region.kind === 'outdoor' && region.backdrop === 'ocean' ? 0.45 : 0)
}

/** The soundscape cue for a prompt. A conversation sounds when the story opens it. */
export function actionCue(action: Action): Cue | undefined {
  if (action.locked) return 'locked'
  if (action.to) return 'door'
  if (action.story?.type !== 'talk') return 'pickup'
}

export interface Soundtrack {
  /** Follow the simulation once per presented frame. */
  update(): void
  event(event: SimulationEvent): void
  action(action: Action): void
  /** Silence every voice. The next update starts again. */
  stop(): void
  dispose(): void
}

/**
 * Drive the adaptive soundscape from a simulation: hour, weather, wind, walls,
 * nearby water, animals, running and footsteps. Pass a running context on the web, or
 * omit it to use the native audio bridge.
 */
export function soundtrack(sim: Simulation, context?: AudioContext): Soundtrack {
  const sound = createSoundscape({ context, bpm: 84 })
  const listen = chorus(sim, sound)
  let last: { tick: number; region: string; x: number; y: number } | undefined
  let walked = 0
  let intensity = 0
  let splashed = -spray

  function update() {
    const { player, environment } = sim
    const region = sim.map.regions.get(player.region)!
    const ticks = last ? sim.tick - last.tick : 0
    if (last && ticks === 0) return
    const seconds = Math.min(0.1, Math.max(0, ticks) / HZ)
    const sky = climateAt(sim)
    const outdoor = region.kind === 'outdoor'
    const motion = unit(Math.abs(player.vx) / speed)
    intensity += (motion - intensity) * (1 - Math.exp(-seconds * (motion > intensity ? 5 : 2)))
    const rain = environment.weather === 'rain' ? unit(environment.rainIntensity) : 0
    const wind =
      (sky?.wind ?? 0.15 + 0.3 * rain) * exposure[region.backdrop ?? (outdoor ? 'lake' : 'cabin')]
    sound.update(seconds, {
      x: player.x,
      y: player.y,
      intensity,
      night: environment.darkness,
      wind,
      rain,
      water: waterAt(sim, region),
      interior: outdoor ? 0 : region.backdrop === 'cave' ? 0.6 : 1,
      volume: 0.52,
      music: 0.76,
      ambience: 0.53,
      effects: 0.8,
    })

    listen()

    // Count real travel. A region change, a load or a door crossing is no stride.
    const dx = last ? player.x - last.x : 0
    const dy = last ? player.y - last.y : 0
    if (!last || ticks < 0 || last.region !== player.region || Math.hypot(dx, dy) > teleport) walked = 0
    else if (player.climb) {
      // A rope, a vine or a lift is climbed without a footfall.
      const { via } = flightsOf(sim.map).get(player.climb.link)!
      if (via === 'ladder' || walks(via)) walked = pace(walked + Math.hypot(dx, dy), rung)
    } else if (player.water) walked = pace(walked + Math.hypot(dx, dy), stroke)
    else if (player.ground !== null) walked = pace(walked + Math.abs(dx), stride)
    last = { tick: sim.tick, region: player.region, x: player.x, y: player.y }
  }

  function pace(distance: number, interval: number) {
    if (distance < interval) return distance
    sound.step(groundAt(sim), { volume: 0.43 })
    return distance % interval
  }

  return {
    update,
    event(event) {
      if (event.type === 'jump') sound.play('jump')
      else if (event.type === 'land') {
        sound.step(groundAt(sim), { volume: 0.83 })
        walked = 0
      } else if (event.type === 'splash') {
        sound.step('water', { volume: 0.9 })
        const bob = event.tick >= splashed && event.tick - splashed < spray
        splashed = event.tick
        if (!bob) sound.note({ wave: 'noise', hz: 148, cutoff: 1250, duration: 0.68, gain: 0.065 })
      } else if (event.type === 'story' && ['talk', 'choose'].includes(event.command.type))
        sound.play('talk')
    },
    action(action) {
      const cue = actionCue(action)
      if (cue) sound.play(cue)
    },
    stop() {
      sound.stop()
      last = undefined
      walked = intensity = 0
    },
    dispose: sound.dispose,
  }
}
