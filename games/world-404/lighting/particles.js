import { boards, pool, rock, basin } from '../regions/lantern-hollow.js'
import { noise } from './air.js'
import { gold, cool } from '../../../engine/rendering/batch.js'

// Keep short-lived effects in world space. Analytic positions make a splash
// travel the same distance at 30, 60 and 120 Hz, without changing physics.
export function particles() {
  const bursts = []
  let previous,
    lastSwim = 0
  function add(kind, x, y, t) {
    if (bursts.length === 16) bursts.shift()
    bursts.push({ kind, x, y, t })
  }
  return (batch, scene) => {
    const { g, hero, room, reduced, ox, oy, t } = scene
    if (!hero || reduced) {
      bursts.length = 0
      previous = null
      return
    }
    const h = g.hero
    const broken = g.discoveries.has(boards.id)
    if (previous?.g !== g || previous.warp !== g.warp || previous.room !== room) {
      bursts.length = 0
      lastSwim = t
    } else {
      if (h.swimming !== previous.swimming && (h.swimming || previous.swimming)) {
        add('splash', h.x, pool.top, t)
        lastSwim = t
      } else if (h.swimming && h.y < pool.top + 35 && Math.abs(h.vx) > 18 && t - lastSwim > 0.13) {
        add('wake', h.x, pool.top, t)
        lastSwim = t
      }
      if (broken && !previous.broken) add('wood', (boards.left + boards.right) / 2, 434, t)
      if (h.ground && !h.swimming && !previous.ground && previous.vy > 125) add('dust', h.x, h.y, t)
    }
    previous = { g, warp: g.warp, room, ground: h.ground, vy: h.vy, swimming: h.swimming, broken }
    for (let n = bursts.length - 1; n >= 0; n--) {
      const { x, y, t: birth, kind } = bursts[n]
      const age = t - birth
      if (age >= 0.8) {
        bursts.splice(n, 1)
        continue
      }
      const splash = kind === 'splash',
        wood = kind === 'wood'
      if (splash || kind === 'wake') {
        const distance = age * 66 + 4
        for (const side of [-1, 1]) {
          const u = x + side * distance
          if (
            u < pool.left ||
            u > pool.right ||
            basin.surface(u) < y + 6 ||
            (u > rock.left - 4 && u < rock.right)
          )
            continue
          batch.rect(u - ox - 4, y - oy + age * 5, 9, 1, 0xc4fff6, 1 - age / 0.8)
          batch.rect(u - ox - 2, y - oy + age * 5 + 2, 5, 1, cool, 0.8 - age)
        }
        if (!splash) continue
      }
      for (let i = 0; i < (splash ? 21 : wood ? 16 : 8); i++) {
        const r = noise(i + 71)
        const u = x + (r - 0.5) * age * (wood ? 170 : 96)
        const h = splash ? 124 : wood ? 80 : 36
        const v = y - age * h * (0.5 + noise(i) * 0.75) + age * age * 245
        if (v > y + (wood ? 40 : 0)) continue
        const c = wood ? (i % 2 ? 0xcc815d : 0xfab970) : splash ? (i % 2 ? cool : 0xccfff7) : gold
        batch.rect(u - ox, v - oy, wood ? 4 : 1, wood || splash ? 2 : 1, c, 0.95 - age)
      }
    }
  }
}
