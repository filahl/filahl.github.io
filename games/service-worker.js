/* Tiny Traffic service worker — precaches the app shell so the game works offline after the first load. */
const VERSION = 'tiny-traffic-v3';
importScripts('./js/car-config.js');   // same image count as the game (js/car-config.js)
const CARS = Array.from({ length: (self.TT_CARS && self.TT_CARS.count) || 10 }, (_, i) => './assets/cars/auto' + (i + 1) + '.png');
const SHELL = [
  './', './index.html', './manifest.json',
  './css/style.css', './css/game.css', './css/animations.css',
  './js/car-config.js', './js/config.js', './js/storage.js', './js/audio.js', './js/vehicles.js', './js/traffic.js', './js/collision.js',
  './js/score.js', './js/game.js', './js/sprites.js', './js/scene.js', './js/renderer.js', './js/ui.js', './js/main.js',
  './assets/icons/icon.svg', './assets/icons/icon-192.png', './assets/icons/icon-512.png',
  './assets/icons/icon-maskable-512.png', './assets/icons/apple-touch-icon.png'
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(async c => {
    await c.addAll(SHELL);
    await Promise.all(CARS.map(u => c.add(u).catch(() => {}))); // a missing sprite must not break the install
  }).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(
    caches.match(req, { ignoreSearch: true }).then(hit => {
      const net = fetch(req).then(res => {
        if (res && res.ok) { const copy = res.clone(); caches.open(VERSION).then(c => c.put(req, copy)); }
        return res;
      }).catch(() => hit || (req.mode === 'navigate' ? caches.match('./index.html') : undefined));
      return hit || net; // cache-first, refreshed in the background
    })
  );
});
