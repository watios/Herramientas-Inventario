const CACHE_NAME = 'asistencia-cache-v2'; // Incrementa la versión al modificar JS o CSS
const ASSETS = [
  './',
  './index.html',
  './style.css',
  './app.js',
  './manifest.json',
  './dexie.min.js'
];

// Instalar Service Worker y almacenar recursos esenciales en caché
self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      console.log('[Service Worker] Precachando archivos estáticos');
      return cache.addAll(ASSETS);
    }).then(() => self.skipWaiting()) // Fuerza al Service Worker en espera a activarse de inmediato
  );
});

// Eliminar cachés antiguas de forma automática al activar la nueva versión
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.map((key) => {
          if (key !== CACHE_NAME) {
            console.log('[Service Worker] Eliminando caché antigua:', key);
            return caches.delete(key);
          }
        })
      );
    }).then(() => self.clients.claim()) // Toma control de todas las pestañas abiertas inmediatamente
  );
});

// Estrategia de Red-Primero (Network-First) cayendo en Caché si está Offline
// Esto garantiza que si hay red vea los cambios al instante, y si está offline cargue local de inmediato.
self.addEventListener('fetch', (e) => {
  // Solo manejar solicitudes del mismo origen (locales)
  if (e.request.url.startsWith(self.location.origin)) {
    e.respondWith(
      fetch(e.request)
        .then((response) => {
          // Si la respuesta es válida, clonarla y guardarla en la caché actualizada
          if (response.status === 200) {
            const responseClone = response.clone();
            caches.open(CACHE_NAME).then((cache) => {
              cache.put(e.request, responseClone);
            });
          }
          return response;
        })
        .catch(() => {
          // Si falla la red (offline), buscar en la caché guardada
          return caches.match(e.request);
        })
    );
  }
});