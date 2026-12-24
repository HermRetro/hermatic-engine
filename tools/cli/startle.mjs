import { heightAt } from '../../lib/world/index.js'
import { ProjectError } from '../problem.mjs'
import { whereabouts } from './whereabouts.mjs'

// Where the player starts, out of the animal's mind, and how far off it backs away to.
const start = 120
const clear = 170
// Ticks to run at an animal, and to wait for one to come back. It stays away for some seconds.
const run = 360
const patience = 7200
// Half hours to look ahead for a moment when an animal can take fright.
const looks = 48

const idle = {}
const round = (ticks) => '+' + (ticks / 120).toFixed(2) + ' s'

// Put the player beside an animal and run at it. Returns nothing if it stays where it is.
function flush(sim, id) {
  const animal = whereabouts(sim, id)
  if (!animal) return
  const home = sim.map.surfaces.get(animal.surface)
  const [left, right] = [home.points[0][0], home.points.at(-1)[0]]
  const side = animal.x - left > right - animal.x ? -1 : 1
  const x = Math.max(left + 8, Math.min(right - 8, animal.x + side * start))
  const y = heightAt(home, x)
  const save = sim.save()
  Object.assign(save.player, { region: animal.region, x, y, ground: home.id, lastFloor: y })
  Object.assign(save.player, { vx: 0, vy: 0, dir: -side, climb: null, landing: 0, buffer: 0, coyote: 0 })
  sim.load(save)

  const steps = []
  let moves = []
  function step(input) {
    sim.step(input)
    const last = moves.at(-1)
    if (last?.input === input) last.ticks++
    else moves.push({ input, ticks: 1 })
  }
  function frame(label) {
    steps.push({ label, moves })
    moves = []
  }
  const [toward, away] = side > 0 ? [{ left: true }, { right: true }] : [{ right: true }, { left: true }]
  const fright = () => sim.disturbances.find((event) => event.kind === 'flush' && event.id === id)

  // An animal afloat belongs to the bed of the water. Come up before setting out.
  for (let t = 0; sim.player.water && t < 240; t++) step(idle)
  frame('calm')
  for (let t = 0; t < run && !fright(); t++) step(toward)
  if (!fright()) return
  const { tick } = fright()
  const retreat = () => step(Math.abs(sim.player.x - animal.x) < clear ? away : idle)
  // The view stands on the ground below a bird, so whoever ran at it is in the picture.
  const stage = { ...animal, y: heightAt(home, animal.x) }
  return { save, stage, steps, frame, retreat, since: () => round(sim.tick - tick) }
}

/**
 * Run at an animal, back off and wait for it to return. Returns the save it starts from, where
 * to look and the moves before each frame: one of the calm, a burst from the moment it leaves and
 * two of its return.
 */
export function startle(sim, id, { frames, every }) {
  let scene
  for (let i = 0; i < looks && !scene; i++) {
    const before = sim.save()
    scene = flush(sim, id)
    if (scene) break
    sim.load(before)
    sim.step({ waitHours: 0.5 })
  }
  if (!scene)
    throw new ProjectError(
      `"${id}" took no fright in a whole day. It may be friendly, or keep to a roof or a room. Inspect it to see where it goes`,
    )
  const { save, stage, steps, frame, retreat, since } = scene
  frame(since() + ' flees')
  for (let i = 3; i < frames - 1; i++) {
    for (let t = 0; t < every; t++) retreat()
    frame(since())
  }

  let waited = 0
  function until(arrived) {
    while (!arrived(whereabouts(sim, id))) {
      if (waited++ === patience) throw new ProjectError(`"${id}" did not come back within a minute`)
      retreat()
    }
  }
  // It hides or lands. The next time it shows itself or moves, it is on the way back.
  until((now) => !['flee', 'fly'].includes(now?.activity))
  const refuge = whereabouts(sim, id)
  until((now) => now && (!refuge || now.x !== refuge.x || now.y !== refuge.y))
  for (let t = 0; t < 60; t++) retreat()
  frame(since() + ' returns')
  for (let t = 0; t < 180; t++) retreat()
  frame(since() + ' back')
  return { save, stage, steps }
}
