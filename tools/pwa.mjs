import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { branding, pageTitle, localIcon } from './pwa/metadata.mjs'
import { icon } from './pwa/icon.mjs'

const digest = (data) => createHash('sha256').update(data).digest('hex')
const json = (value) => JSON.stringify(value, null, 2) + '\n'
const fallbackTheme = '#112341'

function withMetadata(html, brand) {
  const tags = [
    '<link rel="manifest" href="./game.webmanifest">',
    ...(brand.touchIcon ? [] : ['<link rel="apple-touch-icon" href="./icon-180.png">']),
    ...(brand.theme ? [] : ['<meta name="theme-color" content="' + fallbackTheme + '">']),
    '<script defer src="./register.js"></script>',
  ].join('\n')
  const closing = /<\/head\s*>/i
  if (closing.test(html)) return html.replace(closing, tags + '\n$&')
  return html.replace(/^(\s*<!doctype[^>]*>)?/i, '$&\n' + tags + '\n')
}

export async function addPwa({ root = process.cwd(), manifest }) {
  const dist = resolve(root, 'dist')
  const { entry, id } = manifest
  const files = { ...manifest.files }
  async function emit(name, data) {
    await writeFile(resolve(dist, name), data)
    files[name] = digest(data)
  }

  const html = await readFile(resolve(dist, entry), 'utf8')
  const name = pageTitle(html) || id
  const brand = branding(html)
  const theme = /^#[a-f\d]{6}$/i.test(brand.theme) ? brand.theme : fallbackTheme
  const icons = []
  for (const size of [180, 192, 512]) {
    const src = 'icon-' + size + '.png'
    const custom = await localIcon(brand.icons, size, dist, files)
    await emit(src, custom ?? icon(size))
    if (size !== 180)
      icons.push({
        src,
        sizes: size + 'x' + size,
        type: 'image/png',
        purpose: custom ? 'any' : 'any maskable',
      })
  }
  await emit(
    'game.webmanifest',
    json({
      id: './',
      name,
      short_name: name.length <= 16 ? name : id,
      start_url: './' + entry,
      scope: './',
      display: 'standalone',
      background_color: theme,
      theme_color: theme,
      icons,
    }),
  )
  await emit(entry, withMetadata(html, brand))
  await emit('register.js', await readFile(new URL('./pwa/register.js', import.meta.url)))

  // A new build gets its own atomic cache. The worker and the integrity
  // manifest are deployment metadata, never intercepted by the worker.
  const worker = await readFile(new URL('./pwa/worker.js', import.meta.url), 'utf8')
  const resources = Object.keys(files)
    .sort()
    .map((path) => [
      encodeURI(path).replaceAll('?', '%3F').replaceAll('#', '%23'),
      'sha256-' + Buffer.from(files[path], 'hex').toString('base64'),
    ])
  const version = digest(worker + JSON.stringify(resources))
  const config = JSON.stringify({ version, entry, files: resources })
  await emit('sw.js', 'const game = ' + config + '\n' + worker)
  const result = { ...manifest, files }
  await writeFile(resolve(dist, 'manifest.json'), json(result))
  return result
}
