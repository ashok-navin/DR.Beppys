/* Dr Beppy's Web Push & Notification Service Worker */

self.addEventListener("install", (event) => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("push", (event) => {
  let payload = {
    title: "Dr Beppy's",
    body: "You have a new update from Dr Beppy's.",
    url: "/",
    icon: "/favicon-192x192.png",
  };

  if (event.data) {
    try {
      const data = event.data.json();
      payload = { ...payload, ...data };
    } catch {
      payload.body = event.data.text() || payload.body;
    }
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: payload.icon || "/favicon-192x192.png",
      badge: "/favicon-32x32.png",
      data: { url: payload.url || "/", aid: payload.aid, sig: payload.sig },
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  // Same-site paths only
  const targetUrl = typeof data.url === "string" && /^\/(?!\/)/.test(data.url) ? data.url : "/";
  const recordClick =
    data.aid && data.sig
      ? fetch("/api/notifications/click", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ aid: data.aid, sig: data.sig }),
          keepalive: true,
        }).catch(() => {})
      : Promise.resolve();

  event.waitUntil(
    recordClick.then(() => self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientsArr) => {
      for (const client of clientsArr) {
        if ("focus" in client) {
          client.navigate(targetUrl);
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    }))
  );
});

