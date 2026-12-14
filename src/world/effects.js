import { pixels } from '../pixels.js'
import { clamp } from '../math.js'
import { coinsArt } from '../scene/coins.js'
const r = Math.round,
  S = Math.sin
function finishFlag(G, px, platforms, phone, t, lit) {
  const p = platforms.at(-1),
    x = p.flag,
    y = p.y - (phone ? 49 : 40)
  px('#12162d', x - 1, y, 4, p.y - y)
  px('#f9d395', x, y, 1, p.y - y)
  px('#181731', x - 2, y - 4, 6, 6)
  px('#ffe19c', x - 1, y - 3, 4, 4)
  for (let i = 0; i < (phone ? 14 : 19); i++) {
    let d = r(1.25 * S(t * 4 - i * 0.31)),
      j = x - 1 - i
    const cut = i > 10 ? Math.min(5, i - 10) : 0
    px('#171630', j, y + 3 + d, 1, 14)
    px(lit ? '#ffe166' : '#d85e63', j, y + 4 + d, 1, 12)
    px(lit ? '#fffcab' : '#ffa081', j, y + 4 + d, 1, 2)
    if (i > 3 && i < 10) px('#fff2cb', j, y + 7 + d + Math.abs(i - 7), 1, 7 - 2 * Math.abs(i - 7))
    if (cut > 0) G.clearRect(j, y + 10 + d - r(cut / 2), 1, cut)
  }
}

export function effects(G, layout, platforms, fx, spark, age, won, hero) {
  const { W, H, phone, night } = layout
  const px = pixels(G)
  function fleck(x, y, c) {
    px(c, x - 1, y, 3)
    px(c, x, y - 2, 1, 5)
  }
  finishFlag(
    G,
    px,
    platforms,
    phone,
    fx,
    platforms.every((p) => !p.coin),
  )
  if (night) {
    for (let i = 0; i < 56; i++) {
      const x = (i * 61 + 67) % W,
        y = (i * 73 + 43) % r(0.43 * H)
      if (y < H * 0.12 || (x > W * 0.24 && x < W * 0.76)) continue
      G.globalAlpha = 0.65 + 0.34 * S(fx * 2.8 + i * 73)
      if (i % 7 === 0) fleck(x, y, '#c1ebff')
      else px('#fff9e6', x, y)
    }
    const phase = fx % 5
    if (phase < 1.2)
      for (let j = 0; j < 26; j++) {
        const u = phase - j / 80
        if (u < 0) continue
        G.globalAlpha = clamp(Math.min(u * 5, 1.2 - phase) * 1.7 * (1 - j / 26), 0, 1)
        px('#d5faff', W * (0.99 - 0.22 * u), H * (0.11 + 0.2 * u), j ? 1 : 2, j ? 1 : 2)
      }
    G.globalAlpha = 1
  }
  for (let i = 0; i < 11; i++) {
    let a = (fx * 0.4 + i * 0.739) % 1
    const p = platforms[1 + (i % 2)]
    if (a > 0.72) continue
    G.globalAlpha = 1 - a / 0.72
    px(i % 2 ? '#c67a6f' : '#766587', p.x + S(i * 7) * (0.042 * W) + a * 6, p.y + 12 + 90 * a * a, 2, 2)
  }
  G.globalAlpha = 1
  for (let i = 0; i < 14; i++) {
    let x = ((i * 73 + 19) % W) + 6 * S(fx * 0.65 + i),
      y = H * (0.65 + 0.21 * S(i * 9)) + S(fx + i) * 4
    let a = (1 + S(fx * 2 + i * 5)) / 2
    if (a < 0.45) continue
    G.globalAlpha = a * 0.23
    px('#ffc96a', x - 1, y - 1, 3, 3)
    G.globalAlpha = a
    px('#ffeda5', x, y)
  }
  G.globalAlpha = 1

  for (const [i, p] of platforms.entries()) {
    if (!p.coin) continue
    const x = p.coin,
      y = p.y - (phone ? 24 : 27) + r(2 * S(fx * 2.5 + i * 1.4))
    const frame = Math.max(0, Math.floor((fx * 7 + i * 1.6) % 12) - 8)
    G.drawImage(coinsArt[frame], x - 6, y - 8)
    if (S(fx * 3 + i * 3) > 0.7) fleck(x + 8, y - 6, '#fff6c2')
  }
  if (spark && age < 0.65) {
    G.globalAlpha = 1 - age / 0.65
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI) / 6
      px(
        ['#fff3aa', '#ffb04c', '#ffd067'][i % 3],
        spark.x + age * Math.cos(a) * 30,
        spark.y + age * (S(a) * 37 - 25) + 46 * age * age,
        2,
        2,
      )
    }
    G.globalAlpha = 1
  }
  if (won) {
    const x = r(hero.x) - 9,
      y = r(hero.y) - (phone ? 59 : 69) + r(2 * S(fx * 3))
    px('#37213d', x, y, 18, 21)
    px('#fff5a9', x + 1, y + 1, 16, 18)
    px('#efaa44', x + 2, y + 2, 14, 17)
    px('#a46036', x + 3, y + 6, 12, 10)
    px('#ffea86', x + 4, y + 7, 10, 8)
    px('#f79b3f', x + 6, y + 9, 6, 4)
    px('#593241', x + 2, y + 2, 14, 3)
    px('#ffdf79', x + 4, y + 2, 10, 2)
    px('#fff4b5', x + 4, y + 3, 10)
    px('#975238', x + 1, y + 18, 16)
    for (let k = 0; k < 5; k++) px('#ffcf61', x + 4 + 2 * k, y + 18, 1, 2)
    px('#fffecc', x + 8, y + 8, 2, 6)
    px('#fffecc', x + 6, y + 10, 6, 2)
    px('#422337', x + 15, y, 3, 2)
    fleck(x + 20, y + 2, '#fffacb')
  }
}
