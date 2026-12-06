// Service worker del menú: abre rápido y sin señal. Precios siempre frescos cuando hay red.
const VERSION = 'lacentral-menu-v96';
const BASE = ['./', 'index.html', 'styles.css?v=67', 'app.js?v=45', 'menu.js?v=15', 'fuego.js?v=7', 'cafe-liquido.js?v=5', 'video.js?v=4', 'granos.js?v=9', 'vendor/model-viewer.min.js',
  'fonts/Utendo-Medium.ttf', 'fonts/Utendo-ExtraBold.ttf', 'fonts/Geist-VariableFont_wght.ttf', 'fonts/SpaceMono-Regular.ttf', 'fonts/SpaceMono-Bold.ttf',
  'img/logo-horizontal.svg?v=3', 'img/spray-fondo.png', 'img/taza.svg', 'img/taza-motion.svg?v=1', 'img/llama-motion.svg?v=2', 'img/icono-corazon.svg', 'img/icono-fuego.svg', 'img/icono-rapido.svg', 'img/icono-cafe.svg', 'tarjeta.html', 'tarjeta.css?v=3', 'tarjeta.js?v=2'];

self.addEventListener('install', e => e.waitUntil(caches.open(VERSION).then(c => c.addAll(BASE)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim())));

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/caja') || url.pathname.startsWith('/comanda')) return;
  if (url.pathname.startsWith('/video/')) return;
  if (url.pathname.startsWith('/api/') || e.request.mode === 'navigate') {
    // red primero (precios y agotados al día); si no hay red, lo último guardado
    e.respondWith(fetch(e.request).then(r => { if (r.ok) { const c = r.clone(); caches.open(VERSION).then(k => k.put(e.request, c)); } return r; })
      .catch(() => caches.match(e.request).then(r => r || caches.match('index.html'))));
    return;
  }
  // archivos (fotos, modelos 3D, fuentes): caché primero
  e.respondWith(caches.match(e.request).then(hit => hit || fetch(e.request).then(r => {
    if (r.ok) { const c = r.clone(); caches.open(VERSION).then(k => k.put(e.request, c)); }
    return r;
  })));
});
