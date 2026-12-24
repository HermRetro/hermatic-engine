import { heightAt } from '../world/spatial.ts'
import { natures } from '../world/species.ts'
import type { Site, Walker } from './life.ts'

/** Columns between the places an animal tries. */
const step = 2

/**
 * Give every animal on foot of one surface and season a nest and a place at each plant, beside those
 * of the others. The first in the list keep to the middle, and where the ground is too short for all
 * of them the rest stand as far from the others as it lets them.
 */
export function berths(residents: readonly { site: Site; walker: Omit<Walker, 'nest' | 'spots'> }[]) {
  const taken: { x: number; room: number }[] = []
  return residents.map(({ site, walker }): Walker => {
    const { kin, seed, left, right, den, pond } = walker
    const room = natures[kin.body].room * kin.size
    const gap = (x: number) =>
      Math.min(...taken.map((other) => Math.abs(other.x - x) - (other.room + room) / 2))

    // The nearest free place to where it would like to be.
    function beside(wish: number, fit = (_: number) => true) {
      const from = Math.min(right, Math.max(left, wish))
      let best = from
      let most = -Infinity
      for (let away = 0; away <= right - left; away += step)
        for (const x of [from + away, from - away]) {
          if (x < left || x > right || !fit(x)) continue
          const free = Math.min(0, gap(x))
          if (free > most) [best, most] = [x, free]
          if (most === 0) return best
        }
      return best
    }

    const inset = ((right - left) * ((seed >>> 8) % 16)) / 100
    const dry = (x: number) => !pond || heightAt(site.surface, x) <= pond.top
    const nest = den ?? beside(seed % 2 ? left + inset : right - inset, dry)
    const wishes = [...site.plants.map(({ x }) => x), pond?.x ?? site.x]
    const spots = wishes.map((x) => beside(x))
    // Nobody sees who lies in a burrow.
    for (const x of den === undefined ? [nest, ...spots] : spots) taken.push({ x, room })
    return { ...walker, nest, spots }
  })
}
