// Imported into the generated service worker (vite-plugin-pwa workbox.importScripts).
// Handles SweetSpot push messages + notification clicks.
/* eslint-disable no-undef */

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (_e) {
    data = {};
  }
  const title = data.title || 'BabySleep';
  event.waitUntil(
    self.registration.showNotification(title, {
      body: data.body || '',
      icon: '/sleep/icon.svg',
      badge: '/sleep/icon.svg',
      tag: 'sweetspot',
      renotify: true,
      data: { url: data.url || '/' },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || '/';
  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((wins) => {
        // Focus an existing app window if there is one (don't clobber its route).
        for (const w of wins) {
          if ('focus' in w) return w.focus();
        }
        return self.clients.openWindow ? self.clients.openWindow(url) : undefined;
      }),
  );
});
