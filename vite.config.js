import { editorServer } from './tools/world-file.mjs'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { defineConfig } from 'vite'

// Vite's MPA fallback has already resolved known HTML files and static assets.
// Mirror the static host's missing-page response for local browser navigation.
function missingPage(server) {
  return () =>
    server.middlewares.use(async (req, res, next) => {
      if (
        (server.transformIndexHtml &&
          ['/editor/', '/editor/index.html', '/editor/frame.html'].includes(req.url.split('?')[0])) ||
        !req.headers.accept?.includes('text/html') ||
        !['GET', 'HEAD'].includes(req.method) ||
        ['/index.html', '/404.html'].includes(req.url.split('?')[0])
      )
        return next()
      try {
        const { root, build } = server.config
        const dev = !!server.transformIndexHtml
        const html = await readFile(resolve(root, dev ? '' : build.outDir, '404.html'), 'utf8')
        const page = dev ? await server.transformIndexHtml('/404.html', html) : html
        res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' })
        res.end(page)
      } catch (error) {
        next(error)
      }
    })
}
export default defineConfig({
  appType: 'mpa',
  server: { port: 5174 },
  build: { rolldownOptions: { input: ['404.html'] } },
  plugins: [
    { name: 'world-editor', configureServer: editorServer },
    { name: 'missing-page', configureServer: missingPage, configurePreviewServer: missingPage },
  ],
})
