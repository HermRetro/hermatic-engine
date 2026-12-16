import { inflateSync } from 'node:zlib'

// Decode the 8-bit RGB or RGBA images written by browsers and the native player.
export function decodePng(file) {
  if (file.toString('latin1', 1, 4) !== 'PNG') throw Error('Expected a PNG image')
  const width = file.readUInt32BE(16)
  const height = file.readUInt32BE(20)
  const channels = { 2: 3, 6: 4 }[file[25]]
  if (file[24] !== 8 || !channels || file[28])
    throw Error('Expected 8-bit RGB or RGBA without interlace')
  const chunks = []
  for (let at = 8; at < file.length;) {
    const size = file.readUInt32BE(at)
    if (file.toString('latin1', at + 4, at + 8) === 'IDAT')
      chunks.push(file.subarray(at + 8, at + 8 + size))
    at += size + 12
  }
  const packed = inflateSync(Buffer.concat(chunks))
  const stride = width * channels
  const rows = Buffer.alloc(stride * height)
  for (let y = 0; y < height; y++) {
    const filter = packed[y * (stride + 1)]
    const from = y * (stride + 1) + 1
    const to = y * stride
    for (let i = 0; i < stride; i++) {
      const left = i >= channels ? rows[to + i - channels] : 0
      const up = y ? rows[to + i - stride] : 0
      const corner = y && i >= channels ? rows[to + i - stride - channels] : 0
      const estimate = left + up - corner
      const distance = [left, up, corner].map((value) => Math.abs(estimate - value))
      const predicted = [
        0,
        left,
        up,
        (left + up) >> 1,
        distance[0] <= distance[1] && distance[0] <= distance[2]
          ? left
          : distance[1] <= distance[2]
            ? up
            : corner,
      ][filter]
      rows[to + i] = packed[from + i] + predicted
    }
  }
  const data = Buffer.alloc(width * height * 4, 255)
  for (let i = 0; i < width * height; i++) rows.copy(data, i * 4, i * channels, (i + 1) * channels)
  return { width, height, data }
}

// Count pixels with any channel further apart than the tolerance.
export function comparePixels(a, b, tolerance = 0) {
  if (a.width !== b.width || a.height !== b.height) return { different: Infinity, worst: 255 }
  let different = 0
  let worst = 0
  for (let i = 0; i < a.data.length; i += 4) {
    let delta = 0
    for (let c = 0; c < 4; c++) delta = Math.max(delta, Math.abs(a.data[i + c] - b.data[i + c]))
    if (delta > tolerance) different++
    worst = Math.max(worst, delta)
  }
  return { different, worst }
}
