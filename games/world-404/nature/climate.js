import { clamp, lerp } from '../../../engine/core/math.js'
import { ramp } from '../../../engine/core/geometry.js'

export const dayLength = 1800
export const sunsetHour = 17.5
export const weatherTypes = ['clear', 'rain', 'storm', 'fog', 'snow', 'wind']
export const phenomena = [
  'meteors',
  'aurora',
  'swarm',
  'rainbow',
  'migration',
  'white-stag',
  'bloom',
  'solar-eclipse',
  'lunar-eclipse',
]
const fronts = ['clear', 'rain', 'fog', 'wind', 'storm', 'clear', 'fog', 'rain', 'wind']
const S = Math.sin
const windowAt = (hour, start, end) =>
  ramp(hour, start, start + 0.12) * (1 - ramp(hour, end - 0.12, end))

// Fronts cross one district every 24 seconds. The high passes turn rain to snow.
export function climate(seconds, index, zone = {}, preview = {}, distance = index - 1) {
  const hours = sunsetHour + (seconds * 24) / dayLength
  const day = Math.floor(hours / 24),
    hour = hours % 24
  const night = 1 - ramp(hour, 4.8, 7) + ramp(hour, 17.5, 19.7)
  const high = index >= 4
  const phase = (seconds + 1260 + 36 - distance * 24) / 70
  const slot = Math.floor(phase)
  const p = phase - slot
  const forced = preview.weather && preview.weather !== 'auto'
  const front = (slot) => {
    const type = fronts[((slot % 9) + 9) % 9]
    if (forced) return preview.weather
    if (zone.weather && zone.weather !== 'auto' && slot % 2 !== 0) return zone.weather
    return high && (type === 'rain' || type === 'storm') ? 'snow' : type
  }
  const weather = front(slot),
    last = front(slot - 1)
  const strength = forced ? 1 : ramp(p, 0, 0.14) * (1 - ramp(p, 0.85, 1))
  const rain = weather === 'rain' || weather === 'storm' ? strength : 0
  const snow = weather === 'snow' ? strength : 0
  // Dampness and settled snow outlast the last falling drops or flakes.
  const wet = Math.max(
    rain,
    last === 'rain' || last === 'storm' ? 1 - ramp(p, 0, 0.6) : 0,
    weather === 'rain' || weather === 'storm' ? ramp(p, 0.14, 0.65) : 0,
  )
  const cover = Math.max(
    weather === 'snow' ? (forced ? 1 : ramp(p, 0, 0.62)) : 0,
    last === 'snow' ? 1 - ramp(p, 0, 0.82) : 0,
  )
  const fog = weather === 'fog' ? strength : rain * 0.33
  const gust = weather === 'wind' || weather === 'storm' ? strength : 0
  const wind =
    (0.27 + 0.16 * S(seconds * 0.49 + distance + 1) + 0.09 * S(seconds * 1.35)) *
    (1 + gust * 5 + snow * 2)
  const flash = weather === 'storm' ? strength * Math.max(0, 1 - ((seconds + index * 5) % 17) / 0.85) : 0
  let event = '',
    power = 0
  function show(name, amount) {
    if (amount > 0) {
      event = name
      power = amount
    }
  }
  if (wet > 0 && !rain && night < 0.5) show('rainbow', wet)
  if (index === 0) {
    show('swarm', windowAt(hour, 19, 21.6))
    show('white-stag', windowAt(hour, 5.4, 6.4))
  }
  if (index === 3 || index === 1) show('bloom', windowAt(hour, 0.6, 2))
  if (high) show('aurora', windowAt(hour, 20.4, 22.6))
  if (index !== 3) show('migration', windowAt(hour, 6.8, 7.45))
  show('meteors', windowAt(hour, 22.85, 23.95))
  if (day % 3 === 1) show('solar-eclipse', windowAt(hour, 11.6, 12.4))
  if (day % 3 === 2) show('lunar-eclipse', windowAt(hour, 2.7, 3.55))
  if (zone.event && zone.event !== 'auto') {
    const at = ['solar-eclipse', 'rainbow', 'migration', 'white-stag'].includes(zone.event) ? 10 : 21
    show(zone.event, windowAt(hour, at, at + 1.4))
  }
  if (preview.event && preview.event !== 'auto') {
    event = preview.event
    power = 1
  }
  const darkness = Math.max(night, event === 'solar-eclipse' ? power * 0.85 : 0)
  const sun = clamp((hour - 5) / 14, 0, 1)
  return {
    hour,
    day,
    weather,
    night,
    darkness,
    wind,
    gust,
    wet,
    rain,
    snow,
    cover,
    fog,
    flash,
    strength,
    event,
    power,
    shadow: lerp(0.9, -0.9, night > 0.55 ? ((hour + 6) % 24) / 12 : sun),
  }
}
