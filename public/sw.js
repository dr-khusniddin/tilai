// Минимальный service worker: кэш оболочки приложения. API и аудио не кэшируются.
const CACHE = 'tilai-v4';
const SHELL = ['/', '/css/app.css', '/js/app.js', '/js/core.js', '/js/i18n.js', '/icons/logo.svg',
  '/js/icons.js', '/js/theme.js', '/js/views/public.js', '/js/views/profile.js', '/js/views/emails.js', '/js/views/dashboard.js', '/js/views/student.js', '/js/views/placement.js', '/js/views/teacher.js', '/js/views/review.js', '/js/views/methodist.js', '/js/views/admin.js', '/js/views/research.js'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.pathname.startsWith('/api/')) return;
  // сначала сеть, при отсутствии связи — кэш
  e.respondWith(fetch(e.request).then((res) => {
    const copy = res.clone();
    caches.open(CACHE).then((c) => c.put(e.request, copy));
    return res;
  }).catch(() => caches.match(e.request).then((r) => r || caches.match('/'))));
});
