import { design } from '../design.js'
import { regions, regionAt, floorAt, left, right } from '../atlas.js'
import { clamp } from '../../../engine/core/math.js'
import { span } from '../../../engine/core/geometry.js'
import { climate, dayLength, sunsetHour } from './climate.js'

export const habitatSizes = {
  fox: 19,
  rabbit: 14,
  frog: 9,
  owl: 17,
  bat: 12,
  fireflies: 14,
  butterfly: 9,
}
const homes = [
  ...regions.flatMap((r) => r.stags.map((x) => ['stag', x])),
  ...regions.flatMap((r) => r.kingfishers.map((x) => ['bird', x])),
  ...design.props.filter((p) => Object.hasOwn(habitatSizes, p.kind)).map((p) => [p.kind, p.x]),
  ['fox', -1910],
  ['fox', -955],
  ['fox', 6630],
  ['fox', 2840],
  ['rabbit', -2200],
  ['rabbit', -1280],
  ['rabbit', -325],
  ['rabbit', 750],
  ['rabbit', 2730],
  ['rabbit', 7170],
  ['owl', -1430],
  ['owl', -720],
  ['owl', 3320],
  ['owl', 7660],
  ['frog', 151],
  ['frog', 350],
  ['frog', 1041],
  ['frog', 1309],
  ['bat', 960],
  ['bat', 1140],
  ['bat', 4190],
  ['bat', 4945],
  ['bat', 5020],
  ['bat', 5590],
  ['bat', 5980],
  ['fireflies', -1780],
  ['fireflies', -1360],
  ['fireflies', -570],
  ['fireflies', 404],
  ['fireflies', 1155],
  ['butterfly', -910],
  ['butterfly', -335],
  ['butterfly', 420],
  ['butterfly', 670],
  ['butterfly', 2220],
  ...[-1290, 601, 3200, 4860, 6740, 9150].map((x) => ['white-stag', x]),
]
function population() {
  const groups = regions.map(() => [])
  for (const [kind, home] of homes) {
    groups[regionAt(home)].push({
      kind,
      home,
      x: home,
      y: floorAt(home),
      dir: -1,
      alarm: 0,
      mode: 'rest',
      speed: 0,
      age: 0,
    })
  }
  return groups
}
export function worldState(options = {}) {
  const state = { ticks: 0, offset: 0, animals: population(), zones: [], preview: {}, seconds: 0 }
  setTime(state, options)
  return state
}
// The same moving front supplies a strip of rain, the ground below it and
// a nearby secret. Sample by distance without moving the celestial clock.
export function forecastAt(w, x) {
  const i = regionAt(x),
    r = regions[i]
  const across = (x / span - r.start) / r.profile.length
  return climate(w.seconds, i, design.climate?.[r.id], w.preview, i - 1.5 + across)
}
function updateClimate(w) {
  w.seconds = w.offset + w.ticks / 120
  for (const [i, r] of regions.entries())
    w.zones[i] = climate(w.seconds, i, design.climate?.[r.id], w.preview)
}
export function setTime(w, { hour = sunsetHour, weather = 'auto', event = 'auto' } = {}) {
  const now = w.offset + w.ticks / 120
  const target = ((hour - sunsetHour) * dayLength) / 24
  const skip = (((target - now) % dayLength) + dayLength) % dayLength
  if (skip < dayLength - 1e-6) w.offset += skip
  w.preview = { weather, event }
  updateClimate(w)
  for (const [i, animals] of w.animals.entries())
    for (const a of animals) routine(a, w.zones[i], null, w.seconds, 0)
}

function awake(kind, c) {
  const night = c.night > 0.55
  switch (kind) {
    case 'white-stag':
      return c.event === 'white-stag'
    case 'owl':
    case 'bat':
      return night
    case 'fireflies':
      return night || c.event === 'swarm'
    case 'butterfly':
      return !night && c.rain < 0.2 && c.snow < 0.2
    case 'frog':
      return c.wet > 0.1 || night
    case 'bird':
      return !night
    default:
      return true
  }
}
function routine(a, c, visitor, t, dt) {
  const { kind, home } = a
  const phase = t + home * 2
  const distance = visitor ? Math.hypot(visitor.x - a.x, visitor.y - a.y) : Infinity
  const flying = kind === 'bird' || kind === 'bat' || kind === 'owl'
  const deer = kind === 'stag' || kind === 'white-stag'
  a.age += dt
  if (!awake(kind, c)) {
    a.mode = 'sleep'
    a.x = home
    a.y = floorAt(home)
    a.alarm = 0
    return
  }
  const previous = a.mode
  const shy = deer ? 79 : kind === 'rabbit' ? 65 : 48
  if (distance < shy && a.alarm <= 0) {
    a.alarm = deer ? 1.95 : 1.4
    a.dir = visitor.x < a.x ? 1 : -1
  }
  a.alarm = Math.max(0, a.alarm - dt)
  let target = home,
    pace = 23,
    altitude = 0
  if (kind === 'bat' || kind === 'butterfly' || kind === 'fireflies') {
    a.mode = 'circle'
    target += Math.sin(phase * 0.87) * (kind === 'bat' ? 80 : 21)
    altitude = kind === 'bat' ? 89 + Math.sin(phase * 2) * 26 : 21 + Math.sin(phase * 2) * 10
    pace = 95
  } else if (flying) {
    a.mode = a.alarm ? 'scatter' : kind === 'owl' && Math.sin(phase * 0.24) > 0.12 ? 'hunt' : 'perch'
    altitude = kind === 'owl' ? 54 : home === 168 ? 44 : 0
    if (a.mode === 'scatter') {
      target += a.dir * 72
      altitude += 60
    } else if (a.mode === 'hunt') {
      target += Math.sin(phase * 0.65) * 96
      altitude = 30 + Math.sin(phase * 1.3) * 22
    }
    pace = 110
  } else if (a.alarm > 0) {
    a.mode = deer && a.alarm > 1.64 ? 'watch' : 'flee'
    if (kind === 'rabbit') target = home
    else target = a.x + (a.mode === 'watch' ? 0 : a.dir * 58)
    pace = deer ? 119 : 89
  } else if (kind === 'fox') {
    a.mode = c.night > 0.55 || Math.sin(phase * 0.21) > -0.32 ? 'hunt' : 'den'
    if (a.mode === 'hunt') target += Math.sin(phase * 0.28) * 115
    pace = 41
  } else {
    const roam = Math.sin(phase * 0.19)
    target += roam * (deer ? 62 : kind === 'rabbit' ? 34 : 14)
    a.mode = deer && Math.abs(roam) > 0.68 ? 'graze' : 'wander'
    pace = deer ? 15 : 18
  }
  const range = deer ? 205 : 125
  target = clamp(target, Math.max(left + 64, home - range), Math.min(right - 64, home + range))
  const dx = clamp(target - a.x, -pace * dt, pace * dt)
  if (!a.alarm && Math.abs(dx) > 0.015) a.dir = Math.sign(dx)
  a.x += dx
  a.speed = dt ? Math.abs(dx) / dt : 0
  if (previous !== a.mode) a.age = 0
  const floor = floorAt(a.x)
  const goal = floor - altitude
  a.y = flying && dt ? Math.min(floor, a.y + clamp(goal - a.y, -dt * 120, dt * 120)) : goal
}

// Nearby wildlife runs at 30 Hz. Distant habitats still follow the same clock
// at 1 Hz. A separate step counter keeps the world independent of display FPS.
export function advanceWorld(g) {
  const w = g.world
  w.ticks++
  if (w.ticks % 4) return
  if (w.ticks % 12 === 0) updateClimate(w)
  const visitor = g.room ? null : g.hero
  for (let i = 0; i < w.animals.length; i++) {
    for (const a of w.animals[i]) {
      const near = visitor && Math.abs(visitor.x - a.home) < 1200
      if ((!near || w.reduced) && w.ticks % 120) continue
      if (w.reduced) {
        routine(a, w.zones[i], null, w.seconds, 0)
        continue
      }
      routine(
        a,
        a.kind === 'frog' || a.kind === 'butterfly' ? forecastAt(w, a.home) : w.zones[i],
        near ? visitor : null,
        w.seconds,
        near ? 1 / 30 : 1,
      )
    }
  }
}
