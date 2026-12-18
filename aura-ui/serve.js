// Clyp front end for Clyp server. Port 4192 (PORT to change).
// 1. Files in aura-ui/ are served first (the reskinned front end). /, /index.html and /p/* get aura-ui/index.html.
// 2. /styles/<file> comes from aura-ui/styles-own/ when the owner's version exists (his face on the cards).
// 3. Everything else (/api, /media, /rv, /frame, /footage, /play, /v2 data, Range requests, uploads, any method) is piped
//    untouched to the Studio server (STUDIO_URL, default http://localhost:4191). The Studio server is never changed.
// 4. The phone remote (remote.js, 2026-11-13) listens on its own port (REMOTE_PORT, default 4194) for the Cloudflare tunnel,
//    checks the paired phone's token on every request, then uses the same handler with ctx.remote = true.
"use strict";
const http = require("http"), fs = require("fs"), path = require("path");

const ROOT = __dirname, OWN_STYLES = path.join(ROOT, "styles-own");
const PORT = +process.env.PORT || 4192;
const UP = new URL(process.env.STUDIO_URL || "http://localhost:4191");
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json",
  ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".gif": "image/gif",
  ".woff2": "font/woff2", ".woff": "font/woff", ".ttf": "font/ttf", ".otf": "font/otf", ".txt": "text/plain; charset=utf-8",
  ".wav": "audio/wav", ".m4a": "audio/mp4", ".mp3": "audio/mpeg", ".mp4": "video/mp4", ".m4v": "video/mp4", ".webm": "video/webm", ".mov": "video/quicktime" };
// never served from aura-ui itself: this file and anything hidden
const PRIVATE = new Set(["serve.js", "remote.js", "qr.js", "library-api.js", "aurai-api.js", "live-sound-api.js", "live-graphics-api.js", "keyframes-api.js", "anim-api.js", "anim-agents.js", "brand-kit-note.js", "montage-api.js", "slip-api.js", "select-box-api.js", "chief-api.js", "chief-at.js", "client-memory.js", "client-api.js", "export-copy.js", "connect-claude.js", "connect-elevenlabs.js", "grade-api.js", "job-status.js"]);
const exportCopy = require("./export-copy.js");
const connectEleven = require("./connect-elevenlabs.js");   // Settings › Connect your apps › ElevenLabs: copy the key on their page, Clyp saves it (2026-12-18)
const connectClaude = require("./connect-claude.js");   // Settings › Claude Code › Connect opens Claude Code in the Clyp folder (2026-11-14)       // every finished export also lands in ~/Downloads/Clyp (2026-11-13)
const libraryRoute = require("./library-api.js");   // the AURAi library panel (Visuals → Add yours)
const auraiApi = require("./aurai-api.js");         // Settings: plan and usage, workspace, alerts (aura-ui/.data)
const sortApi = require("./sort-api.js");           // Sort my footage (old AURAi's sorter, ported 2026-11-09)
const liveSound = require("./live-sound-api.js");
const selBox = require("./select-box-api.js");   // where a picked timeline item sits on the video (2026-11-12)
const liveGraphics = require("./live-graphics-api.js");   // live graphic sizes: live-graphics.json, written into the composition (2026-11-10)
const keyframes = require("./keyframes-api.js");       // the two Keyframes templates on Style (clyp-keyframes.js, 2026-11-12)
const anim = require("./anim-api.js");               // the AI animation tab: Wanted Reel + Motion Studio cards (clyp-anim.js, 2026-12-03)
const montage = require("./montage-api.js");           // the Montage template: paste a reference link (clyp-montage.js, 2026-11-14)
const slip = require("./slip-api.js");                 // slide a B-roll's footage under its block on the Edit timeline (v2/clyp-slip.js, 2026-11-14)
const grade = require("./grade-api.js")({ ROOT, STUDIO: process.env.STUDIO_HOME || require("path").join(ROOT, "..", ".studio-data") });   // the Colour grade tile on The look › Filter (clyp-grade.js, 2026-11-27)

// Editions (2026-12-05): an edition.json next to this file turns parts of the app off (CLYP 1.0 gets one from
// tools/make-clyp-1.sh, made from tools/clyp-1-edition.json). Clyp itself has none: everything shows.
const EDITION = (() => { try { return JSON.parse(fs.readFileSync(path.join(ROOT, "edition.json"), "utf8")); } catch { return null; } })();
const edOff = k => !!(EDITION && Array.isArray(EDITION.off) && EDITION.off.includes(k));
const ED_API = { kf: "kf", anim: "anim", mt: "montage" };      // /aurai/<api> -> the part it belongs to
// index.html with the edition and clyp-edition.js put in its <head>, before any app script runs
function sendIndex(req, res) {
  const tag = `<script>window.CLYP_EDITION=${JSON.stringify(EDITION).replace(/</g, "\\u003c")};</script><script src="/clyp-edition.js"></script>`;
  const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8").replace("</head>", tag + "</head>");
  res.writeHead(200, { "Content-Type": MIME[".html"], "Cache-Control": "no-cache" }); res.end(req.method === "HEAD" ? undefined : html);
}

const LOCAL_HOST = /^(localhost|([a-z0-9-]+\.)+localhost|127\.0\.0\.1|\[::1\])$/i;
const isOwnPage = o => { try { const u = new URL(o); return u.protocol === "http:" && LOCAL_HOST.test(u.hostname) && (+u.port || 80) === PORT; } catch { return false; } };
const isFile = f => { try { return fs.statSync(f).isFile(); } catch { return false; } };

// a local file, with Range support (style loops and hover videos in Safari need it)
function sendFile(req, res, file) {
  const st = fs.statSync(file), type = MIME[path.extname(file).toLowerCase()] || "application/octet-stream";
  const head = { "Content-Type": type, "Accept-Ranges": "bytes", "Cache-Control": "no-cache", "Last-Modified": st.mtime.toUTCString() };
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || "");
  if (m && (m[1] || m[2])) {
    let a = m[1] ? +m[1] : st.size - +m[2], b = m[1] && m[2] ? Math.min(+m[2], st.size - 1) : st.size - 1;
    if (a < 0) a = 0;
    if (a > b || a >= st.size) { res.writeHead(416, { "Content-Range": `bytes */${st.size}` }); return res.end(); }
    res.writeHead(206, { ...head, "Content-Range": `bytes ${a}-${b}/${st.size}`, "Content-Length": b - a + 1 });
    if (req.method === "HEAD") return res.end();
    return fs.createReadStream(file, { start: a, end: b }).pipe(res);
  }
  res.writeHead(200, { ...head, "Content-Length": st.size });
  if (req.method === "HEAD") return res.end();
  fs.createReadStream(file).pipe(res);
}

// the request, byte for byte, to the Studio server; its answer, byte for byte, back
function proxy(req, res, ctx = LOCAL_CTX) {
  const headers = { ...req.headers, host: UP.host }, isOwnPage = ctx.isOwnPage;
  // The Studio's guard only accepts writes whose Origin is its own page. A request from THIS page (localhost:4192, or the
  // phone remote's own tunnel page once remote.js has checked its token) is re-addressed as coming from its own; any other
  // origin is passed as sent, so its guard still turns foreign sites away.
  if (headers.origin && isOwnPage(headers.origin)) headers.origin = UP.origin;
  if (headers.referer && isOwnPage(headers.referer)) { try { const u = new URL(headers.referer); headers.referer = UP.origin + u.pathname + u.search + u.hash; } catch {} }
  const up = http.request({ protocol: UP.protocol, hostname: UP.hostname, port: UP.port, method: req.method, path: req.url, headers }, r => {
    res.writeHead(r.statusCode, r.statusMessage, r.rawHeaders.length ? rawToObj(r.rawHeaders) : r.headers);
    r.pipe(res);
  });
  up.on("error", e => {
    if (res.headersSent) return res.destroy();
    res.writeHead(502, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: `The Studio server (${UP.origin}) isn't answering: ${e.code || e.message}. Start it from .claude/launch.json (edit-studio).` }));
  });
  req.on("aborted", () => up.destroy());
  res.on("close", () => { if (!res.writableFinished) up.destroy(); });
  req.pipe(up);
}
// keep repeated headers (Set-Cookie and friends) exactly as sent
function rawToObj(raw) {
  const o = {};
  for (let i = 0; i < raw.length; i += 2) { const k = raw[i], v = raw[i + 1]; if (k in o) o[k] = [].concat(o[k], v); else o[k] = v; }
  return o;
}

// the Edit tab's live mixer: a project's voice / sfx / music saved apart by aurai-sound (review/stems). stems.json says
// whether they belong to the preview the player shows now ("current"), so an older render never gets the wrong sound
const STUDIO = process.env.STUDIO_HOME || path.join(ROOT, "..", ".studio-data");
// Gallery: which finished videos are posted (aura-ui/.data/gallery.json, {posted: {id: ms}}). Only this page may change it.
function galleryRoute(req, res, isOwnPage) {
  const f = path.join(ROOT, ".data", "gallery.json"), read = () => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return { posted: {} }; } };
  const out = (st, b) => { res.writeHead(st, { "Content-Type": "application/json", "Cache-Control": "no-store" }); res.end(JSON.stringify(b)); };
  if (req.method === "GET") return out(200, read());
  const o = req.headers.origin || req.headers.referer; if (req.method !== "POST" || !o || !isOwnPage(o)) return out(403, { error: "no" });
  let s = ""; req.on("data", d => { s += d; if (s.length > 1e4) req.destroy(); });
  req.on("end", () => { try { const b = JSON.parse(s || "{}"), g = read(); if (!/^[\w-]+$/.test(String(b.id))) return out(400, { error: "id" });
    g.posted = g.posted || {}; if (b.on) g.posted[b.id] = Date.now(); else delete g.posted[b.id];
    fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(g)); out(200, g); } catch (e) { out(400, { error: String(e.message) }); } });
}
// a video's length in seconds (ffprobe, remembered per file and change time), 0 when it can't be read
const DUR = new Map();
function probeDur(f) {
  let st; try { st = fs.statSync(f); } catch { return 0; }
  const k = f + "|" + st.mtimeMs; if (DUR.has(k)) return DUR.get(k);
  let d = 0;
  for (const bin of [path.join(process.env.HOME || "", ".local/bin/ffprobe"), "/opt/homebrew/bin/ffprobe", "/usr/local/bin/ffprobe", "ffprobe"]) {
    try { d = +require("child_process").execFileSync(bin, ["-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", f], { timeout: 8000 }).toString().trim() || 0; break; } catch {}
  }
  DUR.set(k, d); return d;
}
function stemsRoute(req, res, p) {
  const m = p.match(/^\/aurai\/stems\/([A-Za-z0-9._-]+)\/(stems\.json|voice\.m4a|sfx\.m4a|music\.m4a)$/);
  if (!m || m[1].startsWith(".")) { res.writeHead(404); return res.end(); }
  const proj = path.join(STUDIO, "projects", m[1]), f = path.join(proj, "review", "stems", m[2]);
  if (!isFile(f)) { res.writeHead(404); return res.end(); }
  if (m[2] !== "stems.json") return sendFile(req, res, f);
  try {
    const meta = JSON.parse(fs.readFileSync(f, "utf8")), pv = JSON.parse(fs.readFileSync(path.join(proj, "preview.json"), "utf8"));
    meta.current = !!pv.video && path.basename(pv.video) === meta.render;
    // the preview is often a smaller copy of the render the stems came from (preview_psf_720.mp4 of "... (v4 - with music).mp4"):
    // the same length, and the stems no older than the cut, is the same sound (the owner 2026-11-22: muting did nothing in the preview)
    if (!meta.current && pv.video && +meta.dur > 0) {
      const d = probeDur(path.join(proj, pv.video)), cut = path.join(proj, "work", "edl_seconds.json");
      let fresh = true; try { fresh = fs.statSync(f).mtimeMs >= fs.statSync(cut).mtimeMs - 1000; } catch {}
      meta.current = d > 0 && Math.abs(d - meta.dur) < 0.12 && fresh;
    }
    res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" }); return res.end(JSON.stringify(meta));
  } catch { res.writeHead(404); return res.end(); }
}

// the Media panel on Preview (v2/clyp-media.js, 2026-11-12): this video's own uploads (<project>/uploads/, filled by the Studio's
// POST /api/projects/<id>/upload), newest first. Read only; the files themselves come from the Studio at /media/<id>/uploads/...
const MEDIA_VID = /\.(mp4|mov|m4v|webm|mkv|avi)$/i, MEDIA_IMG = /\.(png|jpe?g|webp|gif|bmp|tiff?|avif)$/i, MEDIA_AUD = /\.(wav|m4a|mp3|aac|aif|aiff|flac|ogg)$/i;   // sounds: 2026-12-03
function mediaRoute(req, res, p) {
  const m = p.match(/^\/aurai\/media\/([A-Za-z0-9_-]+)$/);
  if (!m) { res.writeHead(404); return res.end(); }
  const dir = path.join(STUDIO, "projects", m[1], "uploads"), files = [];
  let names = []; try { names = fs.readdirSync(dir); } catch {}
  for (const f of names) {
    if (f.startsWith(".") || f.endsWith(".thumb.jpg") || f.endsWith(".part") || !(MEDIA_VID.test(f) || MEDIA_IMG.test(f) || MEDIA_AUD.test(f))) continue;
    let st; try { st = fs.statSync(path.join(dir, f)); } catch { continue; }
    if (!st.isFile()) continue;
    if (MEDIA_AUD.test(f)) { files.push({ src: "uploads/" + f, name: f.replace(/^[0-9a-f]{6}-/, ""), kind: "audio", file: path.join(dir, f), thumb: null, size: st.size, at: st.mtimeMs }); continue; }
    const video = MEDIA_VID.test(f), th = f + ".thumb.jpg";
    files.push({ src: "uploads/" + f, name: f.replace(/^[0-9a-f]{6}-/, ""), kind: video ? "video" : "image",
      thumb: video ? (isFile(path.join(dir, th)) ? "uploads/" + th : null) : "uploads/" + f, size: st.size, at: st.mtimeMs });
  }
  files.sort((a, b) => b.at - a.at);
  res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" }); res.end(JSON.stringify({ files }));
}

// the chief, bottom right: chat + hands (chief-api.js, chief.js, chief-hook.js; the owner 2026-11-20). Never through the phone remote.
const chief = require("./chief-api.js")({ ROOT, STUDIO, UP, PORT });
// client memory + the Setup tab (client-memory.js, client-api.js, clyp-setup.js; the owner 2026-12-03). A finished video's notes are
// read once a few minutes after its Preview is done, and what lasts lands in the client's AGENTS.md.
const clientApi = require("./client-api.js")(chief.memory);
setTimeout(() => { const tick = () => chief.memory.captureTick().catch(() => {}); tick(); setInterval(tick, 3 * 60_000).unref(); }, 30_000).unref();
// one honest status line under every progress bar: queued / working / stalled / failed / not connected, the time left, and a
// retry (job-status.js + clyp-job.js, the owner 2026-12-04: "if it is hitting an error or stuck, show it ... or if it is working, show it")
const jobs = require("./job-status.js")({ STUDIO, UP, describers: [anim.describe, keyframes.describe, montage.describe], refreshers: [anim.refresh, keyframes.refresh] });
const LOCAL_CTX = { remote: false, isOwnPage };
function handle(req, res, ctx = LOCAL_CTX) {
  const isOwnPage = ctx.isOwnPage;
  let p;
  try { p = decodeURIComponent(new URL(req.url, "http://x").pathname); } catch { p = null; }
  const read = req.method === "GET" || req.method === "HEAD";
  if (p && p.startsWith("/aurai/chief")) { if (ctx.remote) { res.writeHead(403); return res.end(); } chief(req, res, p, isOwnPage).catch(() => { if (!res.headersSent) { res.writeHead(500); res.end(); } }); return; }
  if (p && (p === "/aurai/clients" || p.startsWith("/aurai/client")) && !p.startsWith("/aurai/clients/")) { if (ctx.remote) { res.writeHead(403); return res.end(); } clientApi(req, res, p, isOwnPage).catch(() => { if (!res.headersSent) { res.writeHead(500); res.end(); } }); return; }
  if (p && p.startsWith("/aurai/selbox/") && selBox(req, res, p, STUDIO)) return;
  if (p && p.startsWith("/aurai/job") && jobs.route(req, res, p, isOwnPage)) return;
  { const a = p && (p.match(/^\/aurai\/(kf|anim|mt)(\/|$)/) || [])[1];      // a part that is off in this edition: an empty answer the pages already handle
    if (a && edOff(ED_API[a])) { res.writeHead(404, { "Content-Type": "application/json", "Cache-Control": "no-store" }); return res.end(JSON.stringify({ error: "Not in this edition.", templates: [], tools: [], videos: {}, installed: false })); } }
  if (p && p.startsWith("/aurai/kf") && keyframes(req, res, p, isOwnPage, sendFile, STUDIO)) return;
  if (p && p.startsWith("/aurai/anim") && anim(req, res, p, isOwnPage, sendFile, STUDIO)) return;
  if (p && p.startsWith("/aurai/mt") && montage(req, res, p, isOwnPage, sendFile, STUDIO)) return;
  if (p && p.startsWith("/aurai/grade/") && grade(req, res, p, isOwnPage)) return;
  if (p && p.startsWith("/aurai/slip/") && slip(req, res, p, isOwnPage, sendFile, STUDIO)) return;
  if (p && p.startsWith("/aurai/live/") && liveGraphics(req, res, p, isOwnPage, sendFile)) return;
  if (p && p.startsWith("/aurai/live/") && liveSound(req, res, p, isOwnPage, sendFile)) return;
  if (p && p.startsWith("/aurai/") && auraiApi(req, res, p, isOwnPage)) return;
  if (p && p.startsWith("/aurai/sort") && sortApi(req, res, p, isOwnPage)) return;
  if (p === "/aurai/gallery") return galleryRoute(req, res, isOwnPage);
  if (p && p.startsWith("/aurai/remote/") && !ctx.remote && remote.localRoute(req, res, p, isOwnPage)) return;
  if (p && p.startsWith("/aurai/exports/") && exportCopy.route(req, res, p, isOwnPage)) return;
  if (p === "/aurai/connect/claude" && connectClaude.route(req, res, p, isOwnPage)) return;
  if (p === "/aurai/connect/elevenlabs" && connectEleven.route(req, res, p, isOwnPage)) return;
  if (read && p) {
    if (p.startsWith("/aurai/") && libraryRoute(req, res, p, sendFile)) return;
    if (p.startsWith("/aurai/stems/")) return stemsRoute(req, res, p);
    if (p.startsWith("/aurai/media/")) return mediaRoute(req, res, p);
    if (p === "/" || p === "/index.html" || p.startsWith("/p/")) return EDITION ? sendIndex(req, res) : sendFile(req, res, path.join(ROOT, "index.html"));
    if (p.startsWith("/styles/")) {                                   // the owner's face on a card, when that card has been made
      const f = path.join(OWN_STYLES, path.basename(p));
      if (f.startsWith(OWN_STYLES + path.sep) && isFile(f)) return sendFile(req, res, f);
      return proxy(req, res, ctx);
    }
    const rel = p.replace(/^\/+/, "").replace(/(^|\/)$/, "$1index.html"), f = path.join(ROOT, rel);   // a folder (/v2/) = its index.html
    const hidden = rel.split("/").some(s => s.startsWith(".")) || PRIVATE.has(rel) || rel.startsWith("styles-own/") || rel.startsWith("remote/") || rel.startsWith("tools/") || /\.before-|\.orig/.test(rel);
    if (!hidden && f.startsWith(ROOT + path.sep) && isFile(f)) return sendFile(req, res, f);
  }
  proxy(req, res, ctx);
}
const remote = require("./remote.js")({ ROOT, STUDIO, UP, PORT, handle, sendFile, exportsDest: exportCopy.DEST });
http.createServer((req, res) => handle(req, res)).listen(PORT, "127.0.0.1", () => { console.log(`Clyp front end on http://localhost:${PORT} → Studio at ${UP.origin}`); exportCopy.start(); remote.listen(); });
