const CORE = "ht-core-affac3f60201", BIG = "ht-big", LIST = ["./","style.css","vendor/three.min.js","vendor/OrbitControls.js","vendor/RoomEnvironment.js","body-mech.js","body-physics.js","body-skin.js","body-tips.js","body-cc.js","body-gym.js","body3d.js","viz.js","data-core.js","data-body.js","data-deep.js","app.js","pages.js","data-fit.js","data-food.js","fit-core.js","data-moves.js","data-pain.js","pages-fit.js","search.js","manifest.webmanifest","icon-180.png","icon-192.png","icon-512.png"], HASH = {"body-anatomy.js":"341ca60f4d2f","body-anatomy-vn.js":"2d891e92cf2f","body-anatomy-f.js":"c91afe2ce1dd","body-anatomy-f-vn.js":"b55093f2d956","body-anatomy-m2.js":"4e918147116d","body-anatomy-m2-vn.js":"b38419d18a5c"};
self.addEventListener("install", e => e.waitUntil(caches.open(CORE).then(c => c.addAll(LIST.map(u => new Request(u, { cache: "reload" })))).then(() => self.skipWaiting())));
self.addEventListener("activate", e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith("ht-core-") && k !== CORE) await caches.delete(k);
  const c = await caches.open(BIG), keep = Object.entries(HASH).map(([f, h]) => new URL(f + "?v=" + h, registration.scope).href);
  for (const r of await c.keys()) if (!keep.includes(r.url)) await c.delete(r);
  await self.clients.claim();
})()));
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url), base = new URL(registration.scope); if (e.request.method !== "GET" || u.origin !== base.origin || !u.pathname.startsWith(base.pathname)) return;
  const f = u.pathname.slice(base.pathname.length);
  if (HASH[f]) { e.respondWith((async () => { const c = await caches.open(BIG), key = new URL(f + "?v=" + HASH[f], base).href, hit = await c.match(key); if (hit) return hit; const r = await fetch(new Request(new URL(f, base).href, { cache: "no-cache" })); if (r.ok) e.waitUntil(c.put(key, r.clone()).catch(() => {})); return r; })()); return; }
  e.respondWith((async () => { const c = await caches.open(CORE), hit = await c.match(e.request.mode === "navigate" ? "./" : e.request, { ignoreSearch: true }); return hit || fetch(e.request); })());
});
