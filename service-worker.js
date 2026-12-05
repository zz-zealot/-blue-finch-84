/* 사진 강화 게임 360차 — 새 HTML 셸 오프라인 캐시 갱신; AI 런타임 캐시는 351차 데이터 재사용 */
'use strict';

const SHELL_CACHE = 'photo-strength-game-shell-v360';
const RUNTIME_CACHE = 'photo-strength-game-runtime-v351';
const TRANSFORMERS_ESM_URL = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2/+esm';
const APP_BASE = new URL(self.registration.scope);
const appAsset = (path) => new URL(path, APP_BASE).href;
const SHELL_ASSETS = [
  appAsset('index.html'),
  appAsset('manifest.webmanifest'),
  appAsset('icons/icon-192.png'),
  appAsset('icons/icon-512.png')
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const shell = await caches.open(SHELL_CACHE);
    // The app is a single HTML file; cache the document and its PWA metadata/icons.
    await shell.addAll(SHELL_ASSETS);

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
      // An unavailable CDN only postpones offline AI readiness; normal gameplay
      // and service-worker installation remain available.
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

  // The pinned Transformers.js ESM bundle is cross-origin, but the controlled
  // page's fetch event can serve the CORS response cached during installation.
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

  // Navigation: try GitHub Pages first so deployments stay current, then fall
  // back to the cached app shell when the device is offline.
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

  // Same-origin static resources (manifest/icons and any future local assets).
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
