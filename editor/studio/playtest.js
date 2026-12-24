import { compileWorld } from '../../lib/world/index.js'
import { createSimulation } from '../../lib/simulation/index.js'
import { play } from '../../lib/player/index.js'
import { optionsFor } from './options.js'
import { find } from './ui.js'

export function playtest(doc, start, hour, report) {
  const dialog = find('playtest')
  const game = find('game')
  const copy = structuredClone(doc)
  const { art, simulation } = optionsFor(doc)
  if (start) copy.spawn = start
  const scene = createSimulation(compileWorld(copy), { ...simulation, hour })
  const place = find('location')
  const meter = find('performance')
  const prompt = find('prompt')
  const pause = find('pause')
  let paused = false
  let frames = 0
  let since = performance.now()
  let region
  meter.textContent = ''
  pause.textContent = 'Pause'

  const player = play(game, scene, {
    root: dialog,
    art,
    onError(error) {
      dialog.close()
      report(error.message)
    },
    onFrame(sim) {
      if (region !== sim.player.region) {
        region = sim.player.region
        place.textContent = sim.map.regions.get(region).name
      }
      const action = sim.action()
      const climbs = sim.climbs()
      const line = sim.story?.line(sim.environment)
      const message = line
        ? (line.name ? line.name + ': ' : '') +
          line.text +
          line.choices.map((choice, i) => '  ' + (i + 1) + ' · ' + choice.label).join('') +
          '  0 · Leave'
        : action
          ? (action.reason ?? 'E · ' + action.label)
          : climbs
              .map(({ input, label, reason }) => reason ?? (input === 'up' ? 'W · ' : 'S · ') + label)
              .join('  ')
      // The keys climb as well, but a finger needs a button where there is somewhere to go.
      for (const way of ['up', 'down'])
        find('climb-' + way).hidden = !climbs.some(({ input }) => input === way)
      if (prompt.value !== message) prompt.value = message

      // Measure intervals between actual draws, independent of physics ticks.
      const now = performance.now()
      const elapsed = now - since
      frames++
      if (elapsed >= 500) {
        const interval = elapsed / frames
        meter.textContent = Math.round(1000 / interval) + ' FPS · ' + interval.toFixed(1) + ' ms/frame'
        frames = 0
        since = now
      }
    },
  })
  pause.onclick = () => {
    paused = !paused
    player.pause(paused)
    pause.textContent = paused ? 'Resume' : 'Pause'
    frames = 0
    since = performance.now()
    game.focus()
  }
  // Number keys answer a conversation.
  dialog.onkeydown = ({ key }) => {
    const line = scene.story?.line(scene.environment)
    if (!line || key < '0' || key > '9') return
    const choice = line.choices[Number(key) - 1]?.command.choice
    if (key === '0') player.send({ leave: true })
    else if (choice) player.send({ choose: choice })
  }
  dialog.onclose = () => {
    player.dispose()
    pause.onclick = dialog.onclose = dialog.onkeydown = null
  }
  find('stop').onclick = () => dialog.close()
  dialog.showModal()
  game.focus()
}
