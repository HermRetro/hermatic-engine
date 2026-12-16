import { createHash } from 'node:crypto'
import { writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { portablePage } from './portable.mjs'
import { build } from 'vite'
import { replaceBuild } from './publish-build.mjs'
import { ProjectError } from './problem.mjs'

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
  wasm = false,
  target = 'web',
}) {
  if (typeof id !== 'string' || !/^[a-z][a-z0-9-]*$/.test(id) || !/^[a-zA-Z0-9_-]+\.html$/.test(entry))
    throw new ProjectError('Expected a lowercase hyphenated game ID and an HTML filename')
  if (!['web', 'portable', 'pwa', 'webview'].includes(target))
    throw new ProjectError('Unknown web export target')
  const portable = target === 'portable'
  const plugins = portable ? [portablePage(entry)] : []
  let embedded = false
  if (wasm) {
    const { traversalPlugin } = await import('./native/wasm.mjs')
    plugins.push(
      await traversalPlugin(() => {
        embedded = true
      }),
    )
  }
  const assetsDir = 'assets/' + id
  return replaceBuild(root, async (stage) => {
    const dist = resolve(stage, 'dist')
    const { output } = await build({
      root,
      base: target === 'web' ? '/' : './',
      plugins,
      configFile: false,
      logLevel,
      resolve: { alias },
      envDir: false,
      publicDir: false,
      mode: 'production',
      build: {
        outDir: dist,
        assetsDir,
        sourcemap: false,
        ...(portable
          ? { assetsInlineLimit: () => true, cssCodeSplit: false, modulePreload: false }
          : {}),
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
    const manifest = {
      format: 1,
      id,
      entry,
      revision,
      engineRevision,
      files,
      ...(wasm ? { wasm: embedded } : {}),
    }
    if (target === 'pwa') {
      const { addPwa } = await import('./pwa.mjs')
      return addPwa({ root: stage, manifest })
    }
    await writeFile(resolve(dist, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n')
    return manifest
  })
}
