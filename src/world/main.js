import { $, all, motion } from '../shared.js'
import { newGame, advance, rooms, step } from './game.js'
import { controls } from './controls.js'
import { paint, resize } from './render.js'

const scene = $('#scene')
const message = $('#message')
const counter = $('#counter')
const timer = $('#time')
const pauseButton = $('#pause')
const bestKey = 'hermretro.world404.best'
const input = controls(restart, togglePause)
let game = newGame()
let paused = false
let theme = null
let previous,
  accumulator = 0
let lastStatus = ''

function format(seconds) {
  const tenths = Math.floor(seconds * 10)
  return (
    [Math.floor(tenths / 600), Math.floor(tenths / 10) % 60]
      .map((n) => String(n).padStart(2, '0'))
      .join(':') +
    '.' +
    (tenths % 10)
  )
}
function finish() {
  let best = game.elapsed
  try {
    const saved = Number(localStorage.getItem(bestKey))
    if (saved > 0 && saved < best) best = saved
    else localStorage.setItem(bestKey, String(best))
  } catch {
    // Private browsing can disable storage.
  }
  $('#record').textContent = 'Best ' + format(best)
  input.clear()
}

function refresh() {
  const variant = theme ?? [0, 2, 1][game.index]
  resize(game, variant)
  const night = $('#night')
  night.title = variant === 1 ? 'Sunset' : 'Moonlight'
  night.setAttribute('aria-label', night.title)
  night.setAttribute('aria-pressed', String(variant === 1))
  paint(game, 0, null)
}

function update() {
  const { index, phase, score, elapsed, started } = game
  if (started) {
    const time = format(elapsed)
    if (timer.textContent !== time) timer.textContent = time
  }
  const status = [index, phase, score, paused, started, game.reminder > 0].join(':')
  if (status === lastStatus) return
  lastStatus = status
  const won = phase === 'won'
  scene.dataset.room = String(index + 1)
  scene.dataset.phase = paused ? 'paused' : phase
  scene.classList.toggle('won', won)
  scene.classList.toggle('paused', paused)
  scene.classList.toggle('later', index !== 0)
  timer.hidden = !started
  $('#result').hidden = !won
  pauseButton.disabled = won
  pauseButton.setAttribute('aria-label', paused ? 'Resume' : 'Pause')
  pauseButton.title = paused ? 'Resume (Esc)' : 'Pause (Esc)'
  pauseButton
    .querySelector('path')
    .setAttribute('d', paused ? 'M3 1L15 8 3 15Z' : 'M3 2h4v12H3zM9 2h4v12H9z')
  $('#progress').setAttribute('aria-label', 'Room ' + (index + 1) + ' of ' + rooms.length)
  all('#progress i').forEach((el, i) => el.classList.toggle('lit', i <= index))
  $('#score').classList.toggle('reminder', game.reminder > 0)
  counter.textContent = score + '/3'
  message.textContent = paused
    ? 'Paused'
    : won
      ? 'Level found!'
      : phase === 'crossing'
        ? 'Room clear!'
        : game.reminder > 0
          ? 'Coins ' + score + '/3'
          : index
            ? rooms[index].name
            : 'Level not found'
}

function togglePause() {
  if (game.phase === 'won') return
  paused = !paused
  input.clear()
  previous = undefined
  update()
}

function restart() {
  game = newGame()
  paused = false
  theme = null
  input.clear()
  previous = undefined
  accumulator = 0
  refresh()
  update()
}

function loop(ms) {
  const delta = previous === undefined ? 0 : (ms - previous) / 1000
  previous = ms
  if (!paused && !document.hidden) {
    const dt = Math.min(delta, 0.1)
    const room = game.index
    let event
    accumulator += dt
    if (game.started && game.phase !== 'won') game.elapsed += delta
    while (accumulator >= step) {
      event = advance(game, input.read()) ?? event
      accumulator -= step
    }
    if (event === 'win') finish()
    if (room !== game.index) {
      input.clear()
      theme = null
      refresh()
    }
    update()
    if (!motion.matches || game.started || event) paint(game, dt, event)
  }
  requestAnimationFrame(loop)
}

function leave() {
  input.clear()
  if (game.started && !paused && game.phase !== 'won') togglePause()
  previous = undefined
}
window.addEventListener('blur', leave)
document.addEventListener('visibilitychange', () => {
  if (document.hidden) leave()
})
window.addEventListener('resize', refresh)
motion.addEventListener('change', refresh)
$('#night').onclick = () => {
  theme = scene.classList.contains('night') ? 0 : 1
  refresh()
}
$('#reset').onclick = $('#again').onclick = restart
pauseButton.onclick = togglePause
// Pointer activation of a toolbar button shouldn't consume the next Space jump.
for (const button of all('#hud button,#again')) button.onpointerdown = (e) => e.preventDefault()

scene.hidden = false
try {
  refresh()
  update()
  $('#fallback').hidden = true
  requestAnimationFrame(loop)
} catch (error) {
  scene.hidden = true
  throw error
}
