import { clamp } from '../math.js'

// Physics always runs in the same 440-unit world, regardless of screen shape.
export const width = 440
export const step = 1 / 120
export const rooms = [
  {
    name: 'Sunset Crossing',
    ledges: [
      { left: 0, right: 107, y: 238 },
      { left: 144, right: 200, y: 221, coin: true },
      { left: 236, right: 290, y: 205, coin: true },
      { left: 329, right: width, y: 232, coin: true },
    ],
  },
  {
    name: 'Twilight Ruins',
    ledges: [
      { left: 0, right: 77, y: 238 },
      { left: 110, right: 193, y: 190, coin: true },
      { left: 134, right: 206, y: 244, coin: true },
      { left: 235, right: 281, y: 212 },
      { left: 268, right: 324, y: 161, coin: true },
      { left: 351, right: width, y: 228 },
    ],
  },
  {
    name: 'Moonlit Heights',
    ledges: [
      { left: 0, right: 68, y: 236 },
      { left: 99, right: 150, y: 197, coin: true, dx: 21 },
      { left: 184, right: 239, y: 158 },
      { left: 191, right: 251, y: 240, coin: true },
      { left: 288, right: 341, y: 199, coin: true, dy: 15 },
      { left: 377, right: width, y: 224 },
    ],
  },
]

export const flagX = 424
export function coinX(ledge) {
  return ledge.right === width ? 357 : (ledge.left + ledge.right) / 2
}

function spawn(game) {
  const ground = game.ledges[0]
  return {
    x: ground.right - 29,
    y: ground.y,
    vx: 0,
    vy: 0,
    dir: 1,
    ground,
    grace: 0,
    buffer: 0,
    landing: 0,
  }
}
function enterRoom(index) {
  const ledges = rooms[index].ledges.map((ledge) => ({ ...ledge }))
  return {
    index,
    ledges,
    hero: spawn({ ledges }),
    score: 0,
    clock: 0,
    phase: 'playing',
    delay: 0,
    reminder: 0,
  }
}
export function newGame() {
  return { ...enterRoom(0), started: false, elapsed: 0 }
}

function moveLedges(game) {
  const wave = Math.sin(game.clock * 1.9)
  game.ledges.forEach((ledge, i) => {
    const original = rooms[game.index].ledges[i]
    const next = original.left + (original.dx ?? 0) * wave
    if (game.hero.ground === ledge) game.hero.x += next - ledge.left
    ledge.left = next
    ledge.right = next + original.right - original.left
    ledge.previousY = ledge.y
    ledge.y = original.y + (original.dy ?? 0) * wave
  })
}

function move(hero, ledges, input) {
  const direction = Number(input.right) - Number(input.left)
  const push = hero.ground ? 1500 : 890
  if (direction) hero.dir = direction
  hero.vx += clamp(direction * 169 - hero.vx, -push * step, push * step)
  hero.landing = Math.max(0, hero.landing - step)
  hero.grace = hero.ground ? 0.09 : Math.max(0, hero.grace - step)
  hero.buffer = input.jump ? 0.115 : Math.max(0, hero.buffer - step)

  if (input.drop && hero.ground && hero.ground.left > 0 && hero.ground.right < width) {
    // Start below this surface. All lower surfaces still catch the player.
    hero.y = hero.ground.y + 1
    hero.vy = 60
    hero.ground = null
    hero.grace = hero.buffer = 0
  }
  if (hero.grace > 0 && hero.buffer > 0) {
    hero.vy = -350
    hero.ground = null
    hero.grace = hero.buffer = 0
  }
  hero.x = clamp(hero.x + hero.vx * step, 25, width - 25)
  const above = (ledge) => hero.x >= ledge.left - 3 && hero.x <= ledge.right + 3
  if (hero.ground) {
    hero.y = hero.ground.y
    if (above(hero.ground)) return
    hero.ground = null
  }
  // Releasing jump early makes a short hop.
  const gravity = hero.vy < 0 && !input.held ? 2100 : 960
  hero.vy = Math.min(460, hero.vy + gravity * step)
  const previous = hero.y
  hero.y += hero.vy * step
  if (hero.vy < 0) return
  for (const ledge of ledges) {
    if (!above(ledge) || previous > ledge.previousY || hero.y < ledge.y) continue
    hero.y = ledge.y
    hero.vy = 0
    hero.ground = ledge
    hero.landing = 0.08
    break
  }
}

// jump and drop are pressed edges, held is continuous. The renderer consumes
// the returned event once, even when several physics steps share a frame.
export function advance(game, input) {
  if (game.phase === 'won') {
    // Step clear of the flag before celebrating.
    const { hero } = game
    if (hero.vx) {
      hero.x = Math.max(385, hero.x + hero.vx * step)
      if (hero.x === 385) {
        hero.vx = 0
        return 'dance'
      }
    }
    return
  }
  if (game.phase !== 'playing') {
    game.delay -= step
    if (game.delay <= 0) {
      if (game.phase === 'crossing') Object.assign(game, enterRoom(game.index + 1))
      else {
        game.hero = spawn(game)
        game.phase = 'playing'
      }
      return 'spawn'
    }
    return
  }
  if (!game.started) {
    if (!(input.left || input.right || input.jump || input.drop)) return
    game.started = true
  }
  game.clock += step
  game.reminder = Math.max(0, game.reminder - step)
  moveLedges(game)
  const { hero, ledges } = game
  move(hero, ledges, input)
  if (hero.y > 287) {
    game.phase = 'fallen'
    game.delay = 0.36
    return 'fall'
  }
  for (const ledge of ledges) {
    if (!ledge.coin || Math.abs(hero.x - coinX(ledge)) > 13) continue
    const dy = hero.y - (ledge.y - 26)
    if (dy < -6 || dy > 44) continue
    ledge.coin = false
    game.score++
    return 'coin'
  }
  if (hero.ground === ledges.at(-1) && hero.x >= flagX - 22) {
    if (game.score !== 3) {
      game.reminder = 0.8
      return
    }
    hero.vx = 0
    hero.dir = -1
    if (game.index === rooms.length - 1) {
      hero.vx = -150
      hero.landing = 0
      game.phase = 'won'
      return 'win'
    }
    game.phase = 'crossing'
    game.delay = 0.7
    return 'flag'
  }
}
