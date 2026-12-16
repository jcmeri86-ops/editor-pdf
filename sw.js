// Editor de PDF: works offline and receives files shared from the phone
const V = 'pdfed-v2';
const FILES = ['./', 'index.html', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'icon-maskable.png', 'apple-touch-icon.png'];

self.addEventListener('install', e => {
  // cache: 'reload' so a new version never copies stale files from the browser's own cache
  e.waitUntil(caches.open(V).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(k => k !== V && k !== 'pdfed-share').map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (url.origin !== location.origin) return;
  // a PDF shared from another app ("Compartir" > "Editor PDF")
  if (e.request.method === 'POST' && url.pathname.endsWith('/share')) {
    e.respondWith((async () => {
      const fd = await e.request.formData(), c = await caches.open('pdfed-share');
      for (const k of await c.keys()) await c.delete(k);
      let i = 0;
      for (const f of fd.getAll('pdf')) {
        if (!(f instanceof File)) continue;
        await c.put('shared/' + (i++), new Response(f, { headers: { 'content-type': f.type || 'application/pdf', 'x-name': encodeURIComponent(f.name || 'documento.pdf') } }));
      }
      return Response.redirect(new URL('./?shared=1', self.registration.scope).href, 303);
    })());
    return;
  }
  if (e.request.method !== 'GET') return;
  // offline first; refresh the copy in the background (asking the server, not the browser cache)
  const nav = e.request.mode === 'navigate', key = nav ? 'index.html' : e.request;
  e.respondWith((async () => {
    const c = await caches.open(V), hit = await c.match(key, { ignoreSearch: true });
    const net = fetch(nav ? new Request(url.href.split('?')[0], { cache: 'no-cache' }) : new Request(e.request, { cache: 'no-cache' }))
      .then(r => { if (r.ok) c.put(key, r.clone()); return r; }).catch(() => null);
    if (hit) { e.waitUntil(net); return hit; }
    return (await net) || new Response('Sin conexión', { status: 503 });
  })());
});
