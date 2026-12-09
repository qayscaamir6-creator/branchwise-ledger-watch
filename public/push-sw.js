// Phone notifications only: this worker caches nothing and controls no page (scope /push/).
self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {};
  }
  const alarm = data.alarm === true;
  event.waitUntil(
    self.registration.showNotification(data.title || "SULDAAN SMART", {
      body: data.body || "Fariin cusub",
      icon: "/suldaan-smart-icon-192.png",
      badge: "/suldaan-smart-icon-192.png",
      tag: data.tag || "suldaan-smart",
      renotify: true,
      silent: false,
      requireInteraction: alarm,
      vibrate: alarm ? [600, 200, 600, 200, 600, 200, 900] : [300, 100, 300],
      data: { url: data.url || "/" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL((event.notification.data && event.notification.data.url) || "/", self.location.origin);
  if (target.origin !== self.location.origin) return;
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const open = windows.find((client) => new URL(client.url).origin === self.location.origin);
      if (open) {
        await open.focus();
        open.postMessage({ type: "push-open", url: target.pathname + target.search });
        return;
      }
      await self.clients.openWindow(target.href);
    })(),
  );
});
