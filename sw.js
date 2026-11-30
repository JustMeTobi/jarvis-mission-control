/* JARVIS service worker: caches the app so it opens offline. Bump VERSION when files change. */
const VERSION = 'jarvis-v2';
const LIB = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.js';
const FILES = [
  './', './index.html', './manifest.json', './css/style.css',
  './js/config.js', './js/store.js', './js/commands.js', './js/quest.js', './js/voice.js', './js/orb.js', './js/app.js',
  './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png',
];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES).then(() => c.add(LIB).catch(() => {}))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('jarvis-') && k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
// Network first so updates show right away; cache only when offline. Supabase API calls are never cached.
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.hostname.endsWith('supabase.co')) return;
  const own = url.origin === location.origin;
  if (!own && e.request.url !== LIB && !url.hostname.endsWith('googleapis.com') && !url.hostname.endsWith('gstatic.com')) return;
  e.respondWith(
    fetch(e.request, own ? { cache: 'no-cache' } : {}).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(e.request, copy)); }
      return res;
    }).catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || (own ? caches.match('./index.html') : undefined)))
  );
});
