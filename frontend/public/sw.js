/* Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved. */
const CACHE_NAME = 'geoxis-shell-v1';
const SHELL_ASSETS = ['/', '/app', '/geoxis-logo.svg', '/manifest.webmanifest'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_ASSETS))
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  event.respondWith(
    fetch(event.request).catch(() => caches.match(event.request))
  );
});
