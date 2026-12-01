const CACHE = "notas-v1"
const ARQUIVOS = ["./", "./index.html", "./notas.js"]

self.addEventListener("install", (e) => {
    e.waitUntil(caches.open(CACHE).then(c => c.addAll(ARQUIVOS)).then(() => self.skipWaiting()))
})

self.addEventListener("activate", (e) => {
    e.waitUntil(
        caches.keys()
            .then(chaves => Promise.all(chaves.filter(k => k !== CACHE).map(k => caches.delete(k))))
            .then(() => self.clients.claim())
    )
})

self.addEventListener("fetch", (e) => {
    const req = e.request
    if (req.method !== "GET") return
    if (new URL(req.url).origin !== self.location.origin) return // Supabase, mapas e CDN passam direto

    e.respondWith(
        fetch(req)
            .then(res => {
                if (res.ok && res.status === 200) {
                    const copia = res.clone()
                    caches.open(CACHE).then(c => c.put(req, copia))
                }
                return res
            })
            .catch(() => caches.match(req).then(r => r || caches.match("./index.html")))
    )
})