import { emit } from './lighting/lights.js'
import { outlined, pixels, sprite } from '../../engine/core/pixels.js'
import { start } from './atlas.js'
import { clamp, ease } from '../../engine/core/math.js'

const check = outlined(
  sprite(
    [
      '...............',
      '............WW.',
      '...........WGG.',
      '..........WGGD.',
      '..WW.....WGGD..',
      '.WGGW...WGGD...',
      '.DGGGW.WGGD....',
      '..DGGGWGGD.....',
      '...DGGGGD......',
      '....DGGD.......',
      '.....DD........',
      '...............',
    ],
    { W: '#fff9bf', G: '#ffda56', D: '#ed903c' },
  ),
  '#332039',
)

function confirmation(ctx, dot, x, y, age, animate) {
  if (animate) {
    for (let i = 0; i < 6; i++) {
      const u = (age - i * 0.045) / 0.8
      if (u < 0 || u > 1) continue
      const dx = Math.sin(i * 2.4 + u * 2 * Math.PI) * (4 + u * 10)
      const size = u < 0.55 ? 2 : 1
      dot(u < 0.45 ? '#fff6ab' : '#ffc45b', x + dx, y - 14 - u * (35 + (i % 3) * 4), size, size)
    }
  }
  // The lakeside fire can sit just beyond the edge of a narrow phone.
  const cx = clamp(x, 10, ctx.canvas.width - 10)
  const rise = animate ? Math.round(12 * ease(age / 1.2)) : 6
  if (animate) ctx.globalAlpha = clamp(Math.min(age / 0.12, (1.2 - age) / 0.24), 0, 1)
  ctx.drawImage(check, cx - 7, y - 59 - rise)
  ctx.globalAlpha = 1
}

export function campfire(ctx, p, g, t, animate) {
  const dot = pixels(ctx)
  const { source, y } = p
  const x = source === start ? p.left + 18 : p.x
  const lit = g.fires.has(source.id)
  const age = source === g.checkpoint ? g.saveAge : Infinity
  const flare = animate && age < 0.65 ? Math.sin(Math.PI * Math.sqrt(age / 0.65)) : 0
  for (let j = 0; j < 5; j++) {
    dot('#2f2137', x - 10 + j * 4, y - 4, 5, 5)
    dot('#ac6550', x - 9 + j * 4, y - 3, 4, 2)
  }
  for (let j = -6; j <= 6; j++) {
    const h = (7 - Math.abs(j)) * (lit ? 2 + 1.25 * flare : 0.65) + 2 * Math.sin(t * 11 + j)
    dot(lit ? '#ff8051' : '#d0a585', x + j, y - 4 - h, 1, h)
    if (!lit) continue
    const core = h * (0.61 + 0.25 * flare)
    dot('#ffe78e', x + j, y - 4 - core, 1, core)
    if (flare) dot('#fff8bc', x + j, y - 4 - core * flare * 0.64, 1, core * flare * 0.64)
  }
  if (!lit) return
  emit(ctx, x, y - 11, 70 + flare * 27, undefined, 1.26 + flare * 0.45)
  for (let j = 0; j < 5; j++) dot('#ffdd87', x + Math.sin(t + j) * 6, y - 6 - ((t * 15 + j * 5) % 26))
  if (age < 1.2) confirmation(ctx, dot, x, y, age, animate)
}
