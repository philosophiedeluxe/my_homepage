'use strict';

const CACHE_PREFIX = 'zero-portfolio-';
const CACHE_NAME = `${CACHE_PREFIX}v61.43-pwa.1`;
const APP_SHELL = [
  './',
  './index.html',
  './styles.css?v=61.43',
  './typography.js?v=61.41',
  './swarm.js?v=61.41',
  './membrane.js?v=61.41',
  './scene.js?v=61.41',
  './script.js?v=61.43',
  './image/glass-displacement.png',
  './favicon.svg',
  './manifest.webmanifest',
  './image/pwa/icon-192.png',
  './image/pwa/icon-512.png',
  './image/pwa/maskable-512.png',
  './image/pwa/apple-touch-icon.png'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys
        .filter(key => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
        .map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).then(response => {
        if (response.ok) {
          const copy = response.clone();
          return caches.open(CACHE_NAME).then(cache => cache.put(request, copy)).then(() => response);
        }
        return response;
      }).catch(async () => (await caches.match(request)) || caches.match('./index.html'))
    );
    return;
  }

  event.respondWith(
    caches.match(request).then(cached => {
      if (cached) return cached;
      return fetch(request).then(response => {
        if (response.ok) {
          const copy = response.clone();
          return caches.open(CACHE_NAME).then(cache => cache.put(request, copy)).then(() => response);
        }
        return response;
      });
    })
  );
});
