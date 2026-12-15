import { createHash } from 'node:crypto'
import { writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { portablePage } from './portable.mjs'
import { build } from 'vite'

// A missing-page game can be served at any depth. Root-relative asset URLs
// keep its scripts, fonts and artwork independent of the requested path.
export async function exportWeb({
  id,
  entry = 'index.html',
  root = process.cwd(),
  revision,
  engineRevision,
  logLevel,
  alias,
  target = 'web',
}) {
  if (typeof id !== 'string' || !/^[a-z][a-z0-9-]*$/.test(id) || !/^[a-zA-Z0-9_-]+\.html$/.test(entry))
    throw Error('Expected a game ID and an HTML filename')
  if (!['web', 'portable', 'pwa', 'webview'].includes(target)) throw Error('Unknown web export target')
  const portable = target === 'portable'
  const assetsDir = 'assets/' + id
  const { output } = await build({
    root,
    base: target === 'web' ? '/' : './',
    plugins: portable ? [portablePage(entry)] : [],
    configFile: false,
    logLevel,
    resolve: { alias },
    envDir: false,
    publicDir: false,
    mode: 'production',
    build: {
      assetsDir,
      sourcemap: false,
      ...(portable ? { assetsInlineLimit: () => true, cssCodeSplit: false, modulePreload: false } : {}),
      rolldownOptions: {
        input: resolve(root, entry),
        ...(portable ? { output: { codeSplitting: false } } : {}),
      },
    },
  })
  const files = {}
  for (const item of output) {
    const name = item.fileName
    if (name !== entry && !name.startsWith(assetsDir + '/')) throw Error('Unexpected output ' + name)
    const bytes = item.type === 'chunk' ? item.code : item.source
    files[name] = createHash('sha256').update(bytes).digest('hex')
  }
  const manifest = { format: 1, id, entry, revision, engineRevision, files }
  if (target === 'pwa') {
    const { addPwa } = await import('./pwa.mjs')
    return addPwa({ root, manifest })
  }
  const dist = resolve(root, 'dist')
  await writeFile(resolve(dist, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n')
  return manifest
}
