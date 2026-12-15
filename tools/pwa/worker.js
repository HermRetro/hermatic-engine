// The exporter prepends the content version, entry filename and integrity list.
const scope = self.registration.scope
const prefix = 'hermatic-pwa:' + scope + '#'
const cacheName = prefix + game.version
const entry = new URL(game.entry, scope).href
const resources = new Map(
  game.files.map(([name, integrity]) => [new URL('./' + name, scope).href, integrity]),
)

// Accept equivalent escaped paths without treating an encoded slash as a
// directory separator or allowing a different URL outside this game.
function canonical(url) {
  return url.pathname
    .split('/')
    .map((part) => encodeURIComponent(decodeURIComponent(part)))
    .join('/')
}
const keys = new Map([...resources.keys()].map((key) => [canonical(new URL(key)), key]))

async function store(cache, url, integrity) {
  // Pretty-URL hosts commonly redirect index.html to its directory. Keep
  // the original request key, but never accept content from another game.
  const response = await fetch(url, {
    integrity,
    cache: 'no-cache',
    mode: 'same-origin',
    redirect: 'follow',
  })
  if (response.status !== 200 || !response.url.startsWith(scope))
    throw Error('Expected an in-scope game file')
  // Rewrap the verified, decoded bytes so a redirected response can serve a
  // navigation. A build hash identifies one representation, even on Vary: *.
  const headers = new Headers(response.headers)
  for (const name of ['Content-Encoding', 'Content-Length', 'Vary']) headers.delete(name)
  await cache.put(url, new Response(response.body, { headers }))
}

async function install() {
  const cache = await caches.open(cacheName)
  const pending = resources.entries()
  // Limit in-flight downloads and wait for outstanding writes before cleanup.
  async function drain() {
    for (const [url, integrity] of pending) await store(cache, url, integrity)
  }
  const results = await Promise.allSettled(Array.from({ length: 4 }, drain))
  const failed = results.find((result) => result.status === 'rejected')
  if (failed) {
    await caches.delete(cacheName)
    throw failed.reason
  }
}

self.addEventListener('install', (event) => event.waitUntil(install()))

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
  url.hash = ''
  if (request.mode === 'navigate') url.search = ''
  if (!url.href.startsWith(scope) || url.search) return
  let key
  try {
    key = url.href === scope ? entry : keys.get(canonical(url))
  } catch {
    return
  }
  if (!key) return
  event.respondWith(
    caches.match(key, { cacheName, ignoreVary: true }).then((response) => response ?? fetch(request)),
  )
})
