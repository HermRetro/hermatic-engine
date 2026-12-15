import { crc32, deflateSync } from 'node:zlib'

// A full-bleed launch icon. Keep the beacon inside the maskable safe area.
const art = [
  '................',
  '................',
  '.....+..........',
  '........r.......',
  '.......rrr......',
  '...ggggwowggg...',
  '.....ggwwwgg....',
  '.......rrr......',
  '.......www......',
  '.......rrr......',
  '......wwwww.....',
  '....tttwwwwtt...',
  '.ttttttttttttttt',
  'bbbbboobbbbbbbbb',
  'bbtttbbbbboobbbb',
  'bbbbbbbbbbbbbbbb',
]
const inks = {
  '.': 0x112341,
  '+': 0xfff3c5,
  w: 0xffedcb,
  o: 0xffcc56,
  r: 0xee644a,
  g: 0x876036,
  t: 0x218c91,
  b: 0x12496e,
}

function chunk(tag, data) {
  const bytes = Buffer.alloc(12 + data.length)
  bytes.writeUInt32BE(data.length)
  bytes.write(tag, 4)
  data.copy(bytes, 8)
  bytes.writeUInt32BE(crc32(bytes.subarray(4, -4)), bytes.length - 4)
  return bytes
}

// 8-bit RGB PNG. Each scanline starts with a zero filter byte.
export function icon(size) {
  const header = Buffer.alloc(13)
  header.writeUInt32BE(size)
  header.writeUInt32BE(size, 4)
  header[8] = 8
  header[9] = 2
  const stride = 1 + 3 * size
  const pixels = Buffer.alloc(size * stride)
  for (let y = 0; y < size; y++) {
    const row = art[Math.floor((y * 16) / size)]
    for (let x = 0; x < size; x++) {
      const color = inks[row[Math.floor((x * 16) / size)]]
      pixels.writeUIntBE(color, y * stride + 1 + x * 3, 3)
    }
  }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(pixels)),
    chunk('IEND', Buffer.alloc(0)),
  ])
}
