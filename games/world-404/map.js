import { thresholds } from './nature/secrets.js'
import { vines, floors, chamber, marks, hollow, rock } from './regions/lantern-hollow.js'
import { roomName } from './interiors/visit.js'
import { entrances, open } from './interiors/places.js'
import {
  ledges,
  floorAt,
  regions,
  span,
  left,
  right,
  camps,
  cartridges,
  totalCoins,
  coinX,
  coinY,
} from './atlas.js'
import { percent, visibleCoin } from './game.js'
import { $ } from './shared.js'
import { pixels } from '../../engine/core/pixels.js'

export function chart(g) {
  const cv = $('#chart'),
    ctx = cv.getContext('2d'),
    dot = pixels(ctx)
  const X = (x) => Math.round(14 + ((x - left) / (right - left)) * (cv.width - 28))
  const Y = (y) => Math.round(93 + y * 0.102)
  ctx.clearRect(0, 0, cv.width, cv.height)
  for (let i = 0; i < 110; i++) dot('#333a61', (i * 71) % 720, (i * 47) % 192, 2, 1)
  for (let i = 0; i < regions.length; i++) {
    const region = regions[i]
    const begin = X(region.start * span)
    const end = X(i === regions.length - 1 ? right : regions[i + 1].start * span)
    const known = g.region === i || ledges.some((p) => p.region === i && g.seen.has(p.id))
    const tone = known ? region.accent : '#343e61'
    ctx.globalAlpha = known ? 0.11 : 0.06
    dot(tone, begin, 0, end - begin - 2, cv.height)
    ctx.globalAlpha = 1
    dot(tone, begin, cv.height - 4, end - begin - 2, 3)
    const center = (begin + end) / 2
    ctx.textAlign = 'center'
    ctx.font = '15px Retro, monospace'
    ctx.fillStyle = tone
    ctx.fillText(known ? region.name.split(' ').at(-1).toUpperCase() : '?', center, 17, end - begin - 5)
  }
  for (const p of ledges) {
    if (p.trail) continue
    const a = X(p.left),
      b = X(p.right),
      y = Y(p.y)
    ctx.globalAlpha = 0.32
    dot(g.seen.has(p.id) ? regions[p.region].accent : '#414b73', a, y, b - a + 1, cv.height - y - 5)
    ctx.globalAlpha = 1
  }
  for (const p of ledges) {
    const x = X(p.x),
      y = Y(p.y)
    if (!g.seen.has(p.id)) {
      if (!p.trail) dot('#667199', x, y, 5, 2)
      continue
    }
    if (p.ladder) dot('#837492', x, Y(p.y - p.ladder), 2, p.ladder * 0.102)
    dot(regions[p.region].accent, X(p.left), y, X(p.right) - X(p.left) + 1, 3)
    if (visibleCoin(g, p)) dot('#ffcf57', X(coinX(p)), Y(coinY(p)) - 4, 3, 3)
    if (p.cart >= 0 && !g.carts.has(p.cart)) dot(cartridges[p.cart].color, x - 2, y - 8, 6, 6)
    if (p.door != null) dot('#3de0ed', x - 2, y - 7, 5, 6)
    if (p.camp) {
      dot(g.fires.has(p.id) ? '#fa9964' : '#5c6382', x - 2, y - 6, 5, 6)
      if (p.id === g.checkpoint.id) dot('#ffefaf', x - 1, y - 4, 3, 3)
    }
  }
  for (const p of ledges) {
    if (p.door === null || p.door < p.id || !g.seen.has(p.id) || !g.seen.has(p.door)) continue
    const q = ledges[p.door]
    for (let i = 0; i < 1; i += 0.025) {
      dot('#6dbbbe', X(p.x + (q.x - p.x) * i), Y(p.y + (q.y - p.y) * i) + Math.sin(i * Math.PI) * 13, 2)
    }
  }
  for (const gate of entrances) {
    if (!g.discoveries.has(gate.floor.id) || !open(g, gate)) continue
    const x = X(gate.outside),
      y = Y(floorAt(gate.outside))
    dot('#ffdc9b', x - 2, y - 10, 5, 7)
    dot('#ffdc9b', x - 1, y - 11, 3)
    dot('#372946', x - 1, y - 8, 3, 5)
  }
  for (const v of vines) {
    if (g.discoveries.has(v.id)) dot('#77bea2', X(v.x), Y(v.top.y), 2, Y(v.bottom.y) - Y(v.top.y))
  }
  for (const floor of floors) {
    if (!('surface' in floor)) continue
    for (let u = floor.left; u <= floor.right; u += 10) {
      const height = floor.surface(u)
      const area = chamber({ x: u, y: height })
      if (area && g.discoveries.has(area.id)) dot('#83e2cb', X(u), Y(height), 2, 2)
    }
  }
  for (const { place, outside, altitude } of thresholds) {
    if (!g.discoveries.has(place.id)) continue
    const u = X(outside),
      v = Y(altitude) - 5
    const color = g.discoveries.has(place.devices[0].unlock) ? '#fff6c1' : place.color
    dot(color, u - 3, v, 7)
    dot(color, u, v - 3, 1, 7)
    dot(color, u - 1, v - 1, 3, 3)
  }
  const x = X(g.room?.outside ?? g.hero.x),
    y = Y(g.room ? (g.room.place.altitude ?? floorAt(g.room.outside)) : g.hero.y)
  for (let j = 0; j < 7; j++) dot('#ffffff', x - 6 + j, y - 10 + j, 13 - 2 * j, 1)
  dot('#fff', x - 1, y, 4, 4)
  cv.setAttribute(
    'aria-label',
    regions[g.region].name + ', ' + g.coins.size + ' coins, ' + g.carts.size + ' cartridges',
  )
  $('#stats').textContent = [
    g.coins.size + '/' + totalCoins + ' coins',
    g.carts.size + '/' + cartridges.length + ' cartridges',
    g.fires.size + '/' + camps.length + ' fires',
  ].join(' · ')
  $('#location').textContent =
    (g.room
      ? roomName(g.room)
      : g.trail === hollow
        ? (chamber(g.hero)?.name ?? hollow)
        : g.trail || regions[g.region].name) +
    ' · ' +
    percent(g) +
    '%'
}
