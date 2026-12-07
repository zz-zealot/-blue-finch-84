/* 사진 강화 게임 470차 — GitHub Pages 오프라인 지원 (아이콘 갱신) */
'use strict';
const SHELL_CACHE = 'photo-strength-game-shell-v470-icon2';
const RUNTIME_CACHE = 'photo-strength-game-runtime-v351';
const TRANSFORMERS_ESM_URL = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2/+esm';
const APP_BASE = new URL(self.registration.scope);
const appAsset = (path) => new URL(path, APP_BASE).href;
const SHELL_ASSETS = [
  appAsset('index.html'),
  appAsset('manifest.webmanifest'),
  appAsset('icons/icon-192.png'),
  appAsset('icons/icon-512.png'),
  appAsset('icons/icon-192-v2.png'),
  appAsset('icons/icon-512-v2.png')
];
self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const shell = await caches.open(SHELL_CACHE);
    // Bypass the HTTP cache when preparing a new app shell.
    await shell.addAll(SHELL_ASSETS.map(url => new Request(url, { cache: 'reload' })));
    // Pre-cache the exact, pinned Transformers.js browser module. Failure here
    // must not block the game shell from installing; model files are cached by
    // Transformers.js itself via useBrowserCache/useWasmCache.
    try {
      const runtime = await caches.open(RUNTIME_CACHE);
      const request = new Request(TRANSFORMERS_ESM_URL, { mode: 'cors', credentials: 'omit' });
      const response = await fetch(request);
      if (response.ok && response.type !== 'opaque') {
        await runtime.put(request, response.clone());
      }
    } catch (error) {
      console.warn('Transformers.js 사전 캐시를 완료하지 못했습니다.', error);
    }
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.map((key) => {
      if ((key.startsWith('photo-strength-game-shell-') || key.startsWith('photo-strength-game-runtime-')) &&
          key !== SHELL_CACHE && key !== RUNTIME_CACHE) {
        return caches.delete(key);
      }
      // Do not delete Transformers.js' own model/WASM caches or game IndexedDB.
      return Promise.resolve(false);
    }));
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const requestUrl = new URL(request.url);
  if (requestUrl.href === TRANSFORMERS_ESM_URL) {
    event.respondWith((async () => {
      const runtime = await caches.open(RUNTIME_CACHE);
      const cached = await runtime.match(request, { ignoreVary: true });
      if (cached) return cached;
      try {
        const response = await fetch(request);
        if (response.ok && response.type !== 'opaque') await runtime.put(request, response.clone());
        return response;
      } catch (error) {
        return new Response('AI 실행 라이브러리가 오프라인 캐시에 없습니다. 인터넷 연결 후 한 번 더 접속해주세요.', {
          status: 503,
          headers: { 'Content-Type': 'text/plain; charset=utf-8' }
        });
      }
    })());
    return;
  }
  if (requestUrl.origin !== self.location.origin || !requestUrl.pathname.startsWith(APP_BASE.pathname)) return;
  // Navigation: keep the existing network-first / offline fallback behavior.
  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      const shell = await caches.open(SHELL_CACHE);
      try {
        const response = await fetch(request);
        if (response.ok) await shell.put(appAsset('index.html'), response.clone());
        return response;
      } catch (error) {
        return (await shell.match(appAsset('index.html'))) || new Response(
          '오프라인 게임 파일이 아직 준비되지 않았습니다. 인터넷 연결 후 게임에 한 번 접속해주세요.',
          { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } }
        );
      }
    })());
    return;
  }
  // Refresh PWA metadata/icons from the network whenever possible. Preserve
  // exact URL keys so a new icon version never resolves to an older version.
  const pwaAsset = requestUrl.pathname === new URL(appAsset('manifest.webmanifest')).pathname ||
    requestUrl.pathname.startsWith(new URL(appAsset('icons/')).pathname);
  if (pwaAsset) {
    event.respondWith((async () => {
      const shell = await caches.open(SHELL_CACHE);
      let response;
      try {
        response = await fetch(request, { cache: 'no-cache' });
        if (response.ok && response.type !== 'opaque') {
          try { await shell.put(request, response.clone()); } catch (error) { console.warn(error); }
          return response;
        }
      } catch (error) { /* Offline: try the same URL in cache. */ }
      return (await shell.match(request)) || response || new Response(
        '요청한 게임 자원을 오프라인 캐시에서 찾을 수 없습니다.',
        { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } }
      );
    })());
    return;
  }
  // Other local assets: retain the existing cache-first strategy.
  event.respondWith((async () => {
    const shell = await caches.open(SHELL_CACHE);
    const cached = await shell.match(request, { ignoreSearch: true });
    if (cached) return cached;
    try {
      const response = await fetch(request);
      if (response.ok && response.type !== 'opaque') await shell.put(request, response.clone());
      return response;
    } catch (error) {
      return new Response('요청한 게임 자원을 오프라인 캐시에서 찾을 수 없습니다.', {
        status: 503,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' }
      });
    }
  })());
});
