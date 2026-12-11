// 문명대전 PWA(12-10) — 홈 화면에 깔고 인터넷 없이도 하기. 꼼지락 sw.js 와 같은 방식.
// 앱 뼈대(html · js · manifest)는 늘 새 판을 먼저 찾고(네트워크 우선 → 안 되면 저장본), 그림은 저장본 우선.
// 깔리면 그림 목록(files.txt, Actions 가 만듦)을 뒤에서 모두 받아 둠 — 아직 안 본 유닛 그림도 인터넷 없이 나오게.
// VER 는 저장 방식이 바뀔 때만 올림(올리면 받아 둔 그림이 전부 지워짐).
const VER = 'civwar-v3';
const CORE = ['./', 'index.html', 'manifest.webmanifest', 'data.js', 'sim.js', 'ui.js', 'art/icon-192.png'];
const FRESH = /\.(html|js|webmanifest|txt)$|\/$/;

self.addEventListener('install', e => { e.waitUntil(caches.open(VER).then(c => c.addAll(CORE)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VER).map(k => caches.delete(k)))).then(() => self.clients.claim()).then(prefetch));
});
async function prefetch() { // 이미 받아 둔 건 건너뜀 · 하나가 실패해도 나머지는 계속
  try {
    const list = (await (await fetch('files.txt', { cache: 'no-cache' })).text()).split('\n').filter(Boolean), c = await caches.open(VER);
    for (const f of list) { const u = new URL(f, self.registration.scope).href; if (!(await c.match(u))) await c.add(u).catch(() => {}); }
  } catch (e) {}
}
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url); if (url.origin !== location.origin) return;
  const key = url.origin + url.pathname;
  const save = res => { if (res && res.ok) { const c = res.clone(); caches.open(VER).then(ca => ca.put(key, c)); } return res; };
  const net = () => fetch(key, FRESH.test(url.pathname) ? { cache: 'no-cache' } : undefined).then(save); // 깃허브 페이지의 10분 붙잡기를 피해 뼈대는 늘 물어봄
  e.respondWith(FRESH.test(url.pathname) ? net().catch(() => caches.match(key)) : caches.match(key).then(hit => hit || net()));
});
