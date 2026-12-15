import { forecastAt } from './simulation.js'
import { floorAt, regionAt } from '../atlas.js'
import { east, hollow } from '../regions/lantern-hollow.js'

// Entering fixes an entrance in the player's discoveries. Time can advance
// inside without removing the way home. All keys are independent of position.
/** @type {Array<[string,string,string,number,string,(c:any)=>boolean]>} */
const sites = [
  ['tide', 'Moonstep Pool', 'Moon Shrine', 261, '#93e6fb', (c) => c.night > 0.7],
  [
    'glade',
    'Firefly Grove',
    'The Old Oak',
    -1340,
    '#cdf88a',
    (c) => c.event === 'swarm' || c.night > 0.74,
  ],
  ['spring', 'Rainwater Vault', 'Spillway', 576, '#66e2d8', (c) => c.wet > 0.44],
  ['dial', 'Sundial Court', 'Solar Terrace', 3210, '#ffcd77', (c) => c.hour >= 17 && c.hour < 18.9],
  ['prism', 'Prism Passage', 'Echo Spire', 5250, '#bf9bff', (c) => c.hour >= 23 || c.hour < 1.5],
  ['den', 'Snowdrift Den', 'White Ridge', 7490, '#cdeaff', (c) => c.snow > 0.28 || c.cover > 0.33],
  [
    'orbit',
    'Star Chamber',
    'Orrery',
    9210,
    '#f6a8d9',
    (c) => ['meteors', 'solar-eclipse', 'lunar-eclipse'].includes(c.event),
  ],
]
export const sanctuaries = sites.map(([kind, name, upperName, outside, color, condition], i) => {
  const id = 'nature:' + kind
  const floor = { id, name, y: 0, left: 15, right: 490 + i * 16 }
  const upper = {
    id: id + ':upper',
    name: upperName,
    y: -144,
    left: 124 + i * 5,
    right: floor.right - 10,
  }
  const down = upper.right - 40
  const device = { floor: upper, x: upper.left + 50, label: 'Awaken', unlock: id + ':lit' }
  const trail = kind === 'spring' ? hollow : ''
  const altitude = trail ? east.surface(outside) : floorAt(outside)
  const gate = { outside, altitude, floor, x: 62, label: 'Leave' }
  return {
    id,
    kind,
    name,
    color,
    condition,
    trail,
    altitude,
    region: regionAt(outside),
    floors: [floor, upper],
    doors: [gate],
    devices: [device],
    links: [{ top: upper, bottom: floor, x: down, run: i % 2 ? -70 : 0 }],
  }
})
export const thresholds = sanctuaries.map((place) => ({ ...place.doors[0], place }))
export function revealed(g, place) {
  return g.discoveries.has(place.id) || place.condition(forecastAt(g.world, place.doors[0].outside))
}
export function nearbySecret(g) {
  const h = g.hero
  if (g.room || !h.ground || h.climbing) return
  return thresholds.find(
    ({ place, outside, altitude }) =>
      g.trail === place.trail &&
      Math.abs(h.x - outside) < 22 &&
      Math.abs(h.y - altitude) < 25 &&
      revealed(g, place),
  )
}
