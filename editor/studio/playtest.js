import * as project from '#project'
import { compileWorld } from '../../lib/world/index.js'
import { projectOptions } from '../../lib/authoring/index.js'
import { createSimulation } from '../../lib/simulation/index.js'
import { play } from '../../lib/player/index.js'
import { find } from './ui.js'

export function playtest(doc, start, hour, report) {
  const dialog = find('playtest')
  const game = find('game')
  const copy = structuredClone(doc)
  const { art, simulation } = projectOptions(doc, project)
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
      const message = action ? (action.reason ?? 'E · ' + action.label) : ''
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
  dialog.onclose = () => {
    player.dispose()
    pause.onclick = dialog.onclose = null
  }
  find('stop').onclick = () => dialog.close()
  dialog.showModal()
  game.focus()
}
