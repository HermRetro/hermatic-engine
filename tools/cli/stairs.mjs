// Where a flight of stairs fits between two floors of one region.
import { openingOf } from '../../lib/world/flights.js'
import { heightAt } from '../../lib/world/index.js'
import { berth, obstaclesOn, tread } from './rooms.mjs'

/** How far stairs run for each pixel they rise. */
const pitch = 0.85
/** Floor to step onto at the top. */
const landing = 24

const ends = ({ points }) => [points[0][0], points.at(-1)[0]]

// Places for the head of stairs that start at x, the one that faces the longer floor first.
function headsFrom(lower, upper, x) {
  const [left, right] = ends(upper)
  const heads = []
  for (const side of [-1, 1]) {
    // The floors may slope, so measure the rise where the head would be.
    const reach = Math.ceil((heightAt(lower, x) - heightAt(upper, x)) * pitch)
    const head = x + side * reach
    const [from, to] = ends(lower)
    if (head - landing < left || head + landing > right || head < from || head > to) continue
    heads.push({ x: head, open: side < 0 ? head - left : right - head })
  }
  return heads.sort((a, b) => b.open - a.open).map(({ x }) => x)
}

/**
 * The free place for stairs whose foot is nearest to x, as `{ foot, head }`, or undefined.
 * They may take the place of a `flight`.
 */
export function stairsNear(map, [lower, upper], x, flight) {
  const region = map.regions.get(lower.region)
  const blocks = ({ id: surface }, at) =>
    obstaclesOn(map, region, { surface, y: at }, flight).filter(
      ({ top, bottom }) => top >= 4 && bottom <= 30,
    )
  const [left, right] = ends(lower)
  const free = (surface, from, to) => {
    const y = heightAt(surface, (from + to) / 2)
    return blocks(surface, y).every((box) => box.right <= from || box.left >= to)
  }
  for (let step = 0; step <= right - left; step += 4)
    for (const foot of step ? [x - step, x + step] : [x]) {
      if (foot - berth < left || foot + berth > right) continue
      const y = heightAt(lower, foot)
      for (const head of headsFrom(lower, upper, foot)) {
        const at = { x: head, y: heightAt(upper, head) }
        if (y - at.y < landing) continue
        const opening = openingOf({ via: 'stairs', lower: { x: foot, y }, upper: at })
        if (!free(lower, Math.min(foot, head) - tread, Math.max(foot, head) + tread)) continue
        if (free(upper, opening.left - tread, opening.right + tread)) return { foot, head }
      }
    }
}
