// Lưu game vào máy để chơi không cần mạng
const CACHE = 'xbv-v2';
const FILES = ['./', './index.html', './manifest.webmanifest', './lib/three.min.js',
  './js/main.js', './js/data.js', './js/gfx.js', './js/atlas.js', './js/city.js', './data/hanoi.json', './js/bus.js', './js/people.js', './js/traffic.js', './js/audio.js',
  './icons/icon-192.png', './icons/icon-512.png', './icons/icon-180.png', './icons/icon-maskable.png',
  './fonts/baloo-2-vietnamese-500-normal.woff2', './fonts/baloo-2-latin-500-normal.woff2', './fonts/baloo-2-vietnamese-700-normal.woff2', './fonts/baloo-2-latin-700-normal.woff2', './fonts/baloo-2-vietnamese-800-normal.woff2', './fonts/baloo-2-latin-800-normal.woff2'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.match(e.request).then(hit => {
    const net = fetch(e.request).then(res => {
      if (res && (res.ok || res.type === 'opaque')) { const cp = res.clone(); caches.open(CACHE).then(c => c.put(e.request, cp)); }
      return res;
    }).catch(() => hit);
    return hit || net;
  }));
});
