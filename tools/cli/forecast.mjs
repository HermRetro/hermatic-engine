import { createClimate, ecologyOf } from '../../lib/ecology/index.js'
import { calendar } from '../../lib/simulation/environment.js'
import { ProjectError } from '../problem.mjs'

// Four looks an hour find any shower long enough to notice.
const looks = 96
// How far ahead to look for the next rain or snow.
const furthest = 60
const round = (n) => Math.round(n * 100) / 100

function whole(value, name, low, high) {
  const n = Number(value)
  if (!Number.isInteger(n) || n < low || n > high)
    throw new ProjectError(`Expected ${name} from ${low} to ${high}`)
  return n
}

/** The weather of any day and hour, exactly as the game has it. */
export function skyOf(map, { climate, daySeconds, ...hooks } = {}) {
  const ecology = ecologyOf(map.world, hooks.ecology)
  const seasonal = ecology && createClimate(map.world.seed, ecology)
  const { environment, update, waitTicks } = calendar(
    map.world.seed,
    daySeconds,
    climate ?? seasonal ?? undefined,
  )
  return (day, hour) => {
    // The clock counts whole ticks, so keep a moment before midnight on its own day.
    update(day * waitTicks(24) + Math.min(waitTicks(24) - 1, Math.round((hour / 24) * waitTicks(24))))
    const { weather, rainIntensity } = environment
    const sky = seasonal?.({ day, hour })
    return {
      weather,
      intensity: weather === 'snow' ? (sky?.snowIntensity ?? 1) : rainIntensity,
      ...(sky && {
        season: sky.season,
        temperature: Math.round(sky.temperature),
        wetness: round(sky.wetness),
        snow: round(sky.snow),
        wind: round(sky.wind),
      }),
    }
  }
}

function spellsOf(sky, day) {
  const spells = []
  const look = 24 / looks
  for (let i = 0; i < looks; i++) {
    const hour = i * look
    const { weather, intensity } = sky(day, hour)
    if (weather === 'clear') continue
    const last = spells.at(-1)
    // Where one front follows on another the sky clears for a moment that nobody would notice.
    if (last?.weather === weather && hour - last.to <= look) {
      last.to = hour + look
      last.strength = Math.max(last.strength, round(intensity))
    } else spells.push({ weather, from: hour, to: hour + look, strength: round(intensity) })
  }
  return spells
}

/** Every spell of weather over some days, and when rain and snow come next. */
export function forecast(map, options, { day = 0, days = 7, hours } = {}) {
  day = whole(day, 'day', 0, 1_000_000)
  days = whole(days, 'days', 1, 60)
  if (hours && !(hours.length >= 1 && hours.length <= 24 && hours.every((h) => h >= 0 && h < 24)))
    throw new ProjectError('Expected 1–24 hours in [0, 24)')
  const sky = skyOf(map, options)
  const listed = Array.from({ length: days }, (_, i) => {
    const { season } = sky(day + i, 12)
    const [low, high] = [3, 15].map((hour) => sky(day + i, hour).temperature)
    return {
      day: day + i,
      ...(season && { season, temperature: [low, high] }),
      spells: spellsOf(sky, day + i),
      ...(hours && { at: hours.map((hour) => ({ hour, ...sky(day + i, hour) })) }),
    }
  })
  const next = {}
  for (let i = 0; i < furthest && !(next.rain && next.snow); i++)
    for (const { weather, from } of listed[i]?.spells ?? spellsOf(sky, day + i))
      if (weather === 'rain' || weather === 'snow') next[weather] ??= { day: day + i, hour: from }
  return { days: listed, next: { rain: next.rain ?? null, snow: next.snow ?? null } }
}
