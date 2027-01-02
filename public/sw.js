// Opens the app without connection. Data (/api) is never cached: it always comes from the server.
const CACHE = 'habitos-v1';
const SHELL = '/index.html';

/** Saves the page with the files it uses, and drops those of older versions. */
async function saveShell(response) {
    const cache = await caches.open(CACHE);
    const html = await response.clone().text();
    const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map(m => m[1]);
    for (const url of assets) if (!(await cache.match(url, { ignoreVary: true }))) await cache.add(url);
    await cache.put(SHELL, response);
    for (const req of await cache.keys()) {
        const { pathname } = new URL(req.url);
        if (pathname.startsWith('/assets/') && !assets.includes(pathname)) await cache.delete(req);
    }
}

self.addEventListener('install', event => {
    self.skipWaiting();
    event.waitUntil(fetch('/', { cache: 'no-cache' }).then(res => {
        if (!res.ok) throw new Error('shell ' + res.status);
        return saveShell(res);
    }));
});

self.addEventListener('activate', event => {
    event.waitUntil((async () => {
        for (const key of await caches.keys()) if (key.startsWith('habitos-') && key !== CACHE) await caches.delete(key);
        await self.clients.claim();
    })());
});

self.addEventListener('fetch', event => {
    const { request } = event;
    const url = new URL(request.url);
    if (request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;

    if (request.mode === 'navigate') {
        // Network first, so a new deploy shows up on the next open
        event.respondWith((async () => {
            try {
                const res = await fetch(request);
                if (res.ok && res.headers.get('content-type')?.includes('text/html')) {
                    event.waitUntil(saveShell(res.clone()).catch(() => undefined));
                }
                return res;
            } catch {
                return (await caches.match(SHELL, { ignoreVary: true })) ?? Response.error();
            }
        })());
    } else if (url.pathname.startsWith('/assets/')) {
        // File names change with their content: the cached copy is always right
        event.respondWith(caches.match(request, { ignoreVary: true }).then(hit => hit ?? fetch(request)));
    }
});
