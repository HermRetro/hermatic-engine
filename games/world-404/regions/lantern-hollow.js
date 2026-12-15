import { eastPoints, vinePositions, positions } from './hollow-layout.js'
import { design } from '../design.js'
import { floorAt, nearest } from '../atlas.js'
import { box, contour } from '../../../engine/physics/collision.js'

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
  { id: 'hollow:gallery', trail: hollow },
)
export const east = contour(eastPoints(design), { id: 'hollow:east', trail: hollow })
export const west = contour(
  [
    [-680, 468],
    [-336, 468],
  ],
  { id: 'hollow:west', trail: hollow },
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
  { id: 'hollow:basin', trail: hollow },
)
export const rock = box(-47, 557, 65, 720, { trail: hollow, id: 'keel' })
const device = positions(design)
export const boards = box(device.boards - 8, 390, device.boards + 8, 475, {
  id: 'hollow:boards',
  kind: 'breakable',
  trail: hollow,
})
export const plate = {
  id: 'hollow:sluice',
  kind: 'plate',
  left: device.plate - 17,
  right: device.plate + 17,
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
export const relic = {
  id: 'hollow:pearl',
  kind: 'relic',
  left: device.pearl - 19,
  right: device.pearl + 19,
  top: 766,
  bottom: 805,
}
export const crates = [
  {
    id: 'counterweight',
    kind: 'crate',
    x: device.counterweight,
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
    x: device.driftwood,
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
const { roots, falls, well, ivy } = vinePositions(design)
export const vines = [
  vine('hollow:roots', end(roots, ''), end(roots, hollow, east)),
  vine('hollow:falls', end(falls, ''), end(falls, hollow, east)),
  vine('hollow:well', end(well, hollow, east), end(well, wharf)),
  vine('hollow:ivy', end(ivy, hollow, east), end(ivy, hollow, basin)),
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
