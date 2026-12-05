<<<<<<< HEAD
const CACHE = "notas-v16"
=======
const CACHE = "notas-v15"
>>>>>>> 2e6e241c9db37b766d93fbf941b6d17a22af61cc

self.addEventListener("install", () => {
    self.skipWaiting()
})

self.addEventListener("activate", (e) => {
    e.waitUntil(
        caches.keys()
            .then(chaves => Promise.all(chaves.filter(k => k !== CACHE).map(k => caches.delete(k))))
            .then(() => self.clients.claim())
    )
})

// Sempre tenta a rede primeiro (assim as atualizações chegam na hora).
// Se estiver sem internet, usa a última cópia guardada.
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
            .catch(() => caches.match(req).then(r => r || caches.match("./")))
    )
})