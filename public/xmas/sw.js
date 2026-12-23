/* Christmas list: keeps the page openable with no signal. Only covers /xmas/. */
'use strict'
const CACHE = 'xmas-v1'
const PAGE = new URL('./', self.registration.scope).href

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll([PAGE, 'icon.png'].map((url) => new Request(url, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))

self.addEventListener('fetch', (event) => {
  const { request } = event
  // Only the page itself. The list's own sync calls always go to the network.
  if (request.method === 'GET' && request.mode === 'navigate') event.respondWith(page())
})

/** The newest page if it arrives within 3 seconds, else the saved copy. */
async function page() {
  const cache = await caches.open(CACHE)
  const fresh = fetch(PAGE, { cache: 'no-cache' }).then(async (response) => {
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    await cache.put(PAGE, response.clone())
    return response
  })
  const slow = new Promise((_, reject) => setTimeout(() => reject(new Error('slow')), 3000))
  try {
    return await Promise.race([fresh, slow])
  } catch {
    fresh.catch(() => {})
    return (await cache.match(PAGE)) ?? fresh
  }
}
