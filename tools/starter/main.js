import { buildAuthoredOptions } from '@hermretro/hermatic-engine/authoring'
import { buildWorld } from '@hermretro/hermatic-engine/world'
import { createSimulation } from '@hermretro/hermatic-engine/simulation'
import { play } from '@hermretro/hermatic-engine/player'
import world from './world.json'

const { art, simulation } = buildAuthoredOptions(world)
const sim = createSimulation(buildWorld(world), simulation)
const canvas = document.querySelector('canvas')
const place = document.querySelector('#place')
const action = document.querySelector('#action')
const portrait = matchMedia('(orientation: portrait)')
function resize() {
  canvas.width = portrait.matches ? 280 : 480
}
resize()
portrait.addEventListener('change', resize)

play(canvas, sim, {
  art,
  onFrame() {
    const name = sim.map.regions.get(sim.player.region).name
    if (place.textContent !== name) place.textContent = name
    const prompt = sim.action()
    action.hidden = !prompt
    if (prompt) {
      const text = prompt.locked ? prompt.reason : 'E · ' + prompt.label
      if (action.textContent !== text) action.textContent = text
    }
  },
})
