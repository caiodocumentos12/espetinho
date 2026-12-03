// Mestre Licenças: deixa instalar no celular e no computador. Sempre busca a versão nova na internet.
const CACHE = "mestre-licencas-1";
self.addEventListener("install", e => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener("fetch", e => {
  const r = e.request; if (r.method !== "GET" || new URL(r.url).origin !== location.origin) return;
  e.respondWith(fetch(r).then(resp => { if (resp.ok) { const c = resp.clone(); caches.open(CACHE).then(x => x.put(r, c)) } return resp }).catch(() => caches.match(r)));
});
