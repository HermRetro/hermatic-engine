import { createHash } from 'node:crypto'
import { writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { stripVTControlCharacters } from 'node:util'
import { portablePage } from './portable.mjs'
import { build } from 'vite'
import { replaceBuild } from './publish-build.mjs'
import { ProjectError } from './problem.mjs'
import { needEachOther, streamingOutput, streamingStats } from './web/streaming.mjs'

// Bundler diagnostics name the project's own files. Report them without
// terminal styling or the host path so an agent can act on them.
function buildProblem(error, root) {
  const text = stripVTControlCharacters(String(error?.message ?? error))
    .replaceAll(root, '.')
    .trim()
  return new ProjectError('Web export failed. ' + text.slice(0, 2000), 'BUILD')
}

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
  streaming = false,
  target = 'web',
}) {
  if (typeof id !== 'string' || !/^[a-z][a-z0-9-]*$/.test(id) || !/^[a-zA-Z0-9_-]+\.html$/.test(entry))
    throw new ProjectError('Expected a lowercase hyphenated game ID and an HTML filename')
  if (!['web', 'portable', 'pwa', 'webview'].includes(target))
    throw new ProjectError('Unknown web export target')
  const portable = target === 'portable'
  const split = streaming && (target === 'web' || target === 'webview')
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
    const bundle = (layout) =>
      build({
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
          ...(portable ? { modulePreload: false } : split ? { modulePreload: { polyfill: false } } : {}),
          ...(portable ? { assetsInlineLimit: () => true, cssCodeSplit: false } : {}),
          rolldownOptions: { input: resolve(root, entry), output: layout },
        },
      }).catch((error) => {
        throw buildProblem(error, root)
      })
    const layout = split ? streamingOutput(assetsDir) : portable ? { codeSplitting: false } : {}
    let { output } = await bundle(layout)
    // Keeping the order makes the files a little larger, so only those games pay for it that need it.
    if (split && needEachOther(output))
      ({ output } = await bundle({ ...layout, strictExecutionOrder: true }))
    const files = {}
    for (const item of output) {
      const name = item.fileName
      if (name !== entry && !name.startsWith(assetsDir + '/'))
        throw new ProjectError('Unexpected output ' + name, 'BUILD')
      const bytes = item.type === 'chunk' ? item.code : item.source
      files[name] = createHash('sha256').update(bytes).digest('hex')
    }
    let manifest = {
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
      manifest = await addPwa({ root: stage, manifest })
    } else {
      await writeFile(resolve(dist, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n')
    }
    if (!streaming) return manifest
    const stats = await streamingStats(dist, manifest, split ? output : [])
    return { ...manifest, stats }
  })
}
