// Offline-Nutzung: erst Netz (immer aktuell), sonst die gespeicherte Kopie
const C = 'lernapp-v7';
const FILES = ['./', 'index.html', 'styles.css', 'config.js', 'content-englisch.js', 'sync.js', 'import.js', 'plan.js', 'vokabeln.js', 'app.js', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(C).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('lernapp-') && x !== C).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  const net = fetch(e.request.url, { cache: 'no-cache' }).then(r => {
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const k = r.clone(); caches.open(C).then(c => c.put(e.request.url, k)).catch(() => {});
    return r;
  });
  const cached = () => caches.match(e.request, { ignoreSearch: true }).then(r => r || (e.request.mode === 'navigate' ? caches.match('index.html') : undefined));
  // schlechtes Netz: nach 3 Sekunden die gespeicherte Kopie nehmen
  const slow = new Promise(res => setTimeout(res, 3000)).then(cached).then(r => r || net);
  e.respondWith(Promise.race([net, slow]).catch(() => cached().then(r => r || Response.error())));
});
