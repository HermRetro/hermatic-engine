import { $, motion } from '../shared.js'
import { clamp, lerp, ease } from '../math.js'
import { canvas, sprite, outlined } from '../pixels.js'
import motionRows from './movement.json'
import faceRows from './portrait.json'
const idleNames = [
  'Music bob',
  'Hair flutter',
  'Weight shift',
  'Foot tap',
  'Stretch',
  'Curious glance',
  'Edge peek',
  'Sunset gaze',
  'Dance',
  'Sleep',
  'Firefly',
]
function celebrationFrame(side, level) {
  const pic = canvas(104, 104),
    c = pic.getContext('2d'),
    g = faceRows.map((r) => [...r])
  const step = Math.abs(side),
    dx = side * 2,
    lift = level * 2
  const block = (x, y, w, h, color) => {
    c.fillStyle = color === 'W' ? '#fff' : '#000'
    c.fillRect(x + 28, y + 18, w, h)
  }
  function stamp(rows, x, y, flip) {
    rows.forEach((row, j) =>
      [...row].forEach((ch, i) => {
        if (ch !== '.') block(x + 2 * (flip ? row.length - i - 1 : i), y + 2 * j, 2, 2, ch)
      }),
    )
  }
  for (let y = 24; y < 30; y++) for (let x = 11; x < 27; x++) g[y][x] = 'W'
  for (const x of [12, 20])
    for (let j = 0; j < 5; j++) {
      const y = j === 0 || j === 4 ? 27 : 26
      g[y][x + j] = g[y + 1][x + j] = 'K'
    }
  g[32][15] = g[33][16] = g[33][17] = g[32][18] = 'K'
  const feet = [
    '.WKKWWKWWKKW....',
    '..WKWWKWWKKW....',
    '..WKWWKKWWKKW...',
    '..WKWWKKWWWKW...',
    '..WKWWK.KKWKKW..',
    '..WKWWK.WKKKKW..',
    '..WKWWK..WWWW...',
    '..WKKKW.........',
    '..WKKKKW........',
    '...WWWW.........',
  ]
  if (step === 2) stamp(feet, side < 0 ? 8 : 2, 56, side > 0)
  for (let y = 0; y < (step === 2 ? 58 : 76); y++) {
    const sy = y < 58 ? y + lift : y
    const sx = y < 44 ? dx : y < 52 ? Math.sign(side) * 2 : 0
    for (let x = 0; x < 48; x++) {
      const col = g[y][x]
      if (col !== '.') block(x + sx, sy, 1, 1, col)
    }
  }
  if (step === 2) {
    block(12, 56 + lift, 2, 2, 'K')
    const sleeve = ['...WWK', '..WKKK', '.WWKKK', '.WKKKK', '..WWWK']
    stamp(sleeve, side < 0 ? 0 : 30, 48 + lift, side > 0)
  }
  return pic
}
// Two side steps, repeated once. Keep this arrival pose out of the idle rotation.
const sideSteps = [
  [0, 1],
  [-1, 0],
  [-2, -1],
  [-2, 0],
  [-1, 0],
  [0, 1],
  [1, 0],
  [2, -1],
  [2, 0],
  [1, 0],
]
const danceCycle = sideSteps.map(([side, level]) => celebrationFrame(side, level))
const celebrationFrames = [...danceCycle, ...danceCycle, danceCycle[0]]
const watching = idleNames.length + 1
const celebration = idleNames.length
const loops = [3, 2.1, 2.5, 2.4, 3.1, 2.3, 2.6, 3.4, 3.6, 5.4, 3.8, celebrationFrames.length / 10, 2.2]
const firefly = idleNames.indexOf('Firefly')
/** @type {Array<[number, number, ...string[]] | null>} */
const sleeveFrames = [
  null,
  [6, 46, '..WKK', '..WKK', '.WKKK', '.WKKK', '.WKKW', '.WWK', '.WWW'],
  [4, 46, '...WKK', '..WWKK', '..WKKK', '.WKKKW', '.WWWW', '.WW'],
  [2, 44, '....WKK', '.WWWWKK', '.WWKKKK', '..WKKKW', '...WWW'],
  [0, 42, '..W', '..WWWWK', '..WKKWKK', '...WKKKK', '....WWW'],
  [0, 38, '..WW', '.WWW', '.WKKW', '..WKKWW', '...WKKKK', '....WWKK', '......WW'],
]
const fireflyPath = [
  [0, -24, 29],
  [4, -13, 34],
  [8, -10, 29],
  [12, -1, 30],
  [16, 2, 36],
  [24, 2, 36],
  [28, -6, 32],
  [33, -14, 34],
  [38, -22, 20],
]
function tuckHair(g, lift) {
  for (let y = 34; y < 46; y++) {
    if (lift === 1) {
      for (let x = 0; x < 6; x++) g[y][x] = x < 4 || y < 36 ? '.' : 'W'
      if (y >= 36 && y < 40) g[y][6] = g[y][7] = 'K'
      if (y >= 42) for (let x = 0; x < 10; x++) g[y][x] = x < 8 ? '.' : 'W'
    } else {
      for (let x = 0; x < 8; x++) g[y][x] = x < 6 || y >= 42 ? '.' : 'W'
    }
  }
}
function fireflyGesture(tick, lift, block, ctx) {
  if (lift) {
    block(12, 56, 2, 2, 'black')
    if (lift > 1) {
      block(8, 44, 6, 2, 'black')
      block(8, 44, 2, 2, 'white')
    }
    const [x0, y0, ...rows] = sleeveFrames[lift]
    rows.forEach((row, y) =>
      [...row].forEach((pixel, x) => {
        if (pixel !== '.') block(x0 + x * 2, y0 + y * 2, 2, 2, pixel === 'W' ? 'white' : 'black')
      }),
    )
  }
  if (tick <= 0 || tick >= 38) return
  const i = fireflyPath.findIndex(([t]) => t >= tick)
  const [a, x1, y1] = fireflyPath[i - 1],
    [b, x2, y2] = fireflyPath[i]
  const f = ease((tick - a) / (b - a))
  const x = Math.round(lerp(x1, x2, f)),
    y = Math.round(lerp(y1, y2, f))
  ctx.globalAlpha = Math.min(1, tick / 3, (38 - tick) / 3)
  block(x - 1, y, 4, 2, '#ffba55')
  block(x, y - 1, 2, 4, '#ffba55')
  block(x, y, 2, 2, '#fffbd4')
  ctx.globalAlpha = 1
}
const cache = new Map(),
  avatar = $('#avatar'),
  ink = avatar.getContext('2d')
let prevFrame,
  choice = motion.matches ? -1 : firefly,
  idleAge = 0,
  wait = 1.6,
  lastLook = -10,
  lastUsed = idleNames.map(() => -100)
if (!motion.matches) lastUsed[firefly] = 0
export function idleUpdate(dt, walk, arrived, tm, atStudio) {
  const reduce = motion.matches
  if (reduce) {
    choice = -1
    idleAge = 0
    return
  }
  if (walk) {
    idleAge = 0
    wait = 1.35
    choice = arrived ? celebration : -1
    return
  }

  idleAge += dt
  if (choice < 0 && idleAge > wait) {
    const options = idleNames.flatMap((_, i) =>
      tm - lastUsed[i] < (i < 4 ? 10 : i < 8 ? 23 : 40) ? [] : Array(i < 4 ? 5 : i < 8 ? 3 : 1).fill(i),
    )
    if (atStudio && tm - lastLook >= 8) {
      choice = watching
      lastLook = tm
    } else {
      choice = options[Math.floor(Math.random() * options.length)] ?? 0
      lastUsed[choice] = tm
    }
    idleAge = 0
  }
  if (choice >= 0 && idleAge >= loops[choice]) {
    choice = -1
    idleAge = 0
    wait = 1.65 + Math.random() * 2.35
  }
}
function frameFor(act, tick, blink) {
  const key = act + ':' + tick + ':' + blink
  if (cache.has(key)) return cache.get(key)
  const out = canvas(104, 104),
    c = out.getContext('2d'),
    g = faceRows.map((r) => [...r])
  const pi = Math.PI,
    round = Math.round,
    sin = Math.sin
  const u = tick / 32,
    v = ease(clamp(Math.min(u * 5, (1 - u) * 5), 0, 1)),
    beat = sin(u * 6 * pi)
  const lift = act === firefly ? clamp(Math.min(tick - 5, 33 - tick), 0, 5) : 0
  const tilt = 2 * Math.min(2, lift)
  if (lift) tuckHair(g, lift)
  const dance = act === 8,
    sleep = act === 9,
    smile = dance || (act === firefly && tick > 17 && tick < 26)
  const down = round(dance ? -4 * Math.abs(beat) * v : 0)
  const sway = round(act === 2 ? 3 * v : act === 6 ? -6 * v : dance ? 4 * beat * v : sleep ? -2 * v : 0)
  const nod = round(
    act === 0
      ? (1 - beat) * 1.6 * v
      : act === 6 || act === watching
        ? 3 * v
        : act === 7 || act === 4
          ? -2 * v
          : sleep
            ? (4 + sin(6 * pi * u)) * v
            : lift
              ? -2
              : act < 0
                ? tick
                : 0,
  )
  const breeze = round(act === 1 ? sin(6 * pi * u) * v * 5 : 0)
  const closed =
    blink || (sleep && u > 0.16 && u < 0.92) || (act === 4 && u > 0.24 && u < 0.76) || (dance && v > 0.7)
  const glance = act === 5 ? round(v * (u < 0.45 ? -1 : 2)) : 0
  if (act !== firefly) {
    for (let y = 24; y <= 29; y++) for (let x = 11; x < 26; x++) g[y][x] = 'W'
    for (let x of [12, 20]) {
      if (closed) {
        for (let i = 0; i < 5; i++) g[27 - (smile && i > 0 && i < 4 ? 1 : 0)][x + i] = 'K'
      } else
        for (let j = 0; j < 6; j++)
          for (let i = 0; i < (x === 20 && j < 2 ? 5 : 4); i++) {
            const y = j + 24 + (act === watching && v > 0.5 ? 1 : 0) - (act === 7 && v > 0.6 ? 1 : 0)
            g[y][x + glance + i] = 'K'
          }
    }
  }
  g[32][16] = g[32][17] = g[33][16] = g[33][17] = 'K'
  if (smile) {
    g[32][16] = g[32][17] = 'W'
    g[32][15] = g[32][18] = 'K'
  }
  if (sleep && u > 0.1 && u < 0.29)
    for (let y = 31; y < 35; y++) for (let x = 16; x < 19; x++) g[y][x] = 'K'
  const block = (x, y, w, h, color) => {
    c.fillStyle = color
    c.fillRect(28 + round(x), 18 + round(y), w, h)
  }
  function segment(a, b, r, col) {
    const n = Math.max(1, Math.ceil(Math.hypot(a[0] - b[0], a[1] - b[1])))
    for (let j = 0; j <= n; j++)
      block(lerp(a[0], b[0], j / n) - r, lerp(a[1], b[1], j / n) - r, r * 2, r * 2, col)
  }
  function limb(points, leg = false) {
    /** @type {Array<[number, string]>} */
    const layers = [
      [leg ? 6 : 4, 'white'],
      [leg ? 4 : 2, 'black'],
      [2, 'white'],
    ]
    for (const [r, color] of layers) {
      if (leg || color === 'black' || r === 4)
        for (let i = 1; i < points.length; i++) segment(points[i - 1], points[i], r, color)
      const [x, y] = points.at(-1)
      if (!leg && r === 2 && color === 'white') block(x - 2, y - 2, 4, 4, color)
      if (leg && r !== 2) block(x - r - 3, y - r, 2 * r + 4, r * 2, color)
    }
  }
  if (dance) {
    for (const side of [1, -1]) {
      const s = side * (beat * v)
      const heel = round(70 + down - (s > 0 ? 10 : 2) * Math.abs(s))
      const hip = 21 + side * 5
      limb(
        [
          [hip, 55 + down],
          [hip + Math.min(0, s * 9) - 2, 63 + down - 4 * Math.abs(s)],
          [hip + s * 9, heel],
        ],
        true,
      )
    }
  }
  if (act === 4 && v > 0.05)
    for (let side of [-1, 1])
      limb([
        [21 + side * 5, 48],
        [21 + side * (9 + 19 * v), 48 - v * 6],
        [21 + side * (9 + 21 * v), 55 - v * 32],
      ])
  for (let y = 0; y < 76; y++) {
    if (y >= 58 && dance) break
    const move = round(sway * clamp((58 - y) / 16, 0, 1)),
      Y = y + round(down * clamp((76 - y) / 21, 0, 1)) + (y < 44 ? nod : 0)
    for (let x = 0; x < 48; x++) {
      const ch = g[y][x]
      if (ch === '.') continue
      const flutter = y > 30 && y < 46 && x > 31 ? round((breeze * (y - 30)) / 15) : 0
      const tap =
        act === 3 && x < 22 && y > 65 ? round((3 * Math.max(0, sin(u * 8 * pi)) * v * (y - 65)) / 10) : 0
      block(x + move + flutter + (y < 44 ? tilt : 0), Y - tap, 1, 1, ch === 'W' ? 'white' : 'black')
    }
  }
  if (nod < 0) block(13 + sway, 44 + nod + down, 16, -nod, 'black')
  if (act === firefly) fireflyGesture(tick, lift, block, c)
  if (sleep && v > 0.8)
    for (let j = 0; j < 2; j++) {
      const z = (u * 3.5 + j * 0.5) % 1,
        x = round(-6 - z * 7),
        y = round(24 - z * 24)
      block(x, y, 5, 1, 'white')
      block(x + 3, y + 1, 2, 1, 'white')
      block(x + 2, y + 2, 1, 1, 'white')
      block(x, y + 3, 2, 1, 'white')
      block(x, y + 4, 5, 1, 'white')
    }
  if (act === 0 && v > 0.6) {
    const x = 52 + round(2 * beat),
      y = 16 - round(8 * ((u * 3) % 1))
    block(x, y, 2, 7, '#ffcf8b')
    block(x + 1, y, 4, 2, '#ffcf8b')
    block(x - 3, y + 6, 5, 3, '#ffcf8b')
  }
  if (dance) {
    const swing = beat * v
    limb([
      [27 + sway, 47 + down],
      [27 + sway - 7 * swing, 52 + down],
      [25 + sway - 14 * swing, 54 + down - 6 * Math.abs(swing)],
    ])
  }
  cache.set(key, out)
  return out
}
// The original Sunset poses face right. Mirror once into the idle sprite's
// coordinate system, keeping the shoes on the same baseline in every frame.
function movementFrame(rows) {
  const left = rows.map((row) => [...row].reverse().join(''))
  const padded = ['.'.repeat(32), ...left.map((row) => '.' + row + '.'), '.'.repeat(32)]
  const pose = outlined(sprite(padded, { K: '#000', W: '#fff' }), '#fff')
  const out = canvas(104, 104),
    ctx = out.getContext('2d')
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(pose, 16, 12, 64, 84)
  // Follow the crown through the original bob and landing compression.
  // Keep the source arms and lower hair in front of the moving body.
  const crown = left.findIndex((row) => row.includes('K'))
  const x = 18 + 2 * (left[crown].indexOf('K') - 10),
    y = 12 + 2 * crown
  const portrait = frameFor(-1, 0, false)
  ctx.clearRect(x, y, 48, 34)
  ctx.drawImage(portrait, 28, 18, 48, 34, x, y, 48, 34)
  ctx.drawImage(portrait, 38, 52, 18, 6, x + 10, y + 34, 18, 6)
  return out
}
const movement = {
  run: motionRows.run.map(movementFrame),
  jumpUp: movementFrame(motionRows.jumpUp),
  jumpTop: movementFrame(motionRows.jumpTop),
  fall: motionRows.fall.map(movementFrame),
  land: movementFrame(motionRows.land),
}
function currentFrame(p, walk, landing, tm) {
  if (choice === celebration) return celebrationFrames[Math.floor(idleAge * 10)]
  if (walk) {
    if (!p.jump) return movement.run[Math.floor(tm * 14) % 8]
    const vy = p.dy * walk
    if (Math.abs(vy) < 55) return movement.jumpTop
    return vy < 0 ? movement.jumpUp : movement.fall[Math.floor(tm * 8) % 2]
  }
  if (landing > 0.001) return movement.land
  if (choice === firefly) return frameFor(firefly, Math.floor(idleAge * 10), false)
  const tick =
    choice < 0
      ? !motion.matches && Math.sin(tm * 2.7) > 0.3
        ? 1
        : 0
      : Math.floor((idleAge / loops[choice]) * 32)
  return frameFor(choice, tick, choice < 0 && !motion.matches && tm % 3.7 > 3.56)
}

export function drawGirl(p, { dpr, pixelScale: n, stageWidth, W, zoom, rise }, walk, dir, landing, tm) {
  const im = currentFrame(p, walk, landing, tm)
  if (avatar.width !== 104 * n || avatar.height !== 104 * n) {
    avatar.width = avatar.height = n * 104
    prevFrame = null
  }
  avatar.style.width = avatar.style.height = (104 * n) / dpr + 'px'
  if (prevFrame !== im || avatar.dataset.dir !== String(dir)) {
    ink.setTransform(1, 0, 0, 1, 0, 0)
    ink.clearRect(0, 0, 104 * n, 104 * n)
    if (!dir) ink.setTransform(-1, 0, 0, 1, 104 * n, 0)
    ink.imageSmoothingEnabled = false
    ink.drawImage(im, 0, 0, n * 104, n * 104)
    prevFrame = im
    avatar.dataset.dir = dir
  }
  const x = clamp(
    Math.round(((stageWidth - W * zoom) / 2 + p.x * zoom) * dpr),
    28 * n,
    stageWidth * dpr - 28 * n,
  )
  const y = Math.round((rise + p.y) * zoom * dpr)
  avatar.style.transform = 'translate3d(' + (x - 52 * n) / dpr + 'px,' + (y - 94 * n) / dpr + 'px,0)'
}
