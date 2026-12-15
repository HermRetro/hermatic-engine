import { $, all, motion } from '../shared.js'
import { newGame, advance, action, respawn, restore, save, step, nearbyLadder, explore } from './game.js'
import { regions, totalCoins } from './atlas.js'
import { controls } from './controls.js'
import { paint, resize, tap } from './render.js'
import { chart } from './map.js'

const scene = $('#scene'),
  dialog = $('#journal'),
  timer = $('#time')
const input = controls(reset, pause, map)
let game = restore(),
  theme = null,
  previous,
  accumulator = 0,
  panel = '',
  lastSave = 0
function format(t) {
  const digits = (n) => String(Math.floor(n)).padStart(2, '0')
  return digits(t / 60) + ':' + digits(t % 60) + '.' + (Math.floor(t * 10) % 10)
}
function persist() {
  save(game)
  lastSave = game.clock
}
function show(mode) {
  panel = mode
  input.clear()
  previous = undefined
  const won = mode === 'won',
    confirm = mode === 'confirm'
  scene.classList.toggle('won', won)
  $('#heading').textContent = confirm
    ? 'Reset adventure?'
    : won
      ? game.secret
        ? 'All stars found!'
        : 'Level found!'
      : mode === 'map'
        ? 'World map'
        : 'Paused'
  $('#chart').hidden = won || confirm
  $('#record').textContent = game.best ? 'Best ' + format(game.best) : ''
  $('#resume').textContent = confirm ? 'Cancel' : 'Continue'
  $('#again').textContent = confirm ? 'Reset' : 'New game'
  chart(game)
  if (!dialog.open) dialog.showModal()
  $('#resume').focus({ preventScroll: true })
  persist()
  update()
}
function close() {
  if (game.phase === 'won') game.phase = 'playing'
  panel = ''
  dialog.close()
  scene.classList.remove('won')
  input.clear()
  previous = undefined
  update()
}
function pause() {
  if (panel) close()
  else show('paused')
}
function map() {
  if (panel) close()
  else show('map')
}
function reset() {
  if (panel || !game.started) return
  input.clear()
  respawn(game)
  previous = undefined
  refresh()
}
function update() {
  const h = game.hero
  const status = panel || game.phase
  if (scene.dataset.phase !== status) scene.dataset.phase = status
  if (scene.dataset.region !== regions[game.region].name)
    scene.dataset.region = regions[game.region].name
  scene.classList.toggle('playing', game.started)
  const atBridge = scene.classList.contains('at-bridge')
  $('#message').hidden = !atBridge || !!panel
  const text = game.duration > 0 ? game.notice : game.trail || regions[game.region].name
  const label = game.started && !panel && !atBridge ? text : ''
  if ($('#area').textContent !== label) $('#area').textContent = label
  timer.hidden = !game.started
  const time = format(game.elapsed)
  if (timer.textContent !== time) timer.textContent = time
  const count = game.coins.size + '/' + totalCoins
  if ($('#counter').textContent !== count) $('#counter').textContent = count
  const use = game.tour || game.target !== null ? 'Stop' : action(game) || 'Explore'
  const button = $('#travel')
  button.hidden = !!panel || !!h.climbing
  if (button.querySelector('b').textContent !== use) button.querySelector('b').textContent = use
  $('.climb').hidden = !nearbyLadder(h) || !h.ground?.ladder
  const night = $('#night')
  const title = scene.classList.contains('night') ? 'Sunset' : 'Moonlight'
  if (night.title !== title) {
    night.title = title
    night.setAttribute('aria-label', title)
  }
}
function refresh(resetView = false) {
  resize(game, theme, resetView)
  paint(game, 0, null)
  update()
}
function loop(ms) {
  const dt = previous === undefined ? 0 : Math.min(0.25, (ms - previous) / 1000)
  previous = ms
  if (!document.hidden && (!panel || panel === 'won')) {
    let event
    const rev = game.revision
    accumulator += dt
    while (accumulator + 1e-9 >= step) {
      const command = input.read()
      if (command.use && (game.tour || game.target !== null || !action(game))) {
        explore(game)
        command.use = false
      }
      event = advance(game, command) ?? event
      accumulator -= step
    }
    if (game.revision !== rev || (game.started && game.clock - lastSave >= 5)) persist()
    if (!motion.matches || game.started || event) paint(game, dt, event)
    if (event === 'win') show('won')
    update()
  }
  requestAnimationFrame(loop)
}
function leave() {
  input.clear()
  if (game.started && !panel) show('paused')
  previous = undefined
}
window.addEventListener('blur', leave)
window.addEventListener('pagehide', persist)
document.addEventListener('visibilitychange', () => {
  if (document.hidden) leave()
})
window.addEventListener('resize', () => refresh())
motion.addEventListener('change', () => refresh())
$('#night').onclick = () => {
  theme = scene.classList.contains('night') ? 0 : 1
  refresh()
}
$('#travel').onpointerdown = (e) => e.preventDefault()
$('#travel').onclick = () => {
  input.clear()
  input.interact()
}
$('#game').onclick = (e) => {
  if (panel || game.hero.climbing) return
  input.clear()
  tap(game, e.offsetX)
}
$('#pause').onclick = pause
$('#map').onclick = map
$('#reset').onclick = reset
$('#resume').onclick = close
dialog.oncancel = (e) => {
  e.preventDefault()
  close()
}
$('#again').onclick = () => {
  if (panel !== 'confirm') {
    show('confirm')
    return
  }
  const best = game.best
  game = newGame()
  game.best = best
  theme = null
  accumulator = 0
  close()
  persist()
  refresh(true)
}
for (const button of all('#hud button')) button.onpointerdown = (e) => e.preventDefault()
scene.hidden = false
try {
  refresh(true)
  $('#fallback').hidden = true
  requestAnimationFrame(loop)
} catch (error) {
  scene.hidden = true
  throw error
}
