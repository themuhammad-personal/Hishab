const VERSION='0a7a12c5f80573e0', FILES=["apple-touch-icon.png","assets/MunshiPanel-jIOQLd06.js","assets/cormorant-garamond-18-9k2iwsYa.woff2","assets/cormorant-garamond-19-okW6fFy-.woff2","assets/fn-kothakoli-24-BptwvHRX.woff2","assets/hadi-rounded-27-BhK2rYfu.woff2","assets/hind-siliguri-4-z3fieSwK.woff2","assets/hind-siliguri-5-CXRZlHy2.woff2","assets/hind-siliguri-8-j5zt5IhG.woff2","assets/hind-siliguri-9-C2vmlahZ.woff2","assets/index-BoRh08l0.css","assets/index-CJ2OIMu2.js","assets/noto-serif-bengali-17-D-DvOkGY.woff2","assets/ort.wasm.min-DW7J2PLU.js","assets/react-CzoS1yEU.js","assets/tiro-bangla-1-D9y5O4vo.woff2","favicon.svg","icon-192.png","icon-512.png","index.html","manifest.webmanifest","maskable-512.png","materials/desk.avif","materials/fibre.webp","materials/leather.avif"];
/*
 * হিসাব offline worker. The build prepends `VERSION` (content hash) and `FILES`
 * (every file in dist/), so the whole app — code, the on-device assistant model,
 * fonts and paintings — is stored on the device at install time.
 *
 *  - Everything in FILES is served cache-first; page navigations get index.html.
 *  - Nothing outside this origin is ever fetched or cached. There is no API.
 *  - A new build has a new VERSION: its cache replaces the old one on activation.
 *  - The big assistant model under model/ is deliberately NOT in FILES: it is
 *    downloaded lazily the first time Munshi needs a second opinion, then kept
 *    in MODEL_CACHE across app updates so it works offline afterwards without
 *    forcing a ~28 MB precache on every install. The ledger lives in
 *    localStorage/IndexedDB, never in Cache Storage, so cache rotation here
 *    cannot touch it.
 */
const prefix = 'hishab-pages:' + self.registration.scope + ':'
const CACHE = prefix + VERSION
const local = (file) => new URL(file, self.registration.scope).href
const directory = new Set(FILES.map(local))
const MODEL_CACHE = 'hishab-model-v1'
const modelPrefix = local('model/')

async function fillCache(repair = false) {
  const cache = await caches.open(CACHE)
  const present = new Set(repair ? (await cache.keys()).map((request) => request.url) : [])
  const list = FILES.filter((file) => !present.has(local(file)))
  async function save() {
    while (list.length) {
      const file = list.shift()
      // Hashed build assets are immutable: reuse what the first page load already downloaded.
      const policy = file.startsWith('assets/') ? 'force-cache' : 'reload'
      const request = new Request(local(file), { cache: policy, mode: 'same-origin', credentials: 'same-origin' })
      const response = await fetch(request)
      if (!response.ok) throw new Error('Offline resource unavailable: ' + file)
      await cache.put(request, response)
    }
  }
  await Promise.all([save(), save(), save(), save()])
}

self.addEventListener('install', (event) => {
  event.waitUntil(fillCache().then(() => self.skipWaiting()))
})

// The page may ask the worker to re-download anything the browser evicted.
self.addEventListener('message', (event) => {
  const reply = event.ports[0]
  if (event.data !== 'hishab:repair' || !reply) return
  event.waitUntil(fillCache(true).then(() => reply.postMessage(true), () => reply.postMessage(false)))
})

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys()
    // Older builds of this app, including the caches of the former server-rendered version (`hishab-<buildId>`).
    await Promise.all(names.filter((name) => name.startsWith('hishab-') && name !== CACHE && name !== MODEL_CACHE && (!name.startsWith('hishab-pages:') || name.startsWith(prefix))).map((name) => caches.delete(name)))
    await self.clients.claim()
  })())
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin) return
  url.search = ''
  url.hash = ''
  // Big-model assets: cache-first from their own bucket, filled on first use.
  if (request.mode !== 'navigate' && url.href.startsWith(modelPrefix)) {
    event.respondWith((async () => {
      const cache = await caches.open(MODEL_CACHE)
      const cached = await cache.match(url.href, { ignoreVary: true })
      if (cached) return cached
      const response = await fetch(request)
      if (response.ok) await cache.put(url.href, response.clone())
      return response
    })())
    return
  }
  const target = request.mode === 'navigate' ? local('index.html') : url.href
  if (!directory.has(target)) return
  event.respondWith((async () => {
    const cache = await caches.open(CACHE)
    const cached = await cache.match(target, { ignoreVary: true })
    if (cached) return cached
    const response = await fetch(target)
    if (response.ok) await cache.put(target, response.clone())
    return response
  })())
})
