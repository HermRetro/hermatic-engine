import { buildWorld } from '../../lib/world/index.js'
import { createSimulation } from '../../lib/simulation/index.js'
import { createRenderer } from '../../lib/art/index.js'
import { projectOptions } from '../../lib/authoring/index.js'
import { soundtrack } from '../../lib/shell/sound.js'

export function standard(world, config) {
  return ({ canvas }) => {
    const options = projectOptions(world, config)
    const key = world.id + '.save.v1'
    let muted = localStorage.getItem(key + '.sound') === 'off'
    // The host's audio bridge plays the same soundscape as the browser shell.
    let sound
    const sim = createSimulation(buildWorld(world), {
      ...options.simulation,
      onEvent(event) {
        options.simulation.onEvent?.(event)
        if (!muted) sound?.event(event)
      },
    })
    sound = soundtrack(sim)
    const renderer = createRenderer(canvas, options.art)
    const ctx = canvas.getContext('2d')
    let paused = false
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
    function store() {
      try {
        localStorage.setItem(key, JSON.stringify(sim.save()))
      } catch {
        notice = 'Save unavailable'
        remaining = 180
      }
    }
    let pick = 0
    // Replies the story allows right now. Up and down move between them.
    const replies = (line) => line.choices.filter((choice) => !choice.blocked)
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
        if (paused) {
          sound.stop()
          return
        }
        if (press.map) {
          muted = !muted
          if (muted) sound.stop()
          notice = muted ? 'Sound off' : 'Sound on'
          remaining = 180
          try {
            localStorage.setItem(key + '.sound', muted ? 'off' : 'on')
          } catch {
            /* The preference lasts for this run. */
          }
        }
        if (press.time) sim.setHour(sim.environment.night ? 9 : 23)
        if (press.reset && localStorage.getItem(key)) {
          try {
            sim.load(JSON.parse(localStorage.getItem(key)))
          } catch {
            notice = 'Incompatible save'
            remaining = 240
          }
        }
        const line = sim.story?.line(sim.environment)
        if (line) {
          const open = replies(line)
          if (press.up || press.down)
            pick = (pick + (press.down ? 1 : open.length - 1)) % Math.max(1, open.length)
          pick = Math.min(pick, Math.max(0, open.length - 1))
          if (press.use || press.enter) {
            sim.step(open.length ? { choose: open[pick].command.choice } : { leave: true })
            pick = 0
            store()
          } else sim.step({})
          return
        }
        const action = sim.step({
          left: held.left,
          right: held.right,
          jump: press.jump,
          held: held.jump,
          up: held.up,
          down: held.down,
          use: press.use || press.enter,
        })
        if (remaining > 0) remaining--
        if (action) {
          if (!muted) sound.action(action)
          notice = (action.locked ? action.reason : action.label) ?? ''
          remaining = 180
          if (!action.locked) {
            renderer.travel(sim, action)
            store()
          }
        }
      },
      draw() {
        renderer.draw(sim)
        if (!paused && !muted) sound.update()
        const action = sim.action()
        const climb = sim.player.climb ? undefined : sim.climbs()[0]
        label(sim.map.regions.get(sim.player.region).name, 12, 16)
        const line = sim.story?.line(sim.environment)
        if (paused) label('Paused   Esc to resume', 12, canvas.height - 12)
        else if (line) {
          const open = replies(line)
          const rows = open.length
            ? open.map((choice, i) => (i === pick ? '> ' : '  ') + choice.label)
            : ['> Continue']
          label(
            (line.name ? line.name + ': ' : '') + line.text,
            12,
            canvas.height - 12 - rows.length * 16,
          )
          rows.forEach((row, i) => label(row, 12, canvas.height - 12 - (rows.length - 1 - i) * 16))
        } else if (remaining) label(notice, 12, canvas.height - 12)
        else if (action)
          label(
            action.locked ? (action.reason ?? 'Locked') : 'E  ' + action.label,
            12,
            canvas.height - 12,
          )
        else if (climb)
          label(
            climb.reason ?? (climb.input === 'up' ? 'Up  ' : 'Down  ') + climb.label,
            12,
            canvas.height - 12,
          )
      },
      inspect: () => ({ paused, ...sim.save() }),
    }
  }
}
