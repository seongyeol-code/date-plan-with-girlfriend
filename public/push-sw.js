/* 휴대폰 알림. vite-plugin-pwa가 만드는 서비스 워커가 함께 불러온다(vite.config.ts의 importScripts). */
self.addEventListener('push', (event) => {
  let message = {};
  try {
    message = event.data ? event.data.json() : {};
  } catch {
    // 내용을 읽지 못해도 알림은 보여야 한다. 아이폰은 알림 없이 끝나면 다음부터 보내지 못하게 막는다.
  }
  event.waitUntil(
    self.registration.showNotification(message.title || '새 소식이 있두', {
      body: message.body || '',
      icon: '/pwa-192x192.png',
      badge: '/badge-96x96.png',
      lang: 'ko',
      tag: message.tag || undefined,
      renotify: Boolean(message.tag),
      data: { url: message.url || '#/us' },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const hash = String((event.notification.data && event.notification.data.url) || '#/us');
  const url = new URL(`/${hash.startsWith('#/') ? hash : '#/us'}`, self.location.origin).href;
  event.waitUntil(
    (async () => {
      const [open] = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      if (!open) return self.clients.openWindow(url);
      // 이미 열려 있으면 새로 열지 않고 그 화면만 옮긴다.
      open.postMessage({ type: 'open', hash });
      return open.focus().catch(() => self.clients.openWindow(url));
    })(),
  );
});
