const CACHE_NAME = 'todo-sqlite-v2';

const APP_ASSETS = [
    './',
    './index.html',
    './style.css',
    './db.js',
    './script.js',
    './manifest.json',
    './icon.svg',
    './icon-192.png',
    './icon-512.png',
    './icon-maskable-512.png',
    './apple-touch-icon.png'
];

const EXTERNAL_ASSETS = [
    'https://cdn.jsdelivr.net/npm/sql.js@1/dist/sql-wasm.js',
    'https://cdn.jsdelivr.net/npm/sql.js@1/dist/sql-wasm.wasm'
];

self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(CACHE_NAME).then(async (cache) => {
            await cache.addAll(APP_ASSETS);
            // Cache sql.js CDN files best-effort so offline works after first visit
            await Promise.allSettled(
                EXTERNAL_ASSETS.map((url) =>
                    fetch(url, { mode: 'cors' })
                        .then((response) => {
                            if (response.ok) {
                                return cache.put(url, response);
                            }
                        })
                        .catch(() => {})
                )
            );
        })
    );
    self.skipWaiting();
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys().then((keys) =>
            Promise.all(
                keys
                    .filter((key) => key !== CACHE_NAME)
                    .map((key) => caches.delete(key))
            )
        )
    );
    self.clients.claim();
});

self.addEventListener('fetch', (event) => {
    const { request } = event;
    if (request.method !== 'GET') return;

    const url = new URL(request.url);
    const isSameOrigin = url.origin === self.location.origin;
    const isSqlJsCdn =
        url.origin === 'https://cdn.jsdelivr.net' &&
        url.pathname.includes('/npm/sql.js@');

    if (!isSameOrigin && !isSqlJsCdn) return;

    event.respondWith(
        caches.match(request).then((cachedResponse) => {
            if (cachedResponse) {
                // Revalidate local app assets in background
                if (isSameOrigin) {
                    fetch(request)
                        .then((networkResponse) => {
                            if (networkResponse && networkResponse.ok) {
                                caches.open(CACHE_NAME).then((cache) =>
                                    cache.put(request, networkResponse.clone())
                                );
                            }
                        })
                        .catch(() => {});
                }
                return cachedResponse;
            }

            return fetch(request).then((networkResponse) => {
                if (networkResponse && networkResponse.ok) {
                    const copy = networkResponse.clone();
                    caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
                }
                return networkResponse;
            });
        })
    );
});
