import { buildWorld } from '../../lib/world/index.js'
import { createSimulation } from '../../lib/simulation/index.js'
import { createRenderer } from '../../lib/art/index.js'
import { projectOptions } from '../../lib/authoring/index.js'

export function standard(world, config) {
  return ({ canvas }) => {
    const options = projectOptions(world, config)
    const sim = createSimulation(buildWorld(world), options.simulation)
    const renderer = createRenderer(canvas, options.art)
    const ctx = canvas.getContext('2d')
    let paused = false
    const key = world.id + '.save.v1'
    const saved = localStorage.getItem(key)
    if (saved) {
      try {
        sim.load(JSON.parse(saved))
      } catch {
        /* Handles incompatible old worlds. */
      }
    }
    let notice = '',
      remaining = 0
    function label(text, x, y) {
      ctx.fillStyle = '#10132bdd'
      ctx.fillRect(x - 4, y - 10, Math.min(canvas.width - x, text.length * 6 + 8), 14)
      ctx.fillStyle = '#ffefcf'
      ctx.fillText(text, x, y)
    }
    return {
      step(held, press) {
        if (press.blur) paused = true
        else if (press.pause || (paused && press.enter)) paused = !paused
        if (paused) return
        if (press.time) sim.setHour(sim.environment.night ? 9 : 23)
        if (press.reset && localStorage.getItem(key)) {
          try {
            sim.load(JSON.parse(localStorage.getItem(key)))
          } catch {
            notice = 'Incompatible save'
            remaining = 240
          }
        }
        const action = sim.step({
          left: held.left,
          right: held.right,
          jump: press.jump,
          held: held.jump,
          down: held.down,
          use: press.use || press.enter,
        })
        if (remaining > 0) remaining--
        if (action) {
          notice = (action.locked ? action.reason : action.label) ?? ''
          remaining = 180
          if (!action.locked)
            try {
              localStorage.setItem(key, JSON.stringify(sim.save()))
            } catch {
              notice = 'Save unavailable'
            }
        }
      },
      draw() {
        renderer.draw(sim)
        const action = sim.action()
        label(sim.map.regions.get(sim.player.region).name, 12, 16)
        if (paused) label('Paused   Esc to resume', 12, canvas.height - 12)
        else if (remaining) label(notice, 12, canvas.height - 12)
        else if (action)
          label(
            action.locked ? (action.reason ?? 'Locked') : 'E  ' + action.label,
            12,
            canvas.height - 12,
          )
      },
      inspect: () => ({ paused, ...sim.save() }),
    }
  }
}
