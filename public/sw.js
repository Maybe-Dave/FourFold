// FourFold service worker.
// 1. Keeps one plain page, /offline, so a list can be opened without internet.
//    That page holds no names. The names and ticks are in the browser's own
//    database, which sign out clears.
// 2. Shows a notification when a push arrives, and opens its page on click.

const OFFLINE_CACHE = "fourfold-offline";
// The app's own files, kept so a second visit does not fetch them again.
// Each file name holds a fingerprint, so a saved file is never the wrong one.
const FILE_CACHE = "fourfold-files";
// Enough for a few versions of the app; the oldest go first.
const FILE_LIMIT = 150;
const OFFLINE_PAGE = "/offline";
const LOGO = "/foursquare-logo.png";
const LIST_PAGE = /^\/attendance\/lists\/([0-9a-f-]{36})$/i;
// A very weak signal can hang for minutes. Lists open from the phone instead.
const LIST_TIMEOUT_MS = 8000;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

function filesIn(text, base) {
  const found = text.match(/\/_next\/static\/[^"'\\\s)<>]+/g) || [];
  return found.map((path) => new URL(path.replace(/&amp;/g, "&"), base).href);
}

// Saves the offline page with every file it uses. The page itself is stored
// last, so a half-finished download is never used.
async function prepareOffline() {
  const cache = await caches.open(OFFLINE_CACHE);
  const page = await fetch(OFFLINE_PAGE, { cache: "no-cache" });
  if (!page.ok || page.redirected) throw new Error("No offline page");
  const files = new Set(filesIn(await page.clone().text(), self.location.origin));
  files.add(new URL(LOGO, self.location.origin).href);

  for (const file of files) {
    let saved = await cache.match(file);
    if (!saved) {
      const response = await fetch(file);
      if (!response.ok) throw new Error("An offline file is missing");
      await cache.put(file, response.clone());
      saved = response;
    }
    if (new URL(file).pathname.endsWith(".css")) {
      const css = await saved.clone().text();
      for (const match of css.matchAll(/url\(["']?([^"')]+\.woff2[^"')]*)["']?\)/g)) {
        files.add(new URL(match[1], file).href);
      }
    }
  }
  await cache.put(OFFLINE_PAGE, page);

  for (const request of await cache.keys()) {
    const url = new URL(request.url);
    if (url.pathname !== OFFLINE_PAGE && !files.has(request.url)) {
      await cache.delete(request);
    }
  }
}

self.addEventListener("message", (event) => {
  if (event.data !== "prepare-offline") return;
  event.waitUntil(
    prepareOffline().then(
      () => event.ports[0]?.postMessage(true),
      () => event.ports[0]?.postMessage(false)
    )
  );
});

async function openPage(request) {
  const list = LIST_PAGE.exec(new URL(request.url).pathname);
  const offlinePage = await caches.match(OFFLINE_PAGE);
  if (!offlinePage) return fetch(request);

  const online = fetch(request);
  try {
    if (!list) return await online;
    return await Promise.race([
      online,
      new Promise((_, reject) => setTimeout(reject, LIST_TIMEOUT_MS)),
    ]);
  } catch {
    if (new URL(request.url).pathname === OFFLINE_PAGE) return offlinePage;
    return Response.redirect(
      list ? `${OFFLINE_PAGE}?list=${list[1]}` : OFFLINE_PAGE
    );
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  if (request.mode === "navigate") {
    event.respondWith(openPage(request));
    return;
  }
  const { origin, pathname } = new URL(request.url);
  if (origin !== self.location.origin) return;
  if (pathname === LOGO || pathname.startsWith("/_next/static/")) {
    event.respondWith(openFile(request));
  }
});

// One of the app's own files. A saved copy is used at once; anything new is
// saved as it arrives, so the next visit does not go to the network for it.
async function openFile(request) {
  const saved = await caches.match(request.url);
  if (saved) return saved;

  const response = await fetch(request);
  if (response.ok && response.status === 200) {
    const cache = await caches.open(FILE_CACHE);
    await cache.put(request.url, response.clone());
    const keys = await cache.keys();
    for (const old of keys.slice(0, Math.max(0, keys.length - FILE_LIMIT))) {
      await cache.delete(old);
    }
  }
  return response;
}

self.addEventListener("push", (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = { title: "FourFold", body: event.data ? event.data.text() : "" };
  }

  const title = payload.title || "FourFold";
  const options = {
    body: payload.body || "",
    data: { link: payload.link || "/notifications" },
    icon: "/icon.png",
    badge: "/icon.png",
    // Ask the platform to play its notification sound where it can.
    silent: false,
    vibrate: [100, 50, 100],
    tag: payload.tag || undefined,
    renotify: Boolean(payload.tag),
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const link = (event.notification.data && event.notification.data.link) || "/notifications";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ("focus" in client) {
          client.navigate(link);
          return client.focus();
        }
      }
      if (self.clients.openWindow) return self.clients.openWindow(link);
      return undefined;
    })
  );
});
