// Five columns per glyph, low bit at the top. The native HUD uses a fixed
// seven-pixel alphabet so it does not need system fonts or a text engine.
const glyphs = {
  A: [126, 9, 9, 9, 126],
  B: [127, 73, 73, 73, 54],
  C: [62, 65, 65, 65, 34],
  D: [127, 65, 65, 65, 62],
  E: [127, 73, 73, 73, 65],
  F: [127, 9, 9, 9, 1],
  G: [62, 65, 73, 73, 122],
  H: [127, 8, 8, 8, 127],
  I: [65, 65, 127, 65, 65],
  J: [32, 64, 65, 63, 1],
  K: [127, 8, 20, 34, 65],
  L: [127, 64, 64, 64, 64],
  M: [127, 2, 12, 2, 127],
  N: [127, 4, 8, 16, 127],
  O: [62, 65, 65, 65, 62],
  P: [127, 9, 9, 9, 6],
  Q: [62, 65, 81, 33, 94],
  R: [127, 9, 25, 41, 70],
  S: [38, 73, 73, 73, 50],
  T: [1, 1, 127, 1, 1],
  U: [63, 64, 64, 64, 63],
  V: [31, 32, 64, 32, 31],
  W: [127, 32, 24, 32, 127],
  X: [99, 20, 8, 20, 99],
  Y: [3, 4, 120, 4, 3],
  Z: [97, 81, 73, 69, 67],
  0: [62, 81, 73, 69, 62],
  1: [0, 66, 127, 64, 0],
  2: [98, 81, 73, 73, 70],
  3: [34, 65, 73, 73, 54],
  4: [24, 20, 18, 127, 16],
  5: [39, 69, 69, 69, 57],
  6: [62, 73, 73, 73, 50],
  7: [1, 113, 9, 5, 3],
  8: [54, 73, 73, 73, 54],
  9: [38, 73, 73, 73, 62],
  '?': [2, 1, 89, 9, 6],
  '!': [0, 0, 95, 0, 0],
  '.': [0, 0, 64, 0, 0],
  ',': [0, 64, 32, 0, 0],
  ':': [0, 0, 36, 0, 0],
  '-': [8, 8, 8, 8, 8],
  '+': [8, 8, 62, 8, 8],
  '/': [32, 16, 8, 4, 2],
  '%': [35, 19, 8, 100, 98],
  "'": [0, 0, 3, 0, 0],
  '’': [0, 2, 1, 0, 0],
  '(': [0, 28, 34, 65, 0],
  ')': [0, 65, 34, 28, 0],
  '·': [0, 0, 8, 0, 0],
}

function scale(font) {
  const size = /([\d.]+)px/.exec(font)
  return size ? Math.max(1, Math.round(Number(size[1]) / 8)) : 1
}

export function textWidth(text, font) {
  return Math.max(0, String(text).length * 6 - 1) * scale(font)
}

export function drawText(ctx, text, x, y, maxWidth = Infinity) {
  const letters = String(text).toUpperCase()
  if (!letters || !(maxWidth > 0)) return
  const height = scale(ctx.font)
  const width = Math.min(textWidth(letters, ctx.font), maxWidth)
  const step = width / (letters.length * 6 - 1)
  if (ctx.textAlign === 'center') x -= width / 2
  if (ctx.textAlign === 'right' || ctx.textAlign === 'end') x -= width
  if (ctx.textBaseline === 'middle') y -= 3.5 * height
  else if (ctx.textBaseline !== 'top' && ctx.textBaseline !== 'hanging') y -= 7 * height
  for (const letter of letters) {
    if (letter !== ' ') {
      const glyph = glyphs[letter] ?? glyphs['?']
      for (let i = 0; i < 5; i++) {
        for (let j = 0; j < 7; j++)
          if (glyph[i] & (1 << j)) ctx.fillRect(x + i * step, y + j * height, step, height)
      }
    }
    x += step * 6
  }
}
