// Vite has already resolved local media and collapsed code splitting. Use data
// URLs for the two generated tags so authored script text cannot close a tag.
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
          if (!script && !name.endsWith('.css'))
            throw Error('Portable export needs all media inlined. Check ' + name)
          if (script && (item.imports.length || item.dynamicImports.length))
            throw Error('Portable export requires one JavaScript bundle')
          const from = '"./' + name + '"'
          if (!html.includes(from)) throw Error('Unexpected portable asset ' + name)
          const type = script ? 'text/javascript' : 'text/css'
          const base64 = Buffer.from(script ? item.code : item.source).toString('base64')
          html = html.replaceAll(from, '"data:' + type + ';base64,' + base64 + '"')
          delete bundle[name]
        }
        page.source = html
      },
    },
  }
}
