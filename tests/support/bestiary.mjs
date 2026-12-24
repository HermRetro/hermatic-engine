import { creature, creaturePoses } from '../../lib/art/index.js'

export const bodies = ['fox', 'cat', 'hare', 'deer', 'frog', 'owl', 'gull', 'songbird']
export const birds = ['owl', 'gull', 'songbird']
const flights = ['takeoff', 'flap', 'glide', 'land']

/** The poses a body has. Only birds fly. */
export const posesOf = (body) =>
  creaturePoses.filter((pose) => birds.includes(body) || !flights.includes(pose))
export const airborne = (pose) => flights.includes(pose)
export const stands = (pose) => !airborne(pose) && pose !== 'swim'

// Each region is one half of a sheet, on the level or on ground that falls away to the right.
const sheets = {
  beasts: { row: bodies.slice(0, 4), slope: 0 },
  birds: { row: bodies.slice(4), slope: 0 },
  'beasts-slope': { row: bodies.slice(0, 4), slope: 0.45 },
  'birds-slope': { row: bodies.slice(4), slope: 0.45 },
}

/** A world with a blank wall for each half sheet. */
export function bestiary() {
  const bounds = { left: 0, top: 0, right: 960, bottom: 270 }
  return {
    version: 1,
    id: 'bestiary',
    seed: 1,
    spawn: 'start',
    regions: Object.keys(sheets).map((id) => ({ id, name: id, kind: 'outdoor', bounds })),
    surfaces: Object.keys(sheets).map((region) => ({
      id: region,
      region,
      points: [
        [0, 268],
        [960, 268],
      ],
    })),
    entities: [{ id: 'start', kind: 'spawn', surface: 'beasts', x: 950 }],
    links: [],
  }
}

/** Every body in every pose it has, a row for each body. */
function foreground({ pixels: p, region }) {
  const { row, slope } = sheets[region.id]
  const [wide, high] = [63, 66]
  p.rect('#5a7f96', 0, 0, 960, 270)
  for (const [j, body] of row.entries())
    for (const pose of posesOf(body)) {
      const left = creaturePoses.indexOf(pose) * wide
      const [x, base] = [left + wide / 2, (j + 1) * high - 6]
      const ground = (at) => base + Math.round((at - x) * slope)
      for (let at = left; at < left + wide - 3; at++) {
        p.rect('#3f8462', at, ground(at), 1, 5)
        p.rect('#92bd53', at, ground(at), 1, 2)
      }
      const y = airborne(pose) ? base - 14 : base
      creature(p, { body, pose, x, y }, 0, stands(pose) ? ground : undefined)
    }
}

export const art = { foreground, hero: () => {} }
