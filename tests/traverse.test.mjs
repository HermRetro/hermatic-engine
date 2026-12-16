import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { traverse, traverseWasm } from '@hermretro/hermatic-engine/physics/traverse'

const origin = { x: 0, y: 0 }
const route = { left: -500, right: 500, surfaceY: 20 }
const rope = { anchorX: 36, anchorY: -20, length: 100 }

function run(mode, body, controls, ticks) {
  for (let tick = 0; tick < ticks; tick++) body = traverse(mode, body, controls)
  return body
}

test('Gliding trades speed for lift, responds to air currents and stalls under braking', () => {
  const fly = (controls) => run('glider', origin, { drive: 1, ...controls }, 240)
  const level = fly({})
  const flare = fly({ pitch: 1 })
  const dive = fly({ pitch: -1 })
  assert.ok(flare.x < level.x && level.x < dive.x)
  assert.ok(flare.vy > 0 && flare.vy < level.vy && level.vy < dive.vy)
  assert.equal(fly({ drive: 0.5 }).vx, level.vx / 2)
  assert.ok(fly({ windX: 40 }).x > level.x)
  assert.ok(fly({ windY: -90 }).vy < 0)
  const stalled = run('glider', level, { brake: 1 }, 120)
  assert.equal(stalled.vx, 0)
  assert.ok(stalled.vy > 140)
  assert.ok(run('glider', level, { drive: -1 }, 180).vx < 0)
})

test('A boat floats to the waterline and drifts with the current and wind', () => {
  const controls = { ...route, current: 25, windX: 50 }
  const floating = traverse('boat', origin, controls)
  assert.ok(floating.y > 0 && floating.y < 1)
  const settled = run('boat', floating, controls, 360)
  assert.ok(Math.abs(settled.y - route.surfaceY) < 0.001)
  assert.equal(settled.vx, 34)
  assert.ok(traverse('boat', settled, { ...controls, surfaceY: 12 }).vy < 0)
  assert.equal(run('boat', settled, { ...controls, brake: 1 }, 120).vx, 0)
})

for (const mode of ['train', 'boat']) {
  test(mode + ' coasts, brakes and stops at both ends even under sustained power', () => {
    let body = run(mode, origin, { ...route, drive: 1 }, 100)
    const coasting = traverse(mode, body, route)
    assert.ok(coasting.vx > 0 && coasting.vx < body.vx)
    assert.equal(run(mode, body, { ...route, brake: 1 }, 120).vx, 0)
    for (const drive of [1, -1]) {
      const end = drive * 500
      let slowing = false
      for (let tick = 0; tick < 1080; tick++) {
        const before = body.vx * drive
        body = traverse(mode, body, { ...route, drive })
        assert.ok(body.x >= route.left && body.x <= route.right)
        if (before > body.vx * drive && body.vx * drive > 0) slowing = true
        if (mode === 'train') assert.equal(body.y, 0)
      }
      assert.ok(slowing)
      assert.equal(body.x, end)
      assert.equal(body.vx, 0)
    }
  })
}

test('Pumping a rope keeps a fixed radius, a tangent release and bounded speed', () => {
  let body = { x: rope.anchorX, y: rope.anchorY }
  for (let i = 0; i < 12000; i++) {
    body = traverse('rope', body, { ...rope, drive: body.vx < 0 ? -1 : 1, windX: 35 })
    const dx = body.x - rope.anchorX,
      dy = body.y - rope.anchorY
    assert.ok(Math.abs(Math.hypot(dx, dy) - rope.length) < 1e-10)
    assert.ok(Math.abs(dx * body.vx + dy * body.vy) < 1e-8)
    assert.ok(Math.hypot(body.vx, body.vy) <= 600.000001)
    if (i === 20) assert.ok(body.x > rope.anchorX && body.vx > 50)
  }
})

test('Entering a vehicle at excessive speed stays within its motion limits', () => {
  for (const direction of [-1, 1]) {
    const speed = 1e6 * direction
    const body = Object.freeze({ ...origin, vx: speed, vy: speed })
    const controls = { ...route, windX: speed, windY: speed, current: speed, drive: speed }
    const glider = traverse('glider', body, controls)
    assert.ok(Math.abs(glider.vx) <= 480 && glider.vy >= -320 && glider.vy <= 400)
    const boat = traverse('boat', body, controls)
    assert.ok(Math.abs(boat.vx) <= 260 && Math.abs(boat.vy) <= 165)
    const train = traverse('train', body, controls)
    assert.ok(Math.abs(train.vx) <= 300 && train.vy === 0)
    assert.deepEqual(traverse('train', body, { left: 0, right: 0 }), { ...origin, vx: 0, vy: 0 })
  }
})

test('Bad geometry and non-finite controls are rejected before dispatch', () => {
  assert.throws(() => traverse('train', origin, { left: 1, right: 0 }), /Invalid/)
  assert.throws(() => traverse('boat', origin), /Invalid/)
  assert.throws(() => traverse('glider', origin, { pitch: NaN }), /Invalid/)
  assert.throws(() => traverse('rope', origin, { ...rope, length: 0 }), /Invalid/)
  assert.throws(() => traverse('other', origin), /Unknown/)
})

// Compile the dependency-free crate in isolation. Running npm test never needs
// to fetch the desktop player's platform dependencies or write a workspace lock.
test('Native Rust, WASM and JS agree on every tick of the same replay', async (t) => {
  const target = 'wasm32-unknown-unknown'
  const lib = spawnSync('rustc', ['--print', 'target-libdir', '--target', target], { encoding: 'utf8' })
  if (lib.error?.code === 'ENOENT' || (lib.status === 0 && !existsSync(lib.stdout.trim()))) {
    return t.skip('Install Rust and rustup target add ' + target + ' to run parity tests')
  }
  assert.equal(lib.status, 0, lib.stderr)
  const cwd = mkdtempSync(join(tmpdir(), 'hermatic-traverse-'))
  t.after(() => {
    for (const entry of readdirSync(cwd)) rmSync(join(cwd, entry), { recursive: true })
    rmSync(cwd, { recursive: true })
  })
  for (const entry of ['Cargo.toml', 'src', 'examples']) {
    cpSync(new URL('../native/traverse/' + entry, import.meta.url), join(cwd, entry), {
      recursive: true,
    })
  }
  const env = { ...process.env, CARGO_TARGET_DIR: join(cwd, 'target') }
  const build = (...args) =>
    execFileSync('cargo', ['build', '--offline', '--release', '--quiet', ...args], { cwd, env })
  build('--example', 'replay')
  build('--target', target, '--lib')
  const bytes = readFileSync(join(cwd, 'target', target, 'release', 'hermatic_traverse.wasm'))
  const { instance, module } = await WebAssembly.instantiate(bytes)
  assert.deepEqual(WebAssembly.Module.imports(module), [])
  const wasm = traverseWasm(instance)
  assert.deepEqual(wasm(3, [0, 0, 0, 0], [1, 0]), [])
  const requests = []
  function replayFrames() {
    const frames = []
    for (const mode of ['glider', 'boat', 'train', 'rope']) {
      let body = { x: 85, y: 25, vx: 25.75, vy: -3.5 }
      for (let tick = 0; tick < 1440; tick++) {
        const controls = {
          ...route,
          ...rope,
          drive: tick < 500 ? 1 : tick < 1100 ? -1 : 0.45,
          brake: tick > 1300 ? 1 : 0,
          pitch: (tick % 181) / 90 - 1,
          current: -15,
          windX: (tick % 60) - 30,
          windY: -15,
          surfaceY: 25 + (tick % 25) / 5,
        }
        body = traverse(mode, body, controls)
        assert.ok(Object.values(body).every(Number.isFinite))
        frames.push(Object.values(body))
      }
    }
    return frames
  }
  const expected = replayFrames()
  globalThis.__traverse = (kind, state, input) => {
    requests.push([kind, ...state, ...input].map((n) => (Object.is(n, -0) ? '-0' : n)).join(' '))
    return wasm(kind, state, input)
  }
  try {
    const results = replayFrames()
    for (let i = 0; i < results.length; i++) assert.deepEqual(results[i], expected[i], 'WASM frame ' + i)
  } finally {
    delete globalThis.__traverse
  }
  const replay = join(cwd, 'target', 'release', 'examples', 'replay')
  const output = execFileSync(replay, [], { input: requests.join('\n'), encoding: 'utf8' })
  const native = output.trim().split('\n')
  assert.equal(native.length, expected.length)
  for (let i = 0; i < native.length; i++)
    assert.deepEqual(JSON.parse(native[i]), expected[i], 'native frame ' + i)
})
