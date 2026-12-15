import { critter } from '../games/world-404/nature/fauna.js'
import { habitatSizes } from '../games/world-404/nature/simulation.js'
import { brush, ink, peach, cream } from '../games/world-404/brush.js'
import { drawProp } from '../games/world-404/scenery.js'
import { stag, kingfisher } from '../games/world-404/wildlife.js'
import { coinsArt } from '../games/world-404/scene/coins.js'

const paths = {
  undo: 'M9 5 3 11l6 6M3 11h11a6 6 0 0 1 6 6v2',
  redo: 'M15 5l6 6-6 6m6-6H10a6 6 0 0 0-6 6v2',
  import: 'M12 15V3m-5 5 5-5 5 5M4 15v5h16v-5',
  export: 'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
  save: 'M4 3h13l4 4v14H3V3zM8 3v6h8V3M7 21v-7h10v7',
  play: 'M6 3v18l14-9z',
  stop: 'M5 5h14v14H5z',
  panel: 'M3 4h18v16H3zM10 4v16',
  select: 'M4 3l16 10-7 1 4 6-3 2-4-7-5 5z',
  pan: 'M7 12V6a1.6 1.6 0 0 1 3.2 0v5-7a1.6 1.6 0 0 1 3.2 0v7-5a1.6 1.6 0 0 1 3.2 0v6-3a1.6 1.6 0 0 1 3.2 0v6q0 7-7 7-4 0-6-3L3 13q-1-4 4-1z',
  terrain: 'M2 19 10 5l5 8 3-4 5 10zM7 11l3 1 2-3',
  trail: 'M3 18h18M5 18V6h14v12M3 6h4M17 6h4M3 12h4m10 0h4',
  link: 'M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-2 2m3 4a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l2-2',
  start: 'M5 21V3m0 1c6-5 9 5 15 0v10c-6 5-9-5-15 0',
  grid: 'M3 3h18v18H3zM3 9h18M3 15h18M9 3v18m6 0V3',
  path: 'M2 15h5v5H2zM17 4h5v5h-5zM7 17c6 0 4-11 10-11',
  moon: 'M21 15A10 10 0 0 1 9 3a9.5 9.5 0 1 0 12 12z',
  minus: 'M5 12h14',
  plus: 'M5 12h14M12 5v14',
}
export function icon(b) {
  const id = b.dataset.icon
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('aria-hidden', 'true')
  svg.innerHTML =
    '<path fill="' +
    (['play', 'stop'].includes(id) ? 'currentColor' : 'none') +
    '" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" d="' +
    paths[id] +
    '"/>'
  b.prepend(svg)
}
export function thumbnail(index, color) {
  const c = document.createElement('canvas')
  c.width = 42
  c.height = 30
  const { d, disk, pine, line } = brush(c.getContext('2d'))
  d(['#465875', '#c27175', '#744661', '#2d4967', '#3b487c', '#414573', '#2d324e'][index], 0, 0, 42, 30)
  disk(color, 30, 10, 6)
  for (let i = 0; i < 12; i++) d(cream, (i * 19) % 42, (i * 7) % 15)
  for (let x = 0; x < 42; x++) {
    const y = Math.round(17 + Math.sin(x * 0.2 + index) * 4 + Math.cos(x * 0.55) * 2)
    d('#383450', x, y, 1, 30 - y)
    if (index === 1) {
      d('#353c60', x, 21, 1, 9)
      if (x > 24 && x < 35) d(color, x, 22 + (x % 4) * 2, 3)
    }
    if (index === 3 || index === 6) d(ink, x, 0, 1, 4 + Math.sin(x * 0.8) * 2)
  }
  if (index === 0 || index === 1 || index === 4)
    for (let i = 0; i < 6; i++) pine(i * 6, 31, 11 + ((i * 13) % 19), ink, color)
  if (index === 2 || index === 5)
    for (let i = 0; i < 3; i++) {
      d(ink, 5 + i * 9, 12 + (i % 2) * 5, 5, 18)
      d(color, 4 + i * 9, 11 + (i % 2) * 5, 7, 2)
    }
  if (index === 5) {
    disk(ink, 16, 13, 10)
    d(ink, 5, 13, 22, 17)
    d(color, 11, 13, 2, 5)
    d(color, 18, 13, 2, 5)
  }
  if (index === 3 || index === 6)
    for (let i = 0; i < 5; i++) line(color, i * 9, 30, i * 9 + 4, 12 + ((i * 5) % 13), 2)
  return c
}
export function stamp(kind) {
  const c = document.createElement('canvas')
  c.width = 54
  c.height = 34
  const ctx = c.getContext('2d'),
    b = brush(ctx)
  if (kind === 'coin') {
    ctx.imageSmoothingEnabled = false
    ctx.drawImage(coinsArt[0], 17, 3, 20, 28)
  } else if (kind === 'camp') {
    for (const i of [-1, 1]) b.line('#c17d64', 27 - i * 10, 26, 27 + i * 10, 30, 4)
    for (const [x, y, r, h, col] of [
      [27, 17, 8, 9, '#eb6545'],
      [31, 10, 3, 7, '#ff8646'],
      [26, 17, 5, 8, peach],
      [27, 21, 3, 4, cream],
    ])
      b.disk(col, x, y, r, h)
  } else if (kind === 'pine') b.pine(26, 33, 32, '#398074', '#9ae5b0')
  else if (kind === 'stag') {
    ctx.scale(0.68, 0.68)
    stag(b, 30, 48, 0, 0)
  } else if (kind === 'bird') {
    ctx.scale(2, 2)
    kingfisher(b, 14, 15, 0, { x: 200 })
  } else if (Object.hasOwn(habitatSizes, kind)) {
    ctx.translate(26, 25)
    critter(b, kind, 0)
  } else
    drawProp(
      b,
      kind,
      26,
      32,
      { pine: 31, crystal: 28, mushroom: 16, boulder: 20, flowers: 17, lantern: 29 }[kind],
      0,
    )
  return c
}
