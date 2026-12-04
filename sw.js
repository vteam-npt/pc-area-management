// Update this when publishing changes to the offline app files.
const release = '20261204-22'
const scope = new URL(self.registration.scope)
const index = new URL('index.html', scope).href
const cachePrefix = 'vivo-pc-area:' + scope.pathname + ':'
const cacheName = cachePrefix + release
const offlineFiles = new Set([
  'index.html', 'style.css', 'report.css', 'app.js', 'model.js',
  'report-data.js', 'report-panel.js', 'performance-dashboard.js',
  'atlas.json', 'area-gradient.webp', 'vivo-logo.webp', 'manifest.webmanifest',
  'app-icon-180.png', 'app-icon-192.png', 'app-icon-512.png', 'app-icon-maskable.png',
].map(file => new URL(file, scope).href))

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const files = await Promise.all([...offlineFiles].map(async key => {
      const url = new URL(key)
      url.searchParams.set('offline', release)
      const response = await fetch(url, { cache: 'reload' })
      if (!response.ok) throw new Error('Could not cache ' + url.pathname)
      return { key, response }
    }))
    const cache = await caches.open(cacheName)
    await Promise.all(files.map(({ key, response }) => cache.put(key, response)))
  })())
})

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const oldCaches = (await caches.keys()).filter(name => name.startsWith(cachePrefix) && name !== cacheName)
    await Promise.all(oldCaches.map(name => caches.delete(name)))
    await self.clients.claim()
  })())
})

async function networkWithOfflineFallback(request, cacheKey) {
  const response = await fetch(request).catch(() => null)
  if (response?.ok) return response
  return (await caches.match(cacheKey, { cacheName })) ?? response ?? Response.error()
}

self.addEventListener('fetch', event => {
  const { request } = event
  if (request.method !== 'GET') return
  const key = new URL(request.url)
  key.search = ''
  const isAppPage = request.mode === 'navigate' && (key.href === scope.href || key.href === index)
  if (isAppPage || offlineFiles.has(key.href)) {
    event.respondWith(networkWithOfflineFallback(request, isAppPage ? index : key.href))
  }
})
