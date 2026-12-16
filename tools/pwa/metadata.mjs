import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { ProjectError } from '../problem.mjs'

const named = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }

export function pageTitle(html) {
  const title = html.match(/<title\b[^>]*>([^<]*)<\/title\s*>/i)?.[1] ?? ''
  return title
    .replace(/&(#(?:x[\da-f]+|\d+)|amp|lt|gt|quot|apos|nbsp);/gi, (_, entity) => {
      const name = entity.toLowerCase()
      if (name[0] !== '#') return named[name]
      const code = name[1] === 'x' ? parseInt(name.slice(2), 16) : Number(name.slice(1))
      return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff)
        ? String.fromCodePoint(code)
        : '\ufffd'
    })
    .replace(/\s+/g, ' ')
    .trim()
}

function attributes(tag) {
  const values = new Map()
  for (const [, key, double, single, bare] of tag.matchAll(
    /([\w-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g,
  ))
    values.set(key.toLowerCase(), double ?? single ?? bare)
  return Object.fromEntries(values)
}

export function branding(html) {
  const tags = Array.from(html.matchAll(/<(meta|link)\s[^>]*>/gi), ([tag]) => attributes(tag))
  const theme = tags.find((tag) => tag.name?.toLowerCase() === 'theme-color')?.content
  const icons = tags.filter((tag) => tag.rel?.toLowerCase().split(/\s+/).includes('icon') && tag.href)
  const touchIcon = tags.some((tag) => tag.rel?.toLowerCase() === 'apple-touch-icon')
  return { theme, icons, touchIcon }
}

// Vite already resolved local links to an emitted asset or an inline PNG.
// Never treat an HTML attribute as an arbitrary file path or network URL.
export async function localIcon(icons, size, dist, files) {
  const link = icons.find((tag) => tag.sizes === size + 'x' + size && tag.type === 'image/png')
  if (!link) return
  const inline = link.href.match(/^data:image\/png;base64,([\w+/=]+)$/)
  const path = link.href.replace(/^\.\//, '')
  let bytes
  if (inline) bytes = Buffer.from(inline[1], 'base64')
  else if (path.startsWith('assets/') && Object.hasOwn(files, path))
    bytes = await readFile(resolve(dist, path))
  else throw new ProjectError('PWA icons must be local PNG imports')
  if (
    bytes.length < 24 ||
    !bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')) ||
    bytes.toString('ascii', 12, 16) !== 'IHDR' ||
    bytes.readUInt32BE(16) !== size ||
    bytes.readUInt32BE(20) !== size
  )
    throw new ProjectError('Expected a ' + size + 'x' + size + ' PNG icon')
  return bytes
}
