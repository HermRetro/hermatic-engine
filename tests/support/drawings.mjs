// Small drawings for a browser's canvas and the desktop's. Each function stands alone, so that its
// source can be sent to either of them, and resolves to the RGBA bytes of what it drew.
export const modes = [
  ...['source-over', 'copy', 'lighter', 'source-atop', 'destination-out', 'source-in', 'multiply'],
  ...['source-out', 'destination-in', 'destination-atop', 'destination-over', 'xor', 'screen'],
  ...['overlay', 'darken', 'lighten', 'color-dodge', 'color-burn', 'hard-light', 'soft-light'],
  ...['difference', 'exclusion', 'hue', 'saturation', 'color', 'luminosity'],
]

/** Every color of one list over every color of another, once from an image and once filled. */
export function blended(createCanvas, mode) {
  const colors = []
  for (const alpha of [0, 0.2, 0.5, 0.8, 1])
    for (const [r, g, b] of [
      ...[
        [0, 0, 0],
        [255, 255, 255],
        [128, 128, 128],
        [255, 0, 0],
        [20, 200, 90],
        [70, 40, 250],
      ],
      ...[
        [250, 220, 30],
        [30, 10, 60],
        [200, 100, 180],
        [0, 255, 255],
      ],
    ])
      colors.push(`rgba(${r}, ${g}, ${b}, ${alpha})`)
  const size = colors.length
  const make = () => createCanvas(size, size).getContext('2d')
  const below = make()
  const above = make()
  const filled = make()
  colors.forEach((color, i) => {
    below.fillStyle = above.fillStyle = color
    below.fillRect(i, 0, 1, size)
    above.fillRect(0, i, size, 1)
  })
  filled.drawImage(below.canvas, 0, 0)
  colors.forEach((color, i) => {
    filled.save()
    filled.beginPath()
    filled.rect(0, i, size, 1)
    filled.clip()
    filled.globalCompositeOperation = mode
    filled.fillStyle = color
    filled.fillRect(0, i, size, 1)
    filled.restore()
  })
  below.globalCompositeOperation = mode
  below.drawImage(above.canvas, 0, 0)
  return [below, filled].flatMap((ctx) => [...ctx.getImageData(0, 0, size, size).data])
}

/** Shapes, clips and calls that paint each pixel at most once. */
export function shaped(createCanvas) {
  const size = 40
  const pictures = []
  const picture = (draw) => {
    const ctx = createCanvas(size, size).getContext('2d')
    ctx.fillStyle = '#345678'
    ctx.fillRect(3, 3, 30, 30)
    ctx.fillStyle = '#ff804080'
    draw(ctx)
    pictures.push(...ctx.getImageData(0, 0, size, size).data)
  }
  // Three overlapping rectangles, one of them turning the other way.
  const path = (ctx) => {
    ctx.beginPath()
    ctx.rect(2, 2, 20, 14)
    ctx.rect(10, 8, 24, 20)
    ctx.rect(28, 24, -14, 12)
  }
  const round = (ctx) => {
    ctx.beginPath()
    for (let y = -15; y < 15; y++) {
      const half = Math.round(Math.sqrt(225 - y * y))
      ctx.rect(20 - half, 20 + y, half * 2, 1)
    }
  }
  for (const rule of ['nonzero', 'evenodd']) {
    picture((ctx) => (path(ctx), ctx.fill(rule)))
    picture((ctx) => (path(ctx), ctx.clip(rule), ctx.fillRect(0, 0, 40, 24)))
    picture((ctx) => (round(ctx), ctx.clip(), path(ctx), ctx.fill(rule)))
    picture((ctx) => (round(ctx), ctx.clip(), path(ctx), ctx.clip(rule), ctx.clearRect(0, 0, 40, 40)))
  }
  // A place that is no number leaves the other rectangles alone.
  picture((ctx) => {
    ctx.rect(4, NaN, 9, 9)
    ctx.rect(20, 5, 9, 9)
    ctx.rect(6, 18, 9, 9)
    ctx.fill()
  })
  picture((ctx) => (ctx.scale(-1, 1), ctx.translate(-40, 0), path(ctx), ctx.fill()))
  picture((ctx) => {
    ctx.transform(2, 0, 0, 1, 3, 4)
    ctx.transform(1, 0, 0, -1, 0, 20)
    ctx.fillRect(1, 2, 8, 9)
  })
  for (const mode of ['source-out', 'destination-in', 'destination-atop', 'xor', 'destination-over']) {
    picture((ctx) => {
      ctx.rect(0, 0, 40, 30)
      ctx.clip()
      ctx.globalCompositeOperation = mode
      ctx.fillRect(10, 10, 12, 30)
    })
    picture((ctx) => {
      ctx.rect(0, 0, 20, 30)
      ctx.clip()
      ctx.globalCompositeOperation = mode
      ctx.fillRect(25, 10, 8, 8)
    })
    picture((ctx) => {
      round(ctx)
      ctx.clip()
      ctx.globalCompositeOperation = mode
      ctx.globalAlpha = 0.6
      path(ctx)
      ctx.fill()
    })
    picture((ctx) => {
      const image = createCanvas(8, 8).getContext('2d')
      image.fillStyle = '#fe0'
      image.fillRect(0, 0, 8, 4)
      ctx.globalCompositeOperation = mode
      ctx.imageSmoothingEnabled = false
      ctx.drawImage(image.canvas, 8, 12, 16, 16)
    })
  }
  picture((ctx) => {
    round(ctx)
    ctx.clip()
    ctx.drawImage(ctx.canvas, 4, 3)
  })
  picture((ctx) => {
    ctx.translate(4, 4)
    ctx.globalAlpha = 0.2
    ctx.rect(0, 0, 4, 4)
    ctx.clip()
    ctx.reset()
    ctx.fillRect(10, 10, 20, 5)
    ctx.fill()
  })
  picture((ctx) => {
    const colors = ctx.createConicGradient(1, 20, 20)
    colors.addColorStop(0, '#f00')
    colors.addColorStop(0.5, '#00f')
    colors.addColorStop(1, '#0f08')
    ctx.fillStyle = colors
    ctx.fillRect(4, 4, 32, 32)
  })
  picture((ctx) => {
    const image = ctx.getImageData(0, 0, 12, 12)
    ctx.putImageData(image, 20, 18, 2, 1, 8, 20)
    ctx.putImageData(image, 0, 24, 9, 9, -6, -20)
    ctx.putImageData(image, 26, 2, 1.5, 2.5, 7.7, 5.9)
  })
  return pictures
}
