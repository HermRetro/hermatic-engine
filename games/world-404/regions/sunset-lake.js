import { ramp } from '../../../engine/core/geometry.js'
export default {
  id: 'sunset-lake',
  name: 'Sunset Lake',
  start: -1,
  accent: '#ffcc87',
  terrain: 'shore',
  profile: [
    [224, 192, 208, 234],
    [238, 221, 205, 232],
    [207, 183, 216, 233],
    [254, 227, 190, 158],
    [180, 212, 181, 144],
  ],
  camps: [0, 8],
  extraCoins: [3, 15],
  trails: [
    {
      id: 'sunken-wharf',
      name: 'Sunken Wharf',
      offsets: [12, 0, 34, 65, 34, 4, 14],
      from: 4,
      to: 12,
      rise: 312,
      cart: 'tide',
      stops: [2, 2],
    },
  ],
  passages: [{ from: 14, trail: 'crystal-deep', to: 46 }],
  bells: [],
  stags: [],
  kingfishers: [168],
  spawn: 0,
}

// The lake district artwork uses the original sketch's local coordinates.
export const lakeOrigin = -222
export function lakeFloor(x) {
  return Math.round(
    239 -
      6 * ramp(x, 175, 244) +
      6 * ramp(x, 255, 300) +
      (x >= 379 && x <= 567 ? 11 * Math.sin((Math.PI * (x - 379)) / 188) : 0) -
      15 * ramp(x, 577, 712) +
      10 * ramp(x, 735, 811) -
      12 * ramp(x, 856, 949) +
      128 * ramp(x, 967, 1280) +
      10 * ramp(x, 1301, 1432) -
      126 * ramp(x, 1568, 1862) -
      17 * ramp(x, 1930, 2064) +
      10 * ramp(x, 2240, 2390),
  )
}

export const cabinX = 122 + lakeOrigin
export const poolX = 1400 + lakeOrigin
export const lakeStart = lakeOrigin + 57
export const lakeEnd = lakeOrigin + 2477
export const relocated = new Map([
  [1, 474 + lakeOrigin],
  [3, cabinX],
  [2, poolX],
  [10, 1288],
])
