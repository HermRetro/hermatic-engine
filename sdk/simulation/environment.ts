import { HZ, type Environment, type SimulationOptions } from './types.ts'

// Fold both halves of safe integers before hashing. Culling an actor never advances an RNG.
export function mix(seed: number, key: number) {
  const highSeed = Math.floor(seed / 0x100000000)
  const highKey = Math.floor(key / 0x100000000)
  let value =
    (seed ^
      Math.imul(highSeed, 0x85ebca6b) ^
      Math.imul(key, 0x9e3779b9) ^
      Math.imul(highKey, 0xc2b2ae35)) >>>
    0
  value = Math.imul(value ^ (value >>> 16), 0x7feb352d)
  value = Math.imul(value ^ (value >>> 15), 0x846ca68b)
  return (value ^ (value >>> 16)) >>> 0
}

/** A seed of its own for each name, from the seed of the world. */
export function seedOf(world: number, id: string) {
  let seed = world
  for (const c of id) seed = mix(seed, c.codePointAt(0)!)
  return seed
}

/** The hours of the night, from dusk to dawn. */
export const nightHours = [18, 6] as const
export const dark = (hour: number) => during(nightHours, hour)

// How dark the hour is, easing over the two hours around six.
export const twilight = (hour: number) => Math.min(1, Math.max(0, (Math.abs(hour - 12) - 5) / 2))

// Low water falls at midnight and noon, high water at six.
export const tideAt = (hour: number) => 1 - Math.abs((hour % 12) - 6) / 6

// A window whose start is later than its end runs through midnight.
export const during = ([start, end]: readonly number[], hour: number) =>
  start < end ? hour >= start && hour < end : hour >= start || hour < end

export function calendar(seed: number, daySeconds = 240, climate?: SimulationOptions['climate']) {
  const period = Math.round(daySeconds * HZ)
  if (!Number.isSafeInteger(period) || period < 24) throw Error('A day must span at least 24 ticks')
  const environment: Environment = {
    day: -1,
    hour: 0,
    night: true,
    darkness: 1,
    weather: 'clear',
    rainIntensity: 0,
    tide: 0,
  }
  const candidate = climate ? { ...environment } : environment
  let start = 0
  let end = 0
  const fade = Math.max(1, period / 96)

  function update(clock: number) {
    const day = Math.floor(clock / period)
    const time = clock % period
    const hour = (time / period) * 24
    let nextStart = start,
      nextEnd = end
    if (day !== environment.day) {
      const daily = mix(seed, day)
      const length = Math.round((2 + (daily % 7)) * (period / 24))
      nextStart = Math.floor((mix(daily, 1) / 0x100000000) * (period - length + 1))
      nextEnd = nextStart + length
    }
    candidate.day = day
    candidate.hour = hour
    candidate.night = dark(hour)
    candidate.darkness = twilight(hour)
    const wet = time >= nextStart && time < nextEnd
    candidate.weather = wet ? 'rain' : 'clear'
    candidate.rainIntensity = wet
      ? Math.min(1, (time - nextStart + 1) / fade, (nextEnd - time) / fade)
      : 0
    candidate.tide = tideAt(hour)
    if (climate) {
      const overrides = climate(candidate)
      if (overrides.night !== undefined && holds(climate, overrides.night))
        candidate.darkness = Number(overrides.night)
      candidate.night = overrides.night ?? candidate.night
      candidate.weather = overrides.weather ?? candidate.weather
      candidate.tide = overrides.tide ?? candidate.tide
      candidate.rainIntensity =
        candidate.weather === 'rain'
          ? (overrides.rainIntensity ?? (wet ? candidate.rainIntensity : 1))
          : 0
    }
    // Publish only after a custom provider has completed successfully.
    if (climate) Object.assign(environment, candidate)
    start = nextStart
    end = nextEnd
  }

  // A climate that calls for the same night twelve hours away does not follow the clock.
  function holds(climate: NonNullable<SimulationOptions['climate']>, night: boolean) {
    const { hour, darkness } = candidate
    if (night !== dark(hour)) return true
    if (darkness === 0 || darkness === 1) return false
    const opposite = (hour + 12) % 24
    return (
      climate({ ...candidate, hour: opposite, night: !night, darkness: 1 - darkness }).night === night
    )
  }

  function setHour(hour: number) {
    if (!Number.isFinite(hour) || hour < 0 || hour >= 24) throw Error('Hour must be in [0, 24)')
    const clock =
      Math.max(0, environment.day) * period + Math.min(period - 1, Math.round((hour / 24) * period))
    update(clock)
    return clock
  }

  function waitTicks(hours: number) {
    if (!Number.isFinite(hours) || hours < 0 || hours > 24) throw Error('Wait hours must be in [0, 24]')
    return Math.round((hours / 24) * period)
  }
  return { environment, update, setHour, waitTicks }
}
