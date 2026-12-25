import { stat } from 'node:fs/promises'
import { join } from 'node:path'

// Scenes that share code in many combinations would leave a file for each
// combination, most of them tiny. Small ones join the file most like them. What
// the game starts with stays by itself, so nothing deferred is pulled into it.
const groups = [
  { name: 'start', tags: ['$initial'], priority: 2 },
  {
    name: 'shared',
    minShareCount: 2,
    entriesAware: true,
    entriesAwareMergeThreshold: 60_000,
    priority: 1,
  },
]

// Avoid leaking source paths or punctuation in the URLs of lazy modules.
export function streamingOutput(assetsDir) {
  return {
    codeSplitting: { groups },
    entryFileNames: assetsDir + '/entry-[hash].js',
    chunkFileNames: assetsDir + '/chunk-[hash].js',
    assetFileNames: assetsDir + '/asset-[hash][extname]',
  }
}

// Shared files can end up importing each other. One of them would then run before
// what it calls is there, unless the bundler keeps the order of the source.
export function needEachOther(output) {
  const waiting = new Map(output.map((item) => [item.fileName, item.imports ?? []]))
  for (let left = Infinity; waiting.size < left;) {
    left = waiting.size
    for (const [name, imports] of waiting)
      if (!imports.some((other) => waiting.has(other))) waiting.delete(name)
  }
  return waiting.size > 0
}

export function startupFiles(output, entry) {
  const bundle = new Map(output.map((item) => [item.fileName, item]))
  const html = bundle.get(entry).source
  const startup = new Set([entry])
  for (const item of output) {
    // Vite may inline an import-only entry into the HTML.
    if (item.isEntry || html.includes(item.fileName)) startup.add(item.fileName)
  }
  // Set iteration visits newly added dependencies once, even across cycles.
  // Only static imports belong here. A shared chunk can be reached both ways.
  for (const name of startup) {
    const item = bundle.get(name)
    if (item?.type !== 'chunk') continue
    for (const path of item.imports) startup.add(path)
    for (const path of item.viteMetadata.importedCss) startup.add(path)
    for (const path of item.viteMetadata.importedAssets) startup.add(path)
  }
  return startup
}

export async function streamingStats(dist, { entry, files }, output) {
  const split = output.some((item) => item.type === 'chunk' && item.dynamicImports.length)
  const names = Object.keys(files).sort()
  const initial = split ? startupFiles(output, entry) : new Set(names)
  const stats = { startupBytes: 0, deferredBytes: 0, startup: {}, deferred: {} }
  for (const name of names) {
    const { size } = await stat(join(dist, name))
    if (initial.has(name)) {
      stats.startup[name] = size
      stats.startupBytes += size
    } else {
      stats.deferred[name] = size
      stats.deferredBytes += size
    }
  }
  return stats
}
