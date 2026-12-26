/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
const CACHE_NAME = 'geoxis-shell-v2';
const SHELL_ASSETS = ['/', '/app', '/geoxis-logo.svg', '/manifest.webmanifest'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  // Cache-first for immutable hashed bundles, Cesium static assets, and historical GIBS tiles
  const isImmutable =
    url.pathname.startsWith('/assets/') ||
    url.pathname.startsWith('/cesiumStatic/') ||
    url.pathname.startsWith('/maplibreStatic/') ||
    url.pathname.startsWith('/api/v1/gibs/tiles/');

  if (isImmutable) {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const hit = await cache.match(event.request);
        if (hit) return hit;
        const fresh = await fetch(event.request);
        if (fresh.ok) {
          void cache.put(event.request, fresh.clone());
        }
        return fresh;
      })
    );
    return;
  }

  event.respondWith(
    fetch(event.request).catch(() => caches.match(event.request))
  );
});
