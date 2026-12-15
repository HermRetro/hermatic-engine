// The exporter prepends the content version, entry filename and integrity list.
const scope = self.registration.scope
const prefix = 'hermatic-pwa:' + scope + '#'
const cacheName = prefix + game.version
const entry = new URL(game.entry, scope).href
const resources = new Map(game.files.map(([name, integrity]) => [new URL(name, scope).href, integrity]))

self.addEventListener('install', (event) => {
  // Reject an incomplete upload. Keep the previous version running in open tabs.
  const requests = Array.from(
    resources,
    ([url, integrity]) =>
      new Request(url, { integrity, cache: 'reload', mode: 'same-origin', redirect: 'error' }),
  )
  event.waitUntil(caches.open(cacheName).then((cache) => cache.addAll(requests)))
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if (key.startsWith(prefix) && key !== cacheName) await caches.delete(key)
      }
      await self.clients.claim()
    })(),
  )
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET' || request.headers.has('range')) return
  const url = new URL(request.url)
  if (request.mode === 'navigate') url.search = ''
  const key = url.href === scope ? entry : url.href
  if (!resources.has(key)) return
  event.respondWith(caches.match(key, { cacheName }).then((response) => response ?? fetch(request)))
})
