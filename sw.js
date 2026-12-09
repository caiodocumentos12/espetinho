// Mestre Espetinho: guarda o aplicativo no celular para abrir mesmo sem internet.
// Os pedidos e vendas ficam no Firebase (que tem o próprio cache no aparelho).
const CACHE = "mestre-espetinho-2.8b";
const ARQUIVOS = ["./", "./index.html", "./estilo.css", "./app.js", "./banco.js", "./config.js", "./pix.js", "./manifest.webmanifest", "./icone-192.png", "./icone-512.png"];
self.addEventListener("install", e => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => c.addAll(ARQUIVOS)).catch(() => { })); });
self.addEventListener("activate", e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener("fetch", e => {
  const r = e.request;
  if (r.method !== "GET") return;
  const url = new URL(r.url);
  const proprio = url.origin === location.origin;
  const firebaseApp = url.hostname === "www.gstatic.com" && url.pathname.startsWith("/firebasejs/");
  if (!proprio && !firebaseApp) return; // conversas com o banco de dados passam direto
  // tenta a internet primeiro (para pegar a versão nova); sem internet, usa a cópia guardada
  e.respondWith(fetch(r).then(resp => {
    if (resp.ok) { const copia = resp.clone(); caches.open(CACHE).then(c => c.put(r, copia)); }
    return resp;
  }).catch(() => caches.match(r, { ignoreSearch: true }).then(m => m || (r.mode === "navigate" ? caches.match("./index.html") : Response.error()))));
});
