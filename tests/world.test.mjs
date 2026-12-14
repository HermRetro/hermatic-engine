import assert from 'node:assert/strict'
import { test } from 'node:test'
import { start } from '../src/world/atlas.js'
import { advance, newGame, step } from '../src/world/game.js'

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
test('Late jumps work briefly beyond the edge and buffered jumps fire on landing', () => {
  const game = newGame()
  run(game, 32, { right: true })
  assert.equal(game.hero.ground, null)
  run(game, 1, { jump: true, held: true })
  assert.ok(game.hero.vy < 0)
  const other = newGame()
  run(other, 81, { jump: true, held: true })
  assert.ok(other.hero.vy > 0)
  run(other, 10, { jump: true, held: true })
  assert.ok(other.hero.vy < 0)
})
test('Falling respawns on this bank and retains collected coins', () => {
  const game = newGame()
  run(game, 66, { right: true, jump: true, held: true })
  run(game, 36)
  assert.equal(game.coins.size, 1)
  assert.equal(game.hero.ground, game.ledges[start.id + 1])
  assert.deepEqual(run(game, 160, { drop: true }), ['fall', 'spawn'])
  assert.equal(game.hero.ground, start)
  assert.equal(game.coins.size, 1)
  assert.ok(game.coins.has(start.id + 1))
  assert.equal(newGame().ledges[1].coin, true)
})
test('The opening flag is a landmark, with free movement in either direction', () => {
  const game = newGame()
  const bank = game.ledges[start.id + 3]
  Object.assign(game.hero, { x: 375, y: bank.y, ground: bank })
  run(game, 36, { right: true })
  assert.ok(game.hero.x > 413)
  assert.equal(game.phase, 'playing')
  run(game, 70, { left: true })
  assert.ok(game.hero.x < 370)
})
