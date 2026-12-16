import { mix } from '../simulation/environment.ts'
import type { Climate, Environment } from '../simulation/types.ts'

export const seasons = Object.freeze(['spring', 'summer', 'autumn', 'winter'] as const)
export type Season = (typeof seasons)[number]

export interface ClimateOptions {
  seasonDays?: number
  /** Mid-season daily means, in degrees Celsius. */
  temperatures?: Partial<Record<Season, number>>
  /** Probability of a wet front in each six-hour block. */
  precipitation?: Partial<Record<Season, number>>
}

export interface SeasonalClimate extends Climate {
  season: Season
  seasonProgress: number
  temperature: number
  weather: 'clear' | 'rain' | 'snow'
  snowIntensity: number
  /** Signed strength, positive blows right. */
  wind: number
  wetness: number
  snow: number
  ice: number
}

export function seasonAt(day: number, days: number) {
  return seasons[((Math.floor(day / days) % 4) + 4) % 4]
}

// Engines can differ in the last bits of transcendental functions. Round
// before freeze and cover thresholds so those bits cannot change a route.
function stable(n: number) {
  return Math.round(n * 1e9) / 1e9 || 0
}

function unit(n: number) {
  return Math.min(1, Math.max(0, n))
}

function lerp(a: number, b: number, t: number) {
  return a + (b - a) * t
}

/** A simulation climate provider and a random-access forecast share one calendar. */
export function createClimate(seed: number, options: ClimateOptions = {}) {
  const days = options.seasonDays ?? 7
  const means = { spring: 10, summer: 23, autumn: 11, winter: -8, ...options.temperatures }
  const chances = { spring: 0.42, summer: 0.18, autumn: 0.35, winter: 0.46, ...options.precipitation }
  if (!Number.isSafeInteger(seed) || !Number.isSafeInteger(days) || days < 1)
    throw RangeError('Climate requires an integer seed and a positive whole season length')
  for (const s of seasons) {
    if (!Number.isFinite(means[s]) || Math.abs(means[s]) > 100 || unit(chances[s]) !== chances[s])
      throw RangeError('Invalid climate for ' + s)
  }

  function sky(day: number, hour: number) {
    const epoch = Math.floor(day / days)
    const index = ((epoch % 4) + 4) % 4
    const season = seasons[index]
    const progress = (day - epoch * days + hour / 24) / days
    const neighbor = seasons[(index + (progress < 0.5 ? 3 : 1)) % 4]
    const mean = lerp(means[season], means[neighbor], Math.abs(progress - 0.5))
    const block = day * 4 + Math.floor(hour / 6)
    const front = mix(seed, block)
    const t = (hour % 6) / 6
    const wind = lerp(mix(front, 1), mix(mix(seed, block + 1), 1), t) / 0x80000000 - 1
    const temperature = stable(mean + 4 * Math.cos(((hour - 14) * Math.PI) / 12) + wind * 2)
    const strength =
      front / 0x100000000 < chances[season]
        ? Math.min(1, t * 6, (1 - t) * 6) * (0.4 + (mix(front, 2) / 0x100000000) * 0.6)
        : 0
    return {
      season,
      seasonProgress: progress,
      temperature,
      wind,
      rainIntensity: temperature > 0 ? strength : 0,
      snowIntensity: temperature <= 0 ? strength : 0,
    }
  }

  // Reconstruct two days of drying, meltwater and freezing. A direct seek has
  // exactly the same warm-up as a visit after thousands of consecutive ticks.
  function ground(hour: number) {
    let wetness = 0,
      snow = 0,
      ice = 0
    for (let age = 48; age > 0; age--) {
      const h = hour - age
      const { temperature, rainIntensity, snowIntensity } = sky(
        Math.floor(h / 24),
        (((h % 24) + 24) % 24) + 0.5,
      )
      const heat = Math.max(0, temperature)
      const melt = Math.min(snow, heat / 100)
      snow = unit((snow - melt) * 0.97 + snowIntensity * 0.22)
      wetness = unit(wetness * 0.92 + rainIntensity * 0.3 + melt - heat / 1200)
      ice = unit(ice * 0.96 - temperature / 100)
    }
    return { snow, wetness, ice }
  }

  // A forecast panel can look ahead a day each frame without evicting the
  // live hour. All entries are immutable and independent of query order.
  const cache = new Map<number, ReturnType<typeof ground>>()
  function conditions(at: number) {
    const hit = cache.get(at)
    if (hit) return hit
    const result = ground(at)
    if (cache.size >= 64) cache.delete(cache.keys().next().value!)
    cache.set(at, result)
    return result
  }

  return ({ day, hour }: Pick<Environment, 'day' | 'hour'>): SeasonalClimate => {
    const at = day * 24 + Math.floor(hour)
    if (
      !Number.isSafeInteger(day) ||
      day < 0 ||
      !Number.isSafeInteger(at + 1) ||
      !Number.isFinite(hour) ||
      hour < 0 ||
      hour >= 24
    )
      throw RangeError('Invalid climate time')
    const start = conditions(at)
    const end = conditions(at + 1)
    const t = hour % 1
    const current = sky(day, hour)
    return {
      ...current,
      weather: current.rainIntensity ? 'rain' : current.snowIntensity ? 'snow' : 'clear',
      night: hour < 6 || hour >= 18,
      tide: 1 - Math.abs((hour % 12) - 6) / 6,
      wetness: stable(lerp(start.wetness, end.wetness, t)),
      snow: stable(lerp(start.snow, end.snow, t)),
      ice: stable(lerp(start.ice, end.ice, t)),
    }
  }
}
