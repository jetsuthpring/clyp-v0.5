// Clyp phone remote (2026-11-13). the owner: "they install into their Mac and connect with their phone and run remote or edit
// through phone while the PC does the work."
//
// How it fits together
//   phone ──https──▶ Cloudflare ──(outbound tunnel, opened by cloudflared on the Mac)──▶ 127.0.0.1:REMOTE_PORT (this file)
//   The phone remote has its own listener (default 4194). cloudflared points at it, never at :4192, so nothing that comes
//   through the tunnel can reach the Mac page's own port, and EVERY request here needs a paired phone's token
//   (an HttpOnly cookie). The Mac page on :4192 and the Studio server on :4191 are unchanged. the owner's server never carries video.
//
// Pairing: the Mac page (#/phone) asks for a one-time code (10 minutes, single use, 256 bits) and shows it as a QR code
// of https://<tunnel>/pair#<code>. The code is in the # part, so it never reaches a server log. The phone posts it once
// and gets a long-lived device token (only its sha256 is kept, in aura-ui/.data/remote.json), tied to the Clyp account
// this Mac is signed in with (~/.clyp/config.json). Sign in with another account and the old phones stop working.
// The Mac lists paired phones and can remove any of them; removal takes effect on the next request.
//
// What a paired phone may NOT do (Mac-only or reads paths on the Mac): add videos by file path, search the disk, open
// Finder or the Mac's file pickers, change folders in Settings, sort footage folders, install template updates, change
// brand kits or the team. Writes must come from the phone page itself (Origin = this tunnel), as on the Mac page.
//
// Also here: chunked uploads (Cloudflare caps one request at 100 MB, phone clips are bigger, mobile data drops),
// small 480p copies of big preview videos for the phone, the finished files list for download / share, and
// `caffeinate -i` while the remote is on or a job is running.
"use strict";
const http = require("http"), fs = require("fs"), path = require("path"), os = require("os"), crypto = require("crypto");
const { spawn, execFile } = require("child_process");
const qr = require("./qr.js");

const PAIR_TTL = 10 * 60e3, COOKIE = "__Host-clyp_phone", YEAR = 365 * 24 * 3600, INSTALL_TTL = 24 * 3600e3;
const CHUNK = 8 << 20;                                   // 8 MB per upload request: small enough to retry on a bad connection
const SMALL_MIN = 12 << 20;                              // previews bigger than this get a 480p copy for the phone
const sha = s => crypto.createHash("sha256").update(String(s)).digest("hex");
const readJ = (f, d) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return d; } };
const isFile = f => { try { return fs.statSync(f).isFile(); } catch { return false; } };
const json = (res, st, b, extra) => { res.writeHead(st, { "Content-Type": "application/json", "Cache-Control": "no-store", ...(extra || {}) }); res.end(JSON.stringify(b)); };
function body(req, max = 1e5) {
  return new Promise((ok, no) => { let s = ""; req.on("data", d => { s += d; if (s.length > max) { no(new Error("too big")); req.destroy(); } }); req.on("end", () => ok(s)); req.on("error", no); });
}
async function bodyObj(req) { try { const o = JSON.parse((await body(req)) || "{}"); return o && typeof o === "object" ? o : {}; } catch { return {}; } }

module.exports = function makeRemote({ ROOT, STUDIO, UP, PORT, handle, sendFile, exportsDest }) {
  const DATA = path.join(ROOT, ".data"), STORE = path.join(DATA, "remote.json");
  const UPDIR = path.join(DATA, "remote-up"), SMALL = path.join(DATA, "remote-small");
  const RPORT = +process.env.REMOTE_PORT || 4194;
  const CFG = process.env.CLYP_CONFIG || path.join(os.homedir(), ".clyp", "config.json");
  const PAGES = path.join(ROOT, "remote"), PIDF = path.join(DATA, "remote-tunnel.pid");
  // a cloudflared left over from a front end that was killed hard: stop it before starting ours
  try { const pid = +fs.readFileSync(PIDF, "utf8"); if (pid > 1) { const c = require("child_process").execFileSync("ps", ["-p", String(pid), "-o", "comm="], { encoding: "utf8" }); if (/cloudflared/.test(c)) process.kill(pid); } } catch {}

  // ---------- store: {on, devices: [{id, name, hash, account, created, lastSeen, ua}]}
  let S = readJ(STORE, {}); if (!Array.isArray(S.devices)) S.devices = []; S.on = !!S.on;
  const save = () => { fs.mkdirSync(DATA, { recursive: true }); const t = STORE + ".tmp"; fs.writeFileSync(t, JSON.stringify(S, null, 1), { mode: 0o600 }); fs.renameSync(t, STORE); };

  // the Clyp account this Mac is signed in with (the locked MCP's token). Only a fingerprint of it is ever kept here.
  let acc = null, accAt = 0;
  function account() {
    if (acc && Date.now() - accAt < 10e3) return acc;
    const c = readJ(CFG, {}); accAt = Date.now();
    acc = typeof c.token === "string" && c.token ? { key: sha("clyp-account:" + c.token).slice(0, 20), signedIn: true, remote: c.remote && typeof c.remote === "object" ? c.remote : null }
      : { key: "this-mac", signedIn: false, remote: null };
    return acc;
  }

  // ---------- pairing codes (memory only) and devices
  const codes = new Map(); let badPairs = [];
  function newCode() {
    for (const [k, v] of codes) if (v.exp < Date.now()) codes.delete(k);
    const code = crypto.randomBytes(32).toString("base64url"); codes.set(code, { exp: Date.now() + PAIR_TTL }); return code;
  }
  // over the tunnel (https): __Host-clyp_phone, Secure. On this Mac's own http://localhost test address only: clyp_phone_test
  // (Safari won't keep a Secure cookie on plain http). The tunnel's Host is never localhost, so a test cookie can't work there.
  const isTest = req => /^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(String(req.headers.host || ""));
  const cookieName = req => isTest(req) ? "clyp_phone_test" : COOKIE;
  const setCookie = (req, tok, age) => `${cookieName(req)}=${tok}; Path=/; Max-Age=${age}; HttpOnly; SameSite=Lax` + (isTest(req) ? "" : "; Secure");
  const cookieOf = req => { const m = new RegExp("(?:^|;\\s*)" + cookieName(req).replace(/[.$-]/g, "\\$&") + "=([A-Za-z0-9_-]{20,100})").exec(req.headers.cookie || ""); return m ? m[1] : null; };
  function deviceOf(req) {
    const tok = cookieOf(req); if (!tok) return null;
    const h = Buffer.from(sha(tok)), key = account().key;
    const same = x => typeof x === "string" && x.length === h.length && crypto.timingSafeEqual(Buffer.from(x), h);
    for (const d of S.devices) if (d.account === key && (same(d.hash) || (Array.isArray(d.hashes) && d.hashes.some(same)))) return d;
    return null;
  }
  const phoneName = ua => /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? ((/;\s*([^;)]+?)\s+Build\//.exec(ua) || [])[1] || "Android phone") : "Phone";

  // ---------- the tunnel (cloudflared). Named tunnel when the owner's server gave this account one (config.remote = {host,
  // tunnelToken}); otherwise a free quick tunnel (a new random trycloudflare.com address each start, for testing).
  const T = { proc: null, state: "off", url: null, err: null, since: 0, tries: 0, timer: null, log: [] };
  function cloudflared() {
    const c = [process.env.CLYP_CLOUDFLARED, path.join(os.homedir(), ".clyp", "bin", "cloudflared"), path.join(ROOT, "..", "bin", "cloudflared"),
      "/opt/homebrew/bin/cloudflared", "/usr/local/bin/cloudflared", ...String(process.env.PATH || "").split(":").map(d => path.join(d, "cloudflared"))];
    return c.find(f => f && isFile(f)) || null;
  }
  function startTunnel() {
    clearTimeout(T.timer); if (T.proc || !S.on) return;
    const bin = cloudflared(); if (!bin) { T.state = "missing"; T.err = "cloudflared isn't installed"; return; }
    const a = account();
    if (!(a.remote && a.remote.tunnelToken) && !prov.r && a.signedIn && Date.now() - prov.at > 10 * 60e3) {   // ask the owner's server once per 10 minutes at most
      prov.at = Date.now(); T.state = "starting";
      return provision().then(r => { prov.r = r; if (S.on && !T.proc) startTunnel(); });
    }
    const r = a.remote && a.remote.tunnelToken ? a.remote : prov.r, named = !!(r && r.host && r.tunnelToken);
    const args = named ? ["tunnel", "--no-autoupdate", "run"] : ["tunnel", "--no-autoupdate", "--url", `http://127.0.0.1:${RPORT}`];
    const env = { ...process.env }; if (named) env.TUNNEL_TOKEN = r.tunnelToken;        // in the environment, never on the command line
    T.state = "starting"; T.err = null; T.url = named ? "https://" + String(r.host).replace(/^https?:\/\//, "").replace(/\/.*$/, "") : null; T.named = named;
    let p; try { p = spawn(bin, args, { env, stdio: ["ignore", "pipe", "pipe"] }); } catch (e) { T.state = "error"; T.err = e.message; return retry(); }
    T.proc = p; try { fs.writeFileSync(PIDF, String(p.pid)); } catch {}
    const line = s => {
      for (const l of String(s).split("\n")) {
        if (!l.trim()) continue; T.log.push(l.slice(0, 300)); if (T.log.length > 40) T.log.shift();
        const u = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/.exec(l); if (u && !named) T.url = u[0];
        if (/Registered tunnel connection/i.test(l)) { if (T.state !== "up") console.log(`[remote] tunnel up: ${T.url}`); T.state = "up"; T.since = Date.now(); T.tries = 0; }
        else if (/(Unregistered tunnel connection|Connection terminated|failed to (serve|connect)|Retrying connection)/i.test(l) && T.state === "up") T.state = "reconnecting";
      }
    };
    p.stdout.on("data", line); p.stderr.on("data", line);
    p.on("error", e => { T.err = e.message; });
    p.on("exit", code => { T.proc = null; if (!S.on) { T.state = "off"; T.url = null; return; } T.state = "reconnecting"; T.err = `cloudflared stopped (${code})`; retry(); });
  }
  // the owner's server (the locked MCP): one named tunnel per account at acc-xxxx.<domain>, so the phone's app address never changes.
  // 503 = not set up on the server yet: use a quick tunnel. Only the account token goes there; no video ever does.
  const prov = { r: null, at: 0, note: null };
  const serverOf = c => String(process.env.CLYP_SERVER || c.server || "https://mcp.clyp.app").replace(/\/$/, "");
  async function provision() {
    const c = readJ(CFG, {}); if (!c.token) return null;
    try {
      const r = await fetch(serverOf(c) + "/api/remote/tunnel", { method: "POST", headers: { Authorization: "Bearer " + c.token, "Content-Type": "application/json" }, body: "{}", signal: AbortSignal.timeout(20e3) });
      prov.note = r.status;
      if (r.ok) { const j = await r.json(); if (j && typeof j.host === "string" && typeof j.tunnelToken === "string" && /^[a-z0-9.-]+$/i.test(j.host)) { console.log(`[remote] this account's address: https://${j.host}`); return { host: j.host, tunnelToken: j.tunnelToken }; } }
      else console.log(`[remote] no named tunnel from the Clyp server (${r.status}): using a quick tunnel`);
    } catch (e) { prov.note = e.message; console.log(`[remote] Clyp server not reachable (${e.message}): using a quick tunnel`); }
    return null;
  }
  // is the account active? GET /api/me every 10 minutes while the remote is on. A paused plan (active:false) or a token the
  // server doesn't know (401) closes the phone remote; the server being unreachable does not (the Mac keeps working offline).
  const PLAN = { active: true, at: 0, plan: null };
  async function checkPlan() {
    const c = readJ(CFG, {}); if (!c.token || !S.on) { PLAN.active = true; return; }
    try {
      const r = await fetch(serverOf(c) + "/api/me", { headers: { Authorization: "Bearer " + c.token }, signal: AbortSignal.timeout(15e3) });
      if (r.status === 200) { const j = await r.json(); PLAN.active = !(j && j.active === false); PLAN.plan = j && j.plan || null; }
      else if (r.status === 401) PLAN.active = false;
      PLAN.at = Date.now();
    } catch {}
  }
  function retry() { T.tries++; clearTimeout(T.timer); T.timer = setTimeout(startTunnel, Math.min(60e3, 2000 * 2 ** Math.min(5, T.tries))); }
  function stopTunnel() { clearTimeout(T.timer); if (T.proc) { try { T.proc.kill(); } catch {} } T.proc = null; T.state = "off"; T.url = null; }

  // ---------- keep the Mac awake while the remote is on or Claude is working on a video (caffeinate -i: no idle sleep;
  // closing a laptop's lid still sleeps it). -w ties it to this process, so it never outlives the front end.
  let caf = null, busyNow = false;
  function jobsRunning() {
    let ids = []; try { ids = fs.readdirSync(path.join(STUDIO, "projects")); } catch { return false; }
    const now = Date.now();
    for (const id of ids) {
      if (id.startsWith(".")) continue;
      const f = path.join(STUDIO, "projects", id, "state.json"); let st; try { st = fs.statSync(f); } catch { continue; }
      if (now - st.mtimeMs > 3 * 3600e3) continue;                         // an edit untouched for 3 hours isn't running
      const s = readJ(f, {}); if (Object.values(s.stages || {}).includes("working")) return true;
    }
    return false;
  }
  function awake() {
    busyNow = jobsRunning(); const want = S.on || busyNow;
    if (want && !caf) { try { caf = spawn("caffeinate", ["-i", "-w", String(process.pid)], { stdio: "ignore" }); caf.on("exit", () => { caf = null; }); caf.on("error", () => { caf = null; }); } catch { caf = null; } }
    else if (!want && caf) { try { caf.kill(); } catch {} caf = null; }
  }

  // ---------- status for the Mac page
  function status() {
    const a = account();
    return { on: S.on, tunnel: T.state, url: T.url, named: !!T.named, error: T.err, awake: !!caf, busy: busyNow, signedIn: a.signedIn, planActive: PLAN.active,
      cloudflared: !!cloudflared(), port: RPORT,
      devices: S.devices.filter(d => d.account === a.key).map(d => ({ id: d.id, name: d.name, created: d.created, lastSeen: d.lastSeen })),
      otherAccount: S.devices.filter(d => d.account !== a.key).length };
  }

  // /aurai/remote/* on the Mac page (:4192) only; writes from that page only
  function localRoute(req, res, p, isOwnPage) {
    if (!p.startsWith("/aurai/remote/")) return false;
    if (req.method === "GET" && p === "/aurai/remote/status") { json(res, 200, status()); return true; }
    const o = req.headers.origin || req.headers.referer;
    if (req.method !== "POST" || !o || !isOwnPage(o)) { json(res, 403, { error: "Only the Clyp page on this Mac can do that." }); return true; }
    bodyObj(req).then(b => {
      if (p === "/aurai/remote/on") {
        S.on = !!b.on; save(); if (S.on) { T.tries = 0; startTunnel(); checkPlan(); } else stopTunnel(); awake();
        return json(res, 200, status());
      }
      if (p === "/aurai/remote/pair") {
        // b.local: a link for a browser on this Mac (testing the phone view without a tunnel)
        if (!b.local && !S.on) return json(res, 409, { error: "Turn the phone remote on first." });
        if (!b.local && (!T.url || T.state !== "up")) return json(res, 409, { error: "Still connecting. Try again in a few seconds." });
        const code = newCode(), link = `${b.local ? "http://localhost:" + RPORT : T.url}/pair#${code}`;
        return json(res, 200, { link, svg: qr.svg(link, { px: 5 }), expires: Date.now() + PAIR_TTL });
      }
      if (p === "/aurai/remote/revoke") {
        const n = S.devices.length; S.devices = S.devices.filter(d => d.id !== b.id); if (S.devices.length === n) return json(res, 404, { error: "That phone isn't paired." });
        save(); console.log(`[remote] phone removed: ${b.id}`); return json(res, 200, status());
      }
      if (p === "/aurai/remote/rename") {
        const d = S.devices.find(x => x.id === b.id), name = String(b.name || "").replace(/\s+/g, " ").trim().slice(0, 40);
        if (!d || !name) return json(res, 400, { error: "no" }); d.name = name; save(); return json(res, 200, status());
      }
      json(res, 404, { error: "no" });
    }, e => json(res, 400, { error: e.message }));
    return true;
  }

  // ---------- requests from the phone
  const HTML = /text\/html/;
  function page(res, name, st = 200) {
    const f = path.join(PAGES, name);
    res.writeHead(st, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Frame-Options": "DENY", "Referrer-Policy": "no-referrer" });
    // the Myanmar lines for these pages (they load nothing else from the Mac): i18n/zz-remote.json, gated with the /burmese skill
    res.end(fs.readFileSync(f, "utf8").replace("<head>", `<head>\n<script>window.CLYP_MY = ${JSON.stringify(readJ(path.join(ROOT, "i18n", "zz-remote.json"), {})).replace(/</g, "\\u003c")};</script>`));
  }
  // same origin = the address the phone used (the tunnel). Over https only, except on this Mac for testing.
  const LOCAL = /^(localhost|127\.0\.0\.1)(:\d+)?$/i;
  function ownOrigin(o, req) {
    try { const u = new URL(o), host = String(req.headers.host || "");
      return u.host === host && (u.protocol === "https:" || (u.protocol === "http:" && LOCAL.test(host))); } catch { return false; }
  }
  // Mac-only, or reads paths on the Mac (see the top of this file)
  function denied(req, p) {
    const M = req.method, w = M !== "GET" && M !== "HEAD";
    if (/^\/api\/(locate|choose|reveal|music\/folder)$/.test(p)) return true;
    if (p === "/api/projects" && M === "POST") return true;               // by file path: the phone uploads instead
    if (p.startsWith("/aurai/sort") || p.startsWith("/aurai/exports/open") || p.startsWith("/aurai/remote/")) return true;
    if (w && (p.startsWith("/api/brand-kits") || p === "/api/templates/updates" || p.startsWith("/aurai/workspace"))) return true;
    return false;
  }
  const CONFIG_OK = new Set(["language", "transcriber", "notify", "safe_zones"]);     // Settings the phone may change (no folders)

  function onRequest(req, res) {
    let p; try { p = decodeURIComponent(new URL(req.url, "http://x").pathname); } catch { return json(res, 400, { error: "bad address" }); }
    const M = req.method, nav = M === "GET" && HTML.test(req.headers.accept || "");
    // open without a token: the pairing page, its post, the offline page and the service worker. Nothing else.
    if (M === "GET" && p === "/sw.js") { res.writeHead(200, { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "no-cache", "Service-Worker-Allowed": "/" }); return res.end(fs.readFileSync(path.join(PAGES, "sw.js"))); }
    if (M === "GET" && p === "/remote/offline.html") return page(res, "offline.html");
    if (M === "GET" && p === "/aurai-icon.svg") return sendFile(req, res, path.join(ROOT, "aurai-icon.svg"));
    if (M === "GET" && p === "/manifest.webmanifest") return manifest(req, res);
    if (M === "GET" && (p === "/apple-touch-icon.png" || p === "/apple-touch-icon-precomposed.png")) return sendFile(req, res, path.join(PAGES, "icons", "apple-touch-icon.png"));
    if (M === "GET" && /^\/remote\/icons\/(splash\/)?[\w@.-]+\.png$/.test(p) && !p.includes("..")) return sendFile(req, res, path.join(PAGES, p.slice("/remote/".length)));
    if (M === "GET" && p === "/" && /[?&]app=/.test(req.url)) return appLaunch(req, res);
    if (M === "POST" && p === "/remote/pair") return pair(req, res);
    const dev = deviceOf(req);
    if (!dev) {
      if (M === "GET" && (p === "/pair" || nav)) return page(res, "pair.html", p === "/pair" ? 200 : 401);
      return json(res, 401, { error: "This phone isn't paired with the Mac.", paired: false });
    }
    if (Date.now() - (Date.parse(dev.lastSeen) || 0) > 5 * 60e3) { dev.lastSeen = new Date().toISOString(); save(); }
    if (!PLAN.active && p !== "/remote/logout") {
      if (nav) return page(res, "paused.html", 402);
      return json(res, 402, { error: "Your Clyp plan isn't active. Check it on your Mac.", paused: true });
    }
    if (M === "GET" && p === "/pair") { res.writeHead(302, { Location: "/" }); return res.end(); }
    // writes only from this page (the browser always sends Origin on them), and never from another site
    if (M !== "GET" && M !== "HEAD") {
      const o = req.headers.origin || req.headers.referer, site = req.headers["sec-fetch-site"];
      if (!o || !ownOrigin(o, req) || (site && site !== "same-origin")) return json(res, 403, { error: "Only the Clyp page can do that." });
    }
    if (denied(req, p)) return json(res, 403, { error: "That works on your Mac only.", macOnly: true });
    if (p === "/remote/ping") return json(res, 200, { ok: true, phone: dev.name, busy: busyNow, at: Date.now() });
    if (p === "/remote/logout" && M === "POST") { S.devices = S.devices.filter(d => d !== dev); save(); return json(res, 200, { ok: true }, { "Set-Cookie": setCookie(req, "", 0) }); }
    if (p === "/remote/install" && M === "POST") return installCode(req, res, dev);
    if (p.startsWith("/remote/up")) return uploadRoute(req, res, p);
    if (p === "/remote/files" || p.startsWith("/remote/files/")) return filesRoute(req, res, p);
    if (p === "/api/config" && M === "PUT") return configPut(req, res);
    let m;
    if (M === "GET" && (m = /^\/media\/([\w-]+)\/(.+\.(mp4|mov|m4v))$/i.exec(p)) && !new URL(req.url, "http://x").searchParams.has("full")) {
      const f = small(m[1], m[2]); if (f) return sendFile(req, res, f);
    }
    if (M === "GET" && (m = /^\/rv\/media\/([\w-]+)\/edited$/.exec(p))) {     // the Preview player's video: the version's file in preview.json
      const v = new URL(req.url, "http://x").searchParams.get("v"), pv = readJ(path.join(STUDIO, "projects", m[1], "preview.json"), {});
      const vers = Array.isArray(pv.versions) ? pv.versions : [], hit = v ? vers.find(x => x && String(x.id) === v) : vers[0];
      const rel = hit && hit.video ? hit.video : (!v || v === "main" || !vers.length) ? pv.video : null;
      const f = typeof rel === "string" && !path.isAbsolute(rel) ? small(m[1], rel) : null; if (f) return sendFile(req, res, f);
    }
    const ctx = { remote: true, isOwnPage: o => ownOrigin(o, req) };
    if (M === "GET" && (p === "/" || p === "/index.html" || p.startsWith("/p/"))) {    // the app, told it's on the phone
      const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8").replace("<head>", "<head>\n" + APP_HEAD);
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache", "X-Frame-Options": "SAMEORIGIN" }); return res.end(html);
    }
    delete req.headers.cookie;                       // the phone's token never goes further than this file
    handle(req, res, ctx);
  }

  // ---------- the installable app (PWA). Manifest + icons + iPhone splash screens; remote/sw.js keeps the app shell.
  const SPLASH = [[375, 667, 2], [375, 812, 3], [390, 844, 3], [393, 852, 3], [402, 874, 3], [414, 896, 2], [414, 896, 3], [428, 926, 3], [430, 932, 3], [440, 956, 3]];
  const APP_HEAD = ['<script>window.CLYP_REMOTE = 1;</script>',
    '<link rel="manifest" href="/manifest.webmanifest">',
    '<meta name="application-name" content="Clyp"><meta name="apple-mobile-web-app-title" content="Clyp">',
    '<meta name="mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-capable" content="yes">',
    '<meta name="apple-mobile-web-app-status-bar-style" content="default">',
    '<meta name="theme-color" content="#ffffff" media="(prefers-color-scheme: light)"><meta name="theme-color" content="#0f1114" media="(prefers-color-scheme: dark)">',
    '<link rel="apple-touch-icon" href="/apple-touch-icon.png">',
    ...SPLASH.flatMap(([w, h, s]) => ["light", "dark"].map(k => `<link rel="apple-touch-startup-image" media="screen and (device-width: ${w}px) and (device-height: ${h}px) and (-webkit-device-pixel-ratio: ${s}) and (orientation: portrait) and (prefers-color-scheme: ${k})" href="/remote/icons/splash/${w}x${h}@${s}-${k}.png">`))].join("\n");
  // ?s=<install code>: the iPhone tip swaps this in just before "Add to Home Screen", so the app's first start carries it
  function manifest(req, res) {
    const s = new URL(req.url, "http://x").searchParams.get("s"), code = /^[A-Za-z0-9_-]{43}$/.test(s || "") ? s : null;
    res.writeHead(200, { "Content-Type": "application/manifest+json; charset=utf-8", "Cache-Control": "no-cache" });
    res.end(JSON.stringify({ id: "/", name: "Clyp", short_name: "Clyp", description: "Edit on your phone. Your Mac does the work.",
      start_url: code ? "/?app=" + code : "/", scope: "/", display: "standalone", orientation: "portrait",
      background_color: "#ffffff", theme_color: "#ffffff",
      icons: [{ src: "/remote/icons/clyp-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
        { src: "/remote/icons/clyp-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
        { src: "/remote/icons/clyp-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" }] }));
  }
  // An iPhone's Home Screen app keeps its own cookies, apart from Safari's, so it starts unpaired. The tip in Safari asks
  // for a one-time install code (24 hours, single use, kept as sha256 on the device's entry) and puts it in the address the
  // Home Screen saves. The app's first start trades it for its own token on the same phone (one entry on the Mac's list).
  function installCode(req, res, dev) {
    const code = crypto.randomBytes(32).toString("base64url");
    dev.install = { hash: sha(code), exp: Date.now() + INSTALL_TTL }; save();
    json(res, 200, { code, expires: dev.install.exp });
  }
  function appLaunch(req, res) {
    const code = new URL(req.url, "http://x").searchParams.get("app") || "", go = (h) => { res.writeHead(302, { Location: "/", "Cache-Control": "no-store", ...(h || {}) }); res.end(); };
    if (deviceOf(req)) return go();                       // this browser is paired already (Android, or iOS copied the cookie): keep the code for the app
    const h = sha(code), key = account().key;
    const d = /^[A-Za-z0-9_-]{43}$/.test(code) && S.devices.find(x => x.account === key && x.install && x.install.exp > Date.now() && x.install.hash.length === h.length && crypto.timingSafeEqual(Buffer.from(x.install.hash), Buffer.from(h)));
    if (!d) { badPairs.push(Date.now()); return page(res, "pair.html", 401); }
    const tok = "cph_" + crypto.randomBytes(32).toString("base64url");
    d.hashes = [...(Array.isArray(d.hashes) ? d.hashes : []), sha(tok)].slice(-3); delete d.install; d.app = true; d.lastSeen = new Date().toISOString(); save();
    console.log(`[remote] Home Screen app started: ${d.id} (${d.name})`);
    go({ "Set-Cookie": setCookie(req, tok, YEAR) });
  }

  async function pair(req, res) {
    const o = req.headers.origin; if (!o || !ownOrigin(o, req)) return json(res, 403, { error: "no" });
    badPairs = badPairs.filter(t => Date.now() - t < 10 * 60e3);
    if (badPairs.length >= 20) return json(res, 429, { error: "Too many tries. Make a new code on the Mac." });
    const b = await bodyObj(req), c = String(b.code || ""), hit = codes.get(c);
    if (!hit || hit.exp < Date.now()) { badPairs.push(Date.now()); return json(res, 400, { error: "This code has expired or was already used. Make a new one on your Mac." }); }
    codes.delete(c);
    const tok = "cph_" + crypto.randomBytes(32).toString("base64url"), ua = String(req.headers["user-agent"] || "");
    const d = { id: "ph_" + crypto.randomBytes(4).toString("hex"), name: phoneName(ua), hash: sha(tok), account: account().key, created: new Date().toISOString(), lastSeen: new Date().toISOString(), ua: ua.slice(0, 160) };
    S.devices.push(d); save(); console.log(`[remote] phone paired: ${d.id} (${d.name})`);
    json(res, 200, { ok: true, name: d.name }, { "Set-Cookie": setCookie(req, tok, YEAR) });
  }

  async function configPut(req, res) {
    let b; try { b = JSON.parse((await body(req)) || "{}"); } catch { return json(res, 400, { error: "bad settings" }); }
    const keep = {}; for (const k of Object.keys(b || {})) if (CONFIG_OK.has(k)) keep[k] = b[k];
    const s = JSON.stringify(keep);
    const up = http.request({ hostname: UP.hostname, port: UP.port, method: "PUT", path: "/api/config", headers: { host: UP.host, "content-type": "application/json", "content-length": Buffer.byteLength(s) } }, r => {
      res.writeHead(r.statusCode, { "Content-Type": r.headers["content-type"] || "application/json", "Cache-Control": "no-store" }); r.pipe(res);
    });
    up.on("error", e => json(res, 502, { error: "The Studio server isn't answering: " + e.message })); up.end(s);
  }

  // ---------- chunked uploads. POST /remote/up {name, size, target: "new" | <video id>, batch?} -> {uid, chunk, have}
  // PUT /remote/up/<uid>?at=<byte> (one chunk) -> {have} · GET /remote/up/<uid> -> {have} · POST /remote/up/<uid>/done -> the Studio's answer
  // The finished file is handed to the Studio's own upload (POST /api/upload, or /api/projects/<id>/upload), then removed here.
  const VID = /\.(mp4|mov|m4v|webm|mkv|avi|3gp)$/i, IMG = /\.(png|jpe?g|webp|gif|heic|heif)$/i;
  function uploadRoute(req, res, p) {
    fs.mkdirSync(UPDIR, { recursive: true });
    if (p === "/remote/up" && req.method === "POST") return bodyObj(req).then(b => {
      const name = path.basename(String(b.name || "")).normalize("NFC").slice(-150), size = +b.size, target = String(b.target || "new");
      if (!name || !(size > 0) || size > 20 * 2 ** 30) return json(res, 400, { error: "That file can't be sent." });
      if (target === "new" ? !VID.test(name) : !(VID.test(name) || IMG.test(name))) return json(res, 400, { error: "That isn't a video" + (target === "new" ? "" : " or picture") + ": " + name });
      if (target !== "new" && !/^[\w-]+$/.test(target)) return json(res, 400, { error: "no such video" });
      const uid = crypto.randomBytes(12).toString("hex");
      fs.writeFileSync(path.join(UPDIR, uid + ".json"), JSON.stringify({ name, size, target, batch: /^[\w-]{1,60}$/.test(String(b.batch || "")) ? b.batch : null, at: Date.now() }));
      fs.writeFileSync(path.join(UPDIR, uid + ".part"), "");
      json(res, 200, { uid, chunk: CHUNK, have: 0 });
    });
    const m = /^\/remote\/up\/([0-9a-f]{24})(\/done)?$/.exec(p); if (!m) return json(res, 404, { error: "no" });
    const meta = readJ(path.join(UPDIR, m[1] + ".json"), null), part = path.join(UPDIR, m[1] + ".part");
    if (!meta || !isFile(part)) { req.resume(); return json(res, 404, { error: "That upload has gone. Start it again." }); }
    const have = () => fs.statSync(part).size;
    if (req.method === "GET" && !m[2]) return json(res, 200, { have: have(), size: meta.size });
    if (req.method === "PUT" && !m[2]) {
      const at = +new URL(req.url, "http://x").searchParams.get("at");
      if (at !== have()) { req.resume(); return json(res, 409, { have: have() }); }
      const len = +req.headers["content-length"];
      if (!(len > 0) || len > CHUNK || at + len > meta.size) { req.resume(); return json(res, 400, { error: "bad chunk" }); }
      const out = fs.createWriteStream(part, { flags: "a" }); let got = 0;
      req.on("data", d => { got += d.length; }); req.pipe(out);
      out.on("finish", () => {
        if (got !== len) { fs.truncateSync(part, at); return json(res, 400, { error: "chunk cut short", have: at }); }    // a dropped connection: the phone resends from `at`
        json(res, 200, { have: have() });
      });
      req.on("aborted", () => { out.destroy(); try { fs.truncateSync(part, at); } catch {} });
      return;
    }
    if (req.method === "POST" && m[2]) {
      if (have() !== meta.size) return json(res, 409, { have: have(), error: "Not all of it arrived yet." });
      const q = `?name=${encodeURIComponent(meta.name)}` + (meta.batch ? `&batch=${meta.batch}` : "");
      const target = meta.target === "new" ? "/api/upload" + q : `/api/projects/${meta.target}/upload` + q;
      const up = http.request({ hostname: UP.hostname, port: UP.port, method: "POST", path: target, headers: { host: UP.host, "content-type": "application/octet-stream", "content-length": meta.size } }, r => {
        let s = ""; r.on("data", d => { s += d; }); r.on("end", () => {
          fs.rm(part, () => {}); fs.rm(path.join(UPDIR, m[1] + ".json"), () => {});
          res.writeHead(r.statusCode, { "Content-Type": "application/json", "Cache-Control": "no-store" }); res.end(s || "{}");
          if (r.statusCode < 300) console.log(`[remote] upload from phone: ${meta.name} (${(meta.size / 1048576).toFixed(1)} MB) → ${meta.target}`);
        });
      });
      up.on("error", e => json(res, 502, { error: "The Studio server isn't answering: " + e.message }));
      fs.createReadStream(part).pipe(up);
      return;
    }
    json(res, 405, { error: "no" });
  }
  function sweepUploads() {                                  // half-sent uploads older than a day
    let names = []; try { names = fs.readdirSync(UPDIR); } catch { return; }
    for (const f of names) { const fp = path.join(UPDIR, f); try { if (Date.now() - fs.statSync(fp).mtimeMs > 24 * 3600e3) fs.rmSync(fp); } catch {} }
  }

  // ---------- finished videos (the copies in ~/Downloads/Clyp, see export-copy.js), for download or the share sheet
  function filesRoute(req, res, p) {
    const memo = readJ(path.join(DATA, "export-copies.json"), {}), dest = exportsDest;
    const list = Object.values(memo).map(v => { let st; try { st = fs.statSync(path.join(dest, v.dest)); } catch { return null; }
      return { name: v.dest, project: v.project, size: st.size, at: st.mtimeMs }; }).filter(Boolean).sort((a, b) => b.at - a.at);
    if (p === "/remote/files") return json(res, 200, { files: list.map(f => ({ ...f, url: "/remote/files/" + encodeURIComponent(f.name) })) });
    const name = p.slice("/remote/files/".length), hit = list.find(f => f.name === name);
    if (!hit || name.includes("/") || name.startsWith(".")) return json(res, 404, { error: "That video isn't in Downloads › Clyp any more." });
    const f = path.join(dest, name), save = new URL(req.url, "http://x").searchParams.has("save");
    const orig = res.writeHead.bind(res);
    res.writeHead = (st, a, b) => { const hd = typeof a === "object" ? a : b || {}; hd["Content-Disposition"] = `${save ? "attachment" : "inline"}; filename="${name.replace(/[^\x20-\x7e]/g, "_").replace(/"/g, "")}"; filename*=UTF-8''${encodeURIComponent(name)}`; return typeof a === "object" ? orig(st, hd) : orig(st, a, hd); };
    return sendFile(req, res, f);
  }

  // ---------- small copies of big preview videos for the phone (mobile data in Myanmar can be slow). The first ask streams
  // the full file and starts a 480p copy; later asks get the copy. Finished exports are never shrunk.
  const smallQ = [], smallBusy = new Set(); let smallRunning = false;
  function small(id, rel) {
    const proj = path.join(STUDIO, "projects", id), src = path.resolve(proj, rel);
    if (!src.startsWith(proj + path.sep)) return null;
    let st; try { st = fs.statSync(src); } catch { return null; }
    if (!st.isFile() || st.size < SMALL_MIN) return null;
    const ex = readJ(path.join(proj, "exports.json"), {}), mo = readJ(path.join(proj, "more.json"), {});
    const listed = [...(Array.isArray(ex.files) ? ex.files : []), ...(Array.isArray(mo.items) ? mo.items.flatMap(i => (i && i.files) || []) : [])]
      .map(x => typeof x === "string" ? x : x && x.path).filter(Boolean).map(x => path.resolve(proj, x));
    if (listed.includes(src) || /\/out\//.test(src)) return null;
    const key = sha(src + "|" + st.size + "|" + st.mtimeMs).slice(0, 20), out = path.join(SMALL, key + ".mp4");
    if (isFile(out)) return out;
    if (!smallBusy.has(key)) { smallBusy.add(key); smallQ.push({ src, out, key }); runSmall(); }
    return null;
  }
  function runSmall() {
    if (smallRunning || !smallQ.length) return; smallRunning = true;
    const j = smallQ.shift(), tmp = j.out + ".part.mp4"; fs.mkdirSync(SMALL, { recursive: true });
    const vf = "scale='if(gt(iw,ih),-2,min(480,iw))':'if(gt(iw,ih),min(480,ih),-2)'";
    const args = enc => ["-v", "error", "-y", "-i", j.src, "-vf", vf, ...enc, "-c:a", "aac", "-b:a", "64k", "-ac", "2", "-movflags", "+faststart", tmp];
    const done = ok => { if (ok) { try { fs.renameSync(tmp, j.out); console.log(`[remote] small preview ready: ${path.basename(j.src)}`); } catch {} } else fs.rm(tmp, () => {}); smallBusy.delete(j.key); smallRunning = false; trimSmall(); runSmall(); };
    execFile("ffmpeg", args(["-c:v", "libx264", "-preset", "veryfast", "-crf", "30", "-maxrate", "900k", "-bufsize", "1800k", "-pix_fmt", "yuv420p"]), { timeout: 20 * 60e3 }, e => {
      if (!e) return done(true);
      execFile("ffmpeg", args(["-c:v", "h264_videotoolbox", "-b:v", "800k", "-pix_fmt", "yuv420p"]), { timeout: 20 * 60e3 }, e2 => done(!e2));
    });
  }
  function trimSmall() {                                     // keep the newest 40 copies
    let f = []; try { f = fs.readdirSync(SMALL).filter(x => x.endsWith(".mp4") && !x.includes(".part")).map(x => ({ x, t: fs.statSync(path.join(SMALL, x)).mtimeMs })); } catch { return; }
    f.sort((a, b) => b.t - a.t).slice(40).forEach(o => fs.rm(path.join(SMALL, o.x), () => {}));
  }

  function listen() {
    const srv = http.createServer((req, res) => { try { onRequest(req, res); } catch (e) { console.error("[remote]", e); if (!res.headersSent) json(res, 500, { error: "Something went wrong on the Mac." }); else res.destroy(); } });
    srv.on("error", e => console.error(`[remote] can't listen on ${RPORT}: ${e.message}`));
    srv.listen(RPORT, "127.0.0.1", () => {
      console.log(`Clyp phone remote on 127.0.0.1:${RPORT} (${S.devices.length} paired; tunnel ${S.on ? "on" : "off"})`);
      if (S.on) startTunnel();
    });
    awake(); setInterval(awake, 20e3).unref();
    checkPlan(); setInterval(checkPlan, 10 * 60e3).unref();
    sweepUploads(); setInterval(sweepUploads, 3600e3).unref();
    const bye = () => { stopTunnel(); if (caf) try { caf.kill(); } catch {} process.exit(0); };
    process.on("SIGTERM", bye); process.on("SIGINT", bye);
  }

  return { localRoute, listen, status };
};
