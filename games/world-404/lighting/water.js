import { canvas } from '../../../engine/core/pixels.js'
import { floorAt, lakeOrigin } from '../atlas.js'
import { pool, rock, basin } from '../regions/lantern-hollow.js'
import { cool, moon } from '../../../engine/rendering/batch.js'

const S = Math.sin,
  R = Math.round
// These spans are openings in the drawn scenery. Never reflect through the
// bridge posts, the stone pier or the edges of a sloping bank.
const waters = {
  outside: [
    [173, 330, 258, 46, 0.52],
    [lakeOrigin + 1224, lakeOrigin + 1612, 308, 32, 0.39],
    [pool.left, rock.left, pool.top, 30, 0.42],
    [rock.right + 1, pool.right, pool.top, 30, 0.42],
  ],
  caverns: [
    [-140, 810, 21, 68, 0.52],
    [-140, 810, 165, 68, 0.52],
  ],
  'nature:tide': [[-72, 660, 21, 70, 0.52]],
  'nature:spring': [[-72, 660, 21, 70, 0.42]],
  mill: [[64, 626, 164, 48, 0.38]],
}

export function wave(y, t) {
  return R(1.7 * S(y * 0.64 + t * 2.1) + 1.2 * S(y * 1.31 - t * 1.38))
}

export function water() {
  // Pack vertically flipped, foreshortened snippets of the actual painted
  // scene. No pixel readback or full-viewport upload on either renderer.
  const source = canvas(1, 1)
  const ctx = source.getContext('2d')
  return (batch, scene, layer, avatar) => {
    const { ox, oy, W, H, t, room, hero, g, phone } = scene
    const spans = waters[room || 'outside']
    if (!spans) return
    let row = 0
    for (const [left, right, level, depth, alpha] of spans) {
      const x = Math.max(0, left - ox),
        end = Math.min(W, right - ox),
        width = end - x
      const y = level - oy
      if (level >= scene.bottom || width <= 0 || y <= 0 || y >= H) continue
      // Grow once per visible space and stay stable while the camera pans.
      if (row === 0) {
        const w = Math.min(W, Math.max(...spans.map(([a, b]) => b - a)))
        const h = spans.reduce((sum, span) => sum + span[3], 0)
        if (source.width !== w || source.height !== h) {
          source.width = w
          source.height = h
          ctx.imageSmoothingEnabled = false
        }
      }
      ctx.clearRect(0, row, width, depth)
      ctx.save()
      ctx.beginPath()
      ctx.rect(0, row, width, depth)
      ctx.clip()
      ctx.translate(-x, row)
      ctx.scale(1, -0.6)
      ctx.drawImage(layer, 0, -y)
      if (hero && hero.y < y + 18 && hero.y > y - depth * 1.7) {
        const size = phone ? 44 : 52
        ctx.translate(hero.x, hero.y - y)
        ctx.scale(-g.hero.dir, 1)
        ctx.drawImage(avatar, -size / 2, -R(size * 0.904), size, size)
      }
      ctx.restore()
      const ladder = g.room?.place.links.find((link) => level > link.top.y && level < link.bottom.y)
      const gap = ladder ? ladder.x - ox : room === 'mill' ? 392 - ox : Infinity
      const radius = ladder ? 14 : 36
      const cistern = !room && level === pool.top
      for (let j = 0; j < depth && y + j < H; j += 2) {
        const shift = wave(j, t)
        let a = x,
          b = end
        // Only shore pixels need clipping. Resolve against the same contours
        // used by collision rather than a second hand-fitted approximation.
        if (cistern) {
          while (a < b && basin.surface(a + ox) < level + j + 3) a++
          while (b > a && basin.surface(b + ox - 1) < level + j + 3) b--
        } else if (!room && level === 308) {
          while (a < b && floorAt(a + ox) < level + j + 14) a++
          while (b > a && floorAt(b + ox - 1) < level + j + 14) b--
        }
        a = Math.max(a, x + shift)
        b = Math.min(b, end + shift)
        if (b <= a) continue
        const intensity = alpha * (1 - j / depth) * (0.87 + 0.13 * S(j + t * 2))
        // Leave space for the ladder and the mill wheel in front of the water.
        const leftEnd = Math.min(b, gap - radius),
          rightStart = Math.max(a, gap + radius)
        const height = Math.min(2, H - y - j)
        if (a < leftEnd)
          batch.reflection(a, y + j, leftEnd - a, height, a - x - shift, row + j, intensity)
        if (rightStart < b)
          batch.reflection(
            rightStart,
            y + j,
            b - rightStart,
            height,
            rightStart - x - shift,
            row + j,
            intensity,
          )
        if (j % 8 === 0) {
          const u = a + (b - a) * (0.5 + 0.39 * S(j * 7 + level + t * 0.4))
          const stop = u < leftEnd ? leftEnd : u >= rightStart ? b : u
          if (stop > u)
            batch.rect(u, y + j, Math.min(stop - u, 5 + 3 * S(j + t)), 1, cistern ? cool : moon, 0.56)
        }
      }
      row += depth
    }
    if (!room && oy + H > pool.top && oy < pool.bottom && ox < pool.right && ox + W > pool.left) {
      for (let i = 0; i < 36; i++) {
        const u = -141 + ((i * 71) % 273) + 6 * S(i + t)
        const v = pool.top + 12 + ((i * 43) % 95) + 3 * S(t + i)
        if (v >= basin.surface(u) - 7 || (u > rock.left - 7 && u < rock.right && v < rock.bottom))
          continue
        batch.rect(u - ox, v - oy, 6 + 4 * S(i + t), 1, 0x76eadf, 0.14 + 0.1 * S(t * 2 + i))
      }
    }
    return source
  }
}
