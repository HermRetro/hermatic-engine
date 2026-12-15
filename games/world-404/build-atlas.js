import { column, span, heightOn, nearestOn } from '../../engine/core/geometry.js'
import { lakeFloor, lakeOrigin, lakeStart, lakeEnd, relocated } from './regions/sunset-lake.js'

export const cartridges = [
  { id: 'evergreen', name: 'Evergreen', color: '#6affb7' },
  { id: 'tide', name: 'Tide', color: '#61daff' },
  { id: 'ember', name: 'Ember', color: '#ff9560' },
  { id: 'amethyst', name: 'Amethyst', color: '#e8a2ff' },
  { id: 'starlight', name: 'Starlight', color: '#ffeb83' },
]

function requireMap(ok, message) {
  if (!ok) throw new Error('World 4-04: ' + message)
}

function buildMainTrail(regions, left, sectionRegions, place) {
  const trunk = new Map(),
    bells = []
  let start, summit
  const regionIds = new Set()
  for (const [index, region] of regions.entries()) {
    requireMap(region.id && !regionIds.has(region.id), 'Duplicate or missing region ID ' + region.id)
    regionIds.add(region.id)
    requireMap(
      Number.isInteger(region.start) &&
        region.start * span === left + sectionRegions.length * span &&
        region.profile.length,
      'Gap or overlap at ' + region.id,
    )
    for (const row of region.profile) {
      requireMap(row.length === 4 && row.every(Number.isFinite), 'Invalid elevations in ' + region.id)
      sectionRegions.push(index)
      for (const [offset, height] of row.entries()) {
        const col = left / column + trunk.size
        const x = (col + 0.5) * column
        const y = x >= lakeStart && x <= lakeEnd ? lakeFloor(x - lakeOrigin) : height
        const p = place('main:' + col, col, y, {
          camp: region.camps.includes(col),
          coin: offset === 1 || offset === 2 || region.extraCoins.includes(col),
          flag: region.summit === col,
        })
        if (p.flag) {
          requireMap(!summit, 'Duplicate summit')
          summit = p
        }
        if (region.spawn === col) {
          requireMap(!start && p.camp, 'Spawn must be a single campfire')
          start = p
        }
        if (region.bells.includes(col)) {
          p.bell = 1 << bells.length
          bells.push(p)
        }
        trunk.set(col, p)
      }
    }
    for (const col of [
      ...region.camps,
      ...region.extraCoins,
      ...region.bells,
      region.spawn,
      region.summit,
    ]) {
      if (col === undefined) continue
      requireMap(trunk.get(col)?.region === index, 'Invalid column ' + col + ' in ' + region.id)
    }
  }
  requireMap(start && summit && bells.length === 2, 'Expected a starting fire, a summit and two bells')
  return { trunk, start, summit, bells }
}

function buildBranches(trails, trunk, paths, place) {
  const shafts = []
  const routes = new Map(),
    junctions = new Set(),
    placed = new Set()
  for (const trail of trails) {
    const { id, name, from, to, rise, offsets, cart } = trail
    requireMap(
      typeof id === 'string' &&
        /^[a-z][a-z0-9-]*$/.test(id) &&
        id !== 'main' &&
        !routes.has(id) &&
        name &&
        !paths.has(name),
      'Invalid or duplicate trail ' + id,
    )
    requireMap(
      Number.isInteger(from) &&
        Number.isInteger(to) &&
        trunk.has(from) &&
        trunk.has(to) &&
        to > from + 1 &&
        Array.isArray(offsets) &&
        offsets.length === to - from - 1 &&
        offsets.every(Number.isFinite) &&
        Number.isFinite(rise) &&
        rise !== 0,
      'Invalid trail geometry for ' + id,
    )
    const a = trunk.get(from),
      b = trunk.get(to)
    const base = rise + (rise < 0 ? Math.min(a.y, b.y) : Math.max(a.y, b.y))
    const middle = Math.floor((from + to) / 2)
    const item = cartridges.findIndex((entry) => entry.id === cart)
    if (cart !== undefined) {
      requireMap(item >= 0 && !placed.has(item), 'Invalid or repeated cartridge ' + cart)
      placed.add(item)
    }
    const route = []
    paths.set(name, route)
    routes.set(id, { from, route })
    const style = trail.style ?? id
    for (let i = from; i <= to; i++) {
      const end = i === from || i === to
      const y = base + (end ? 0 : offsets[i - from - 1])
      const p = place(id + ':' + (i - from), i, y, { trail: name, style })
      route.push(p)
      if (!end) {
        if (i === middle && item >= 0) {
          p.cart = item
          p.requiresBells = !!trail.requiresBells
        } else if (i <= from + 2 || i >= to - 2) p.coin = true
        continue
      }
      const main = trunk.get(i)
      requireMap(!junctions.has(i) && !main.bell && !main.flag, 'Blocked ladder at column ' + i)
      junctions.add(i)
      const [top, bottom] = main.y < y ? [main, p] : [p, main]
      bottom.ladder = bottom.y - top.y
      shafts.push({ x: main.x, top, bottom })
      const side = i === from ? 0 : 1
      const stops = trail.stops?.[side] ?? Math.floor(bottom.ladder / 153)
      requireMap(Number.isInteger(stops) && stops >= 0, 'Invalid shaft stops for ' + id)
      for (let j = 1; j <= stops; j++) {
        const height = bottom.y - Math.round((bottom.ladder * j) / (stops + 1))
        place(id + ':shaft:' + side + ':' + j, i, height, {
          shaft: true,
          trail: name,
          style,
          coin: j === 1 && side === 0,
        })
      }
    }
  }
  requireMap(placed.size === cartridges.length, 'Missing cartridge')
  return { shafts, routes, junctions }
}

// Connect only after all regions exist. A waterfall can cross the whole map.
function linkPassages(regions, trunk, routes, junctions) {
  for (const region of regions) {
    for (const { from, trail, to } of region.passages) {
      const a = trunk.get(from),
        target = routes.get(trail)
      const b = target?.route[to - target.from]
      requireMap(
        a &&
          b &&
          a.door === null &&
          !a.bell &&
          !a.flag &&
          !b.requiresBells &&
          b.door === null &&
          !junctions.has(from) &&
          b !== target.route[0] &&
          b !== target.route.at(-1),
        'Invalid passage to ' + trail + ' at ' + to,
      )
      a.door = b.id
      b.door = a.id
    }
  }
}

// Numeric indices keep lookups cheap within a visit. Only permanent keys go into saves.
export function buildAtlas(regions, points = {}) {
  const ledges = [],
    byKey = new Map(),
    sectionRegions = []
  const left = regions[0].start * span
  function regionAt(x) {
    const section = Math.floor((x - left) / span)
    return section < 0 ? 0 : (sectionRegions[section] ?? regions.length - 1)
  }
  function place(key, col, y, props = {}) {
    requireMap(!byKey.has(key), 'Duplicate location ' + key)
    const x = (col + 0.5) * column
    const width = props.shaft ? 14 : column
    const p = {
      key,
      id: ledges.length,
      x,
      y,
      left: x - width / 2,
      right: x + width / 2,
      region: regionAt(x),
      shaft: false,
      flag: false,
      coin: false,
      cart: -1,
      requiresBells: false,
      camp: false,
      ladder: 0,
      door: null,
      bell: 0,
      trail: '',
      style: '',
      ...props,
    }
    // A main elevation also changes the base height of branching trails.
    p.y = points[key]?.y ?? y
    ledges.push(p)
    byKey.set(key, p)
    return p
  }

  const { trunk, start, summit, bells } = buildMainTrail(regions, left, sectionRegions, place)
  const right = left + sectionRegions.length * span
  const mainTrail = [...trunk.values()]
  const paths = new Map([['', mainTrail]])
  const trails = regions.flatMap((region) => region.trails)
  const { shafts, routes, junctions } = buildBranches(trails, trunk, paths, place)
  linkPassages(regions, trunk, routes, junctions)
  for (const [key, change] of Object.entries(points)) {
    const p = byKey.get(key)
    requireMap(p, 'Unknown point ' + key)
    p.coin = change.coin ?? p.coin
    p.camp = change.camp ?? p.camp
  }

  const coinPositions = new Map()
  for (const [col, x] of relocated) coinPositions.set(trunk.get(col), x)
  const coinX = (p) => coinPositions.get(p) ?? p.x
  const nearest = (x, trail = '') => nearestOn(paths.get(trail), x)
  function floorAt(x, trail = '') {
    if (!trail && x >= lakeStart && x <= lakeEnd) return lakeFloor(x - lakeOrigin)
    return heightOn(paths.get(trail), x)
  }
  const coinY = (p) => (p.shaft ? p.y : floorAt(coinX(p), p.trail))
  return {
    left,
    right,
    regionAt,
    ledges,
    byKey,
    mainTrail,
    paths,
    shafts,
    trails,
    bells,
    start,
    summit,
    totalCoins: ledges.filter((p) => p.coin).length,
    camps: ledges.filter((p) => p.camp),
    coinX,
    coinY,
    nearest,
    floorAt,
    cabinCoin: trunk.get(3),
    poolCoin: trunk.get(2),
    bridgeCoin: trunk.get(1),
  }
}
