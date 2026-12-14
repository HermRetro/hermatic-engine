import assert from 'node:assert/strict'
import { test } from 'node:test'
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
  const start = game.hero.x
  run(game, 20 / step)
  assert.equal(game.started, false)
  assert.equal(game.hero.x, start)
  run(game, 10, { drop: true })
  assert.equal(game.hero.ground, game.ledges[0])
  run(game, 15, { left: true })
  assert.ok(game.hero.x < start)
  assert.equal(game.hero.ground, game.ledges[0])
  run(game, 36, { right: true })
  assert.ok(game.hero.x > start)
  assert.equal(game.score, 0)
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
  assert.equal(game.score, 1)
  assert.equal(game.hero.ground, game.ledges[1])
  assert.deepEqual(run(game, 120, { drop: true }), ['fall', 'spawn'])
  assert.equal(game.hero.ground, game.ledges[0])
  assert.equal(game.score, 1)
  assert.equal(game.ledges[1].coin, false)
  assert.equal(newGame().ledges[1].coin, true)
})
test('The flag only advances after all three coins are collected', () => {
  const game = newGame()
  const last = game.ledges.at(-1)
  Object.assign(game.hero, { x: 409, y: last.y, ground: last })
  run(game, 60, { drop: true })
  assert.equal(game.phase, 'playing')
  assert.ok(game.reminder > 0)
})
