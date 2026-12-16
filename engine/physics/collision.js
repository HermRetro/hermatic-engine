import { clamp } from '../core/math.js'

// Coordinates are the centre of the feet. A contour is sampled there, while
// solid boxes collide with the full body, including the underside of a ledge.
export const heroSize = { half: 8, height: 34 }
export const box = (left, top, right, bottom, props = {}) => ({
  left,
  top,
  right,
  bottom,
  solid: true,
  id: null,
  ...props,
})

export function contour(points, props = {}) {
  if (
    points.length < 2 ||
    points.some(([x, y], i) => !Number.isFinite(x + y) || (i > 0 && x <= points[i - 1][0]))
  )
    throw Error('Terrain points must run from left to right')
  const heights = points.map((p) => p[1])
  function surface(x) {
    const i = points.findIndex((p) => p[0] >= x)
    if (i === 0) return points[0][1]
    if (i < 0) return points.at(-1)[1]
    const [a, y] = points[i - 1],
      [b, z] = points[i]
    return y + ((x - a) * (z - y)) / (b - a)
  }
  return {
    id: null,
    left: points[0][0],
    right: points.at(-1)[0],
    top: Math.min(...heights),
    bottom: Math.max(...heights),
    surface,
    points,
    ...props,
  }
}

const level = (p, x) => (p.surface ? p.surface(x) : p.top)
const tolerance = 0.001
// Test the grade of each crossed segment. A flat approach to a junction
// must not dilute the slope of a short step onto a steeper branch.
function tooSteep(shape, x, next, limit) {
  if (x === next || !shape.surface) return false
  const from = clamp(x, shape.left, shape.right)
  const points = shape.points
  if (!points) return level(shape, from) - level(shape, next) > Math.abs(next - from) * limit + tolerance
  const left = Math.min(from, next),
    right = Math.max(from, next)
  const direction = Math.sign(next - from)
  let low = 0,
    high = points.length - 1
  while (low + 1 < high) {
    const mid = (low + high) >>> 1
    if (points[mid][0] <= left) low = mid
    else high = mid
  }
  for (let i = low; i + 1 < points.length && points[i][0] < right; i++) {
    const [a, y] = points[i],
      [b, z] = points[i + 1]
    if (direction * (y - z) > (b - a) * limit + Number.EPSILON) return true
  }
  return false
}

export function sweep(body, size, dx, dy, shapes, maxSlope = Infinity) {
  const { x, y, ground } = body
  const { half, height } = size
  let next = x + dx,
    feet = y + dy,
    support = null,
    blocked = false
  for (const p of shapes) {
    if (!p.solid || y <= p.top + tolerance || y - height >= p.bottom - tolerance) continue
    if (dx > 0 && x + half <= p.left + tolerance) next = Math.min(next, p.left - half)
    if (dx < 0 && x - half >= p.right - tolerance) next = Math.max(next, p.right + half)
  }
  // A narrowing underwater gap can close horizontally while the swimmer
  // rises. Stop at the last point with headroom instead of crossing the bank.
  for (const ceiling of shapes) {
    if (
      !ceiling.solid ||
      y - height < ceiling.bottom - tolerance ||
      next + half <= ceiling.left ||
      next - half >= ceiling.right
    )
      continue
    for (const floor of shapes) {
      if (!floor.surface || next < floor.left || next > floor.right || y > level(floor, x) + tolerance)
        continue
      if (level(floor, next) < ceiling.bottom + height) next = x
    }
  }
  if (next !== x + dx) body.vx = 0
  for (const p of shapes) {
    if (!p.solid || next + half <= p.left || next - half >= p.right) continue
    if (y - height >= p.bottom - tolerance && feet - height < p.bottom) {
      feet = p.bottom + height
      body.vy = 0
    }
  }
  for (const p of shapes) {
    const edge = p.solid ? half - tolerance : 0
    if (next < p.left - edge || next > p.right + edge) continue
    if (dy < 0 && !p.surface) continue
    const before = level(p, x),
      after = level(p, next)
    // Follow descending slopes only from contact. Walking off an edge gives
    // gravity control, even with another valid surface at the same x.
    const join = dx > 0 ? p.left : p.right
    const linked =
      ground?.surface &&
      (dx > 0 ? ground.right : ground.left) === join &&
      Math.abs(level(ground, join) - level(p, join)) < tolerance
    const following = dy >= 0 && ground && (Math.abs(before - y) < tolerance || linked)
    if (!following && y > before + tolerance && y > after + tolerance) continue
    if (!following && feet < after - tolerance) continue
    if (maxSlope !== Infinity && ground && dy >= 0 && tooSteep(p, x, next, maxSlope)) {
      blocked = true
      continue
    }
    if (support && feet <= after) continue
    support = p
    feet = after
  }
  // A fork can offer both a steep ascent and a walkable exit.
  if (!support && blocked) {
    body.vx = 0
    body.vy = 0
    return ground
  }
  body.x = next
  body.y = feet
  body.ground = support?.at ? support.at(next) : support
  if (support) body.vy = 0
  return support
}

export const speed = 196
export const terminalSpeed = 540
export const defaultMovement = { speed, jumpSpeed: 350, gravity: 960 }
export function integrate(h, input, dt, geometry, bounds, water = null, movement = defaultMovement) {
  const direction = Number(!!input.right) - Number(!!input.left)
  if (direction) {
    h.dir = direction
    if (h.vx * direction <= 0) h.vx = direction * (water ? 56 : Math.min(104, movement.speed))
  }
  const push = (direction ? 2000 : 4800) * dt
  h.vx += clamp(direction * (water ? 124 : movement.speed) - h.vx, -push, push)
  h.buffer = input.jump ? 0.115 : Math.max(0, h.buffer - dt)
  h.landing = Math.max(0, h.landing - dt)
  if (water) {
    h.buffer = 0
    const dive = input.down || input.drop
    const target = dive
      ? 112
      : input.held || input.up || input.jump
        ? -142
        : clamp((water.top + (movement.floatDepth ?? 19) - h.y) * 6, -80, 80)
    h.vy += clamp(target - h.vy, -800 * dt, 800 * dt)
    if (input.jump && h.y <= water.top + 23) h.vy = -258
  } else {
    if (h.buffer > 0 && (h.ground || (movement.coyoteTime && h.coyote > 0))) {
      if (movement.coyoteTime) h.coyote = 0
      h.ground = null
      h.vy = -movement.jumpSpeed
      h.buffer = 0
    }
    const gravity = h.vy < 0 && !input.held ? movement.gravity * (2100 / 960) : movement.gravity
    h.vy = Math.min(terminalSpeed, h.vy + gravity * dt)
  }
  const grounded = !!h.ground
  const x = clamp(h.x + h.vx * dt, bounds.left, bounds.right)
  if (h.x === x) h.vx = 0
  const support = sweep(h, heroSize, x - h.x, h.vy * dt, geometry, movement.maxSlope)
  if (movement.coyoteTime) {
    if (support || water) h.coyote = 0
    else h.coyote = grounded ? movement.coyoteTime : Math.max(0, (h.coyote ?? 0) - dt)
  }
  if (support && !grounded) h.landing = 0.08
  if (support || water) h.lastFloor = h.y
  else if (h.y > h.lastFloor + 12) h.lastFloor = h.y - 12
  return support
}
