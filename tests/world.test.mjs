import assert from 'node:assert/strict'
import { test } from 'node:test'
import { floorAt, start } from '../games/world-404/atlas.js'
import { advance, newGame, step } from '../games/world-404/game.js'

function run(game, count, keys = {}) {
  const events = []
  for (let i = 0; i < count; i++) {
    const event = advance(game, {
      left: false,
      right: false,
      ...keys,
      jump: i === 0 && keys.jump,
      drop: i === 0 && keys.drop,
    })
    if (event) events.push(event)
  }
  return events
}

test('No autoplay, continuous movement, and no dropping through solid banks', () => {
  const game = newGame()
  const initialX = game.hero.x
  run(game, 20 / step)
  assert.equal(game.started, false)
  assert.equal(game.hero.x, initialX)
  run(game, 10, { drop: true })
  assert.equal(game.hero.ground, start)
  run(game, 15, { left: true })
  assert.ok(game.hero.x < initialX)
  assert.equal(game.hero.ground, start)
  run(game, 36, { right: true })
  assert.ok(game.hero.x > initialX)
  assert.equal(game.coins.size, 0)
})
test('Jump height follows the hold, with no second jump in the air', () => {
  const short = newGame(),
    high = newGame()
  run(short, 36, { jump: true })
  run(high, 36, { jump: true, held: true })
  assert.ok(short.hero.y - high.hero.y > 30)
  const velocity = high.hero.vy
  run(high, 1, { jump: true, held: true })
  assert.ok(high.hero.vy > velocity)
})

test('The path follows the bridge, turns on the next step, and stops cleanly', () => {
  const g = newGame()
  run(g, 108, { right: true })
  assert.equal(g.hero.vx, 196)
  assert.equal(g.hero.y, floorAt(g.hero.x))
  assert.ok(g.hero.y > 239)
  assert.equal(g.coins.size, 1)
  run(g, 1, { left: true })
  assert.ok(g.hero.vx < 0)
  run(g, 6)
  assert.equal(g.hero.vx, 0)
})
test('A quiet visit wakes the pool, and a jump does not collect the hidden coin', () => {
  const g = newGame()
  run(g, 674, { right: true })
  run(g, 25, { jump: true })
  assert.ok(g.quiet === 0)
  run(g, 340)
  assert.ok(g.quiet > 2)
  assert.ok(g.coins.has(start.id + 2))
})
test('The opening trail is safe in either direction even during a buffered jump', () => {
  const g = newGame()
  run(g, 65, { right: true, jump: true, held: true })
  run(g, 14, { right: true, jump: true, held: true })
  run(g, 100, { left: true })
  assert.equal(g.hero.y, floorAt(g.hero.x))
  assert.equal(g.phase, 'playing')
})
