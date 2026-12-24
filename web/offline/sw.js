/* Makes the site work offline. The build (plugin.ts) fills in the three lists of files.
   A new version is downloaded in the background and takes over once every tab of the old one is
   closed, so a game is never interrupted. */

/** The pages: kept from the first visit on. */
const PAGES = self.__PAGES__;
/** The two solver networks and their CPU runtime: large, so kept when used or when the app is installed. */
const SOLVER = self.__SOLVER__;
/** Kept only when used: the runtime for a GPU. Offline, the solver falls back to the CPU. */
const GPU = self.__GPU__;

// Other sites on the same host share the storage, so the name says whose it is.
const CACHE = `neuraldoku ${self.registration.scope}`;

const absolute = (path) => new URL(path, self.registration.scope).href;
const LARGE = new Set([...SOLVER, ...GPU].map(absolute));
/** The files of this version. */
const CURRENT = new Set([...PAGES, ...SOLVER, ...GPU].map(absolute));

self.addEventListener('install', (event) => {
  // "reload" skips the browser's own cache, which may still hold an old page.
  const requests = PAGES.map((path) => new Request(absolute(path), { cache: 'reload' }));
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(requests)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(removeOldFiles());
});

self.addEventListener('message', (event) => {
  if (event.data === 'keep-solver') event.waitUntil(keepSolver());
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = request.url.split(/[?#]/)[0];
  if (request.mode === 'navigate' && url === absolute('index.html')) {
    event.respondWith(answer(absolute('./'), request));
  } else if (url.startsWith(self.registration.scope)) {
    // Not only the files of this version: a newer one that waits for its turn has already put its
    // start page here, so a reload shows that one, and it asks for its own files.
    event.respondWith(answer(url, request));
  }
});

async function answer(url, request) {
  const cache = await caches.open(CACHE);
  const kept = await cache.match(url);
  if (kept) return kept;
  const response = await fetch(request);
  // A full disk must not stop the solver: it then runs without being kept.
  if (response.ok && LARGE.has(url)) cache.put(url, response.clone()).catch(() => {});
  return response;
}

async function removeOldFiles() {
  const cache = await caches.open(CACHE);
  const old = (await cache.keys()).filter(({ url }) => !CURRENT.has(url));
  await Promise.all(old.map((request) => cache.delete(request)));
}

async function keepSolver() {
  const cache = await caches.open(CACHE);
  for (const url of SOLVER.map(absolute)) {
    if (!(await cache.match(url))) await cache.add(url);
  }
}
