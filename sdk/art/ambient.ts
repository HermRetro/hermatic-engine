import type { Disturbance } from '../ecology/types.ts'
import type { Season, SeasonalClimate } from '../ecology/climate.ts'
import { snowLine } from '../simulation/conditions.ts'
import type { Environment } from '../simulation/types.ts'
import { heightAt } from '../world/spatial.ts'
import { spans } from '../world/traits.ts'
import type { Bounds, CompiledWorld, Region, Surface, Volume } from '../world/types.ts'
import type { ArtCache } from './cache.ts'
import { climbsIn, treadsOf } from './flights.ts'
import type { Foliage, Palette } from './palette.ts'
import { noise, wrap, type Pixels } from './pixels.ts'

/** The small things that move in the air and the water. Each comes from something in the scene. */
export type AmbientKind =
  | 'moths'
  | 'fireflies'
  | 'leaves'
  | 'mist'
  | 'dust'
  | 'pollen'
  | 'breath'
  | 'snow'
  | 'fish'
  | 'rings'
  | 'grass'

/**
 * The most of each kind in a view the size of a game, 480 by 270 pixels. A larger capture gets more
 * by its area. Mist counts wisps, and grass counts tufts.
 */
export const ambientBudget: Record<'high' | 'low', Record<AmbientKind, number>> = {
  high: {
    moths: 18,
    fireflies: 24,
    leaves: 36,
    mist: 24,
    dust: 30,
    pollen: 16,
    breath: 8,
    snow: 110,
    fish: 6,
    rings: 12,
    grass: 48,
  },
  low: {
    moths: 0,
    fireflies: 6,
    leaves: 0,
    mist: 0,
    dust: 0,
    pollen: 0,
    breath: 0,
    snow: 30,
    fish: 0,
    rings: 4,
    grass: 0,
  },
}

/** One small thing at a place in the world. */
export interface Mote {
  x: number
  y: number
  /** Which way it goes, how far it has come or how big it is, as its kind has it. */
  turn: number
  /** 0 to 1, for one that fades in and out. */
  level: number
}

/** A source above some ground: the head of a lamp, a mouth, or the glass of a window. */
export interface Source {
  x: number
  y: number
  dir?: 1 | -1
}

/** Leaves on a tree: the columns they hang in, how high they are there and the ground below. */
export interface Crown {
  x: number
  span: readonly [left: number, right: number]
  height: number
  ground: (x: number) => number | undefined
}

/** What the air of one frame is worked out from. */
export interface Scene {
  map: CompiledWorld
  region: Region
  view: Bounds
  environment: Readonly<Environment>
  climate?: SeasonalClimate
  /** Seconds, held at 0 for reduced motion. */
  time: number
  seed: number
  high: boolean
  pools: readonly Volume[]
  /** Sources in view, added as they are drawn. */
  lamps: Source[]
  windows: (Source & { half: number; floor: number })[]
  crowns: Crown[]
  mouths: Source[]
  disturbances: readonly Disturbance[]
  /** The player's feet, whose passing parts the grass. */
  passer?: { x: number; y: number; vx: number }
}

const unit = (n: number) => Math.max(0, Math.min(1, n))

/** The season a world without a climate of its own always has, by the look of its land. */
const looks: Record<string, Season> = { dusk: 'autumn', alpine: 'winter' }
export const seasonOf = ({ theme = '' }: Region, climate?: SeasonalClimate): Season =>
  climate?.season ?? (Object.hasOwn(looks, theme) ? looks[theme] : 'summer')

/** The wind in everything that moves. The soundscape hears the same one. */
export const windOf = (climate: SeasonalClimate | undefined, rain: number) =>
  climate?.wind ?? 0.15 + 0.3 * rain

/** How far something loose leans in the wind just here, from -1 to 1 for a stiff one. */
export function swayAt(x: number, time: number, wind: number) {
  const gust = 0.5 + 0.5 * Math.sin(time * 0.7 + x * 0.013)
  return wind * (0.35 + 0.65 * gust) + Math.sin(time * 1.8 + x * 0.04) * (0.18 + 0.2 * Math.abs(wind))
}

const autumn = { leaf: '#6d3341', moss: '#a94c3c', grass: '#dc8545', sunlit: '#ffcf72' }
const winter = { bare: true, leaf: '#3a3f4b', moss: '#5d6257', grass: '#858468', sunlit: '#b5a981' }
const snowy = {
  bare: true,
  snowed: true,
  leaf: '#36546a',
  moss: '#6b91a6',
  grass: '#c9dfe8',
  sunlit: '#ffffff',
}
/** The leaves of a season over the colors of a land. Without a climate a land keeps its own. */
export function foliage(c: Palette, climate?: SeasonalClimate): Foliage {
  if (!climate) return c
  const { leaf, moss } = c
  if (climate.snow > 0.2) return { ...c, ...snowy, needles: { leaf, moss } }
  if (climate.season === 'autumn') return { ...c, ...autumn, needles: c }
  return climate.season === 'winter' ? { ...c, ...winter, needles: c } : c
}

/** Bare earth with grass on it in a column, or undefined over rock, decks, steps and water. */
function turfOf(scene: Scene): Turf {
  let turf = turfs.get(scene)
  if (!turf) turfs.set(scene, (turf = findTurf(scene)))
  return turf
}
type Turf = (x: number) => number | undefined
const turfs = new WeakMap<Scene, Turf>()

/** The highest of some surfaces in a column, or infinity where there is none. */
const topOf = (surfaces: Surface[], x: number) =>
  Math.min(
    ...surfaces
      .filter(({ points }) => x >= points[0][0] && x < points.at(-1)![0])
      .map((surface) => heightAt(surface, x)),
  )

function findTurf({ map, region, view, pools }: Scene): Turf {
  if (region.kind !== 'outdoor') return () => undefined
  const wide = { ...view, left: view.left - 90, right: view.right + 90 }
  const surfaces = map
    .surfacesIn(region.id, { ...wide, top: view.top - 60, bottom: view.bottom + 120 })
    .filter((surface) => !spans(surface) && (surface.style ?? 'ground') === 'ground')
  const blocks = map.volumesIn(region.id, wide).filter(({ kind }) => kind === 'solid')
  // Solid steps cover the land all the way from their foot to their head.
  const steps = climbsIn(map, region.id)
    .filter(({ via }) => via === 'steps')
    .map((climb) => treadsOf(climb).flatMap(({ x, half }) => [x - half, x + half]))
    .map((edges) => [Math.min(...edges), Math.max(...edges)])
  return (x: number) => {
    if (steps.some(([from, to]) => x >= from && x < to)) return
    const top = topOf(surfaces, x)
    const under = ({ bounds: b }: Volume) =>
      x >= b.left && x < b.right && top >= b.top && b.bottom >= top - 24
    if (top === Infinity || pools.some(under) || blocks.some(under)) return
    return Math.round(top)
  }
}

/** Places along the view that hold still in the world, `every` so many pixels. */
function* along({ view }: Scene, every: number, margin = 40) {
  for (let i = Math.floor((view.left - margin) / every); i * every < view.right + margin; i++) yield i
}

const kinds: Record<Exclude<AmbientKind, 'grass'>, (scene: Scene, turf: Turf) => Mote[]> = {
  // Round a lit lamp on a mild dry night, each on its own crooked path.
  moths({ lamps, environment, climate, region, time, seed }) {
    const { darkness, rainIntensity } = environment
    if (darkness < 0.5 || rainIntensity > 0.1 || seasonOf(region, climate) === 'winter') return []
    return lamps.flatMap(({ x, y }) =>
      Array.from({ length: 3 }, (_, i) => {
        const at = noise(i + Math.round(x) * 5, seed + 61) * 6.3
        const pace = 1.7 + i * 0.6
        const out = 9 + 4 * Math.sin(time * 1.1 + at * 3)
        return {
          x: x + Math.cos(time * pace + at) * out,
          y: y + Math.sin(time * pace * 1.3 + at * 2) * (6 + i * 2),
          turn: Math.floor(time * 14 + i) % 2,
          level: 1,
        }
      }),
    )
  },
  // They rise from summer grass after dark, and each keeps its own time.
  fireflies(scene, turf) {
    const { environment, climate, region, time, seed } = scene
    const { darkness, rainIntensity } = environment
    const season = seasonOf(region, climate)
    if (darkness < 0.6 || rainIntensity > 0.1 || season !== 'summer' || region.theme === 'desert')
      return []
    const motes: Mote[] = []
    for (const i of along(scene, 18)) {
      if (noise(i, seed + 71) < 0.35) continue
      const at = noise(i, seed + 72) * 6.3
      const x = i * 18 + 9 + 9 * Math.sin(time * 0.5 + at) + 4 * Math.sin(time * 1.3 + at * 2)
      const ground = turf(Math.round(x))
      const level = Math.sin(time * 0.9 + at * 5)
      if (ground === undefined || level <= 0) continue
      const y = ground - 9 - noise(i, seed + 73) * 26 + 4 * Math.sin(time * 0.8 + at)
      motes.push({ x, y, turn: 0, level })
    }
    return motes
  },
  // They let go of a turning tree, rock down to the ground under it and lie there a while.
  leaves({ crowns, climate, region, environment, time, seed }) {
    if (seasonOf(region, climate) !== 'autumn') return []
    const wind = windOf(climate, environment.rainIntensity)
    return crowns.flatMap(({ x, span, height, ground }) =>
      Array.from({ length: 12 }, (_, i) => {
        const own = Math.round(x) * 17 + i
        const age = wrap(time / 9 + noise(own, seed + 81), 1)
        const from = x + span[0] + 8 + noise(own, seed + 82) * (span[1] - span[0] - 16)
        const start = height * (0.45 + 0.3 * noise(own, seed + 83))
        const fall = unit(age / 0.55)
        const to = from + wind * 34 * fall + Math.sin(fall * 13 + i) * 5 * (1 - fall)
        const foot = ground(Math.round(to))
        if (foot === undefined) return
        const base = ground(Math.round(x)) ?? foot
        const y = Math.min(foot - 1, base - start + (foot - base + start) * fall)
        const turn = fall < 1 ? 1 + (Math.floor(time * 5 + i) % 2) : 0
        return { x: to, y, turn: turn + 3 * (i % 3), level: unit((1 - age) * 9) }
      }).filter((mote) => mote !== undefined),
    )
  },
  // Long wisps that lie behind the land and rise over it before sunrise, and burn off in the morning.
  mist(scene, turf) {
    const { region, environment, climate, pools, time, seed } = scene
    const { hour } = environment
    if (region.theme !== 'forest' && region.backdrop !== 'woods') return []
    const level = unit(Math.min(hour - 4, (8.5 - hour) / 1.5)) * (0.75 + 0.25 * (climate?.wetness ?? 0))
    if (level <= 0) return []
    const motes: Mote[] = []
    for (const i of along(scene, 146, 160)) {
      const middle = i * 146 + Math.round(38 * noise(i, seed + 85))
      const ground =
        turf(middle) ?? pools.find(({ bounds: b }) => middle >= b.left && middle < b.right)?.bounds.top
      if (ground === undefined) continue
      for (const turn of [0, 1, 2]) {
        const at = i * 41 + turn * 13
        const x = middle + 44 * (turn - 1) + 19 * Math.sin(at + time * (0.21 + turn * 0.065))
        motes.push({ x, y: ground - 14 - 15 * turn + 4 * Math.sin(at + time * 0.37), turn, level })
      }
    }
    return motes
  },
  // Only where the sun comes in through glass.
  dust({ windows, environment, time, seed }) {
    if (environment.darkness > 0.5 || environment.rainIntensity > 0.3) return []
    return windows.flatMap(({ x, y, half, floor }) =>
      Array.from({ length: 8 }, (_, i) => {
        const own = Math.round(x) * 13 + i
        const fall = wrap(noise(own, seed + 91) + time * 0.018 * (1 + (i % 3)), 1)
        const drift = Math.sin(time * 0.4 + i * 2) * 3
        return {
          x:
            x +
            slant(environment.hour) * fall * (floor - y) +
            (noise(own, seed + 92) * 2 - 1) * (half - 3) +
            drift,
          y: y + fall * (floor - y - 4),
          turn: 0,
          level: 0.35 + 0.65 * unit(Math.sin(time * 1.1 + i * 1.7)),
        }
      }),
    )
  },
  // Off the grass on a dry day while things flower.
  pollen(scene, turf) {
    const { region, environment, climate, view, time, seed } = scene
    const season = seasonOf(region, climate)
    if (environment.darkness > 0.1 || environment.rainIntensity > 0) return []
    if ((season !== 'spring' && season !== 'summer') || region.theme === 'desert') return []
    const wind = windOf(climate, 0)
    const across = view.right - view.left + 60
    const motes: Mote[] = []
    for (let i = 0; i < across / 34; i++) {
      const drift =
        noise(i, seed + 101) * across + time * (5 * wind + Math.sign(wind || 1) * (1 + (i % 3)))
      const x = view.left - 30 + wrap(drift - view.left, across)
      const ground = turf(Math.round(x))
      if (ground === undefined) continue
      const y = ground - 7 - noise(i, seed + 102) * 40 + 5 * Math.sin(time * 0.6 + i)
      motes.push({ x, y, turn: 0, level: 0.4 + 0.6 * unit(Math.sin(time * 0.8 + i * 2)) })
    }
    return motes
  },
  // From a warm mouth into freezing air.
  breath({ mouths, region, climate, time, seed }) {
    const cold = climate ? climate.temperature <= 3 : seasonOf(region) === 'winter'
    if (region.kind !== 'outdoor' || !cold) return []
    return mouths.flatMap(({ x, y, dir = 1 }, i) => {
      const age = wrap(time / 3.2 + noise(i, seed + 111), 1) / 0.4
      return age < 1 ? { x: x + dir * age * 7, y: y - age * 5, turn: 1 + age * 2, level: 1 - age } : []
    })
  },
  snow(scene) {
    const { view, climate, time, seed } = scene
    if (!climate?.snowIntensity) return []
    const [width, height] = [view.right - view.left, view.bottom - view.top]
    return Array.from(
      { length: mostOf(scene, 'snow') * (0.35 + 0.65 * climate.snowIntensity) },
      (_, i) => {
        const drift = time * (10 + climate.wind * 34) + Math.sin(time * 1.3 + i) * 4
        return {
          x: view.left + wrap(noise(i, seed + 5) * width + drift, width),
          y: view.top + wrap(noise(i, seed + 77) * height + time * (22 + (i % 3) * 9), height),
          turn: i,
          level: 1,
        }
      },
    )
  },
  // Shadows that go to and fro in water deep enough to hide them.
  fish({ pools, map, region, climate, time, seed }) {
    if (climate && climate.ice >= 0.65) return []
    return pools.flatMap(({ bounds: { left, right, top, bottom } }) => {
      const beds = map.surfacesIn(region.id, { left, right, top, bottom }).filter((bed) => !spans(bed))
      const length = Math.min(3, Math.floor((right - left) / 70))
      return Array.from({ length }, (_, i) => {
        const own = Math.round(left) + i * 7
        const at = time * (0.16 + 0.07 * noise(own, seed + 121)) + noise(own, seed + 122) * 6.3
        const x = (left + right) / 2 + Math.sin(at) * ((right - left) / 2 - 16)
        const floor = Math.min(bottom, topOf(beds, x))
        const y = top + Math.min(floor - top - 7, 12 + i * 9 + 3 * Math.sin(time * 0.7 + i))
        return { x, y, turn: Math.cos(at) < 0 ? -1 : 1, level: y > top + 7 ? 1 : 0 }
      }).filter(({ level }) => level > 0)
    })
  },
  // Where a fish comes up, rain falls or something breaks the surface.
  rings(scene) {
    const { pools, environment, climate, disturbances, time, seed } = scene
    if (climate && climate.ice >= 0.65) return []
    const motes = pools.flatMap(({ bounds: { left, right, top } }) => {
      const wet = environment.rainIntensity
      const count = Math.min(6, Math.floor((right - left) / 60)) * (wet > 0.1 ? 2 : 1)
      return Array.from({ length: count }, (_, i): Mote => {
        const pace = time / (wet > 0.1 ? 1.1 : 7) + noise(i, seed + 131)
        const age = wrap(pace, 1) * (wet > 0.1 ? 1 : 4)
        const x = left + 14 + noise(i + Math.floor(pace) * 9, seed + 132) * (right - left - 28)
        return { x, y: top, turn: 1 + age * (wet > 0.1 ? 4 : 10), level: 1 - age }
      })
    })
    for (const { kind, x, y, tick } of disturbances)
      if (kind === 'ripple')
        for (const late of [0, 0.35]) {
          const age = time - tick / 120 - late
          motes.push({ x, y, turn: 2 + age * 13, level: age < 0 ? 0 : 1 - age / 1.2 })
        }
    // A ring goes out over the water until it meets the bank.
    for (const mote of motes) mote.turn = Math.min(mote.turn, shoreFrom(scene, mote, mote.turn))
    return motes.filter(({ level, turn }) => level > 0 && turn > 0)
  },
}

/** How far open water goes on to both sides of a place on it, up to some distance. */
function shoreFrom({ map, region, pools }: Scene, { x, y }: Mote, most: number) {
  const pool = pools.find(({ bounds: b }) => x >= b.left && x < b.right && Math.abs(y - b.top) < 2)
  if (!pool) return 0
  const { left, right, top, bottom } = pool.bounds
  const beds = map.surfacesIn(region.id, { left, right, top, bottom }).filter((bed) => !spans(bed))
  const wet = (at: number) => at >= left && at < right && topOf(beds, at) > top
  let out = 0
  while (out < most && wet(x - out - 1) && wet(x + out + 1)) out++
  return out
}

/** The colors of what flies up off the ground at a place, or undefined where nothing lies loose. */
export function litterAt(scene: Scene, c: Palette, x: number, y: number) {
  const { pools, climate } = scene
  if (pools.some(({ bounds: b }) => x >= b.left && x < b.right && Math.abs(y - b.top) < 8))
    return [c.foam, '#ffffff']
  const ground = turfOf(scene)(Math.round(x))
  if (ground === undefined || Math.abs(ground - y) > 8) return
  return climate && climate.snow > snowLine ? ['#f3f9ff', '#c9d8ea'] : [c.moss, c.grass]
}

// Sunlight leans one way in the morning and the other in the evening.
const slant = (hour: number) => Math.max(-0.7, Math.min(0.7, (hour - 12) * 0.13))

const mostOf = ({ high, view }: Scene, kind: AmbientKind) =>
  Math.round(
    ambientBudget[high ? 'high' : 'low'][kind] *
      Math.max(1, ((view.right - view.left) * (view.bottom - view.top)) / (480 * 270)),
  )

/** What one kind has in view this frame, within the budget of the quality. */
export function ambient(scene: Scene, kind: Exclude<AmbientKind, 'grass'>): Mote[] {
  const most = mostOf(scene, kind)
  if (!most) return []
  const { left, right, top, bottom } = scene.view
  return kinds[kind](scene, turfOf(scene))
    .filter(({ x, y }) => x > left - 40 && x < right + 40 && y > top - 40 && y < bottom + 40)
    .slice(0, most)
}

const veil = (color: string, level: number) =>
  color +
  Math.round(unit(level) * 255)
    .toString(16)
    .padStart(2, '0')

const fallen = ['#a94c3c', '#dc8545', '#e9b355']

const painters: Record<
  keyof typeof kinds,
  (p: Pixels, mote: Mote, c: Palette, cache: ArtCache) => void
> = {
  moths(p, { x, y, turn }) {
    for (const side of [-1, 1]) {
      p.rect('#ead9b6', x + side, y - turn)
      p.rect('#b59f8d', x + 2 * side, y - 2 * turn)
    }
    p.rect('#fff3d0', x, y, 1, 2)
  },
  fireflies(p, { x, y, level }) {
    p.oval(veil('#ffe893', 0.16 * level), x, y, 3)
    p.rect(veil('#ffe58a', 0.35 + 0.5 * level), x - 1, y, 3)
    p.rect(veil('#fff3bb', 0.4 + 0.6 * level), x, y - 1, 1, 2)
  },
  leaves(p, { x, y, turn, level }) {
    const color = fallen[Math.floor(turn / 3)]
    const way = turn % 3
    // On edge, flat in the air, or curled on the ground.
    p.rect(veil(color, level), x - 1, y, way === 1 ? 2 : 3)
    p.rect(veil(color, level), x, y - 1, way === 2 ? 1 : 2)
  },
  // A soft streak that thins out from its middle, tinted by the low sun or by the cool of the ground.
  mist(p, { x, y, turn, level }, c, cache) {
    const [rx, ry] = [86 + turn * 14, 8 + turn * 3]
    const color = turn % 2 ? c.haze : '#c3dcec'
    p.ctx.globalAlpha = 0.42 * level
    cache.stamp(p, 'wisp' + turn + color, x - rx, y - ry, 2 * rx + 1, 2 * ry + 1, (b) => {
      for (let i = 1; i > 0; i -= 1 / 8) b.oval(veil(color, 0.12), rx, ry, rx * i, ry * i)
    })
    p.ctx.globalAlpha = 1
  },
  dust(p, { x, y, level }) {
    p.rect(veil('#ffe9b8', 0.75 * level), x, y)
  },
  pollen(p, { x, y, level }) {
    p.rect(veil('#fff6c4', 0.85 * level), x, y)
  },
  breath(p, { x, y, turn, level }) {
    p.oval(veil('#eef6ff', 0.5 * level), x, y, turn, turn * 0.7)
  },
  snow(p, { x, y, turn }) {
    const size = turn % 5 ? 1 : 2
    p.rect(turn % 3 ? '#f3f9ff' : '#d5e4f5', x, y, size, size)
  },
  fish(p, { x, y, turn }) {
    p.oval('#0f2140d0', x, y, 5, 2)
    p.rect('#0f2140d0', x - turn * 6 - 1, y - 1, 2, 3)
    p.rect('#0f2140d0', x - turn * 8 - 1, y - 2, 2, 5)
    p.rect('#7fb4bd', x - 2, y - 2, 4)
    p.rect('#e9f3c8', x + turn * 3, y - 1)
  },
  rings(p, { x, y, turn, level }, c) {
    p.rect(veil(c.foam, 0.8 * level), x - turn, y, 2 * turn + 1)
    p.rect(veil(c.foam, 0.4 * level), x - turn * 0.6, y + 2, turn * 1.2 + 1)
  },
}

/** Draw some kinds in order. Fireflies are lights of their own, so they go on after the dark. */
export function drift(
  p: Pixels,
  cache: ArtCache,
  c: Palette,
  scene: Scene,
  ...which: Exclude<AmbientKind, 'grass'>[]
) {
  for (const kind of which) for (const mote of ambient(scene, kind)) painters[kind](p, mote, c, cache)
}

/** Tufts of grass that lean in the wind, and part before whoever walks through them. */
export function grass(p: Pixels, cache: ArtCache, c: Palette, scene: Scene) {
  const { climate, environment, passer, seed, time } = scene
  const most = mostOf(scene, 'grass')
  if (!most) return
  const turf = turfOf(scene)
  const wind = windOf(climate, environment.rainIntensity)
  let drawn = 0
  for (const i of along(scene, 13, 8)) {
    const grain = noise(i, seed + 141)
    if (grain > 0.62) continue
    const x = i * 13 + Math.floor(grain * 14)
    const ground = turf(x)
    if (ground === undefined || drawn++ >= most) continue
    let lean = swayAt(x, time, wind) * 3.4
    if (passer && Math.abs(passer.y - ground) < 14 && Math.abs(passer.vx) > 5) {
      const close = unit(1 - Math.abs(passer.x - x) / 16)
      lean += Math.sign(passer.vx) * 4 * close
    }
    const bend = Math.max(-5, Math.min(5, Math.round(lean)))
    const shape = i & 3
    cache.stamp(p, ['tuft', shape, bend, c.grass].join('/'), x - 9, ground - 12, 19, 13, (b) => {
      for (let j = 0; j < 4; j++) {
        const tall = 5 + Math.floor(noise(j + shape * 5, 151) * 6)
        const from = 6 + j * 2
        for (let up = 0; up < tall; up++) {
          const at = from + Math.round((up / tall) ** 1.6 * (bend + (j - 1.5) * 0.8))
          b.rect(
            up > tall - 2 ? c.sunlit : up > tall / 2 ? c.grass : j % 2 ? c.moss : c.leaf,
            at,
            11 - up,
          )
        }
      }
    })
  }
}

/** The light that falls through a window by day, down to the floor. */
export function sunbeam(
  p: Pixels,
  { x, y, half, floor }: Scene['windows'][number],
  hour: number,
  level: number,
) {
  if (level <= 0) return
  const lean = slant(hour)
  for (let row = 0; row < floor - y; row += 2) {
    const at = Math.round((x + lean * row) / 2) * 2
    p.rect(
      veil('#ffd9a0', 0.11 * level * (1 - (0.6 * row) / (floor - y))),
      at - half,
      y + row,
      2 * half,
      2,
    )
  }
}
