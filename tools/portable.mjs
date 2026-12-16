// Vite can emit an explicitly linked icon even with assetsInlineLimit enabled.
// Inline only known HTML resources. Unresolved imports must fail the export.
const mime = new Map(
  Object.entries({
    css: 'text/css',
    png: 'image/png',
    svg: 'image/svg+xml',
    ico: 'image/x-icon',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    webp: 'image/webp',
    avif: 'image/avif',
    gif: 'image/gif',
  }),
)
export function portablePage(entry) {
  return {
    name: 'hermatic-portable',
    enforce: 'post',
    generateBundle: {
      order: 'post',
      handler(_, bundle) {
        const page = bundle[entry]
        if (page?.type !== 'asset' || typeof page.source !== 'string')
          throw Error('Expected one HTML page')
        let html = page.source
        for (const [name, item] of Object.entries(bundle)) {
          if (name === entry) continue
          const script = item.type === 'chunk'
          const type = script ? 'text/javascript' : mime.get(name.split('.').at(-1).toLowerCase())
          if (!type) throw Error('Portable export needs all media inlined. Check ' + name)
          // Rolldown records inlined dynamic imports as references to this bundle.
          if (script && (item.imports.length || item.dynamicImports.some((path) => path !== name)))
            throw Error('Portable export requires one JavaScript bundle')
          const from = '"./' + name + '"'
          if (!html.includes(from)) throw Error('Unexpected portable asset ' + name)
          const base64 = Buffer.from(script ? item.code : item.source).toString('base64')
          html = html.replaceAll(from, '"data:' + type + ';base64,' + base64 + '"')
          delete bundle[name]
        }
        page.source = html
      },
    },
  }
}
