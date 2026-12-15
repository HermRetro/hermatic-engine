import { canvas } from '../../engine/core/pixels.js'
import {
  branches,
  floorAt,
  lakeOrigin,
  lakeStart,
  lakeEnd,
  regionAt,
  regions,
  ramp,
  span,
} from './atlas.js'
import { brush, ink, plum, violet, peach, rose } from './brush.js'
import { lake } from './lake.js'
import { wildlife } from './wildlife.js'
import { sceneryWindow } from '../../engine/core/stream.js'
const S = Math.sin,
  R = Math.round
// Paint in world space. Adjacent chunks draw the same overhanging silhouettes.
function hillside(a) {
  const top = Math.min(...[0, 110, 220, 330, 440].map((i) => floorAt(a + i))) - 398
  const layer = canvas(span, 990),
    ctx = layer.getContext('2d')
  ctx.translate(-a, -top)
  const { d, pine, rock, rnd, tuft, hanging } = brush(ctx, 9000 + a)
  for (let x = a; x < a + span; x++) {
    const y = floorAt(x),
      terrain = regions[regionAt(x)].terrain
    // The roof rises out of the ravine and joins the next bank without a scene transition.
    if (x >= 3790 && x < 6200) {
      const depth = ramp(x, 3790, 4380) * (1 - ramp(x, 5680, 6200))
      const roof = y - R(84 + depth * 142 + 16 * S(x * 0.024) + 5 * S(x * 0.13))
      const crest = roof - R(depth * 280)
      d('#10152f', x, crest, 1, roof - crest + 1)
      d('#17213e', x, roof, 1, y - roof + 2)
      for (let j = 0; j < 3; j++) {
        const r = y - R(126 - j * 34 + 12 * S(x * 0.034 + j) + 6 * S(x * 0.083))
        d(['#243151', '#22435d', '#1a304c'][j], x, Math.max(roof, r), 1, 150)
      }
      d('#1e2847', x, roof - 12, 1, 19)
      d('#344469', x, roof + 4, 1, 4 + 4 * S(x * 0.38))
      if (x % 8 === 0) {
        let len = 10 + R(26 * Math.abs(S(x * 0.02)))
        for (let j = 0; j < len; j++) {
          let w = R(6 * (1 - j / len))
          d('#18203d', x - w, roof + j, 2 * w + 1)
          d('#405479', x, roof + j, w)
        }
      }
      if (x % 35 === 0) pine(x, crest + 5, 120 + rnd() * 84, ink)
    }
    if (x >= lakeStart && x < lakeEnd) {
      d(ink, x, 508, 1, 470)
      continue
    }
    const snow = terrain === 'snow',
      cave = terrain === 'cave'
    const color = snow ? '#d8ebf0' : cave ? '#93e3dc' : peach
    d(ink, x, y, 1, 604)
    d(plum, x, y, 1, 13 + S(x * 0.026) * 4)
    d(violet, x, y + 2, 1, 5 + rnd() * 3)
    if (x % 9) d('#242644', x, y + 9, 1, 5 + rnd() * 8)
    d(snow ? '#7798be' : cave ? '#478994' : rose, x, y, 1, 3 + rnd() * 2)
    d(color, x, y, 1, 1 + rnd())
    if (rnd() < 0.25) d(color, x, y - 1)
    if (!snow && !cave && rnd() < 0.095) tuft(x, y)
    if (rnd() < 0.022) rock(x, y + 33, 7 + rnd() * 9, 6 + rnd() * 9)
  }
  // Ancient aqueduct, with broken parapets and hanging roots.
  for (let x = a - 110; x <= a + span + 110; x += 110) {
    const y = floorAt(x)
    if (x > 2350 && x < 3760) {
      const n = R(91 + 28 * S(x))
      for (let j = 0; j < n; j += 11) {
        d('#1d213c', x - 15, y - j - 12, 31, 12)
        d('#483954', x - 14, y - j - 11, 19, 10)
        d('#835367', x - 14, y - j - 11, 4, 9)
        d('#c47469', x - 14, y - j - 11, 10)
      }
      d(ink, x - 19, y - n - 12, 40, 12)
      d('#955e67', x - 18, y - n - 11, 38, 4)
      d(peach, x - 18, y - n - 11, 30)
      if (x % 330 !== 0)
        for (let i = 0; i < 110; i++) {
          const u = i / 110
          const h = R(
            y -
              n -
              5 +
              (floorAt(x + 110) - y + n - R(91 + 28 * S(x + 110))) * u -
              42 * Math.sqrt(4 * u * (1 - u)),
          )
          d(ink, x + i, h, 1, 17)
          d(i % 11 ? plum : ink, x + i, h, 1, 13)
          d('#a16673', x + i, h, 1, 4)
          d('#ffb377', x + i, h)
        }
      hanging(x + 12, y - n - 5, 36)
    }
    if (x < -170 || (x > 6080 && x < 8500)) {
      const snow = x > 0
      for (let j = 0; j < 4; j++) {
        const ax = x + j * 27
        pine(ax, floorAt(ax) + 2, 62 + Math.abs(S(ax * 19)) * 115, ink, snow ? '#91a8c6' : '#454569')
      }
    }
    if (x >= 8490) {
      // Ribbed piers and a copper orrery along the summit.
      const h = 36 + R(Math.abs(S(x)) * 61)
      d(ink, x - 9, y - h, 19, h + 1)
      d(plum, x - 7, y - h, 7, h)
      d('#9d728a', x - 8, y - h, 2, h)
      d(peach, x - 10, y - h, 21, 2)
      for (let i = 0; i < 64; i++) {
        const angle = (i * Math.PI) / 32
        d('#e59870', x + 13 * Math.cos(angle), y - h - 14 + 13 * S(angle), 2, 2)
      }
      d(ink, x - 2, y - h - 29, 4, 29)
      d('#ffdb97', x - 1, y - h - 16, 3, 4)
    }
  }
  return { layer, top }
}
function branchBounds({ route }) {
  const low = Math.max(...route.map((p) => p.y))
  const top = Math.min(...route.map((p) => p.y)) - 235
  const below = route[0].y > floorAt(route[0].x)
  const bottom = below ? low + 265 : Math.max(...route.map((p) => floorAt(p.x))) + 36
  return { top, bottom, below }
}
function branch({ name, route, left: start, right: end }) {
  const style = route[0].style
  const { top, bottom, below } = branchBounds({ route })
  const image = canvas(end - start + 1, bottom - top)
  const ctx = image.getContext('2d')
  ctx.translate(-start, -top)
  const { d, disk, pine, rock, hanging, tuft, post } = brush(ctx, 10670 + start)
  const wood = ['sunken-wharf', 'pine-crown', 'star-rail'].includes(style)
  // Tall supports are painted behind the deck. Their bases follow the slope underneath.
  if (!below)
    for (let x = start + 40; x < end; x += 113) {
      const y = floorAt(x, name),
        base = floorAt(x)
      if (style === 'pine-crown') {
        pine(x, base, base - y + 65, ink, '#434258')
        pine(x + 15, y + 6, 100 + R(30 * S(x)), '#191f3d', '#595379')
      }
      const tower = style === 'bell-tower'
      for (let j = -10; j <= 10; j++) {
        const shade = tower ? (j < -6 ? '#9e6264' : j < -1 ? '#53364a' : '#2e233b') : j < -7 ? plum : ink
        d(shade, x + j, y, 1, floorAt(x + j) - y)
      }
      for (let b = y + 7; b < base - 7; b += tower ? 17 : 53) {
        d(ink, x - 11, b, 23, 3)
        d(tower ? '#9d5761' : violet, x - 11, b, 17)
      }
      if (style === 'sky-garden') {
        for (let j = -40; j <= 40; j++) {
          const height = R(Math.sqrt(1600 - j * j) * 0.63)
          d('#292640', x + j, y - 21 - height, 1, height + 19)
          d('#674065', x + j, y - 21 - height, 1, 5 + 4 * S(j * 0.39))
          if (j % 6 === 0) d('#f69597', x + j, y - 21 - height, 3, 2)
        }
        d(ink, x - 4, y - 28, 8, 29)
      }
    }
  for (let x = start; x <= end; x++) {
    const y = floorAt(x, name),
      v = x - start
    if (below) {
      const roof = R(
        y - 154 + 12 * S(x * 0.027) + 6 * S(x * 0.081) + 32 * Math.exp(-Math.min(v, end - x) / 26),
      )
      d('#19203e', x, roof, 1, y - roof + 55)
      d('#343456', x, roof, 1, 6 + 5 * S(x * 0.12))
      d(style === 'root-hollow' ? '#38283e' : '#243353', x, y - 84 + S(x * 0.04) * 13, 1, 110)
      d('#263955', x, y - 23, 1, 60)
      const ridge = R(31 + 22 * S(x * 0.031) + 6 * S(x * 0.113))
      d('#1c2545', x, y - ridge, 1, ridge - 16)
      if (style === 'root-hollow') {
        const curl = S(x * 0.04) * 12
        d('#663d4f', x, roof + curl, 1, 8)
        d('#bc7061', x, roof + curl + 6)
      }
      if (style === 'sunken-wharf') {
        d('#172039', x, y + 14, 1, 90)
        const q = v % 138
        if (q < 8) {
          d('#35223c', x, roof, 1, y - roof + 45)
          if (q < 2) d('#b26454', x, roof + 3, 1, y - roof - 6)
        }
        if (q > 30 && q < 112) {
          const hull = R(6 + Math.sqrt(1 - ((q - 71) / 41) ** 2) * 17)
          d('#121936', x, y - 55, 1, hull)
          d('#995962', x, y - 55, 1, 2)
          if (q === 66) d('#181733', x, y - 111, 3, 58)
          if (q > 67 && q < 100) d('#694661', x, y - 110 + (q - 67) * 1.3, 1, 46 - (q - 67) * 1.3)
        }
      }
      if (x % 13 === 0) hanging(x, roof + 2, 15 + R(25 * Math.abs(S(x))))
      if (x % 41 === 0) rock(x, y, 15, 21)
    }
    d(ink, x, y, 1, below && !wood ? 256 : 14)
    d(wood ? '#804653' : plum, x, y + 2, 1, 8)
    if (x % 9 !== 0) d(wood ? '#bb7262' : violet, x, y + 1, 1, 5)
    d(style === 'crystal-deep' ? '#83ece8' : peach, x, y, 1, 2)
    if (style === 'sky-garden' && v % 5 === 0) {
      tuft(x, y)
      if (v % 25 === 0) hanging(x, y + 10, 25 + R(15 * S(x)))
    }
    if (wood && v % 55 === 0) post(x, y, 21)
    if (wood && v % 55 !== 0) d(rose, x, y - 17 + S((v * Math.PI) / 55) ** 2 * 5, 1, 2)
  }
  if (style === 'mirror-grotto' || style === 'crystal-deep') {
    for (let j = 0; j < 22; j++) {
      const x = start + 19 + j * 40,
        y = floorAt(x, name)
      disk('#385a7b', x, y - 106, 3)
      disk('#9aeade', x, y - 106, 1)
    }
  }
  return (ctx, g, t, x, y) => ctx.drawImage(image, start - x, top - y)
}
// Keep only the strips visible through this camera, including the wind margin.
function forest(rate, far) {
  const strips = new Map(),
    width = 640
  function strip(start) {
    const image = canvas(width, 249),
      ctx = image.getContext('2d')
    ctx.translate(-start, 0)
    const { pine } = brush(ctx, 8000 + start)
    const spacing = far ? 6 : 10
    for (let x = Math.floor((start - 80) / spacing) * spacing; x < start + width + 80; x += spacing) {
      const u = x - lakeOrigin * rate
      const opening = far
        ? Math.max(1 - ramp(u, 110, 218), ramp(u, 478, 573))
        : Math.max(1 - ramp(u, 132, 210), ramp(u, 574, 684))
      const scale =
        opening * (1 - ramp(x, rate * 1750, rate * 2050)) +
        0.68 * ramp(x, rate * 2400, rate * 2750) * (1 - ramp(x, rate * 6770, rate * 7170))
      if (scale > 0)
        pine(
          x,
          244,
          (far ? 100 + 54 * S(x * 3.94) : 148 + 61 * S(x * 2.27)) * scale,
          far ? '#262c4d' : '#191f3c',
          far ? '#41406a' : '#353356',
        )
    }
    return image
  }
  return (ctx, x, y, t) => {
    const from = R(x * rate - Math.max(0, ctx.canvas.width - 460) * 0.5 * (1 - rate))
    for (const a of strips.keys())
      if (a < from - 2 * width || a > from + ctx.canvas.width + width) strips.delete(a)
    for (let a = Math.floor((from - 3) / width) * width; a < from + ctx.canvas.width + 3; a += width) {
      if (!strips.has(a)) strips.set(a, strip(a))
      const image = strips.get(a)
      for (let j = 0; j < 249; j += 14) {
        const gust = R((S(t * 1.5) + 0.65 * S(t * 0.71)) * Math.max(0, (209 - j) / 136))
        ctx.drawImage(image, 0, j, width, 14, a - from + gust, j - y, width, 14)
      }
    }
  }
}
export function landscape() {
  const cached = new Map()
  const scenery = sceneryWindow([
    { left: lakeOrigin, right: lakeEnd, top: 0, bottom: 510, build: lake },
    ...branches.map((b) => ({
      left: b.left,
      right: b.right,
      ...branchBounds(b),
      build: () => branch(b),
    })),
  ])
  const far = forest(0.57, true),
    near = forest(0.79, false)
  return (ctx, g, t, x, y, W, H) => {
    const drift = R(52 * Math.tanh((y - 8) / 150))
    far(ctx, x, drift, t)
    near(ctx, x, drift * 2, t)
    for (const [a] of cached) if (a < x - 2 * span || a > x + W + span) cached.delete(a)
    for (let a = Math.floor(x / span) * span; a < x + W; a += span) {
      if (!cached.has(a)) cached.set(a, hillside(a))
      const { layer, top } = cached.get(a)
      ctx.drawImage(layer, a - x, top - y)
    }
    for (const draw of scenery(x, x + W, y, y + H)) draw(ctx, g, t, x, y, W)
    ctx.save()
    ctx.translate(-x, -y)
    wildlife(ctx, g, t, x, y, W, H)
    ctx.restore()
  }
}
