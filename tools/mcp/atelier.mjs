import { z } from 'zod'
import { crc32, deflateSync } from 'node:zlib'
import { artExamples, compileArt, flattenArt, validateArt } from '../../lib/atelier/index.js'
import { ProjectError } from '../problem.mjs'
import { bounded, document } from './contracts.mjs'

function uint(value) {
  const n = Buffer.alloc(4)
  n.writeUInt32BE(value)
  return n
}
function chunk(tag, data) {
  const body = Buffer.concat([Buffer.from(tag), data])
  return Buffer.concat([uint(data.length), body, uint(crc32(body))])
}

// Transparent RGBA rows with PNG filter "none", no browser or external files.
export function pixelImage({ frames, colors }, frame) {
  if (!frames[frame]) throw new ProjectError('Select an existing zero-based animation frame.')
  const rows = frames[frame],
    width = rows[0].length
  const palette = new Map(
    Object.entries(colors).map(([k, color]) => [k, parseInt(color.slice(1) + 'ff', 16)]),
  )
  const raw = Buffer.alloc((1 + 4 * width) * rows.length)
  let at = 0
  for (const row of rows) {
    at++
    for (const key of row) at = raw.writeUInt32BE(palette.get(key) ?? 0, at)
  }
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', Buffer.concat([uint(width), uint(rows.length), Buffer.from([8, 6, 0, 0, 0])])),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

export function registerAtelier(tool) {
  tool(
    'art_examples',
    'List editable pixel art studies. Copy and change a recipe to use with art_compile or art_capture.',
    {},
    () => ({ recipes: artExamples }),
  )
  function compile(recipe) {
    const diagnostics = validateArt(bounded(recipe))
    if (diagnostics.length) throw new ProjectError('Invalid art recipe', 'INVALID_ART', diagnostics)
    return flattenArt(compileArt(recipe))
  }
  tool(
    'art_capture',
    'Render one animation frame as a transparent PNG. See engine_help atelier.',
    { recipe: document, frame: z.int().min(0).max(7).default(0) },
    ({ recipe, frame }) => ({ png: pixelImage(compile(recipe), frame).toString('base64') }),
  )
  tool(
    'art_compile',
    'Make editable indexed sprite frames. Attach compatible sprites to data.hermatic.sprite through world_edit.',
    { recipe: document },
    ({ recipe }) => {
      const sprite = compile(recipe)
      const w = sprite.frames[0][0].length,
        h = sprite.frames[0].length
      if (w * h * sprite.frames.length > 131072)
        throw new ProjectError(
          'Use art_capture for large scenes or reduce the frame area to 131072 total pixels.',
        )
      return { sprite, entityCompatible: w <= 32 && h <= 32 }
    },
  )
}
