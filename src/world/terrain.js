import { canvas, pixels } from '../pixels.js'
export function terrain({ W, H, phone, night }, later, platforms) {
  let seed = 52
  let target = canvas(W, H)
  let px = pixels(target.getContext('2d'))
  function rand() {
    return (seed = (16807 * seed) % 2147483647) / 2147483647
  }
  const r = Math.round
  const four = [
    '..##.##',
    '..##.##',
    '.##..##',
    '.##..##',
    '##...##',
    '#######',
    '#######',
    '.....##',
    '.....##',
  ]
  const zero = [
    '.#####.',
    '#######',
    '##...##',
    '##...##',
    '##...##',
    '##...##',
    '##...##',
    '#######',
    '.#####.',
  ]

  function vine(x, y, n) {
    for (let j = 0; j < n; j++) {
      let v = x + r(Math.sin(j * 0.37) * 1.2)
      px('#372946', v - 1, y + j, 2, 2)
      px(night ? '#638da1' : '#b45e56', v, y + j)
      if (j % 4 === 1) {
        const d = j % 8 === 1 ? -1 : 1
        px('#29233e', v + (d < 0 ? -3 : 1), y + j, 3, 3)
        px(night ? '#6a9cac' : '#ed965b', v + (d < 0 ? -2 : 1), y + j, 2, 2)
      }
    }
  }
  function grass(x, y, n) {
    const top = night ? '#b8e8ee' : '#ffce81'
    for (let i = 0; i < n; i++) {
      let j = r(x + rand() * 7 - 3),
        h = 1 + Math.floor(rand() * 4)
      px(night ? '#527694' : '#a45658', j, y - h, 1, h)
      px(top, j, y - h)
      if (h > 2) px(top, j + (rand() < 0.5 ? -1 : 1), y - h - 1)
    }
  }
  function digits(later) {
    const titleWidth = later ? (phone ? 0.47 : 0.23) : phone ? 0.805 : 0.474
    const titleHeight = later ? (phone ? 0.105 : 0.117) : phone ? 0.174 : 0.244
    const titleTop = later ? (phone ? 0.153 : 0.125) : phone ? 0.142 : 0.148
    const tile = Math.min((W * titleWidth) / 25, (H * titleHeight) / 9)
    const x0 = r((W - 25 * tile) / 2),
      y0 = r(H * titleTop),
      depth = r(tile * 0.51)
    const stone = night
      ? ['#efffff', '#d5f2ff', '#a5d2ee', '#77b1dc', '#6292c8', '#365385', '#1c2850']
      : ['#fff9d6', '#ffecad', '#ffdc92', '#ffbf73', '#e9995c', '#a8554c', '#522e48']
    const edge = '#1b1836'
    for (let [k, d] of [four, zero, four].entries()) {
      let ox = x0 + tile * k * 9
      const at = (i, j) => d[j]?.[i] === '#'
      for (let pass = 0; pass < 3; pass++)
        for (let j = 0; j < 9; j++)
          for (let i = 0; i < 7; i++) {
            if (!at(i, j)) continue
            const x = r(ox + tile * i),
              y = r(y0 + tile * j),
              a = r(ox + tile * (i + 1)) - x,
              b = r(y0 + tile * (j + 1)) - y
            if (pass === 0) {
              px(edge, x - 2, y - 2, a + 4, b + depth + 5)
              continue
            }
            if (pass === 1) {
              px(stone[6], x, y, a, b + depth + 1)
              px(stone[5], x, y, a - 1, b + depth - 1)
              continue
            }
            const band = j < 3 ? 1 : j < 6 ? 2 : 3
            px(stone[4], x, y, a, b)
            px(stone[band], x, y, a - 1, b - 1)
            px(stone[band - 1], x, y, a - 1, 1)
            if (!at(i, j - 1)) {
              px(stone[0], x, y, a, 1)
              px(stone[0], x, y + 1, a - 2, 1)
            }
            if (!at(i - 1, j)) px(stone[0], x, y, 1, b - 1)
            if (!at(i, j + 1)) px(stone[5], x, y + b - 1, a)
            if (!at(i + 1, j)) px(stone[4], x + a - 1, y + 1, 1, b - 1)
            if (rand() < 0.5)
              px(stone[Math.min(4, band + 1)], x + r(a * 0.45), y + r(b * 0.45), r(tile * 0.22))
            if (rand() < 0.22) px(stone[0], x + 1, y + 1, 2)
          }
      const xd = (a) => r(ox + tile * a)
      if (k !== 1) {
        grass(xd(2.6), y0 - 2, 6)
        grass(xd(6.3), y0 - 2, 4)
        vine(xd(1.3), y0 + r(tile * 7) + depth + 2, r(tile * (k ? 1.4 : 2.1)))
        vine(xd(1.95), y0 + r(tile * 7) + depth + 2, r(tile * 0.86))
      } else {
        grass(xd(4.4), y0 - 2, 5)
        vine(xd(5.2), y0 + r(tile * 9) + depth + 1, r(tile * 0.9))
      }
    }
  }
  function island(p, i) {
    const x = 0,
      y = 10,
      w = p.w,
      bank = p.bank,
      base = night ? '#9dd5f5' : '#ffcc87',
      edge = night ? '#6389bb' : '#bf7161'
    const ink = '#11172f'
    if (bank) px(ink, x, y, w, H - y)
    const size = phone ? 6 : 8
    for (let j = 0; j < w; j += size) {
      const n = Math.min(size, w - j),
        h = bank
          ? size * 4
          : 5 + r((0.27 + rand() * 0.6) * (1 - Math.abs(((j + n * 0.5) / w) * 2 - 1)) * size * 3)
      px(ink, x + j, y, n, h + 4)
      px('#3a3656', x + j, y + 2, n, h - 2)
      px('#555073', x + j, y + 3, n - 1, 3)
      px('#242644', x + j, y + 8, n - 1, Math.max(1, h - 8))
      if (h > 12) {
        px('#191d38', x + j, y + 10, n - 2, h - 9)
        px('#131832', x + j, y + 14, n - 3, Math.max(1, h - 13))
      }
      if (rand() > 0.47) px('#797099', x + j + 2, y + 4, 2, 1)
      if (bank) px(ink, x + j, y + 10 + r(rand() * 11), n, 19)
      if (!bank && rand() > 0.5) px('#242641', x + j + 1, y + h + 3, 2, 2)
    }
    px(edge, x, y + 1, w, 2)
    px(base, x, y, w, 1)
    for (let j = 1; j < w - 2; j++) {
      if (rand() < 0.4) px(base, x + j, y + 1)
      if (rand() < 0.2) px(edge, x + j, y + 2, 1, 2)
      if (rand() < 0.06) px(base, x + j, y - 1)
    }
    if (!bank) {
      grass(x + 4, y, 4)
      grass(x + w - 4, y, 3)
      vine(x + w - 7, y + 10, 10 + (i % 3) * 3)
    } else {
      const s = i ? x + 6 : x + w - 6
      grass(s, y, 6)
      for (let k = 0; k < 4; k++) {
        const f = i ? x + w - 9 - k * 5 : x + 5 + k * 6
        grass(f, y, 6)
        px('#72536d', f, y - 7, 1, 6)
        px('#f78678', f - 1, y - 8, 3, 3)
        px('#ffeea5', f, y - 8)
      }
    }
  }

  digits(later)
  const title = target
  const islands = platforms.map((p, i) => {
    target = canvas(p.w, p.bank ? H : 40)
    px = pixels(target.getContext('2d'))
    island(p, i)
    return target
  })
  return { title, islands }
}
