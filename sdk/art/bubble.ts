import type { Bounds } from '../world/types.ts'
import { ink } from './buildings.ts'
import type { ArtCache } from './cache.ts'
import { Pixels } from './pixels.ts'

// Rows from the top of a capital down, seven to the baseline and two below it.
const drawn: Record<string, string> = {
  a: '- - .##. ...# .### #..# .###',
  b: '#... #... ###. #..# #..# #..# ###.',
  c: '- - .## #.. #.. #.. .##',
  d: '...# ...# .### #..# #..# #..# .###',
  e: '- - .##. #..# #### #... .###',
  f: '.## #.. ### #.. #.. #.. #..',
  g: '- - .### #..# #..# #..# .### ...# ###.',
  h: '#... #... ###. #..# #..# #..# #..#',
  i: '# - # # # # #',
  j: '.# - .# .# .# .# .# .# #.',
  k: '#... #... #..# #.#. ##.. #.#. #..#',
  l: '#. #. #. #. #. #. .#',
  m: '- - ####. #.#.# #.#.# #.#.# #.#.#',
  n: '- - ###. #..# #..# #..# #..#',
  o: '- - .##. #..# #..# #..# .##.',
  p: '- - ###. #..# #..# #..# ###. #... #...',
  q: '- - .### #..# #..# #..# .### ...# ...#',
  r: '- - #.# ##. #.. #.. #..',
  s: '- - .### #... .##. ...# ###.',
  t: '.#. .#. ### .#. .#. .#. ..#',
  u: '- - #..# #..# #..# #..# .###',
  v: '- - #...# #...# .#.#. .#.#. ..#..',
  w: '- - #...# #.#.# #.#.# #.#.# .#.#.',
  x: '- - #..# #..# .##. #..# #..#',
  y: '- - #..# #..# #..# #..# .### ...# ###.',
  z: '- - #### ...# .##. #... ####',
  A: '.##. #..# #..# #### #..# #..# #..#',
  B: '###. #..# #..# ###. #..# #..# ###.',
  C: '.### #... #... #... #... #... .###',
  D: '###. #..# #..# #..# #..# #..# ###.',
  E: '#### #... #... ###. #... #... ####',
  F: '#### #... #... ###. #... #... #...',
  G: '.### #... #... #.## #..# #..# .###',
  H: '#..# #..# #..# #### #..# #..# #..#',
  I: '### .#. .#. .#. .#. .#. ###',
  J: '...# ...# ...# ...# ...# #..# .##.',
  K: '#..# #..# #.#. ##.. #.#. #..# #..#',
  L: '#... #... #... #... #... #... ####',
  M: '#...# ##.## #.#.# #.#.# #...# #...# #...#',
  N: '#..# ##.# ##.# #.## #.## #..# #..#',
  O: '.##. #..# #..# #..# #..# #..# .##.',
  P: '###. #..# #..# ###. #... #... #...',
  Q: '.##. #..# #..# #..# #..# #.#. .#.#',
  R: '###. #..# #..# ###. #.#. #..# #..#',
  S: '.### #... #... .##. ...# ...# ###.',
  T: '##### ..#.. ..#.. ..#.. ..#.. ..#.. ..#..',
  U: '#..# #..# #..# #..# #..# #..# .##.',
  V: '#...# #...# #...# #...# .#.#. .#.#. ..#..',
  W: '#...# #...# #...# #.#.# #.#.# ##.## #...#',
  X: '#...# #...# .#.#. ..#.. .#.#. #...# #...#',
  Y: '#...# #...# .#.#. ..#.. ..#.. ..#.. ..#..',
  Z: '#### ...# ..#. ..#. .#.. #... ####',
  0: '.#. #.# #.# #.# #.# #.# .#.',
  1: '.#. ##. .#. .#. .#. .#. ###',
  2: '.##. #..# ...# ..#. .#.. #... ####',
  3: '###. ...# ...# .##. ...# ...# ###.',
  4: '#..# #..# #..# #### ...# ...# ...#',
  5: '#### #... ###. ...# ...# #..# .##.',
  6: '.##. #... ###. #..# #..# #..# .##.',
  7: '#### ...# ..#. ..#. .#.. .#.. .#..',
  8: '.##. #..# #..# .##. #..# #..# .##.',
  9: '.##. #..# #..# .### ...# ...# .##.',
  '.': '- - - - - - #',
  ',': '- - - - - .# .# #.',
  '!': '# # # # # - #',
  '?': '###. ...# ...# .##. .#.. - .#..',
  "'": '# #',
  '"': '#.# #.#',
  '-': '- - - - ###',
  '–': '- - - - ####',
  '—': '- - - - #####',
  ':': '- - # - - - #',
  ';': '- - .# - - .# .# #.',
  '(': '.# #. #. #. #. #. .#',
  ')': '#. .# .# .# .# .# #.',
  '/': '..# ..# .#. .#. .#. #.. #..',
  '&': '.#.. #.#. #.#. .#.. #.## #.#. .#.#',
  '%': '#..# ...# ..#. ..#. .#.. #... #..#',
  '+': '- - .#. ### .#.',
  '…': '- - - - - - #.#.#',
}
const same: Record<string, string> = { '’': "'", '‘': "'", '“': '"', '”': '"' }

interface Glyph {
  width: number
  rows: string[]
}
const glyphs = new Map(
  Object.entries(drawn).map(([key, art]): [string, Glyph] => {
    const rows = art.split(' ')
    return [key, { rows, width: Math.max(...rows.map((row) => row.length)) }]
  }),
)

/** The letters of a line. An accent is dropped, and anything else unknown shows as a question mark. */
function lettersOf(text: string) {
  return [...text.normalize('NFD').replace(/[\u0300-\u036f]/g, '')].map((letter) =>
    letter === ' ' ? undefined : (glyphs.get(same[letter] ?? letter) ?? glyphs.get('?')!),
  )
}
const space = 3
const widthOf = (text: string) =>
  lettersOf(text).reduce((sum, glyph) => sum + (glyph?.width ?? space - 1) + 1, -1)

/** Draw one line of small text with the top of its capitals at y. */
export function letter(p: Pixels, color: string, text: string, x: number, y: number) {
  for (const glyph of lettersOf(text)) {
    if (glyph) p.sprite(glyph.rows, { '#': color }, x, y)
    x += (glyph?.width ?? space - 1) + 1
  }
}

const widest = 112
const leading = 11

function wrap(text: string) {
  const lines: string[] = []
  for (const word of text.trim().split(/\s+/)) {
    const longer = lines.length ? lines.at(-1) + ' ' + word : word
    if (lines.length && widthOf(longer) <= widest) lines[lines.length - 1] = longer
    else lines.push(word)
  }
  return lines
}

export interface Bubble {
  text: string
  lines: string[]
  left: number
  top: number
  width: number
  height: number
  /** Where the tail ends, just over the speaker's head. */
  tip: { x: number; y: number }
}

const margin = 4
const tail = 5

/**
 * Place a line of speech over a head at (x, y) on a screen of this size. It stays inside the
 * view, off the prompt and off the hero, and is left out when there is no room for all of them.
 */
export function bubbleFor(
  text: string,
  x: number,
  y: number,
  view: { width: number; height: number },
  prompt?: Bounds,
  hero?: Bounds,
): Bubble | undefined {
  if (x < margin + 6 || x > view.width - margin - 6) return
  const lines = wrap(text)
  const width = Math.max(17, Math.max(...lines.map(widthOf)) + 10)
  const height = lines.length * leading + 6
  if (width > view.width - 2 * margin) return
  const left = Math.max(margin, Math.min(view.width - margin - width, Math.round(x - width / 2)))
  const tip = { x, y: y - 1 }
  let top = tip.y - tail - height
  // Over whatever it would cover, from the lowest up.
  for (const box of [hero, prompt].sort((a, b) => (b?.top ?? 0) - (a?.top ?? 0))) {
    if (!box || left + width < box.left || left > box.right) continue
    if (top + height + 1 < box.top || top > box.bottom) continue
    // The tail may pass before the hero, but not across the prompt.
    if (box === prompt && x > box.left - 4 && x < box.right + 4) return
    top = box.top - height - 2
  }
  if (top < margin) return
  return { text, lines, left, top, width, height, tip }
}

const paper = '#fff5d9'

export function drawBubble(p: Pixels, cache: ArtCache, bubble: Bubble) {
  const { text, lines, left, top, width, height, tip } = bubble
  const paint = (p: Pixels, x: number, y: number) => {
    p.rect(ink, x + 1, y, width - 2, height)
    p.rect(ink, x, y + 1, width, height - 2)
    p.rect(paper, x + 1, y + 1, width - 2, height - 2)
    p.rect('#e3cbb0', x + 1, y + height - 2, width - 2)
    for (const [i, line] of lines.entries()) letter(p, ink, line, x + 5, y + 4 + i * leading)
  }
  const tile = cache.tile(p, 'bubble/' + text, width, height, (tile) =>
    paint(new Pixels(tile.getContext('2d') as Pixels['ctx']), 0, 0),
  )
  if (tile) p.ctx.drawImage(tile, left, top)
  else paint(p, left, top)
  // The tail opens out of the lower edge and narrows to the head.
  const root = top + height - 1
  const from = Math.max(left + 4, Math.min(left + width - 6, tip.x))
  for (let y = root; y <= tip.y; y++) {
    const t = (y - root) / Math.max(1, tip.y - root)
    const x = Math.round(from + (tip.x - from) * t)
    const half = Math.round(2 * (1 - t))
    p.rect(ink, x - half - 1, y, 2 * half + 3)
    if (y < tip.y) p.rect(paper, x - half, y, 2 * half + 1)
  }
}
