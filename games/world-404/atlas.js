import { indexBySpan } from '../../engine/core/stream.js'
import { compose, design } from './design.js'
import { buildAtlas } from './build-atlas.js'

export const regions = compose(design)
export { cartridges } from './build-atlas.js'
export { ramp, span } from '../../engine/core/geometry.js'
export { lakeFloor, lakeOrigin, lakeStart, lakeEnd, cabinX, poolX } from './regions/sunset-lake.js'

export const {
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
  totalCoins,
  camps,
  coinX,
  coinY,
  nearest,
  floorAt,
  cabinCoin,
  poolCoin,
  bridgeCoin,
} = buildAtlas(regions, design.points)

export const spawnX = start.x + 23
export const spawnY = floorAt(spawnX)
export const branches = trails.map(({ name }) => {
  const route = paths.get(name)
  return { name, route, left: route[0].x - 38, right: route.at(-1).x + 38 }
})
export const nearbyBranches = indexBySpan(branches, (b) => [b.left, b.right])
export const nearbyShafts = indexBySpan(shafts, (s) => [s.x, s.x])
// A hidden pickup can be far from the location that owns its discovery.
const footprint = (p) => [Math.min(p.x, coinX(p)), Math.max(p.x, coinX(p))]
export const nearbyLocations = indexBySpan(ledges, footprint)
export const sceneryLocations = indexBySpan(ledges, footprint)
