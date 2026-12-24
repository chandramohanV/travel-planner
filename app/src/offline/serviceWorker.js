// Keeps the built app on the device so it opens without a connection, and shows reminders. The API is
// never cached.
// The build puts SHELL_VERSION and SHELL_FILES above this file.
const CACHE = `shell-${SHELL_VERSION}`;
const PAGE = '/';
/** Holds only the time of the last reminder shown; never an answer of the API. */
const REMINDERS = 'reminders';
const LAST_SHOWN = '/last-reminder';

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
      .then((names) =>
        Promise.all(
          names
            .filter((name) => name.startsWith('shell-') && name !== CACHE)
            .map((name) => caches.delete(name)),
        ),
      )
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

async function dueReminders() {
  const cache = await caches.open(REMINDERS);
  const since = await (await cache.match(LAST_SHOWN))?.text();
  const query = since ? `?since=${encodeURIComponent(since)}` : '';
  const response = await fetch(`/api/reminders/due${query}`, {
    credentials: 'same-origin',
    cache: 'no-store',
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) return [];
  const { reminders } = await response.json();
  const [newest] = reminders;
  if (newest) await cache.put(LAST_SHOWN, new Response(newest.claimedAt));
  return reminders;
}

function show({ tripId, tripName, stopId, stopName, instructionId, text, detail }) {
  const url = `/trips/${tripId}/stops/${stopId}/instructions/${instructionId}`;
  const body = [`${stopName}, ${tripName}`, detail].filter(Boolean).join('\n');
  return self.registration.showNotification(text, {
    body,
    tag: instructionId,
    icon: '/icons/icon-192.png',
    data: { url },
  });
}

// A push carries nothing and must always end in a notification, or the browser stops delivering them.
async function showReminders() {
  const reminders = await dueReminders().catch(() => []);
  if (reminders.length > 0) return Promise.all(reminders.map(show));
  return self.registration.showNotification('Travel planner', {
    body: 'Open the app to see your reminder.',
    tag: 'reminder',
    icon: '/icons/icon-192.png',
    data: { url: PAGE },
  });
}

self.addEventListener('push', (event) => event.waitUntil(showReminders()));

// A new window, so that an open one keeps what is being typed in it.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(self.clients.openWindow(event.notification.data.url));
});
