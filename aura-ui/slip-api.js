// Slip edits on the Edit timeline (the owner 2026-11-14: "every b-roll we can adjust the place by our selves ... without ruining the train
// and cuts that AI has made"). A B-roll block keeps its place and length; dragging it slides the footage under it (its in-point).
// tools/live_slip.py does the work: it finds where each B-roll piece came from (its line in the composition's cut log, or a
// longer file), cuts that one piece again from the new in-point with the cut's own settings, and keeps the slide in the
// project's live-slip.json and in the cut log line itself (marked as the creator's own choice). Nothing goes to Claude and nothing
// is rendered: the Edit tab plays the composition over the video, and the final render has it.
//
//   GET  /aurai/slip/<id>                       {comp, fps, clips: [{el, src, start, dur, mode, clip, at, len, ai, by, live}]}
//   POST /aurai/slip/<id>                       this page only: {action: "proxy", el} -> {url, from, to}
//                                                              {action: "set", el, in} | {action: "reset", el} -> the list again
//   GET  /aurai/slip/<id>/proxy/<file>          the small scrub copy of a clip (<project>/slip/)
//   B-roll as clips (2026-11-14: "all the b roll cut clip should be separated and show the trim ... or add my own"):
//   POST {action: "edit", el, start?, dur?, in?, src?}   move / trim / swap one of Claude's B-roll (src: a file of this video's media)
//        {action: "remove" | "unremove" | "restore", el}   take it out / bring it back / back to Claude's
//        {action: "add", el?, src, start, dur, in?, name?}   the creator's own clip on the B-roll row (el: an added clip's id, to change it)
//        {action: "unadd", el}                          take the creator's clip off
//        {action: "split", el, t}                       split it at t: the piece ends there, a second piece plays on (2026-11-27)
//   GET  /aurai/slip/<id>/thumb/<el>.jpg               a small still for the block (<project>/slip/)
//   POST {action: "many", items: [{el, start?, dur?, in?, gone?}]}   several at once, written once (a ripple, 2026-11-22)
//   POST {action: "put", state}                         undo / redo: back to the "snap" an earlier answer gave (2026-11-16)
"use strict";
const fs = require("fs"), path = require("path"), { execFile } = require("child_process");

const ROOT = __dirname, PKG = path.join(ROOT, "..");
const TOOL = path.join(ROOT, "tools", "live_slip.py");
const out = (res, st, b) => { res.writeHead(st, { "Content-Type": "application/json", "Cache-Control": "no-store" }); res.end(JSON.stringify(b)); };
const run = (STUDIO, args) => new Promise(ok => execFile("python3", [TOOL, ...args], { timeout: 320000, maxBuffer: 4e6, env: { ...process.env, STUDIO_HOME: STUDIO } },
  (e, so, se) => { let j = null; try { j = JSON.parse(String(so).trim().split("\n").pop()); } catch {} ok(j || { error: String(se || (e && e.message) || "no answer").trim().slice(-300) }); }));
const busy = new Map();   // one change at a time per project (a drag and a nudge right after it): later ones wait their turn
function queued(id, fn) { const p = (busy.get(id) || Promise.resolve()).then(fn, fn); busy.set(id, p.catch(() => {})); return p; }
function body(req, max) { return new Promise((ok, no) => { let s = ""; req.on("data", d => { s += d; if (s.length > max) { no(new Error("too big")); req.destroy(); } }); req.on("end", () => ok(s)); req.on("error", no); }); }

module.exports = function slipRoute(req, res, p, isOwnPage, sendFile, STUDIO) {
  const m = p.match(/^\/aurai\/slip\/([A-Za-z0-9._-]+)(?:\/proxy\/(proxy-[0-9a-f]{12}\.mp4)|\/thumb\/([A-Za-z][A-Za-z0-9_-]{0,59})\.jpg)?$/); if (!m || m[1].startsWith(".")) return false;
  const id = m[1], dir = path.join(STUDIO, "projects", id);
  if (!fs.existsSync(path.join(dir, "project.json"))) { out(res, 404, { error: "no such project" }); return true; }
  if (m[2]) {
    if (req.method !== "GET" && req.method !== "HEAD") { out(res, 405, { error: "no" }); return true; }
    const f = path.join(dir, "slip", m[2]); if (!fs.existsSync(f)) { res.writeHead(404); res.end(); return true; }
    sendFile(req, res, f); return true;
  }
  if (m[3]) {
    if (req.method !== "GET" && req.method !== "HEAD") { out(res, 405, { error: "no" }); return true; }
    run(STUDIO, [id, "thumb", m[3]]).then(j => {
      const f = j && j.thumb && /^thumb-[0-9a-f]{10}\.jpg$/.test(j.thumb) ? path.join(dir, "slip", j.thumb) : null;
      if (!f || !fs.existsSync(f)) { res.writeHead(404); res.end(); return; }
      res.setHeader && res.setHeader("Cache-Control", "max-age=60"); sendFile(req, res, f);
    });
    return true;
  }
  if (req.method === "GET") { run(STUDIO, [id, "list"]).then(j => out(res, j.error && !j.clips ? 200 : 200, j)); return true; }
  if (req.method !== "POST") { out(res, 405, { error: "no" }); return true; }
  const o = req.headers.origin || req.headers.referer; if (!o || !isOwnPage(o)) { out(res, 403, { error: "no" }); return true; }
  body(req, 200000).then(t => {
    const b = JSON.parse(t || "{}"), el = String(b.el || "");
    // undo / redo on the Edit tab (2026-11-16): the B-roll back to a state an earlier list gave ("snap")
    if (b.action === "put") {
      if (!b.state || typeof b.state !== "object" || Array.isArray(b.state)) return out(res, 400, { error: "no state" });
      return queued(id, () => run(STUDIO, [id, "put", "", JSON.stringify(b.state)])).then(j => out(res, j.error ? 400 : 200, j));
    }
    // several pieces at once (a ripple on a video made only of B-roll, 2026-11-22): [{el, start?, dur?, in?, gone?}]
    if (b.action === "many") {
      const num = v => typeof v === "number" && isFinite(v) && v >= 0 && v < 36000 ? Math.round(v * 1000) / 1000 : undefined;
      if (!Array.isArray(b.items) || !b.items.length || b.items.length > 400) return out(res, 400, { error: "which B-roll?" });
      const items = [];
      for (const x of b.items) {
        if (!x || typeof x.el !== "string" || !/^[A-Za-z][A-Za-z0-9_-]{0,59}$/.test(x.el)) return out(res, 400, { error: "which B-roll?" });
        items.push({ el: x.el, start: num(x.start), dur: num(x.dur), in: num(x.in), gone: typeof x.gone === "boolean" ? x.gone : undefined });
      }
      return queued(id, () => run(STUDIO, [id, "many", "", JSON.stringify(items)])).then(j => out(res, j.error ? 400 : 200, j));
    }
    if (t.length > 4000) return out(res, 400, { error: "too big" });
    // split at the playhead (2026-11-27): the piece ends at t, a second piece plays on from there
    if (b.action === "split") {
      if (!/^[A-Za-z][A-Za-z0-9_-]{0,59}$/.test(el) || typeof b.t !== "number" || !isFinite(b.t) || b.t <= 0 || b.t >= 36000) return out(res, 400, { error: "which B-roll?" });
      return queued(id, () => run(STUDIO, [id, "split", el, String(Math.round(b.t * 1000) / 1000)])).then(j => out(res, j.error ? 400 : 200, j));
    }
    if (b.action === "add") {
      const num = v => typeof v === "number" && isFinite(v) && v >= 0 && v < 36000 ? Math.round(v * 1000) / 1000 : undefined;
      const src = typeof b.src === "string" && b.src.length < 400 && !b.src.split("/").some(x => x === ".." || x === "") && !b.src.startsWith("/") ? b.src : undefined;
      if (el && !/^a[0-9a-f]{6,12}$/.test(el)) return out(res, 400, { error: "which clip?" });
      const arg = JSON.stringify({ start: num(b.start), dur: num(b.dur), in: num(b.in), src, name: typeof b.name === "string" ? b.name.slice(0, 120) : undefined });
      return queued(id, () => run(STUDIO, [id, "add", el, arg])).then(j => out(res, j.error ? 400 : 200, j));
    }
    if (!/^[A-Za-z][A-Za-z0-9_-]{0,59}$/.test(el)) return out(res, 400, { error: "which B-roll?" });
    const num = v => typeof v === "number" && isFinite(v) && v >= 0 && v < 36000 ? Math.round(v * 1000) / 1000 : undefined;
    const src = typeof b.src === "string" && b.src.length < 400 && !b.src.split("/").some(x => x === ".." || x === "") && !b.src.startsWith("/") ? b.src : undefined;
    // lib: a clip this video's own suggestions name (its Visuals options, a montage's clip pool), outside the project: live_slip.py checks it
    const lib = typeof b.lib === "string" && b.lib.startsWith("/") && b.lib.length < 1000 && !b.lib.split("/").includes("..") ? b.lib : undefined;
    const arg = () => JSON.stringify({ start: num(b.start), dur: num(b.dur), in: num(b.in), src, lib, name: typeof b.name === "string" ? b.name.slice(0, 120) : undefined });
    if (b.action === "edit" || b.action === "remove" || b.action === "unremove" || b.action === "restore" || b.action === "unadd")
      return queued(id, () => run(STUDIO, [id, b.action, el, arg()])).then(j => out(res, j.error ? 400 : 200, j));
    if (b.action === "proxy") return run(STUDIO, [id, "proxy", el]).then(j => out(res, j.error ? 400 : 200, j.error ? j : { ...j, url: `/aurai/slip/${encodeURIComponent(id)}/proxy/${j.file}` }));
    if (b.action === "reset") return queued(id, () => run(STUDIO, [id, "reset", el])).then(j => out(res, j.error ? 400 : 200, j));
    if (b.action === "set" && typeof b.in === "number" && isFinite(b.in) && b.in >= 0 && b.in < 36000)
      return queued(id, () => run(STUDIO, [id, "set", el, String(Math.round(b.in * 1000) / 1000)])).then(j => out(res, j.error ? 400 : 200, j));
    out(res, 400, { error: "no such action" });
  }).catch(e => out(res, 400, { error: String(e.message) }));
  return true;
};
