import type { Disturbance } from '../ecology/types.ts'
import { spans } from '../world/traits.ts'
import type { CompiledWorld } from '../world/types.ts'
import { HZ, type Player } from './types.ts'

/** How many of each kind there are at most, and how long each stays. The oldest make way. */
export const limits: Record<Disturbance['kind'], { most: number; ticks: number }> = {
  flush: { most: 8, ticks: 3 * HZ },
  print: { most: 24, ticks: 15 * HZ },
  ripple: { most: 8, ticks: 1.5 * HZ },
}
/** Pixels between two footprints. */
const step = 11
/** Ticks between two rings from a swimmer. */
const stroke = 40

/** What the player and the animals have just stirred up in the player's region. Nothing here is saved. */
export function disturbances(map: CompiledWorld, soft: () => boolean) {
  const found: Disturbance[] = []
  let trod = -Infinity
  let left = false

  function add(event: Disturbance) {
    const { most } = limits[event.kind]
    const same = found.filter(({ kind }) => kind === event.kind)
    if (same.length >= most) found.splice(found.indexOf(same[0]), 1)
    found.push(event)
  }

  /** Mark where the player has just been. */
  function follow({ x, y, vx, dir, ground, water, region }: Readonly<Player>, tick: number) {
    for (let i = found.length - 1; i >= 0; i--)
      if (tick - found[i].tick >= limits[found[i].kind].ticks) found.splice(i, 1)
    if (water !== null) {
      if (vx && tick % stroke === 0)
        add({ kind: 'ripple', x, y: map.volumes.get(water)!.bounds.top, tick })
      return
    }
    if (ground === null || Math.abs(x - trod) < step) return
    trod = x
    const surface = map.surfaces.get(ground)
    if (!surface || spans(surface) || map.regions.get(region)!.kind === 'interior' || !soft()) return
    left = !left
    add({ kind: 'print', x: x + (left ? -2 : 2), y, tick, dir })
  }

  return {
    found: found as readonly Disturbance[],
    add,
    follow,
    clear() {
      found.length = 0
      trod = -Infinity
    },
  }
}
