import { createHash } from 'node:crypto'
import { writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { build } from 'vite'

// A missing-page game can be served at any depth. Root-relative asset URLs
// keep its scripts, fonts and artwork independent of the requested path.
export async function exportWeb({
  id,
  entry = 'index.html',
  root = process.cwd(),
  revision,
  engineRevision,
}) {
  if (typeof id !== 'string' || !/^[a-z][a-z0-9-]*$/.test(id) || !/^[a-zA-Z0-9_-]+\.html$/.test(entry))
    throw Error('Expected a game ID and an HTML filename')
  const assetsDir = 'assets/' + id
  const { output } = await build({
    root,
    configFile: false,
    envFile: false,
    publicDir: false,
    mode: 'production',
    build: {
      assetsDir,
      sourcemap: false,
      rolldownOptions: { input: resolve(root, entry) },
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
  const dist = resolve(root, 'dist')
  await writeFile(resolve(dist, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n')
  return manifest
}
