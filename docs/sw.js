const CACHE = 'noten-1.5.1-d384911819f4', FILES = ["assets/atkinson-hyperlegible-next-latin-400-normal-FfmJh7DR.woff2","assets/atkinson-hyperlegible-next-latin-600-normal-BBuhw47K.woff2","assets/atkinson-hyperlegible-next-latin-700-normal-Dpiyiu63.woff2","assets/atkinson-hyperlegible-next-latin-ext-400-normal-BalHKn7d.woff2","assets/atkinson-hyperlegible-next-latin-ext-600-normal-kZZEtAc7.woff2","assets/atkinson-hyperlegible-next-latin-ext-700-normal-CBw-mJf_.woff2","assets/index-Cg3RRVMy.js","assets/index-zME7csL9.css","assets/pdf-BZkvOM6f.js","assets/report-C9xtHVUK.js","assets/stub-DOwCrGXH.js","icon-180.png","icon-192.png","icon-512.png","icon.svg","index.html","manifest.webmanifest"];
const url = f => new URL(f, self.registration.scope).href;
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(url(f), { cache: 'reload' }))))));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('noten-') && n !== CACHE).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('message', e => { if (e.data === 'activate') self.skipWaiting(); });
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  const key = e.request.mode === 'navigate' ? url('index.html') : e.request.url;
  e.respondWith(caches.open(CACHE).then(c => c.match(key)).then(r => r || fetch(e.request)));
});
