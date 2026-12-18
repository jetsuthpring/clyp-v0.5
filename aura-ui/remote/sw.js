// Clyp phone app: service worker (remote.js serves it at /sw.js, on the phone address only).
// 1. The app shell (the app's own scripts, styles, fonts and icons) is kept on the phone, so the app opens fast on slow
//    mobile data: served from the phone at once, refreshed from the Mac in the background for next time.
// 2. When the Mac can't be reached (asleep, offline, Clyp closed: Cloudflare answers 502/530, or the network fails),
//    opening the app shows "Your Mac is offline" instead of a Cloudflare error page.
// NEVER kept: videos, pictures of videos, uploads, finished files, any API call, and the app page itself (it needs the
// phone's sign-in each time). Those always come from the Mac.
"use strict";
const SHELL = "clyp-shell-v2", OFF = "clyp-offline-v2", PAGE = "/remote/offline.html";
self.addEventListener("install", e => { e.waitUntil(caches.open(OFF).then(c => c.add(new Request(PAGE, { cache: "reload" }))).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== SHELL && x !== OFF).map(x => caches.delete(x)))).then(() => self.clients.claim())); });
const down = r => r.status === 502 || r.status === 503 || r.status === 504 || (r.status >= 520 && r.status <= 530);
const offline = () => caches.match(PAGE).then(c => c || new Response("Your Mac is offline. Open Clyp on your Mac to keep editing.", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } }));
// the shell: this origin's .js / .css / fonts / the app's icons. Not under /api, /rv, /media, /remote/files, /remote/up, /aurai/, /styles/.
const NEVER = /^\/(api|rv|media|remote\/(files|up|ping|install|logout)|aurai\/|styles\/|demos\/|kf\/|lib\/)/;
const isShell = u => u.origin === self.location.origin && !NEVER.test(u.pathname) && u.pathname !== "/sw.js"
  && (/\.(js|css|woff2?|ttf)$/.test(u.pathname) || /^\/remote\/icons\//.test(u.pathname) || u.pathname === "/aurai-icon.svg");
self.addEventListener("fetch", e => {
  const r = e.request, u = new URL(r.url);
  if (r.mode === "navigate") {
    e.respondWith(fetch(r).then(x => down(x) ? offline() : x).catch(offline));
    return;
  }
  if (r.method !== "GET" || !isShell(u)) return;          // everything else goes straight to the Mac, untouched
  e.respondWith(caches.open(SHELL).then(c => c.match(r).then(hit => {
    const net = fetch(r).then(x => { if (x.ok && x.type === "basic") c.put(r, x.clone()); return x; });
    if (hit) { e.waitUntil(net.catch(() => {})); return hit; }
    return net;
  })));
});
