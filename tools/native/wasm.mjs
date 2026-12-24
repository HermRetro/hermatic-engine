import { readFile } from 'node:fs/promises'
import { ProjectError } from '../problem.mjs'

// Embed only when the application imports the traversal module. No fetch races
// or extra network permissions for portable, offline or nested-path exports.
export async function traversalPlugin(onIncluded = () => {}) {
  const path = new URL(
    '../../target/wasm32-unknown-unknown/release/hermatic_traverse.wasm',
    import.meta.url,
  )
  const bytes = await readFile(path).catch(() => {
    throw new ProjectError('Run npm run build:wasm in the engine checkout first.')
  })
  if (!WebAssembly.validate(bytes)) throw new ProjectError('Invalid traversal build.')
  return {
    name: 'hermatic-traversal',
    enforce: 'pre',
    transform(source, id) {
      if (!id.endsWith('/engine/physics/traverse.js')) return
      onIncluded()
      return {
        moduleSideEffects: true,
        code:
          source +
          `
      try {
        const bytes=Uint8Array.from(atob('${bytes.toString('base64')}'),c=>c.charCodeAt(0))
        globalThis.__traverse=traverseWasm(new WebAssembly.Instance(new WebAssembly.Module(bytes)))
      } catch {
        // Restricted browser policies can disable WASM. The same controls
        // and deterministic arithmetic are implemented in JS.
      }
    `,
      }
    },
  }
}
