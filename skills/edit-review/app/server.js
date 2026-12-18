// Review app server: no dependencies. node server.js  ->  http://localhost:4190
// Projects live in ~/edit-review/projects/<id>/{manifest.json,notes.json,approval.json} ($REVIEW_HOME to move them). Media is streamed (with Range) from the paths in the manifest.
// One bad request never stops the app: every handler is guarded, and errors are logged.
const http = require("http"), fs = require("fs"), path = require("path"), { pipeline } = require("stream");
const HOME = process.env.REVIEW_HOME || require("path").join(require("os").homedir(), "edit-review"), PORT = +process.env.PORT || 4190;
const PROJ = path.join(HOME, "projects"), PUB = path.join(__dirname, "public");
fs.mkdirSync(PROJ, { recursive: true });
const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".mp4": "video/mp4", ".svg": "image/svg+xml", ".png": "image/png" };
const log = (...a) => console.error(new Date().toISOString(), ...a);
process.on("uncaughtException", e => log("uncaught:", e && e.stack || e));
process.on("unhandledRejection", e => log("unhandled:", e && e.stack || e));

const readJSON = (f, d) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return d; } };
const arr = v => Array.isArray(v) ? v : [], obj = v => v && typeof v === "object" && !Array.isArray(v) ? v : {};
const projects = () => { try { return fs.readdirSync(PROJ).filter(d => fs.existsSync(path.join(PROJ, d, "manifest.json"))); } catch { return []; } };
const send = (res, code, body, type = "application/json", headers) => {
  if (res.headersSent || res.destroyed) { if (!res.writableEnded) res.destroy(); return; }   // never answer twice: end that one response instead
  res.writeHead(code, { "Content-Type": type, "Cache-Control": "no-store", ...headers }); res.end(typeof body === "string" || Buffer.isBuffer(body) ? body : JSON.stringify(body));
};
const fmt = t => { t = Math.max(0, +t || 0); const h = Math.floor(t / 3600), m = Math.floor(t % 3600 / 60), s = Math.floor(t % 60); return (h ? h + ":" + String(m).padStart(2, "0") : m) + ":" + String(s).padStart(2, "0"); };
// notes.json is an array; an older hand-edit may have left {"notes": [...]} or a dict keyed by id: read those too (a save writes the array back)
const ODD = new Set();
const noteList = n => (Array.isArray(n) ? n : Array.isArray(obj(n).notes) ? n.notes : Object.entries(obj(n)).map(([k, v]) => v && typeof v === "object" && !Array.isArray(v) ? { id: k, ...v } : null))
  .filter(x => x && typeof x === "object" && !Array.isArray(x));
function notesOf(id) {
  const n = readJSON(path.join(PROJ, id, "notes.json"), []);
  if (!Array.isArray(n) && !ODD.has(id)) { ODD.add(id); log("notes.json for", id, "isn't a list: reading it as", Array.isArray(obj(n).notes) ? "{notes: [...]}" : "notes keyed by id"); }
  return noteList(n);
}
// notes.json for a merge: [] when there is none yet, null when it is there but isn't valid JSON (half-written by something that doesn't take
// the lock); any other read error (a folder in the way, no permission) is thrown, so nothing is written over it
function notesStrict(f) {
  let t; try { t = fs.readFileSync(f, "utf8"); } catch (e) { if (e.code === "ENOENT") return []; throw new Error("Couldn't read the notes (" + (e.code || e.message) + ")"); }
  try { return noteList(JSON.parse(t)); } catch { return null; }
}
const sleep = ms => new Promise(ok => setTimeout(ok, ms));
let tmpN = 0;   // a unique temp name per write
// a page asking for the notes while a writer that doesn't lock is mid-write: look again for up to 200 ms rather than answer "no notes"
async function notesSettled(id) {
  const f = path.join(PROJ, id, "notes.json");
  for (let i = 0; ; i++) { let n = null; try { n = notesStrict(f); } catch {} if (n || i >= 8) return n || notesOf(id); await sleep(25); }
}
// notes.json is shared with Claude (register_review.py --reply): every read-modify-write holds notes.json.lock beside it, made
// create-exclusive with "<pid> <unix seconds>" (Clyp's state.json.lock rule). A lock older than 5 s (its own mtime) is stale and removed;
// after 2 s of waiting (every 25 ms) the save goes ahead anyway, so the app never hangs. Only the lock this process made is removed.
async function lockFile(f, what) {
  const until = Date.now() + 2000, none = () => {};
  for (let fd; ;) {
    try { fd = fs.openSync(f, "wx"); } catch (e) {
      if (e.code !== "EEXIST") { log(what + ":", e.code || e.message); return none; }   // can't lock here (folder gone, read-only): go ahead
      let age = null; try { const ls = fs.lstatSync(f); age = ls.isFile() ? Date.now() - ls.mtimeMs : Infinity; } catch {}   // null: it was just removed
      if (age !== null && age > 5000) { try { fs.unlinkSync(f); } catch (e2) { if (e2.code !== "ENOENT") { log(what + ": stale lock stays:", e2.code); return none; } } continue; }
      if (Date.now() >= until) { log(what + ": still held after 2 s, going ahead"); return none; }
      await sleep(age === null ? 1 : 25);
      continue;
    }
    const token = `${process.pid} ${Math.floor(Date.now() / 1000)}`; let wrote = false;
    try { fs.writeSync(fd, token); wrote = true; } catch {} finally { try { fs.closeSync(fd); } catch {} }
    return () => { try { if (!wrote || (fs.lstatSync(f).isFile() && fs.readFileSync(f, "utf8") === token)) fs.unlinkSync(f); } catch {} };   // by content: on exFAT the inode changes once closed
  }
}
const jline = o => JSON.stringify(o).replace(/[\u2028\u2029\u0085]/g, c => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"));   // one line, whatever the text holds
const MAX_BODY = 8 * 1024 * 1024;
const readBody = (req, done) => { const parts = []; let n = 0, over = false;
  req.on("data", c => { if (over) return; n += c.length; if (n > MAX_BODY) { over = true; done(new Error("too big")); } else parts.push(c); });
  req.on("end", () => { if (!over) done(null, Buffer.concat(parts).toString("utf8")); }); req.on("error", e => { if (!over) { over = true; done(e); } }); };

// The creator's accent colour from creator setup (~/.claude/creator-profile/profile.json "accent"), so the review page wears it the way the
// Studio's Preview does; null when none is set (the page keeps its default). Only a plain hex or rgb()/hsl() colour is passed on.
function accent() {
  const a = obj(readJSON(path.join(require("os").homedir(), ".claude/creator-profile/profile.json"), {})).accent;
  if (typeof a !== "string") return null; const c = a.trim();
  return /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.test(c) ? (c.startsWith("#") ? c : "#" + c) : /^(rgb|hsl)a?\([\d\s.,%/+-]{3,60}\)$/i.test(c) ? c : null;
}
// Is Claude listening? review_wait.py writes listening.json {pid, since} while it waits for an approval or notes.
function listening() {
  const l = obj(readJSON(path.join(HOME, "listening.json"), null)); if (!l.pid) return { on: false };
  try { process.kill(+l.pid, 0); return { on: true, since: l.since }; } catch { return { on: false }; }
}
function brief(id) {
  const man = obj(readJSON(path.join(PROJ, id, "manifest.json"), {})), notes = notesOf(id);
  const open = notes.filter(n => n.status !== "done").sort((a, b) => a.t - b.t);
  const ev = i => arr(man.events).find(e => e && e.id === i);
  let out = `# Review notes: ${man.title || id}\nProject id: ${id}. Notes file: ${path.join(PROJ, id, "notes.json")}\n\n${open.length} open note(s).` +
    (open.length ? ` Answer each one by its id (never edit notes.json): register_review.py --id ${id} --reply <note-id> "what you did"` : "") + `\n\n`;
  open.forEach((n, i) => {
    const e = n.eventId && ev(n.eventId);
    out += `${i + 1}. note ${n.id != null && String(n.id).trim() ? n.id : "(no id)"} [${fmt(n.t)}${n.t1 ? "-" + fmt(n.t1) : ""}] (${n.tag || "Other"})${e ? ` on ${e.type} ${e.id}: "${String(e.text || e.label || "").slice(0, 90)}"` : ""}\n   ${String(n.text || "").replace(/\n/g, "\n   ")}\n`;
  });
  return out;
}
// notes: merged by id, so a save in the app and Claude's replies / done marks never wipe each other (same rule as Clyp)
const stamp = n => { const t = Date.parse(n && n.updatedAt || ""); return isNaN(t) ? 0 : t; };
function mergeNotes(disk, incoming, deleted) {
  const del = new Set(arr(deleted).map(String)), byId = new Map(disk.filter(n => n.id != null).map(n => [String(n.id), n])), out = [], seen = new Set();
  for (const r of incoming) {
    if (!r || typeof r !== "object" || Array.isArray(r) || r.id == null) continue;
    const id = String(r.id); if (seen.has(id) || del.has(id)) continue; seen.add(id);
    const d = byId.get(id); if (!d) { out.push(r); continue; }
    // a newer edit wins; the same updatedAt is the same edit sent again (a retry), so it changes nothing (and can't undo Claude's done mark).
    // Neither stamped (an old page): the request's, as before
    const n = { ...d }, fresh = stamp(r) > stamp(d) || (!stamp(r) && !stamp(d));
    if (fresh) { for (const k of ["text", "t", "t1", "tag", "eventId", "version", "status"]) if (k in r) n[k] = r[k]; if (r.updatedAt) n.updatedAt = r.updatedAt; }
    if ("reply" in d) n.reply = d.reply; else delete n.reply;
    if ("repliedAt" in d) n.repliedAt = d.repliedAt; else delete n.repliedAt;
    if (d.repliedAt && Date.parse(d.repliedAt) > stamp(r)) n.status = d.status;   // Claude marked it done after this edit was made
    out.push(n);
  }
  for (const d of disk) if (d.id == null || (!seen.has(String(d.id)) && !del.has(String(d.id)))) out.push(d);
  return out;
}
// Send a file with Range. A bad or unsatisfiable range gets 416 (several ranges or other units: the whole file); a read error ends only that
// response; an aborted request closes the file.
function stream(req, res, f, type) {
  let size; try { const st = fs.statSync(f); if (!st.isFile()) return send(res, 404, { error: "media not available" }); size = st.size; } catch { return send(res, 404, { error: "media not available" }); }
  const r = req.headers.range, m = typeof r === "string" ? /^\s*bytes\s*=\s*(\d*)\s*-\s*(\d*)\s*$/i.exec(r) : null;
  let s = 0, e = size - 1, part = false;
  if (m && (m[1] || m[2])) {
    if (m[1]) { s = +m[1]; e = m[2] ? Math.min(+m[2], size - 1) : Math.min(size - 1, s + 8 * 1024 * 1024 - 1); } else { s = Math.max(0, size - +m[2]); e = size - 1; if (!+m[2]) s = size; }
    if (!size || s >= size || e < s) return send(res, 416, { error: "range not satisfiable" }, "application/json", { "Content-Range": `bytes */${size}`, "Accept-Ranges": "bytes" });
    part = true;
  }
  // no-store: a new render written over the same file is played fresh, never a cached copy of the last one
  const h = { "Content-Length": part ? e - s + 1 : size, "Accept-Ranges": "bytes", "Content-Type": type, "Cache-Control": "no-store", ...(part ? { "Content-Range": `bytes ${s}-${e}/${size}` } : {}) };
  if (req.method === "HEAD" || !size) { res.writeHead(part ? 206 : 200, h); return res.end(); }
  const rs = fs.createReadStream(f, { start: s, end: e }), want = e - s + 1;
  res.on("close", () => rs.destroy());
  rs.once("error", err => { if (!res.headersSent) send(res, err.code === "EACCES" || err.code === "EPERM" ? 403 : 404, { error: "Couldn't read that file (" + (err.code || err.message) + ")" }); else res.destroy(); });
  rs.once("open", () => {
    if (res.headersSent || res.destroyed) return rs.destroy();
    res.writeHead(part ? 206 : 200, h);
    pipeline(rs, res, err => { if (err && err.code !== "ERR_STREAM_PREMATURE_CLOSE") log("stream", f, err.code || err.message); else if (!err && rs.bytesRead < want) res.destroy(); });
  });
}
// only this computer's own page may talk to the app (no other web page, no DNS-rebinding name)
const LOCAL_HOST = /^(localhost|([a-z0-9-]+\.)+localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i;
function guard(req) {
  const h = req.headers.host; if (h && !LOCAL_HOST.test(h)) return "The review app only answers on localhost.";
  const site = req.headers["sec-fetch-site"], mode = req.headers["sec-fetch-mode"];
  if ((site === "cross-site" || site === "same-site") && mode !== "navigate") return "Only the review page itself can do that.";
  if (!["GET", "HEAD", "OPTIONS"].includes(req.method)) {
    const o = req.headers.origin; if (!o) return null;
    try { const u = new URL(o); if (u.protocol === "http:" && LOCAL_HOST.test(u.host) && (+u.port || 80) === PORT) return null; } catch {}
    return "Only the review page itself can do that.";
  }
  return null;
}

async function handle(req, res) {
  const no = guard(req); if (no) return send(res, 403, { error: no });
  // the WHATWG URL API (url.parse is deprecated); the address is always read as a path on this app, never as another host
  let u, p; try { const raw = String(req.url || "/"); u = new URL("http://localhost" + (raw.startsWith("/") ? raw : "/" + raw)); p = decodeURIComponent(u.pathname || "/"); } catch { return send(res, 400, { error: "That address isn't valid." }); }
  if (p.includes("\0")) return send(res, 400, { error: "That address isn't valid." });
  let m;
  if (p === "/api/projects") {
    return send(res, 200, projects().map(id => {
      try {
        const man = obj(readJSON(path.join(PROJ, id, "manifest.json"), {})), notes = notesOf(id);
        const ap = obj(readJSON(path.join(PROJ, id, "approval.json"), { status: "preview" }));
        const updated = Math.max(...["manifest.json", "notes.json", "approval.json"].map(f => { try { return fs.statSync(path.join(PROJ, id, f)).mtimeMs; } catch { return 0; } }));
        return { id, title: man.title || id, duration: man.duration, events: arr(man.events).length, notes: notes.length, open: notes.filter(n => n.status !== "done").length, status: ap.status, batch: man.batch || null, aspect: man.aspect || null, updated };
      } catch (e) { log("left", id, "out of the list:", e.message); return null; }
    }).filter(Boolean));
  }
  if ((m = p.match(/^\/api\/projects\/([\w-]+)$/))) {
    const dir = path.join(PROJ, m[1]); if (!fs.existsSync(dir)) return send(res, 404, { error: "no such project" });
    const man = obj(readJSON(path.join(dir, "manifest.json"), {})); man.media = {};
    for (const k of Object.keys(obj(man.video))) man.media[k] = typeof man.video[k] === "string" && fs.existsSync(man.video[k]);
    return send(res, 200, { manifest: man, notes: await notesSettled(m[1]), approval: obj(readJSON(path.join(dir, "approval.json"), { status: "preview" })) });
  }
  if ((m = p.match(/^\/api\/projects\/([\w-]+)\/notes$/)) && req.method === "PUT") {   // {notes, deleted} (or a bare array = notes): merged by id with notes.json
    if (!fs.existsSync(path.join(PROJ, m[1]))) { req.resume(); return send(res, 404, { error: "no such project" }); }
    // The read-merge-write holds notes.json.lock (register_review.py --reply takes the same lock), so a reply written meanwhile is never lost
    // and a note saved here is never written over. A file that doesn't parse is read again for up to 200 ms; one that still doesn't is never
    // merged into: a fresh one (changed in the last 5 s) answers 503 and the page sends again, an old one is kept as notes.json.unreadable-<time>.
    return readBody(req, (err, b) => {
      if (err) return send(res, err.message === "too big" ? 413 : 400, { error: String(err.message || err) });
      let j; try { j = JSON.parse(b); } catch (e) { return send(res, 400, { error: String(e) }); }
      const incoming = Array.isArray(j) ? j : arr(obj(j).notes), deleted = Array.isArray(j) ? [] : arr(obj(j).deleted), f = path.join(PROJ, m[1], "notes.json");
      (async () => {
        const release = await lockFile(f + ".lock", "notes lock " + m[1]);
        try {
          let disk = notesStrict(f);
          for (let i = 0; disk === null && i < 8; i++) { await sleep(25); disk = notesStrict(f); }
          if (disk === null) {
            let age = 0; try { age = Date.now() - fs.statSync(f).mtimeMs; } catch {}
            if (age < 5000) return send(res, 503, { error: "The notes are being written right now. They'll save in a moment.", retry: true });
            const aside = `${f}.unreadable-${Date.now()}`; fs.renameSync(f, aside); log("notes.json for", m[1], "isn't valid JSON: kept as", path.basename(aside)); disk = [];
          }
          const merged = mergeNotes(disk, incoming, deleted);
          const t = `${f}.${process.pid}.${++tmpN}.tmp`; fs.writeFileSync(t, JSON.stringify(merged, null, 1)); fs.renameSync(t, f); ODD.delete(m[1]); send(res, 200, { ok: true, notes: merged, saved: merged.length });
        } finally { release(); }
      })().catch(e => { log("notes", m[1], e && e.stack || e); send(res, 500, { error: String(e && e.message || e) }); });
    });
  }
  if ((m = p.match(/^\/api\/projects\/([\w-]+)\/approval$/)) && req.method === "PUT") {
    if (!fs.existsSync(path.join(PROJ, m[1]))) { req.resume(); return send(res, 404, { error: "no such project" }); }
    return readBody(req, (err, b) => {
      if (err) return send(res, err.message === "too big" ? 413 : 400, { error: String(err.message || err) });
      try { const a = JSON.parse(b); if (!a || typeof a !== "object" || Array.isArray(a)) throw new Error("expected an object"); a.at = new Date().toISOString(); const f = path.join(PROJ, m[1], "approval.json"); fs.writeFileSync(f, JSON.stringify(a, null, 1));
        // hand it to Claude: review_wait.py (running in the background in Claude's session) wakes on this line
        const man = obj(readJSON(path.join(PROJ, m[1], "manifest.json"), {})), notes = notesOf(m[1]);
        fs.appendFileSync(path.join(HOME, "handoff.jsonl"), jline({ project: m[1], title: man.title || m[1], action: a.status, applyToBatch: !!a.applyToBatch, openNotes: notes.filter(n => n.status !== "done").length, at: a.at }) + "\n");
        send(res, 200, { ...a, claude: listening() }); }
      catch (e) { send(res, 400, { error: String(e) }); }
    });
  }
  if ((m = p.match(/^\/api\/projects\/([\w-]+)\/brief$/))) return send(res, 200, brief(m[1]), "text/plain; charset=utf-8");
  if (p === "/api/status") return send(res, 200, { claude: listening(), accent: accent() });
  if (p === "/api/brand") return send(res, 200, { accent: accent() });
  if ((m = p.match(/^\/media\/([\w-]+)\/(\w+)$/))) {
    const man = obj(readJSON(path.join(PROJ, m[1], "manifest.json"), {})), f = obj(man.video)[m[2]];
    if (typeof f !== "string" || !f || !fs.existsSync(f)) return send(res, 404, { error: "media not available" });
    return stream(req, res, f, "video/mp4");
  }
  if (p === "/" || p === "/v2") { res.writeHead(302, { Location: "/v2/" + (u.search || "") }); return res.end(); }   // v2 is the review screen
  const file = path.join(PUB, p.endsWith("/") ? p + "index.html" : p);
  if (file.startsWith(PUB + path.sep) && fs.existsSync(file) && fs.statSync(file).isFile()) return send(res, 200, fs.readFileSync(file), MIME[path.extname(file)] || "application/octet-stream");
  send(res, 404, { error: "not found" });
}

const server = http.createServer((req, res) => {
  handle(req, res).catch(e => { log(req.method, req.url, e && e.stack || e); send(res, 500, { error: String(e && e.message || e) }); });
});
server.on("error", e => { log("server:", e.message); process.exit(1); });   // e.g. the port is taken: stop, don't linger
server.listen(PORT, "127.0.0.1", () => console.log(`Review app: http://localhost:${PORT}  (projects in ${PROJ})`));
