const prefix = 'sb-studio:' + self.registration.scope + ':';
// Begin generated manifest
const version = "28aa06d82c7c4cd9";
const shellFiles = ["./","manifest.webmanifest","calibrador.webmanifest","style.css","media.js","projection.js","mockup.js","views.js","catalog.js","app.js","studio-package.js","hem-legacy.js","frase-legacy.js","package-library.js","package-folder.js","calibrador.html","calibrador.css","calibrador-transform.js","calibrador.js","flat-patterns.js","flat-editor.js","physical-projection.js","studio-ink-mask.js","studio-body-map.js","studio-sleeve-map.js","production-kit.js","mockup-draft.js","view-fullscreen.js","view-fullscreen.css","view-camera.js","assets/photo-back/male-short.js","assets/photo-back/male-long.js","assets/photo-back/male-jacket.js","assets/photo-back/male-left-short.js","assets/photo-back/male-left-long.js","assets/photo-back/male-left-jacket.js","assets/photo-back/female-short.js","assets/photo-back/female-long.js","assets/photo-back/female-jacket.js","assets/photo-back/female-right-short.js","assets/photo-back/female-right-long.js","assets/photo-back/female-right-jacket.js","assets/photo-back/photo-one-short.js","assets/photo-back/photo-one-long.js","assets/photo-back/photo-one-jacket.js","assets/photo-back/photo-two-short.js","assets/photo-back/photo-two-long.js","assets/photo-back/photo-two-jacket.js","garment-3d.js","garment-3d.css","assets/garment-3d/binarycloth-tee.js","assets/garment-3d/binarycloth-tee-color.webp","assets/garment-3d/binarycloth-tee-normal.webp","assets/garment-3d/binarycloth-tee-material.webp","assets/garment-3d/studio-long.js","assets/garment-3d/studio-long-light.webp","assets/garment-3d/studio-long-normal.webp","assets/garment-3d/hoodie.js","assets/garment-3d/CREDITOS.txt","corel-engine.js","corel-art.js","corel-import.js","corel-uniformes.js","assets/corel/decoder.js","assets/corel-uniformes/arquivos.js","assets/corel-uniformes/01.png","assets/corel-uniformes/02.png","assets/corel-uniformes/03.png","assets/corel-uniformes/04.png","assets/corel-uniformes/05.png","assets/corel-uniformes/06.png","assets/corel-uniformes/07.png","assets/corel-uniformes/08.png","assets/corel-uniformes/09.png","assets/corel-uniformes/10.png","assets/corel-uniformes/10-verso.png","assets/uniformes-studio/01.js","assets/uniformes-studio/02.js","assets/uniformes-studio/03.js","assets/uniformes-studio/04.js","assets/uniformes-studio/05.js","assets/uniformes-studio/06.js","assets/uniformes-studio/07.js","assets/uniformes-studio/08.js","assets/uniformes-studio/09.js","assets/uniformes-studio/10.js","assets/sb-mark.svg","assets/sb-192.png","assets/sb-512.png","assets/sb-maskable-512.png","assets/sb-apple-touch.png","assets/fonts/dm-sans-latin.woff2","assets/fonts/instrument-serif-italic-latin.woff2","assets/prints/assinatura-inferior.js","assets/cotton-swatch.webp","assets/polyester-swatch.webp","assets/cotton-black-swatch.webp","assets/polyester-black-swatch.webp"];
const binaryFiles = ["assets/atelier.webp","assets/male-long.webp","assets/male-jacket.webp","assets/male-left.webp","assets/masks/print-male-left.png","assets/male-left-long.webp","assets/masks/print-male-left-long.png","assets/male-left-jacket.webp","assets/masks/print-male-left-jacket.png","assets/pose-03-short.webp","assets/masks/pose-03-short.png","assets/masks/print-pose-03-short.png","assets/cotton-light-pose-03.webp","assets/pose-03-long.webp","assets/masks/pose-03-long.png","assets/masks/print-pose-03-long.png","assets/pose-03-jacket.webp","assets/masks/pose-03-jacket.png","assets/masks/print-pose-03-jacket.png","assets/pose-04-short.webp","assets/masks/pose-04-short.png","assets/masks/print-pose-04-short.png","assets/pose-04-long.webp","assets/masks/pose-04-long.png","assets/masks/print-pose-04-long.png","assets/pose-04-jacket.webp","assets/masks/pose-04-jacket.png","assets/masks/print-pose-04-jacket.png","assets/photo-one.webp","assets/masks/photo-one-short.png","assets/masks/print-photo-one-short.png","assets/cotton-light-photo-one.webp","assets/photo-one-long.webp","assets/masks/photo-one-long.png","assets/masks/print-photo-one-long.png","assets/photo-one-jacket.webp","assets/masks/photo-one-jacket.png","assets/masks/print-photo-one-jacket.png","assets/photo-two.webp","assets/masks/photo-two-short.png","assets/masks/print-photo-two-short.png","assets/cotton-light-photo-two.webp","assets/photo-two-long.webp","assets/masks/photo-two-long.png","assets/masks/print-photo-two-long.png","assets/photo-two-jacket.webp","assets/masks/photo-two-jacket.png","assets/masks/print-photo-two-jacket.png"];
// End generated manifest

const name = prefix + version;
const shell = new URL('./', self.registration.scope).href;
const index = new URL('index.html', shell).href;
const full = file => new URL(file, shell).href;
const core = new Set(shellFiles.map(full));
const media = new Set(binaryFiles.map(full));
const pending = new Map();

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(name);
    const files = [...core, full('assets/atelier.webp')];
    await cache.addAll(files.map(url => new Request(url, {cache:'reload', redirect:'error'})));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    const old = keys.filter(key => key.startsWith(prefix) && key !== name);
    await Promise.all(old.map(key => caches.delete(key)));
    await self.clients.claim();
    if (!old.length) return;
    const windows = await self.clients.matchAll({type:'window'});
    await Promise.all(windows.map(refreshPreviousEditor));
  })());
});

async function refreshPreviousEditor(client) {
  const url = new URL(client.url);
  if (url.search || ![shell, index].includes(url.origin + url.pathname)) return;
  const channel = new MessageChannel();
  const current = await new Promise(resolve => {
    const timer = setTimeout(() => resolve(false), 850);
    channel.port1.onmessage = event => { clearTimeout(timer); resolve(event.data === version); };
    client.postMessage({type:'sb-page-version'}, [channel.port2]);
  });
  channel.port1.close();
  if (!current) {
    // The original offline editor predates the version handshake.
    // Navigation fetches use this worker once activation settles. Awaiting the
    // resulting page here would delay activation until a navigation it blocks.
    client.navigate(client.url).catch(() => {});
  }
}

async function loadMedia(url) {
  const cache = await caches.open(name);
  const hit = await cache.match(url);
  if (hit) return hit;
  if (!pending.has(url)) {
    const loading = (async () => {
      const response = await fetch(new Request(url, {redirect:'error'}));
      if (response.ok && (response.headers.get('Content-Type') || '').startsWith('image/')) {
        await cache.put(url, response.clone());
      }
      return response;
    })().finally(() => pending.delete(url));
    pending.set(url, loading);
  }
  return (await pending.get(url)).clone();
}

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || request.headers.has('Authorization')) return;
  let key = request.url;
  if (request.mode === 'navigate') {
    const path = new URL(request.url);
    const page = path.origin + path.pathname;
    if (page === index || page === shell) key = shell;
    else if ([full('calibrador'), full('calibrador.html')].includes(page)) key = full('calibrador.html');
  } else if (/[?]v=(corel|posicao|salvar)$/.test(request.url)) {
    const plain = request.url.slice(0, request.url.lastIndexOf('?'));
    if (core.has(plain)) key = plain;
  }
  if (media.has(key)) event.respondWith(loadMedia(key));
  else if (core.has(key)) {
    event.respondWith((async () => {
      const cache = await caches.open(name);
      const saved = await cache.match(key);
      if (saved?.redirected && request.mode === 'navigate') {
        return new Response(saved.body, {status:saved.status, statusText:saved.statusText, headers:saved.headers});
      }
      return saved || fetch(request);
    })());
  }
});

self.addEventListener('message', event => {
  let urls;
  if (event.data?.type === 'sb-cache-installation') urls = [...media];
  else if (event.data?.type === 'sb-cache-selection' && Array.isArray(event.data.files)) {
    urls = event.data.files.filter(f => typeof f === 'string').map(full).filter(url => media.has(url));
  } else return;
  // Limit background transfers while a newly installed app is already displaying its editor.
  let cursor = 0;
  async function warm() {
    while (cursor < urls.length) {
      const url = urls[cursor++];
      try { await loadMedia(url); } catch { /* The next standalone launch retries missing assets. */ }
    }
  }
  event.waitUntil(Promise.all([warm(), warm()]));
});
