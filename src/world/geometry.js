import { clamp, ease, lerp } from '../math.js'

export const column = 110
export const span = 4 * column
export const ramp = (x, a, b) => ease(clamp((x - a) / (b - a), 0, 1))

export function nearestOn(route, x) {
  return route[clamp(Math.round((x - route[0].x) / column), 0, route.length - 1)]
}

export function heightOn(route, x) {
  const i = clamp(Math.floor((x - route[0].x) / column), 0, route.length - 2)
  const a = route[i],
    b = route[i + 1]
  return Math.round(lerp(a.y, b.y, ramp(x, a.x, b.x)))
}
