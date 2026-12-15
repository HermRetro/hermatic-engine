import { floorAt, nearest } from '../atlas.js'
import { box, contour } from '../engine/collision.js'

export const hollow = 'Lantern Hollow'
export const wharf = 'Sunken Wharf'
export const lift = { id: 'pump-lift', kind: 'lift', left: -336, right: -264, top: 468, bottom: 697 }
export const pool = { id: 'blue-pool', kind: 'water', left: -194, right: 181, top: 688, bottom: 830 }
export const bridge = contour(
  [
    [-168, 468],
    [132, 468],
  ],
  {
    id: 'rope-bridge',
    trail: hollow,
    drop: true,
  },
)
bridge.bottom = 493
bridge.surface = (x) => 468 + 25 * Math.sin(Math.PI * Math.max(0, Math.min(1, (x - bridge.left) / 300)))
export const gallery = contour(
  [
    [-264, 468],
    [-168, 468],
  ],
  { trail: hollow },
)
export const east = contour(
  [
    [132, 468],
    [205, 452],
    [312, 452],
    [380, 477],
    [450, 477],
    [526, 446],
    [620, 454],
    [672, 475],
    [830, 475],
    [938, 496],
    [1020, 487],
    [1110, 501],
    [1220, 501],
  ],
  { trail: hollow },
)
export const west = contour(
  [
    [-680, 468],
    [-336, 468],
  ],
  { trail: hollow },
)
export const basin = contour(
  [
    [-680, 697],
    [-245, 697],
    [-206, 680],
    [-154, 717],
    [-106, 780],
    [-60, 805],
    [64, 805],
    [132, 769],
    [184, 682],
    [254, 682],
    [320, 706],
  ],
  { trail: hollow },
)
export const rock = box(-47, 557, 65, 720, { trail: hollow, id: 'keel' })
export const boards = box(705, 390, 721, 475, { id: 'hollow:boards', kind: 'breakable', trail: hollow })
export const plate = {
  id: 'hollow:sluice',
  kind: 'plate',
  left: -531,
  right: -497,
  top: 463,
  bottom: 469,
  weight: 2,
}
export const gate = box(-574, 360, -553, 468, { kind: 'gate', signal: plate.id, trail: hollow })
export const lamp = {
  id: 'hollow:light',
  kind: 'switch',
  left: -642,
  right: -612,
  top: 413,
  bottom: 468,
}
export const relic = { id: 'hollow:pearl', kind: 'relic', left: -16, right: 22, top: 766, bottom: 805 }
export const crates = [
  {
    id: 'counterweight',
    kind: 'crate',
    x: -411,
    y: 468,
    half: 15,
    height: 30,
    weight: 2,
    left: -548,
    right: -365,
    plate: plate.id,
  },
  {
    id: 'driftwood',
    kind: 'crate',
    x: 184,
    y: 682,
    half: 13,
    height: 26,
    weight: 1,
    left: 122,
    right: 210,
    buoyant: true,
  },
]
const end = (x, trail, floor = null) => ({
  x,
  trail,
  y: floor ? floor.surface(x) : floorAt(x, trail),
  ground: floor ?? nearest(x, trail),
})
const vine = (id, top, bottom) => ({ id, kind: 'vine', x: top.x, top, bottom })
export const vines = [
  vine('hollow:roots', end(386, ''), end(386, hollow, east)),
  vine('hollow:falls', end(1146, ''), end(1146, hollow, east)),
  vine('hollow:well', end(825, hollow, east), end(825, wharf)),
  vine('hollow:ivy', end(239, hollow, east), end(239, hollow, basin)),
]
export const floors = [west, gallery, bridge, east, basin, rock]
export const objects = [boards, gate, plate, pool, lamp, lift, relic]
export const marks = [
  { id: 'hollow:west', name: 'Lantern Works', left: -680, right: -168, top: 316, bottom: 534 },
  { id: 'hollow:crossing', name: 'Lantern Hollow', left: -168, right: 519, top: 316, bottom: 534 },
  { id: 'hollow:east', name: 'Mistway', left: 519, right: 1220, top: 322, bottom: 534 },
  { id: 'hollow:basin', name: 'The Blue Cistern', left: -680, right: 320, top: 534, bottom: 830 },
]
export const hollowKeys = new Set([...marks, ...vines, boards, plate, lamp, relic].map((p) => p.id))
export function chamber(h) {
  return marks.find((p) => h.x >= p.left && h.x <= p.right && h.y >= p.top && h.y <= p.bottom)
}
