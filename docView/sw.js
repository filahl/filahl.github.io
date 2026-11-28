/* Service Worker – offline načtení aplikace.
 * Cachuje jen soubory samotné aplikace (HTML, JS, CSS, knihovny). Dokumenty uživatele
 * se nikdy necachují ani neodesílají – jedinou výjimkou je krátká „schránka“ pro soubor
 * sdílený do aplikace z jiné aplikace (Share Target), která se po přečtení ihned smaže.
 *
 * Při každé změně souborů aplikace ZVYŠTE VERSION, aby se zařízením doručila nová verze.
 */
const VERSION = 'v1.0.0';
const APP_CACHE = `docview-app-${VERSION}`;
const DATA_CACHE = `docview-data-${VERSION}`; // PDF.js fonty/cmapy – plní se průběžně
const INBOX = 'docview-inbox';

const PRECACHE = [
  './',
  'index.html',
  'styles.css',
  'app.js',
  'theme-init.js',
  'manifest.webmanifest',
  'icons/favicon.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'icons/apple-touch-icon.png',
  'vendor/pdfjs/pdf.min.mjs',
  'vendor/pdfjs/pdf.worker.min.mjs',
  'vendor/jszip.min.js',
  'vendor/docx-preview.min.js',
  'vendor/pptx-preview.umd.js',
  'vendor/xlsx.full.min.js',
  'vendor/marked.umd.js',
  'vendor/purify.min.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(APP_CACHE).then((cache) => cache.addAll(PRECACHE.map((u) => new Request(u, { cache: 'reload' }))))
  );
  // Nečeká se automaticky: nová verze se aktivuje, až uživatel klepne na „Obnovit“.
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keep = new Set([APP_CACHE, DATA_CACHE, INBOX]);
    for (const key of await caches.keys()) {
      if (!keep.has(key)) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);

  // Share Target: soubor sdílený z jiné aplikace (POST multipart)
  if (req.method === 'POST' && url.origin === location.origin && url.pathname.endsWith('/share-target')) {
    event.respondWith(handleShare(req));
    return;
  }

  if (req.method !== 'GET' || url.origin !== location.origin) return; // cizí požadavky se nechají být

  // Navigace -> vždy shell aplikace (funguje i offline a s ?shared=1)
  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      const cache = await caches.open(APP_CACHE);
      const hit = (await cache.match('index.html')) || (await cache.match('./'));
      if (hit) return hit;
      try { return await fetch(req); } catch (e) { return new Response('Offline', { status: 503 }); }
    })());
    return;
  }

  event.respondWith((async () => {
    const hit = await caches.match(req, { ignoreSearch: true });
    if (hit) return hit;
    try {
      const res = await fetch(req);
      if (res.ok && url.pathname.includes('/vendor/pdfjs/')) {
        (await caches.open(DATA_CACHE)).put(req, res.clone());
      }
      return res;
    } catch (e) {
      return new Response('Offline', { status: 503, statusText: 'Offline' });
    }
  })());
});

async function handleShare(req) {
  try {
    const form = await req.formData();
    const files = form.getAll('file').filter((f) => f && typeof f === 'object' && 'arrayBuffer' in f);
    const cache = await caches.open(INBOX);
    for (const k of await cache.keys()) await cache.delete(k);
    if (files[0]) {
      const f = files[0];
      await cache.put('inbox-file', new Response(f, {
        headers: {
          'Content-Type': f.type || 'application/octet-stream',
          'X-File-Name': encodeURIComponent(f.name || 'soubor'),
        },
      }));
    }
  } catch (e) { /* nic – aplikace se otevře prázdná */ }
  return Response.redirect('./?shared=1', 303);
}
