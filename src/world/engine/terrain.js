import { sanctuaries } from '../nature/secrets.js'
import { floorAt, nearest, paths } from '../atlas.js'
import { places } from '../interiors/places.js'
import { spatialIndex } from './chunks.js'
import { box, integrate } from './collision.js'

// Retain the original contours and pickup identities. A route contributes
// surfaces to the world, rather than determining a floor underneath every jump.
const limits = new Map()
const surfaces = []
for (const [trail, route] of paths) {
  const left = route[0].x,
    right = route.at(-1).x
  limits.set(trail, { left, right })
  const surface = (x) => floorAt(x, trail)
  const at = (x) => nearest(x, trail)
  for (let a = left; a < right; a += 256) {
    const b = Math.min(a + 256, right)
    let top = Infinity,
      bottom = -Infinity
    for (let x = a; x <= b; x += 8) {
      top = Math.min(top, surface(x))
      bottom = Math.max(bottom, surface(x))
    }
    surfaces.push({ left: a, right: b, top: top - 16, bottom: bottom + 16, surface, at, trail })
  }
}
const outdoors = spatialIndex(surfaces)
const rooms = new Map(
  [...places, ...sanctuaries].map((place) => [
    place,
    spatialIndex(
      place.floors.map((f) => box(f.left - 16, f.y, f.right + 16, f.y + 15, { at: () => f })),
    ),
  ]),
)

export function moveOnTerrain(g, input, dt) {
  const { hero: h, room } = g
  const query = room ? rooms.get(room.place) : outdoors
  const local = query(h.x - 16, h.y - 48, h.x + 16, h.y + 12)
  const floor = integrate(h, input, dt, local, room?.floor ?? limits.get(g.trail))
  if (floor && !room) g.trail = floor.trail
}
