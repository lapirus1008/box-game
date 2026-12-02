// public/sw.js
// 앱 설치(홈 화면 추가 · 플레이스토어 TWA)를 위한 서비스 워커입니다.
// - 게임 데이터(API)는 항상 서버에서 받아야 하므로 절대 캐시하지 않습니다. (다른 주소라 여기서 처리하지도 않음)
// - 화면 파일(html/js/css)은 "네트워크 먼저": 새로 배포하면 바로 반영되고, 오프라인일 때만 저장본을 씁니다.
// - 아이콘 이미지·글꼴은 잘 바뀌지 않으므로 "저장본 먼저"로 빠르게 보여줍니다.
// CACHE_VERSION은 scripts/bump-version.js가 화면 버전과 같게 바꿉니다. AI 그림(art/)은 주소에 내용 해시가 붙어 저장본 먼저 써도 안전합니다.
const CACHE_VERSION = '20261202za';
const CACHE_NAME = `box-game-${CACHE_VERSION}`;
// 그림·글꼴은 배포마다 다시 받지 않도록 따로 보관 (그림 주소엔 내용 해시가 있어 바뀌면 새 주소가 됨)
// 예전 SVG 아이콘(icons/)을 같은 이름으로 다시 만들었다면 이 값을 올리십시오.
const ASSET_CACHE = 'box-game-assets-v1';
const CORE_FILES = ['./', 'index.html', 'manifest.webmanifest', 'icons/app/icon-192.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(CORE_FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => key !== CACHE_NAME && key !== ASSET_CACHE).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;

  if (url.pathname.includes('/icons/') || url.pathname.includes('/fonts/') || (url.pathname.includes('/art/') && url.pathname.endsWith('.webp'))) {
    event.respondWith(
      caches.match(request).then(cached => cached || fetch(request).then(response => {
        const copy = response.clone();
        if (response.ok) caches.open(ASSET_CACHE).then(cache => cache.put(request, copy));
        return response;
      }))
    );
    return;
  }

  // 화면 파일은 항상 서버에 새 버전이 있는지 확인합니다. (브라우저 캐시의 예전 파일을 쓰지 않도록 no-cache)
  event.respondWith(
    fetch(request, { cache: 'no-cache' })
      .then(response => {
        const copy = response.clone();
        caches.open(CACHE_NAME).then(cache => cache.put(request, copy));
        return response;
      })
      .catch(() => caches.match(request).then(cached => cached || caches.match('index.html')))
  );
});

// 푸시 알림 (lib/push.js가 보냄): 창고 가득 · 상자 가득 · 레이드
self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch (e) { data = { title: '시간의 상자', body: event.data ? event.data.text() : '' }; }
  event.waitUntil(self.registration.showNotification(data.title || '시간의 상자', {
    body: data.body || '',
    tag: data.tag || 'box-game',
    renotify: false,
    icon: 'icons/app/icon-192.png',
    badge: 'icons/app/icon-192.png',
    data: { url: data.url || './' },
  }));
});

// 알림을 누르면 열려 있는 게임 창으로, 없으면 새로 엽니다
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL((event.notification.data && event.notification.data.url) || './', self.registration.scope).href;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
      for (const c of list) {
        if (c.url.startsWith(self.registration.scope) && 'focus' in c) { if ('navigate' in c) c.navigate(url).catch(() => {}); return c.focus(); }
      }
      return self.clients.openWindow(url);
    })
  );
});
