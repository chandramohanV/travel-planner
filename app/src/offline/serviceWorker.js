// Keeps the built app on the device so it opens without a connection. The API is never cached.
// The build puts SHELL_VERSION and SHELL_FILES above this file.
const CACHE = `shell-${SHELL_VERSION}`;
const PAGE = '/';

/** A file missing from the server is answered with the page itself, which must not be kept as that file. */
async function download(cache, url) {
  const response = await fetch(url, { cache: 'reload' });
  const isPage = response.headers.get('Content-Type')?.startsWith('text/html');
  if (!response.ok || (url !== PAGE && isPage)) throw new Error(`Could not keep ${url}`);
  await cache.put(url, response);
}

// All files or none: a half-kept version never replaces a whole one.
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => Promise.all(SHELL_FILES.map((url) => download(cache, url)))),
  );
});

// A new version waits until the app is closed, so an open screen keeps its files and its typed text.
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.filter((name) => name !== CACHE).map((name) => caches.delete(name))))
      .then(() => self.clients.claim()),
  );
});

async function fromShell(request, url) {
  const cache = await caches.open(CACHE);
  return (await cache.match(url, { ignoreVary: true })) ?? fetch(request);
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const { origin, pathname } = new URL(request.url);
  if (request.method !== 'GET' || origin !== self.location.origin) return;
  if (pathname === '/api' || pathname.startsWith('/api/')) return;
  event.respondWith(fromShell(request, request.mode === 'navigate' ? PAGE : pathname));
});
