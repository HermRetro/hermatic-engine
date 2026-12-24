// Rewrite one surface as natural ground. The result is plain points, so the
// world file needs no generator to load it.
import { Gallery } from '../../lib/art/kinds.js'
import { bearings } from '../../lib/art/support.js'
import { heightAt } from '../../lib/world/index.js'
import { depthOf, indoors, spans } from '../../lib/world/traits.js'
import { compileWorld } from '../project.mjs'
import { ProjectError } from '../problem.mjs'
import { asDrawn, checkSupports } from './expedition/supports.mjs'

const defaults = {
  rolling: { amplitude: 14, wavelength: 220, slope: 0.6 },
  dune: { amplitude: 22, wavelength: 260, slope: 0.8 },
  terrace: { amplitude: 24, wavelength: 200, slope: 1.6 },
  'cliff-edge': { amplitude: 28, wavelength: 360, slope: 2 },
}
export const profiles = Object.keys(defaults)
export const amplitudes = [1, 160]
export const wavelengths = [32, 4000]

// Room either side of a building, so its foundation and doorstep stay level.
const apron = 6
// Narrower bases follow the hillside well enough on their own.
const wide = 16
// A prop up to this wide goes with the slope where a building beside it stands at another height.
const small = 30
// Ground that moves further than this under something it was kept for is worth a word.
const settled = 4
// The relief grows to full height over this distance from ground that stays put.
const blend = 56
// Keep the walk clear of the region's edges.
const margin = 12

// One value from 0 to 1 per integer and seed.
function random(n, seed) {
  let h = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(seed + 1, 0xc2b2ae35)
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d)
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39)
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296
}

const ease = (u) => u * u * (3 - 2 * u)

// Smooth noise from -1 to 1 with one hill or hollow per unit.
function swell(t, seed) {
  const n = Math.floor(t)
  const u = t - n
  const a = random(n, seed),
    b = random(n + 1, seed)
  return 2 * (a + (b - a) * ease(u)) - 1
}

// Height above the middle of the ground, from -1 to 1. t counts wavelengths.
const relief = {
  rolling: (t, seed) => 0.75 * swell(t * 2, seed) + 0.25 * swell(t * 5, seed + 1),
  // A long windward climb, then a short slip face.
  dune(t, seed) {
    const n = Math.floor(t)
    const crest = 0.62 + random(n, seed) * 0.14
    const u = t - n
    const tall = 0.65 + 0.35 * random(n, seed + 2)
    const rise = u < crest ? u / crest : (1 - u) / (1 - crest)
    return 2 * tall * ease(rise) - 1
  },
  // Level treads with a riser between them.
  terrace: (t, seed) => Math.round(swell(t * 2, seed) * 2) / 2,
  // A level top that breaks off, level ground below it, then a climb to the next top.
  'cliff-edge'(t) {
    const u = t - Math.floor(t)
    return u < 0.35 ? 1 : u < 0.6 ? -1 : 2 * ease((u - 0.6) / 0.4) - 1
  },
}

function between(value, name, [min, max]) {
  const n = Number(value)
  if (!Number.isFinite(n) || n < min || n > max)
    throw new ProjectError(`Expected ${name} between ${min} and ${max}`)
  return n
}

// Stretches that must stay as they are: level ground under buildings and
// linked entrances, and the original ground where a deck, block or pool meets it.
function keepLevel(map, surface) {
  const left = surface.points[0][0],
    right = surface.points.at(-1)[0]
  const interior = indoors(map.regions.get(surface.region))
  const linked = new Set(map.world.links.flatMap(({ from, to }) => [from, to]))
  const gallery = new Gallery(map.world)
  const shelves = []
  for (const e of map.entities.values()) {
    // Distant scenery stands on a painted ridge of its own.
    if (e.surface !== surface.id || depthOf(e) < 1) continue
    const runs = bearings(asDrawn(gallery, e), interior)
    const from = Math.min(0, ...runs.map(([a]) => a)),
      to = Math.max(0, ...runs.map(([, b]) => b))
    if (to - from < wide && !linked.has(e.id)) continue
    shelves.push({
      from: Math.max(left, Math.floor(e.x + from - apron)),
      to: Math.min(right, Math.ceil(e.x + to + apron)),
      y: Math.round(e.y),
      holds: [e.id],
      weight: to - from + (linked.has(e.id) ? 4096 : 0),
    })
  }
  // No walkable slope fits between these two.
  const crowded = (a, b) =>
    Math.max(a.from, b.from) - Math.min(a.to, b.to) < 2 * Math.max(4, Math.abs(a.y - b.y))
  const merged = []
  for (const shelf of shelves.sort((a, b) => a.from - b.from)) {
    const yields =
      shelf.weight <= small &&
      shelves.some((s) => s.weight > small && s.y !== shelf.y && crowded(s, shelf))
    if (yields) continue
    const last = merged.at(-1)
    // Neighbours share a shelf at the height of a way in, or else of the widest of them.
    if (last && crowded(last, shelf)) {
      last.to = Math.max(last.to, shelf.to)
      last.holds.push(...shelf.holds)
      if (shelf.weight > last.weight) [last.y, last.weight] = [shelf.y, shelf.weight]
    } else merged.push(shelf)
  }
  return merged
}

function keepGround(map, surface) {
  const [left] = surface.points[0],
    [right] = surface.points.at(-1)
  const box = {
    left,
    right,
    top: Math.min(...surface.points.map(([, y]) => y)) - 2,
    bottom: Math.max(...surface.points.map(([, y]) => y)) + 2,
  }
  const kept = []
  const keep = (from, to, id) => {
    from = Math.max(left, from)
    to = Math.min(right, to)
    if (from <= to) kept.push({ from, to, holds: [id] })
  }
  for (const { id, bounds } of map.volumesIn(surface.region, box)) keep(bounds.left, bounds.right, id)
  for (const other of map.surfacesIn(surface.region, box)) {
    if (other === surface) continue
    for (const [x, y] of [other.points[0], other.points.at(-1)])
      if (x > left && x < right && Math.abs(heightAt(surface, x) - y) <= 1) keep(x, x, other.id)
  }
  return kept
}

// A riser is steeper than any ground here and low enough to step up.
const riser = ([x1, y1], [x2, y2]) => Math.abs(y2 - y1) > 2 * (x2 - x1) && Math.abs(y2 - y1) <= 16
// The longest tread of a flight. Beyond it two steps are only two ledges.
const tread = 40

// Flights of steps that someone cut into the ground, from the foot of each to its head.
function keepSteps({ id, points }) {
  const flights = []
  for (let i = 1; i < points.length; i++) {
    if (!riser(points[i - 1], points[i])) continue
    const [from] = points[i - 1],
      [to] = points[i]
    const last = flights.at(-1)
    if (last && from - last.to <= tread) {
      last.to = to
      last.risers++
    } else flights.push({ from, to, risers: 1, holds: [id] })
  }
  return flights.filter(({ risers }) => risers > 1)
}

// Fixed points the new ground must pass through, in x order. Straight runs
// between a pair marked `hold` are copied instead of shaped.
function anchorsOf(map, surface, shelves, ground) {
  const anchors = []
  const add = (x, y, hold = false) => anchors.push({ x, y, hold })
  const free = (x) => !shelves.some((s) => x > s.from && x < s.to)
  const [left] = surface.points[0],
    [right] = surface.points.at(-1)
  add(...surface.points[0], shelves[0]?.from <= left)
  add(...surface.points.at(-1))
  for (const { from, to, y } of shelves) {
    if (from > left) add(from, y, true)
    if (to < right) add(to, y)
  }
  for (const { from, to } of ground) {
    const inside = surface.points.map(([x]) => x).filter((x) => x > from && x < to)
    const xs = [from, ...inside, to].filter(free)
    for (const [i, x] of xs.entries()) add(x, heightAt(surface, x), i < xs.length - 1)
  }
  anchors.sort((a, b) => a.x - b.x || a.hold - b.hold)
  return anchors.filter(({ x }, i) => x !== anchors[i + 1]?.x)
}

// Drop points a straight line already passes within a pixel of.
function simplify(points) {
  if (points.length < 3) return points
  const [x1, y1] = points[0],
    [x2, y2] = points.at(-1)
  let worst = 1,
    at = 0
  for (let i = 1; i < points.length - 1; i++) {
    const [x, y] = points[i]
    const off = Math.abs(y - (y1 + ((x - x1) / (x2 - x1)) * (y2 - y1)))
    if (off > worst) [worst, at] = [off, i]
  }
  if (!at) return [points[0], points.at(-1)]
  return [...simplify(points.slice(0, at + 1)).slice(0, -1), ...simplify(points.slice(at))]
}

function fill(a, b, { height, limit, step, top, bottom }) {
  // Rounding can add up to a pixel per step, so shape a little below the limit.
  const pace = limit - 1 / step
  const points = [[a.x, a.y]]
  // Too steep already. A straight run is as gentle as these two ends allow.
  if (Math.abs(b.y - a.y) > pace * (b.x - a.x)) return points
  let y = a.y
  for (let x = Math.ceil(a.x) + step; x <= b.x - step; x += step) {
    const [last] = points.at(-1)
    const base = a.y + ((x - a.x) / (b.x - a.x)) * (b.y - a.y)
    const low = Math.max(y - pace * (x - last), b.y - pace * (b.x - x))
    const high = Math.min(y + pace * (x - last), b.y + pace * (b.x - x))
    const rise = height(x) * ease(Math.min(1, (x - a.x) / blend, (b.x - x) / blend))
    // The ends are fixed, so a line already near an edge may stay there.
    const wanted = Math.max(Math.min(top, base), Math.min(Math.max(bottom, base), base - rise))
    y = Math.max(low, Math.min(high, wanted))
    points.push([x, y])
  }
  return points.map(([x, y], i) => (i ? [x, Math.round(y)] : [x, y]))
}

/** New points for one surface. The world itself is left alone. */
export function shapeSurface(
  map,
  id,
  { profile = 'rolling', amplitude, wavelength, seed, maxSlope } = {},
) {
  const surface = map.surfaces.get(id)
  if (!surface) throw new ProjectError(`No surface "${id}"`)
  if (!Object.hasOwn(defaults, profile))
    throw new ProjectError('Expected a profile of ' + profiles.join(', '))
  if (spans(surface))
    throw new ProjectError(
      `"${id}" is a ${surface.style === 'deck' ? 'deck' : 'stone walk'}, which is built level. Shape the ground at its ends.`,
    )
  const preset = defaults[profile]
  amplitude = between(amplitude ?? preset.amplitude, 'amplitude', amplitudes)
  wavelength = between(wavelength ?? preset.wavelength, 'wavelength', wavelengths)
  seed = between(seed ?? map.world.seed, 'seed', [0, 4294967295])
  if (!Number.isInteger(seed)) throw new ProjectError('Expected a whole number for seed')
  const limit = Math.min(preset.slope, maxSlope ?? Infinity)
  if (!(limit > 0)) throw new ProjectError('This game allows no slopes, so its ground stays level')
  const { bounds } = map.regions.get(surface.region)
  const origin = surface.points[0][0]
  const phase = random(0, seed)
  const settings = {
    limit,
    step: Math.max(4, Math.ceil(2 / limit)),
    top: bounds.top + margin,
    bottom: bounds.bottom - margin,
    height: (x) => amplitude * relief[profile]((x - origin) / wavelength + phase, seed),
  }
  const shelves = keepLevel(map, surface)
  const ground = [...keepSteps(surface), ...keepGround(map, surface)]
  const anchors = anchorsOf(map, surface, shelves, ground)
  const points = []
  for (const [i, a] of anchors.entries()) {
    const b = anchors[i + 1]
    points.push(
      ...(!b || a.hold ? [[a.x, a.y]] : simplify([...fill(a, b, settings), [b.x, b.y]]).slice(0, -1)),
    )
  }
  const steepest = points.slice(1).reduce((most, [x, y], i) => {
    const [left, before] = points[i]
    return Math.max(most, Math.abs(y - before) / (x - left))
  }, 0)
  return {
    surface: id,
    region: surface.region,
    profile,
    amplitude,
    wavelength,
    seed,
    points,
    kept: [...shelves, ...ground]
      .sort((a, b) => a.from - b.from)
      .map(({ from, to, holds }) => ({ from, to, holds })),
    steepest: Math.round(steepest * 100) / 100,
  }
}

/** Shape a surface and check what stands on it. Returns the report and the candidate world. */
export function shapeWorld(world, id, options) {
  const map = compileWorld(world)
  const { points, ...summary } = shapeSurface(map, id, options)
  const shaped = {
    ...map.world,
    surfaces: map.world.surfaces.map((s) => (s.id === id ? { ...s, points } : s)),
  }
  const findings = []
  const after = compileWorld(shaped)
  for (const kept of summary.kept.flatMap(({ holds }) => holds)) {
    const [was, is] = [map, after].map(({ entities }) => entities.get(kept))
    const drop = is && Math.round(is.y - was.y)
    if (Math.abs(drop) > settled)
      findings.push({
        code: 'moved-ground',
        id: kept,
        surface: id,
        region: summary.region,
        message: `The ground under "${kept}" ${drop > 0 ? 'sank' : 'rose'} ${Math.abs(drop)} px to share a level shelf with its neighbor. Move them further apart first to keep both heights.`,
      })
  }
  checkSupports(after, (code, details) => {
    if (details.surface === id) findings.push({ code, ...details })
  })
  return { report: { ...summary, points, findings }, world: shaped }
}
