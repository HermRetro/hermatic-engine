import { weatherTypes, phenomena } from '../games/world-404/nature/climate.js'
import { habitatSizes } from '../games/world-404/nature/simulation.js'
import { regions } from '../games/world-404/regions/index.js'
import { buildAtlas } from '../games/world-404/build-atlas.js'
import { compose } from '../games/world-404/design.js'
import { column } from '../engine/core/geometry.js'
import { contour } from '../engine/physics/collision.js'
import {
  bank,
  eastPoints,
  vinePositions,
  mechanisms,
  positions,
} from '../games/world-404/regions/hollow-layout.js'
import { hollow, floors, east } from '../games/world-404/regions/lantern-hollow.js'
import { lakeStart, lakeEnd } from '../games/world-404/regions/sunset-lake.js'
import { entrances } from '../games/world-404/interiors/places.js'

export const base = buildAtlas(regions)
export const styles = base.trails.map((t) => t.id)
export const sizes = {
  pine: 84,
  flowers: 12,
  mushroom: 14,
  boulder: 22,
  crystal: 32,
  lantern: 53,
  stag: 46,
  bird: 16,
  ...habitatSizes,
}
export const animals = ['stag', 'bird', ...Object.keys(habitatSizes)]
export const ranges = { roots: [323, 437], falls: [1050, 1190], well: [770, 950], ivy: [222, 294] }
export const columnOf = (p) => Math.floor(p.x / column)
export const pathOf = (p) => p.key.split(':')[0]
export const lockedCoin = (p) =>
  p.shaft || p.cart >= 0 || ['main:1', 'main:2', 'main:3', 'main:10'].includes(p.key)
export const canShape = (p, atlas) => {
  if (!p.trail) return p.x < lakeStart || p.x > lakeEnd
  const route = atlas.paths.get(p.trail)
  return !p.shaft && p !== route[0] && p !== route.at(-1)
}
const valid = (ok, msg) => {
  if (!ok) throw Error(msg)
}
const integer = (n, min, max) => Number.isInteger(n) && n >= min && n <= max
function fields(o, names) {
  valid(
    o && typeof o === 'object' && !Array.isArray(o) && Object.keys(o).every((k) => names.includes(k)),
    'Unknown map field',
  )
}

export function compile(doc) {
  fields(doc, [
    'version',
    'points',
    'trails',
    'links',
    'props',
    'cavern',
    'vines',
    'machines',
    'climate',
  ])
  if (doc.climate !== undefined) {
    fields(
      doc.climate,
      regions.map((r) => r.id),
    )
    for (const zone of Object.values(doc.climate)) {
      fields(zone, ['weather', 'event'])
      valid(
        ['auto', ...weatherTypes].includes(zone.weather) && ['auto', ...phenomena].includes(zone.event),
        'Invalid regional cycle',
      )
    }
  }
  valid(doc.version === 1, 'Unsupported map version')
  for (const [list, limit] of [
    [doc.trails, 32],
    [doc.links, 64],
    [doc.props, 1500],
  ])
    valid(Array.isArray(list) && list.length <= limit, 'Invalid map collection')
  fields(doc.machines, Object.keys(mechanisms))
  for (const [id, x] of Object.entries(doc.machines)) {
    const { name, min, max } = mechanisms[id]
    valid(integer(x, min, max), name + ' outside track')
  }
  fields(doc.vines, Object.keys(ranges))
  fields(
    doc.cavern,
    bank
      .slice(1, -1)
      .filter(([x]) => x !== 672 && x !== 830)
      .map(([x]) => String(x)),
  )
  for (const [key, x] of Object.entries(doc.vines))
    valid(integer(x, ...ranges[key]), 'Vine outside its banks')
  for (const y of Object.values(doc.cavern)) valid(integer(y, 428, 514), 'Bank outside the cavern')
  const keys = new Set(['rope-bridge'])
  for (const t of doc.trails) {
    fields(t, ['id', 'name', 'from', 'to', 'rise', 'style', 'offsets', 'stops'])
    valid(
      typeof t.id === 'string' &&
        /^[a-z][a-z0-9-]{1,39}$/.test(t.id) &&
        typeof t.name === 'string' &&
        /^[\p{L}\d][\p{L}\d ’'-]{0,35}$/u.test(t.name) &&
        t.name !== hollow &&
        !keys.has(t.id),
      'Invalid trail name or ID',
    )
    valid(
      styles.includes(t.style) &&
        integer(t.from, -24, 85) &&
        integer(t.to, t.from + 2, 87) &&
        t.to - t.from <= 14,
      'Select two columns 2–14 spaces apart',
    )
    valid(
      integer(Math.abs(t.rise), 200, 500) &&
        Array.isArray(t.offsets) &&
        t.offsets.length === t.to - t.from - 1 &&
        t.offsets.every((n) => integer(n, -150, 150)),
      'Invalid trail slope',
    )
    valid(
      Array.isArray(t.stops) && t.stops.length === 2 && t.stops.every((n) => integer(n, 1, 5)),
      'Invalid ladder',
    )
    valid(t.rise < 0 || t.to < -6 || t.from > 11, 'Lantern Hollow occupies the lower lake')
    for (const col of [t.from, t.to])
      valid(
        !entrances.some((e) => Math.abs(e.outside - (col + 0.5) * column) < 50),
        'Ladder overlaps an entrance',
      )
    keys.add(t.id)
  }
  for (const p of doc.links) {
    fields(p, ['from', 'to', 'trail'])
    valid(
      integer(p.from, -24, 87) && integer(p.to, -24, 87) && typeof p.trail === 'string',
      'Select a main point and a side trail',
    )
    valid(
      !entrances.some((e) => Math.abs(e.outside - (p.from + 0.5) * column) < 50),
      'Passage overlaps a doorway',
    )
  }
  for (const p of doc.props) {
    fields(p, ['id', 'x', 'path', 'size', 'kind'])
    valid(
      typeof p.id === 'string' && /^prop-[a-z0-9-]{1,48}$/.test(p.id) && !keys.has(p.id),
      'Invalid or duplicate object',
    )
    keys.add(p.id)
    valid(
      typeof p.kind === 'string' &&
        Object.hasOwn(sizes, p.kind) &&
        integer(p.x, base.mainTrail[0].x, base.mainTrail.at(-1).x) &&
        integer(p.size, 6, 160),
      'Invalid scenery',
    )
    if (animals.includes(p.kind))
      valid(p.path === 'main' && p.size === sizes[p.kind], 'Wildlife belongs on the main trail')
  }
  valid(doc.points && typeof doc.points === 'object' && !Array.isArray(doc.points), 'Invalid terrain')
  for (const [key, p] of Object.entries(doc.points)) {
    fields(p, ['y', 'coin', 'camp'])
    valid(/^[a-z][a-z0-9-]*:-?\d+$/.test(key), 'Invalid point ID')
    if ('y' in p) valid(integer(p.y, -1200, 1100), 'Invalid elevation')
    for (const flag of ['camp', 'coin'])
      if (flag in p) valid(typeof p[flag] === 'boolean', 'Invalid pickup')
  }
  const map = buildAtlas(compose(doc), doc.points)
  for (const [key, change] of Object.entries(doc.points)) {
    const p = map.byKey.get(key)
    if ('y' in change) valid(canShape(p, map), 'Fixed elevation')
    if ('coin' in change) valid(!lockedCoin(p), 'Reserved pickup')
    if ('camp' in change) valid(!p.trail && p !== map.start && !p.flag, 'Reserved camp')
  }
  const surfaces = new Map()
  for (const [name, route] of map.paths) {
    const id = pathOf(route[0])
    surfaces.set(id, {
      id,
      trail: name,
      left: route[0].x,
      right: route.at(-1).x,
      surface: (x) => map.floorAt(x, name),
    })
    for (let i = 1; i < route.length; i++) {
      valid(Math.abs(route[i].y - route[i - 1].y) <= 155, 'Slope too steep')
    }
    if (!name) continue
    const sign = Math.sign(route[0].y - map.floorAt(route[0].x))
    for (const p of route) {
      valid((p.y - map.floorAt(p.x)) * sign >= 150, 'Trail too close to the main path')
      for (const other of surfaces.values()) {
        if (other.id === id || other.id === 'main' || p.x < other.left || p.x > other.right) continue
        valid(Math.abs(other.surface(p.x) - p.y) >= 175, 'Trails overlap')
      }
      if (id === 'sunken-wharf') valid(p.y >= 640, 'Wharf too close to Lantern Hollow')
    }
  }
  const slope = contour(eastPoints(doc), { id: east.id, trail: hollow })
  for (const f of floors) if (f.surface) surfaces.set(f.id, f === east ? slope : f)
  for (const p of doc.props) {
    const f = surfaces.get(p.path)
    valid(f && p.x >= f.left && p.x <= f.right, 'Scenery outside path')
  }
  const location = vinePositions(doc)
  const vines = Object.entries(location).map(([id, x]) => {
    const a = slope.surface(x)
    const top = ['roots', 'falls'].includes(id) ? map.floorAt(x) : a
    const bottom =
      id === 'well'
        ? map.floorAt(x, 'Sunken Wharf')
        : id === 'ivy'
          ? surfaces.get('hollow:basin').surface(x)
          : a
    valid(bottom - top >= 80, 'Vine too short')
    return { id, x, y: (top + bottom) / 2, top, bottom }
  })
  for (const entry of [...doc.trails, ...doc.links]) {
    for (const col of entry.trail ? [entry.from] : [entry.from, entry.to]) {
      const x = (col + 0.5) * column
      valid(
        Math.abs(x - location.roots) > 43 && Math.abs(x - location.falls) > 43,
        'Entrance overlaps a vine',
      )
    }
    if (entry.trail === 'sunken-wharf')
      valid(Math.abs((entry.to + 0.5) * column - location.well) > 54, 'Exit overlaps a vine')
  }
  const machines = positions(doc)
  valid(
    location.well - machines.boards > 46 && location.ivy - machines.driftwood >= 22,
    'Vine blocked by machinery',
  )
  return { ...map, surfaces, vines, machines, bank: eastPoints(doc) }
}

export function closest(map, x, y, main = false) {
  let best = null
  for (const f of map.surfaces.values()) {
    if (main && f.id !== 'main') continue
    const u = Math.round(Math.max(f.left, Math.min(x, f.right)))
    const v = f.surface(u),
      distance = Math.hypot(u - x, v - y)
    if (!best || distance < best.distance) best = { x: u, y: v, path: f.id, trail: f.trail, distance }
  }
  return best
}

export function removeTrail(doc, id) {
  doc.trails = doc.trails.filter((p) => p.id !== id)
  doc.links = doc.links.filter((p) => p.trail !== id)
  doc.props = doc.props.filter((p) => p.path !== id)
  for (const key of Object.keys(doc.points)) if (key.startsWith(id + ':')) delete doc.points[key]
}

export function addTrail(doc, a, b, above) {
  const [from, to] = [columnOf(a), columnOf(b)].sort((x, y) => x - y)
  let i = 1
  while (doc.trails.some((t) => t.name === 'Trail ' + i)) i++
  const id = 'trail-' + uid()
  doc.trails.push({
    id,
    name: 'Trail ' + i,
    from,
    to,
    rise: above ? -300 : 300,
    style: above ? 'pine-crown' : 'root-hollow',
    offsets: Array.from({ length: Math.max(0, to - from - 1) }, () => 0),
    stops: [2, 2],
  })
  return id + ':1'
}

export function addLink(doc, a, b) {
  const [p, q] = a.trail ? [b, a] : [a, b]
  valid(!p.trail && q.trail, 'Connect a main point and a side trail')
  doc.links.push({ from: columnOf(p), trail: pathOf(q), to: columnOf(q) })
}

export function uid() {
  return Array.from(crypto.getRandomValues(new Uint32Array(3)), (n) =>
    n.toString(16).padStart(8, '0'),
  ).join('')
}
