import { clamp } from '../core/math.js'

const dt = 1 / 120

// Supply this function as globalThis.__traverse in a WASM host. No imports,
// async work or memory allocation inside the WASM tick.
export function traverseWasm(instance) {
  const { memory, traverse_buffer, traverse_step } = instance.exports
  let frame = new Float64Array(memory.buffer, traverse_buffer(), 11)
  return (mode, state, input) => {
    if (state.length !== 4 || input.length > 7) return []
    if (frame.buffer !== memory.buffer) frame = new Float64Array(memory.buffer, traverse_buffer(), 11)
    frame.set(state)
    frame.set(input, 4)
    return traverse_step(mode, input.length) ? Array.from(frame.subarray(0, 4)) : []
  }
}

// Return a fresh body for one simulation tick. Only the host chooses the backend.
export function traverse(mode, body, controls = {}) {
  const { x, y, vx = 0, vy = 0 } = body
  const { drive = 0, brake = 0, windX = 0, left, right } = controls
  let kind, input
  switch (mode) {
    case 'glider':
      kind = 0
      input = [drive, brake, windX, controls.windY ?? 0, controls.pitch ?? 0]
      break
    case 'boat':
      kind = 1
      input = [drive, brake, left, right, controls.surfaceY, controls.current ?? 0, windX]
      break
    case 'train':
      kind = 2
      input = [drive, brake, left, right]
      break
    case 'rope':
      kind = 3
      input = [drive, brake, controls.anchorX, controls.anchorY, controls.length, windX]
      break
    default:
      throw Error('Unknown traversal mode ' + mode)
  }
  const state = [x, y, vx, vy]
  if (
    !state.every(valid) ||
    !input.every(valid) ||
    ((kind === 1 || kind === 2) && left > right) ||
    (kind === 3 && controls.length < 8)
  )
    throw Error('Invalid ' + mode + ' traversal')
  const next = (globalThis.__traverse ?? fallback)(kind, state, input)
  if (next.length !== 4) throw Error('Traversal step failed')
  return { x: next[0], y: next[1], vx: next[2], vy: next[3] }
}

const valid = (value) => Number.isFinite(value) && Math.abs(value) <= 1e100

// Keep the operation order identical to native/traverse so replays survive
// a backend change, including the last few pixels approaching a stop.
function approach(speed, target, acceleration) {
  const change = acceleration * dt
  return speed + clamp(target - speed, -change, change)
}

function coast(x, vx, left, right, deceleration) {
  x = clamp(x, left, right)
  vx = clamp(vx, -Math.sqrt(2 * deceleration * (x - left)), Math.sqrt(2 * deceleration * (right - x)))
  const next = x + vx * dt
  return next <= left || next >= right ? [clamp(next, left, right), 0] : [next, vx]
}

function unit(x, y) {
  const distance = Math.sqrt(x * x + y * y)
  return distance < 1e-9 ? [0, 1] : [x / distance, y / distance]
}

function fallback(mode, [x, y, vx, vy], input) {
  const [throttle, braking] = input
  const drive = clamp(throttle, -1, 1)
  const brake = clamp(braking, 0, 1)
  if (mode === 0) {
    const [, , windX, windY, angle] = input
    const pitch = clamp(angle, -1, 1)
    const wind = clamp(windX, -240, 240)
    const air = vx - wind
    const trim = drive === 0 ? air * 0.997 : drive * (205 - 65 * pitch)
    const target = trim * (1 - brake)
    const speed = approach(air, target, 380 + 180 * brake)
    vx = clamp(speed + wind, -480, 480)
    const lift = Math.min(Math.abs(vx - wind) / 200, 1.35)
    const sink = 155 - lift * (110 + 65 * pitch)
    vy = clamp(vy + (sink + clamp(windY, -240, 240) - vy) * 4.5 * dt, -320, 400)
    return [x + vx * dt, y + vy * dt, vx, vy]
  }
  if (mode === 1) {
    const [, , left, right, surface, current, wind] = input
    const drift = current + 0.18 * wind
    const target = clamp(170 * drive + drift, -260, 260) * (1 - brake)
    const thrust = 85 + 175 * Math.abs(drive) + 300 * brake
    vx = clamp(approach(vx, target, thrust), -260, 260)
    ;[x, vx] = coast(x, vx, left, right, 240)
    const buoyancy = clamp((surface - y) * 64 - vy * 10, -960, 960)
    vy = clamp(vy + buoyancy * dt, -165, 165)
    return [x, y + vy * dt, vx, vy]
  }
  if (mode === 2) {
    const [, , left, right] = input
    const target = drive * 300 * (1 - brake)
    const traction = drive === 0 ? 28 : 135
    vx = clamp(approach(vx, target, traction + 300 * brake), -300, 300)
    ;[x, vx] = coast(x, vx, left, right, 210)
    return [x, y, vx, 0]
  }
  const [, , ax, ay, length, wind] = input
  const [rx, ry] = unit(x - ax, y - ay)
  const speed = vx * ry - vy * rx
  const force = (drive * 520 + clamp(wind, -240, 240)) * ry - 960 * rx
  const next = clamp((speed + force * dt) / (1 + (0.32 + brake * 8) * dt), -600, 600)
  const arc = next * dt
  const [nx, ny] = unit(rx * length + ry * arc, ry * length - rx * arc)
  return [ax + nx * length, ay + ny * length, ny * next, -nx * next]
}
