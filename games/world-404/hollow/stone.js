import { canvas } from '../../../engine/core/pixels.js'
import { brush, ink, plum, violet, rose, peach, cream } from '../brush.js'
import { floorAt } from '../atlas.js'
import { width, height, chunkWindow } from '../../../engine/physics/chunks.js'
import { west, east, gallery, basin, lift, bridge, rock } from '../regions/lantern-hollow.js'

const S = Math.sin,
  R = Math.round
const moss = '#52b19b',
  mint = '#a8f4cb'
export const roof = (x) =>
  Math.max(
    floorAt(x) + 48,
    x >= 156 && x <= 345 ? 359 + R(5 * S(x * 0.09)) : 0,
    R(330 + 15 * S(x * 0.021) + 7 * S(x * 0.048) + 4 * S(x * 0.19)),
  )
const high = (x) =>
  x < lift.left
    ? west
    : x < lift.right
      ? null
      : x < bridge.left
        ? gallery
        : x <= bridge.right
          ? bridge
          : east

function lip(b, x, y, deep) {
  const { d } = b
  d(ink, x, y, 1, 32)
  d(plum, x, y, 1, 17 + 5 * S(x * 0.08))
  d(x % 12 ? violet : plum, x, y, 1, 10 + 2 * S(x * 0.51))
  d(deep ? moss : rose, x, y, 1, 4 + 2 * S(x * 0.24))
  d(deep ? mint : peach, x, y, 1, 1.6 + S(x * 0.69))
  if (x % 19 === 0) d(cream, x, y)
}
function cap(b, x, y, w) {
  const { d, disk } = b
  d('#7facc0', x - 1, y - w * 2, 3, w * 2)
  disk('#255475', x, y - w * 2, w + 1, w * 0.56)
  disk('#47b9b2', x, y - w * 2 - 1, w, w * 0.5)
  d('#c9fbdc', x - w * 0.4, y - w * 2 - w * 0.52, w)
  d(cream, x + w * 0.45, y - w * 2, 2)
}
function masonry(b, x, y, h) {
  for (let j = 0; j < h; j += 12) {
    const a = y - j
    b.d('#191934', x - 13, a - 12, 27, 13)
    b.d('#463148', x - 11, a - 11, 23, 10)
    b.d('#714052', x - 11, a - 11, 6, 9)
    b.d('#ad6059', x - 11, a - 11, 16)
    if (j % 48 === 0) b.d('#30243c', x - 15, a - 3, 31, 5)
  }
}
// World coordinates drive both the collision contours and their painted edges.
// The repeated margins let branches and arches cross a cell without a seam.
function paint(x0, y0) {
  if (x0 + width < -730 || x0 > 1260 || y0 + height < 270 || y0 > 920) return null
  const layer = canvas(width, height),
    ctx = layer.getContext('2d')
  ctx.translate(-x0, -y0)
  const b = brush(ctx)
  const { d, line, disk, hanging } = b
  for (let x = Math.max(x0, -730); x < Math.min(1260, x0 + width); x++) {
    const y = roof(x),
      depth = x < 452 ? 972 : 514
    if (x >= 157 && x <= 345) {
      d('#222842', x, 304, 1, y - 303)
      for (let n = 0; n < 6; n++)
        if ((x + n * 17) % 39 < 11) d(n % 2 ? '#353854' : '#464865', x, 309 + n * 6)
    }
    d(ink, x, y - 12, 1, depth - y + 12)
    if (x < west.left - 15 || x > east.right + 15) continue
    const base = high(x)
    const a = base ? R(base.surface(x)) : 468
    const bottom = x <= basin.right ? R(basin.surface(x)) : a
    const low = x < basin.right && ((x >= bridge.left && x <= bridge.right) || !base)
    const bank = low ? bottom : a
    d('#191f3e', x, y, 1, bank - y)
    d(x < -172 ? '#30223e' : '#253458', x, y + 21, 1, bank - y - 21)
    const far = R(42 + 21 * S(x * 0.026) + 8 * S(x * 0.11))
    d(x < -172 ? '#463049' : '#2c4963', x, bank - far, 1, far)
    d('#18243f', x, bank - far * 0.5, 1, far * 0.5)
    d('#302743', x, y - 9, 1, 14 + 4 * S(x * 0.067))
    d('#533951', x, y - 4, 1, 6 + 2 * S(x * 0.14))
    d(x < -172 ? '#a25e56' : '#5b687d', x, y, 1, 2)
    if (x <= basin.right && !low) {
      const cap = R(547 + 7 * S(x * 0.08) + 14 * S(x * 0.023))
      d('#18223c', x, cap, 1, bottom - cap)
      d('#243e59', x, cap + 18, 1, bottom - cap - 18)
      d('#21506a', x, bottom - 61 + 15 * S(x * 0.03), 1, 61 - 15 * S(x * 0.03))
      d('#3a3656', x, cap - 5, 1, 8)
      d('#59607f', x, cap, 1, 2)
    }
  }
  // Fractures and hanging roots soften the openings where the layers meet.
  for (let x of [west.left - 20, bridge.left, bridge.right, basin.right + 18, east.right + 17]) {
    const outer = x < west.left || x > east.right
    const y = outer ? roof(x) : 525
    const end = x > east.right ? 501 : 690
    for (let j = y; j < end; j++) {
      const w = R(8 + 3 * S(j * 0.08) + 2 * S(j * 0.39))
      d(ink, x - w, j, w * 2)
      d('#3a3455', x - w + 1, j, w)
      d('#654257', x - w + 1, j, 2)
    }
    for (let i = -2; i < 3; i++) hanging(x + i * 7, y, 28 + (i + 2) * 9)
  }
  for (let x = Math.floor((x0 - 74) / 72) * 72; x < x0 + width + 74; x += 72) {
    if (x < -650 || x > 1190) continue
    const y = roof(x)
    const floor = high(x)
    if (floor && floor !== bridge) {
      const a = R(floor.surface(x))
      if (x < lift.left || (x > 542 && x < 962)) {
        masonry(b, x, a, a - y - 15)
        for (let i = -36; i <= 36; i++) {
          const v = a - 93 - R(27 * Math.sqrt(1 - (i / 36) ** 2))
          if (v > roof(x + i)) d(i % 9 === 0 ? ink : '#3c304c', x + i, v, 1, 12)
        }
      }
    }
    for (let i = 0; i < 4; i++) {
      const u = x + i * 16,
        start = roof(u),
        l = R(13 + 23 * Math.abs(S(u * 0.24)))
      for (let j = 0; j < l; j++) {
        const w = R(8 * (1 - j / l))
        d('#191930', u - w, start + j, 2 * w + 1)
        d('#414568', u - w, start + j, w)
      }
    }
    hanging(x + 6, y, 22 + R(21 * Math.abs(S(x))))
  }
  for (let x = Math.max(-690, x0); x < Math.min(1231, x0 + width); x++) {
    const floor = high(x)
    if (floor && floor !== bridge) lip(b, x, R(floor.surface(x)), x > 859)
    if (x <= basin.right) lip(b, x, R(basin.surface(x)), true)
  }
  for (let x = Math.floor((x0 - 12) / 47) * 47; x < x0 + width + 12; x += 47) {
    const floor = high(x)
    if (x > 147 && x < 1208 && floor) {
      cap(b, x, floor.surface(x), 3 + Math.abs(R(S(x) * 4)))
      cap(b, x + 9, floor.surface(x + 9), 3)
    }
    if (x > -670 && x < 315) cap(b, x, basin.surface(x), 4)
  }
  // A sunken pier creates a submerged arch. Its underside is solid.
  d(ink, rock.left, rock.top, rock.right - rock.left, rock.bottom - rock.top)
  for (let i = 0; i < 8; i++) {
    const x = rock.left + 7 + i * 14
    d('#282b4c', x - 6, rock.top + 3, 13, 149)
    d('#41476a', x - 6, rock.top + 4, 4, 144)
    hanging(x, rock.bottom - 2, 11 + (i % 4) * 4)
    cap(b, x, rock.top, 3 + (i % 4))
  }
  d(moss, rock.left, rock.top, 112, 4)
  d(mint, rock.left, rock.top, 112)
  for (let x = bridge.left; x <= bridge.right; x++) {
    const y = R(bridge.surface(x))
    d(ink, x, y, 1, 11)
    d(x % 11 ? '#aa5650' : ink, x, y, 1, 7)
    d(peach, x, y, 1, 2)
    d(ink, x, y - 32, 1, 4)
    d(rose, x, y - 32, 1, 2)
    if (x % 15 === 0) line('#7f4551', x, y - 31, x, y - 2, 2)
  }
  for (let x of [bridge.left, bridge.right]) b.post(x, 468, 55)
  for (const x of [lift.left, lift.right]) {
    line(ink, x - 5, 352, x - 5, 695, 10)
    line('#865060', x - 3, 352, x - 3, 695, 3)
    line(rose, x - 3, 352, x - 3, 695)
    for (let j = 376; j < 695; j += 24) d(plum, x - 5, j, 11, 5)
  }
  for (let x of [-105, 9, 108]) {
    for (let j = 0; j < 4; j++) {
      const a = x + S(j * 2.7) * 16
      const v = roof(a) + 24
      line('#263c56', a, v, a + S(j) * 4, 438 + j * 18, 4)
      hanging(a, v, 30 + j * 9)
    }
  }
  for (let j = 0; j < 5; j++) {
    disk('#2c3a55', -487 + j * 49, 648, 20, 29)
    d(ink, -503 + j * 49, 645, 32, 52)
  }
  return layer
}
export function stone() {
  const layers = chunkWindow(paint)
  return (ctx, x, y, W, H) => {
    for (const cell of layers(x, y, x + W, y + H)) {
      if (cell.value) ctx.drawImage(cell.value, cell.x, cell.y)
    }
  }
}
