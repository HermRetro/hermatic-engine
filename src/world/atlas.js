import { clamp, ease, lerp } from '../math.js'
// The central trail is measured in 440-unit stretches. Heights are absolute,
// so any two trails can share a junction without loading another scene.
export const regions = [
  { name: 'Whispering Pines', start: -6, accent: '#85e0ae' },
  { name: 'Sunset Lake', start: -1, accent: '#ffcc87' },
  { name: 'Twilight Ruins', start: 4, accent: '#ff98aa' },
  { name: 'Crystal Caverns', start: 9, accent: '#80eee6' },
  { name: 'Moonlit Heights', start: 14, accent: '#9dd5ff' },
  { name: 'Observatory', start: 19, accent: '#ffe2a0' },
]
export const left = -6 * 440,
  right = 22 * 440
export const regionAt = (x) => regions.reduce((i, region, n) => (x >= region.start * 440 ? n : i), 0)
export const cartridges = [
  ['Evergreen', '#6affb7'],
  ['Tide', '#61daff'],
  ['Ember', '#ff9560'],
  ['Amethyst', '#e8a2ff'],
  ['Starlight', '#ffeb83'],
]
export const ramp = (x, a, b) => ease(clamp((x - a) / (b - a), 0, 1))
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

const profile = [
  // Forest switchbacks
  [132, 165, 140, 107],
  [125, 157, 190, 162],
  [133, 121, 150, 183],
  [214, 185, 149, 177],
  [209, 221, 184, 196],
  // Lake shore
  [224, 192, 208, 234],
  [238, 221, 205, 232],
  [207, 183, 216, 233],
  [254, 227, 190, 158],
  [180, 212, 181, 144],
  // Aqueduct
  [116, 83, 105, 140],
  [112, 84, 51, 75],
  [102, 125, 88, 48],
  [83, 114, 146, 113],
  [147, 185, 210, 245],
  // Descent into the fault
  [279, 312, 342, 309],
  [328, 364, 398, 422],
  [389, 357, 382, 412],
  [380, 341, 310, 335],
  [301, 265, 227, 191],
  // Cloud staircase
  [152, 117, 85, 51],
  [14, -15, 14, -16],
  [-48, -87, -120, -96],
  [-132, -167, -137, -171],
  [-210, -244, -282, -317],
  // Summit
  [-350, -381, -346, -383],
  [-416, -455, -489, -525],
  [-563, -596, -633, -633],
]
export const ledges = []
const trunk = new Map()
function platform(x, y, w, props = {}) {
  const p = {
    id: ledges.length,
    x,
    y,
    left: x - w / 2,
    right: x + w / 2,
    region: regionAt(x),
    shaft: false,
    flag: false,
    coin: false,
    cart: -1,
    camp: false,
    ladder: 0,
    door: null,
    bell: 0,
    trail: '',
    ...props,
  }
  ledges.push(p)
  return p
}

function gold(p) {
  p.coin = true
}
for (const [n, heights] of profile.entries()) {
  const section = n - 6
  for (const [column, y] of heights.entries()) {
    const i = section * 4 + column
    const x = i * 110 + 55
    const p = platform(x, x >= -165 && x <= 2255 ? lakeFloor(x - lakeOrigin) : y, 110, {
      camp: i % 8 === 0,
    })
    trunk.set(i, p)
    if (column === 1 || column === 2) gold(p)
  }
}
gold(trunk.get(3))
trunk.get(87).flag = true
export const trails = [
  // Each branch connects two different points by way of two vertical shafts.
  // The signed offset sets its elevation above or below the main trail.
  {
    name: 'Pine Crown',
    offsets: [-37, -62, -93, -78, -42, -24],
    from: -22,
    to: -15,
    rise: -330,
    cart: 0,
  },
  { name: 'Root Hollow', offsets: [23, 47, 79, 49, 17], from: -14, to: -8, rise: 288, cart: -1 },
  { name: 'Sunken Wharf', offsets: [12, 0, 34, 65, 34, 4, 14], from: 4, to: 12, rise: 312, cart: 1 },
  {
    name: 'Bell Tower',
    offsets: [-35, -66, -102, -131, -98, -65, -34],
    from: 19,
    to: 27,
    rise: -372,
    cart: 2,
  },
  { name: 'Mirror Grotto', offsets: [32, 60, 33, 0, 33, 60, 32], from: 32, to: 40, rise: 334, cart: -1 },
  { name: 'Crystal Deep', offsets: [31, 65, 79, 114, 85, 51, 27], from: 42, to: 50, rise: 404, cart: 3 },
  { name: 'Sky Garden', offsets: [-29, -57, -35, -16, -47, -30], from: 58, to: 65, rise: -368, cart: 4 },
  {
    name: 'Star Rail',
    offsets: [0, -15, -15, -44, -44, -28, 0],
    from: 70,
    to: 78,
    rise: -350,
    cart: -1,
  },
]
for (const trail of trails) {
  const { name, from, to, rise, cart } = trail
  const a = trunk.get(from),
    b = trunk.get(to)
  const base = rise + (rise < 0 ? Math.min : Math.max)(a.y, b.y)
  const middle = Math.floor((from + to) / 2)
  for (let i = from; i <= to; i++) {
    const end = i === from || i === to
    const y = base + (end ? 0 : trail.offsets[i - from - 1])
    const p = platform(trunk.get(i).x, y, 110, { trail: name })
    if (end) {
      const main = trunk.get(i)

      const low = rise < 0 ? main : p
      low.ladder = Math.abs(main.y - y)
      // Keep established discovery IDs and place the old shaft coins on the ropes.
      const originalY = (i) => profile[Math.floor(i / 4) + 6][((i % 4) + 4) % 4]
      const oldBase = rise + (rise < 0 ? Math.min : Math.max)(originalY(from), originalY(to))
      const levels = Math.ceil(Math.abs(originalY(i) - oldBase) / 153)
      for (let j = 1; j < levels; j++) {
        const shelf = platform(p.x, low.y - Math.round((low.ladder * j) / levels), 14, {
          shaft: true,
          trail: name,
        })
        if (j === 1 && i === from) gold(shelf)
      }
    } else {
      if (i === middle && cart >= 0) p.cart = cart
      else if ([from + 1, from + 2, to - 1, to - 2].includes(i)) gold(p)
    }
  }
}
export const bells = [trunk.get(17), trunk.get(29)]
bells.forEach((p, i) => (p.bell = 1 << i))
// Waterfalls hide paired passageways. These link different levels of the map.
for (const [i, j] of [
  [-19, 37],
  [14, 46],
  [35, 75],
]) {
  const a = trunk.get(i),
    b = ledges.find((p) => p.trail && p.x === trunk.get(j).x)
  a.door = b.id
  b.door = a.id
}
for (const i of [-21, 15, 31]) gold(trunk.get(i))
export const totalCoins = ledges.filter((p) => p.coin).length
export const summit = trunk.get(87)
export const start = trunk.get(0)
export const camps = ledges.filter((p) => p.camp)
export const mainTrail = [...trunk.values()]

export const cabinX = 122 + lakeOrigin,
  poolX = 1400 + lakeOrigin
export const cabinCoin = trunk.get(3),
  poolCoin = trunk.get(2)
const relocated = new Map([
  [trunk.get(1), 474 + lakeOrigin],
  [cabinCoin, cabinX],
  [poolCoin, poolX],
  [trunk.get(10), 1288],
])
export function coinX(p) {
  return relocated.get(p) ?? p.x
}
export const paths = new Map([['', mainTrail]])
export const shafts = []
for (const { name, from, to } of trails) {
  const route = ledges.filter((p) => p.trail === name && !p.shaft)
  paths.set(name, route)
  for (const [main, side] of [
    [trunk.get(from), route[0]],
    [trunk.get(to), route.at(-1)],
  ]) {
    const [top, bottom] = main.y < side.y ? [main, side] : [side, main]
    shafts.push({ x: main.x, top, bottom })
  }
}
export function nearest(x, trail = '') {
  const route = paths.get(trail)
  return route[clamp(Math.round((x - route[0].x) / 110), 0, route.length - 1)]
}
export function floorAt(x, trail = '') {
  if (!trail && x >= -165 && x <= 2255) return lakeFloor(x - lakeOrigin)
  const route = paths.get(trail)
  const i = clamp(Math.floor((x - route[0].x) / 110), 0, route.length - 2)
  const a = route[i],
    b = route[i + 1]
  return Math.round(lerp(a.y, b.y, ramp(x, a.x, b.x)))
}
export function coinY(p) {
  return p.shaft ? p.y : floorAt(coinX(p), p.trail)
}
