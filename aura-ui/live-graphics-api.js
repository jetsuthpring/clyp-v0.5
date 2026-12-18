// Clyp's live graphic sizes and places (the owner 2026-11-10: "make the size a bit small or big my self, no need claude sent edit"): a motion
// graphic made bigger or smaller on the Preview timeline is shown at once (the player plays the composition itself over the
// video) and saved here, in the project's live-graphics.json. tools/live_graphics.py puts the sizes into the composition the
// preview was made from (one marked <style> block in its index.html), so every later render has them. The engine never reads
// this file and is never changed.
//
//   GET  /aurai/live/<id>/graphics          {rev, g: {"<event id>": {s, d, o, t0, els}}, rendered, comp, w, h, els}
//   PUT  /aurai/live/<id>/graphics          this page only: {g}; saved with a new rev, then written into the composition
//   GET  /aurai/live/<id>/palette[?source=light|surface|skin]   the footage's own colours by job (tools/footage_palette.py, cached)
//   GET  /aurai/live/<id>/comp/<path>       a file of that composition (its index.html, assets, aura-lib), for the player
"use strict";
const fs = require("fs"), path = require("path"), { execFile } = require("child_process");

const ROOT = __dirname, PKG = path.join(ROOT, "..");
const STUDIO = process.env.STUDIO_HOME || path.join(PKG, ".studio-data");
const TOOL = path.join(ROOT, "tools", "live_graphics.py");
const pdir = id => path.join(STUDIO, "projects", id);
const readJ = (f, d) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return d; } };
const out = (res, st, b) => { res.writeHead(st, { "Content-Type": "application/json", "Cache-Control": "no-store" }); res.end(JSON.stringify(b)); };
const num = (v, a, b) => typeof v === "number" && isFinite(v) && v >= a && v <= b;
const r3 = v => Math.round(v * 1000) / 1000;

// the composition behind the preview on screen: the first folder of preview.json's video, if it has an index.html, else the page the
// style built it from outside the project (preview.json "build", e.g. .home/videos/<name>) when that page is this preview's: same
// length and same shape. Without it a preview is only a video, and nothing on it can be picked, moved, resized or hidden live
// (the owner 2026-11-27: "i cant move aroudn ... its selecting the wrong one")
function builtFrom(b, video) {
  try {
    const html = fs.readFileSync(path.join(b, "index.html"), "utf8"), r = /<[^>]*data-composition-id="[^"]*"[^>]*>/.exec(html); if (!r) return false;
    const a = k => +((new RegExp(`data-${k}="([\\d.]+)"`).exec(r[0]) || [])[1] || 0), cw = a("width"), ch = a("height"), cd = a("duration");
    let v; try { v = JSON.parse(require("child_process").execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration:stream=width,height", "-select_streams", "v:0", "-of", "json", video], { timeout: 8000 }).toString()); } catch { return false; }
    const s = (v.streams || [])[0] || {}, vd = +(v.format || {}).duration || 0;
    return cw > 0 && ch > 0 && s.width > 0 && Math.abs(cw / ch - s.width / s.height) < 0.02 && (!cd || Math.abs(cd - vd) < 0.35);
  } catch { return false; }
}
const builtSeen = new Map();
function comp(dir) {
  const pv = readJ(path.join(dir, "preview.json"), {}) || {}, v = String(pv.video || ""), first = v.includes("/") ? v.split("/")[0] : "";
  if (first && !first.startsWith(".")) { const d = path.join(dir, first); if (fs.existsSync(path.join(d, "index.html"))) return { name: first, dir: d, video: path.join(dir, v) }; }
  const b = typeof pv.build === "string" && path.isAbsolute(pv.build) ? path.resolve(pv.build) : "", video = v ? path.join(dir, v) : "";
  if (!b || !video || !fs.existsSync(path.join(b, "index.html")) || !fs.existsSync(video)) return null;
  let k = b + "|" + video; try { k += "|" + fs.statSync(video).mtimeMs; } catch {}
  if (!builtSeen.has(k)) builtSeen.set(k, builtFrom(b, video));
  return builtSeen.get(k) ? { name: path.basename(b), dir: b, video } : null;
}
// cuts: parts of the video taken out live (the owner 2026-11-10: "everything should be fixable live, crop, volume, cut, size"), [[from, to], ...]
// in the preview's own seconds. The player skips them; tools/live_cuts.py takes them out of the exported file
// z: zooms changed live, {"<key>": {sel: "#camwrap", t0, dur, a, b}} (see tools/live_graphics.py), and zooms placed live (below)
// a template's zoom may also be moved (ot0 = where the style put it, odur), eased (smooth | snap), given a focus point (ox, oy: % of
// the frame, reset at t1) or deleted (del: scale 1). u: a zoom the creator placed from the Zooms panel (the owner 2026-12-04):
// {u: 1, kind: in | out | punch | push, sel, t0, t1, amt: how far in, ease, ox, oy}. Both played by v2/clyp-zoom.js, live and in Export
const ZMK = new Set(["in", "out", "punch", "push"]), ZEASE = new Set(["smooth", "snap"]);
function cleanZ(o) {
  const z = {}; if (!o || typeof o !== "object") return z;
  for (const [k, x] of Object.entries(o).slice(0, 300)) {
    if (!/^[A-Za-z0-9_-]{1,60}$/.test(k) || !x || !/^#[A-Za-z][A-Za-z0-9_-]{0,59}$/.test(x.sel || "") || !num(x.t0, 0, 36000)) continue;
    const ex = { ...(ZEASE.has(x.ease) ? { ease: x.ease } : {}), ...(num(x.ox, 0, 100) ? { ox: Math.round(x.ox) } : {}), ...(num(x.oy, 0, 100) ? { oy: Math.round(x.oy) } : {}) };
    if (x.u) { if (ZMK.has(x.kind) && num(x.t1, 0, 36000) && x.t1 > x.t0 && num(x.amt, 1, 3)) z[k] = { u: 1, kind: x.kind, sel: x.sel, t0: r3(x.t0), t1: r3(x.t1), amt: r3(x.amt), ...ex }; continue; }
    if (!num(x.a, 0.5, 3) || !num(x.b, 0.5, 3)) continue;
    z[k] = { sel: x.sel, t0: r3(x.t0), dur: num(x.dur, 0, 600) ? r3(x.dur) : 0, a: r3(x.a), b: r3(x.b), ...(num(x.oa, 0.5, 3) && num(x.ob, 0.5, 3) ? { oa: r3(x.oa), ob: r3(x.ob) } : {}),   // oa/ob: as the style built it
      ...(num(x.ot0, 0, 36000) ? { ot0: r3(x.ot0) } : {}), ...(num(x.odur, 0, 600) ? { odur: r3(x.odur) } : {}), ...(num(x.t1, 0, 36000) ? { t1: r3(x.t1) } : {}), ...(x.del ? { del: 1 } : {}), ...ex };
  }
  return z;
}
// w: caption words changed live (the owner 2026-11-14: "stil cant fix or click the text"), {"<event id>": {el: "<caption box id>", text, t0}}
function cleanW(o) {
  const w = {}; if (!o || typeof o !== "object") return w;
  for (const [k, x] of Object.entries(o).slice(0, 600)) if (/^[A-Za-z0-9._:-]{1,80}$/.test(k) && x && /^[A-Za-z][A-Za-z0-9_-]{0,59}$/.test(x.el || "") && typeof x.text === "string" && x.text.trim() && x.text.length <= 400)
    w[k] = { el: x.el, text: x.text.replace(/\s+/g, " ").trim(), ...(num(x.t0, 0, 36000) ? { t0: r3(x.t0) } : {}) };
  return w;
}
// tm: text / caption / graphic blocks moved or trimmed live on the timeline (the owner 2026-11-14: "we can edit live on timeline. trim cut ect"),
// {"<event id>": {els: [box ids], w0, w1: the times Claude built, t0, t1: the times now}}
function cleanTm(o) {
  const m = {}; if (!o || typeof o !== "object") return m;
  for (const [k, x] of Object.entries(o).slice(0, 600)) {
    if (!/^[A-Za-z0-9._:-]{1,80}$/.test(k) || !x || !Array.isArray(x.els)) continue;
    const els = [...new Set(x.els.filter(v => typeof v === "string" && /^[A-Za-z][A-Za-z0-9_-]{0,59}$/.test(v)))].slice(0, 40);
    if (!els.length || ![x.w0, x.w1, x.t0, x.t1].every(v => num(v, 0, 36000)) || x.w1 - x.w0 < 0.02 || x.t1 - x.t0 < 0.02) continue;
    m[k] = { els, w0: r3(x.w0), w1: r3(x.w1), t0: r3(x.t0), t1: r3(x.t1) };
  }
  return m;
}
// k: colours picked live for a piece (the owner 2026-11-16), {"<key>": {els: [box ids], t: "#RRGGBB" text, a: "#RRGGBB" accent, t0}}
function cleanK(o) {
  const m = {}; if (!o || typeof o !== "object") return m;
  for (const [k, x] of Object.entries(o).slice(0, 600)) {
    if (!/^[A-Za-z0-9_-]{1,60}$/.test(k) || !x || !Array.isArray(x.els)) continue;
    const els = [...new Set(x.els.filter(v => typeof v === "string" && /^[A-Za-z][A-Za-z0-9_-]{0,59}$/.test(v)))].slice(0, 400);
    const t = /^#[0-9A-Fa-f]{6}$/.test(x.t || "") ? x.t.toUpperCase() : "", a = /^#[0-9A-Fa-f]{6}$/.test(x.a || "") ? x.a.toUpperCase() : "";
    if (!els.length || (!t && !a)) continue;
    m[k] = { els, ...(t ? { t } : {}), ...(a ? { a } : {}), ...(num(x.t0, 0, 36000) ? { t0: r3(x.t0) } : {}) };
  }
  return m;
}
// sp: split points made at the playhead on a caption, text or graphic (the owner 2026-11-27, Split on every track), {"<event id>": [t, ...]}
// in the times Claude built it; off: pieces of one deleted live, {"<event id>": {els: [box ids], wins: [[from, to], ...]}} in those same
// built times. Hidden at once in the player, and tools/live_graphics.py hides them on the page's own timeline for every render (Export)
function cleanSp(o) {
  const m = {}; if (!o || typeof o !== "object") return m;
  for (const [k, a] of Object.entries(o).slice(0, 600)) {
    if (!/^[A-Za-z0-9._:-]{1,80}$/.test(k) || !Array.isArray(a)) continue;
    const L = [...new Set(a.filter(v => num(v, 0, 36000)).map(r3))].sort((x, y) => x - y).slice(0, 60); if (L.length) m[k] = L;
  }
  return m;
}
// tr: transitions added on the timeline (the owner 2026-12-03, CapCut): {"<key>": {t, kind, d}}, played live (v2/clyp-trans.js) and
// written into the composition by tools/live_graphics.py, so Export renders them
const TRK = new Set(["flash", "black", "white", "zoom", "blur", "whip", "zoomout", "slide", "slideup", "spin", "shake", "glitch", "off"]);   // = v2/clyp-trans.js; "off" = a template transition removed
function cleanTr(o) {
  const m = {}; if (!o || typeof o !== "object") return m;
  for (const [k, x] of Object.entries(o).slice(0, 300)) {
    if (!/^[A-Za-z0-9_-]{1,40}$/.test(k) || !x || !num(x.t, 0, 36000) || !TRK.has(x.kind)) continue;
    m[k] = { t: r3(x.t), kind: x.kind, d: num(x.d, 0.1, 3) ? r3(x.d) : 0.4 };
  }
  return m;
}
function cleanOff(o) {
  const m = {}; if (!o || typeof o !== "object") return m;
  for (const [k, x] of Object.entries(o).slice(0, 600)) {
    if (!/^[A-Za-z0-9._:-]{1,80}$/.test(k) || !x || !Array.isArray(x.els) || !Array.isArray(x.wins)) continue;
    const els = [...new Set(x.els.filter(v => typeof v === "string" && /^[A-Za-z][A-Za-z0-9_-]{0,59}$/.test(v)))].slice(0, 40);
    const wins = x.wins.filter(w => Array.isArray(w) && w.length === 2 && num(w[0], -5, 36000) && num(w[1], -5, 36000) && w[1] - w[0] >= 0.02).map(w => [r3(w[0]), r3(w[1])]).slice(0, 60);
    if (els.length && wins.length) m[k] = { els, wins };
  }
  return m;
}
function cleanCuts(a) {
  const L = a.filter(x => Array.isArray(x) && x.length === 2 && num(x[0], 0, 36000) && num(x[1], 0, 36000) && x[1] - x[0] >= 0.05).map(x => [r3(x[0]), r3(x[1])]).sort((x, y) => x[0] - y[0]), out = [];
  for (const x of L.slice(0, 300)) { const p = out[out.length - 1]; if (p && x[0] <= p[1] + 0.01) p[1] = Math.max(p[1], x[1]); else out.push(x); }
  return out;
}
function clean(b) {
  const g = {};
  for (const [k, x] of Object.entries(b && b.g && typeof b.g === "object" ? b.g : {}).slice(0, 200)) {
    if (!/^[A-Za-z0-9_-]{1,60}$/.test(k) || !x) continue;
    // s: the size (1 = as built); d: where it was moved to on the video, in the composition's pixels (the owner 2026-11-10: "adjust place")
    const s = num(x.s, 0.3, 2.5) && Math.abs(x.s - 1) >= 0.005 ? r3(x.s) : null;
    const d = Array.isArray(x.d) && x.d.length === 2 && x.d.every(v => num(v, -20000, 20000)) && x.d.some(v => Math.abs(v) >= 0.5) ? x.d.map(v => Math.round(v * 10) / 10) : null;
    // c: the crop, {piece id: [top, right, bottom, left]} in the piece's own pixels (the owner 2026-11-10: "crop ... live")
    const c = {}; if (x.c && typeof x.c === "object") for (const [i, q] of Object.entries(x.c).slice(0, 400)) if (/^[A-Za-z][A-Za-z0-9_-]{0,59}$/.test(i) && Array.isArray(q) && q.length === 4 && q.every(v => num(v, -20000, 20000))) c[i] = q.map(v => Math.round(v * 10) / 10);
    const hasC = Object.keys(c).length > 0;
    if (s == null && !d && !hasC) continue;
    const e = {}; if (s != null) e.s = s; if (d) e.d = d; if (hasC) e.c = c;
    // els: the composition pieces it is, when they aren't simply its id (all caption chunks, the hook pictures, a shared marker)
    if (Array.isArray(x.els)) { const els = [...new Set(x.els.filter(v => typeof v === "string" && /^[A-Za-z][A-Za-z0-9_-]{0,59}$/.test(v)))].slice(0, 400); if (els.length) e.els = els; }
    if (Array.isArray(x.o) && x.o.length === 2 && x.o.every(v => num(v, -20000, 20000))) e.o = x.o.map(v => Math.round(v * 10) / 10);
    if (num(x.t0, 0, 36000)) e.t0 = r3(x.t0);
    // f: moved onto the person, so drawn in front of the template's cut-out of them (Depth UI), never hidden behind the body (2026-12-05)
    if (x.f === 1 && (d || s != null)) e.f = 1;
    g[k] = e;
  }
  return g;
}
function body(req, max) { return new Promise((ok, no) => { let s = ""; req.on("data", d => { s += d; if (s.length > max) { no(new Error("too big")); req.destroy(); } }); req.on("end", () => ok(s)); req.on("error", no); }); }
const patch = id => new Promise(ok => execFile("python3", [TOOL, id, "--json"], { timeout: 30000, env: { ...process.env, STUDIO_HOME: STUDIO } }, (e, so, se) => ok(e ? { error: String(se || e.message).slice(-300) } : readJ0(so))));
const readJ0 = s => { try { return JSON.parse(s); } catch { return {}; } };

// what the preview on screen already shows: the sizes saved last before it was rendered. A rebuild rewrites index.html without
// them (the style's own engine writes it); a preview rendered after that has none, which is remembered in .live-graphics-seen.json
function rendered(dir, L, c, wiped, htmlAt) {
  let t = 0; try { t = fs.statSync(c.video).mtimeMs; } catch {}
  const sf = path.join(dir, ".live-graphics-seen.json"), seen = readJ(sf, {});
  if (seen.video === c.video && seen.mtime === t) return { ...(seen.g || {}), "~z": seen.z || {}, "~w": seen.w || {}, "~tm": seen.tm || {}, "~k": seen.k || {} };
  if (wiped && t >= htmlAt - 1000) { try { fs.writeFileSync(sf, JSON.stringify({ video: c.video, mtime: t, g: {}, z: {}, w: {}, tm: {}, k: {} })); } catch {} return { "~z": {}, "~w": {}, "~tm": {}, "~k": {} }; }
  const h = (L.hist || []).filter(x => x && x.at <= t).pop();
  return h ? { ...(h.g || {}), "~z": h.z || {}, "~w": h.w || {}, "~tm": h.tm || {}, "~k": h.k || {} } : { "~z": {}, "~w": {}, "~tm": {}, "~k": {} };
}
function info(id, dir, c) {
  const L = readJ(path.join(dir, "live-graphics.json"), { rev: 0, g: {} });
  let w = 1920, h = 1080, els = [], wiped = false, htmlAt = 0;
  try {
    const html = fs.readFileSync(path.join(c.dir, "index.html"), "utf8");
    const r = /id="root"[^>]*?data-width="(\d+)"[^>]*?data-height="(\d+)"/.exec(html) || /data-width="(\d+)"[^>]*?data-height="(\d+)"/.exec(html);
    if (r) { w = +r[1]; h = +r[2]; }
    els = [...new Set([...html.matchAll(/\bid="([A-Za-z0-9_-]{1,60})"/g)].map(m => m[1]))];
    const mk = /<!-- clyp-live-graphics rev=(\d+)/.exec(html), want = +L.rev || 0;
    wiped = !mk && (Object.keys(L.g || {}).length > 0 || Object.keys(L.z || {}).length > 0 || Object.keys(L.w || {}).length > 0 || Object.keys(L.tm || {}).length > 0 || Object.keys(L.k || {}).length > 0 || Object.keys(L.off || {}).length > 0 || Object.keys(L.tr || {}).length > 0); htmlAt = fs.statSync(path.join(c.dir, "index.html")).mtimeMs;
    const SL = readJ(path.join(dir, "live-slip.json"), {}), brev = +SL.rev || 0, bmk = /<!-- clyp-broll rev=(\d+)/.exec(html);
    const bWant = Object.keys(SL.edits || {}).length + Object.keys(SL.added || {}).length > 0;          // the creator's B-roll changes (live_slip.py)
    if ((mk ? +mk[1] : 0) !== want && (want || mk)) patch(id);                  // a rebuild rewrote index.html: put the sizes back
    else if (bWant ? !bmk || +bmk[1] !== brev : !!bmk) patch(id);              // ... or the B-roll changes
  } catch {}
  return { rev: +L.rev || 0, g: L.g || {}, z: L.z || {}, words: L.w || {}, tm: L.tm || {}, k: L.k || {}, sp: L.sp || {}, off: L.off || {}, tr: L.tr || {}, cuts: L.cuts || [], rendered: rendered(dir, L, c, wiped, htmlAt), comp: c.name, w, h, els };
}

// the colours of the footage itself (the owner 2026-11-16: "they are pickting everything strategically base on the footage"): tools/
// footage_palette.py reads the project's own video once (12 frames) and builds one palette by job: vibrant accent (key words), dark
// accent (shapes), light and dark grounds (tinted, never pure white or black). Saved in the project's footage-palette.json, one entry
// per source ("auto", or "light" / "surface" / "skin" when the creator taps another source the script saw). Method: COLOUR-LOGIC.md
const PAL = path.join(ROOT, "tools", "footage_palette.py"), palRun = new Map();
function palette(id, dir, src) {
  const f = path.join(dir, "footage-palette.json"), all = readJ(f, {}) || {};
  if (all[src] && all[src].palette) return Promise.resolve(all[src]);
  const k = id + "|" + src; if (palRun.has(k)) return palRun.get(k);
  let v = path.join(dir, "proxy.mp4"); if (!fs.existsSync(v)) v = String((readJ(path.join(dir, "project.json"), {}) || {}).source || "");
  if (!v || !fs.existsSync(v)) return Promise.reject(new Error("no video"));
  const run = new Promise((ok, no) => execFile("python3", ["-I", PAL, v, "--source", src], { timeout: 90000, maxBuffer: 4e6 }, (e, so) => {
    palRun.delete(k); if (e) return no(e);
    let r; try { r = JSON.parse(so); } catch (x) { return no(x); }
    const now = readJ(f, {}) || {}; now[src] = r; const tmp = f + ".tmp-" + process.pid; fs.writeFileSync(tmp, JSON.stringify(now, null, 1)); fs.renameSync(tmp, f); ok(r);
  }));
  palRun.set(k, run); return run;
}

// a page made of scene pages (HyperFrames sub-compositions, <div data-composition-src="compositions/x.html" data-start=...>): the render
// engine mounts each scene in its box and nests its timeline at the box's start. The player gets the page with that done, or every B-roll
// and picture scene is missing whenever the live page shows (the owner 2026-11-27: a trimmed B-roll went black). The page on disk is not changed.
function mountScenes(html, dir) {
  if (!/data-composition-src=/.test(html)) return html;
  const S = [], css = [];
  const out = html.replace(/(<div\b[^>]*\bdata-composition-src="([^"]+)"[^>]*>)(\s*<\/div>)/g, (all, open, src, close) => {
    const f = path.resolve(dir, src); if (!f.startsWith(dir + path.sep) || !fs.existsSync(f)) return all;
    const a = k => (new RegExp(`\\bdata-${k}="([^"]*)"`).exec(open) || [])[1], hid = (/\bid="([A-Za-z][\w-]*)"/.exec(open) || [])[1], cid = a("composition-id");
    const st = +a("start") || 0, du = +a("duration") || 0, w = +a("width") || 0, h = +a("height") || 0;
    let m; try { m = /<template[^>]*>([\s\S]*?)<\/template>/i.exec(fs.readFileSync(f, "utf8")); } catch {} if (!m || !hid || !cid) return all;
    const rid = hid + "-root";                                            // its own root, not a second #root
    const body = m[1].replace(/\bid="root"/g, `id="${rid}"`).replace(/#root\b/g, "#" + rid)
      .replace(/(<(?:video|audio|img|div)\b[^>]*\bdata-start=")([\d.]+)(")/g, (x, p0, v, q) => p0 + (st + +v).toFixed(4) + q);      // its clips on the main clock
    S.push([hid, cid, st, du]); if (w && h) css.push(`#${hid}{width:${w}px;height:${h}px}`);
    return open + body + close.trim();
  });
  if (!S.length) return html;
  const js = `<style id="clyp-scenes-size">${css.join("")}</style><script id="clyp-scenes">(function(){var S=${JSON.stringify(S)};function go(){var m=window.__timelines&&window.__timelines.main;if(!m||go.d)return;go.d=1;`
    + `S.forEach(function(x){var h=document.getElementById(x[0]),c=window.__timelines[x[1]];if(!h)return;if(c&&c!==m){try{c.paused(false);m.add(c,x[2]);}catch(e){}}`
    + `m.set(h,{visibility:"hidden"},0);m.set(h,{visibility:"visible"},x[2]);if(x[3])m.set(h,{visibility:"hidden"},x[2]+x[3]);});}window.__clypScenesGo=go;go();`
    + `document.addEventListener("DOMContentLoaded",go);window.addEventListener("load",go);})();</script>`;
  // before the live retimes run (they move a trimmed scene's own times too)
  return out.includes("<!-- clyp-live-go -->") ? out.replace("<!-- clyp-live-go -->", js + "<!-- clyp-live-go -->") : /<\/body>/i.test(out) ? out.replace(/<\/body>/i, js + "</body>") : out + js;
}

module.exports = function liveGraphics(req, res, p, isOwnPage, sendFile) {
  const m = p.match(/^\/aurai\/live\/([A-Za-z0-9._-]+)\/(graphics|palette|comp\/(.+))$/); if (!m || m[1].startsWith(".")) return false;
  const id = m[1], dir = pdir(id);
  if (!fs.existsSync(path.join(dir, "project.json"))) { out(res, 404, { error: "no such project" }); return true; }
  if (m[2] === "palette") {
    if (req.method !== "GET") { out(res, 405, { error: "no" }); return true; }
    const q = new URL(req.url, "http://x").searchParams.get("source") || "auto", src = ["auto", "light", "surface", "skin"].includes(q) ? q : "auto";
    palette(id, dir, src).then(r => out(res, 200, { source: src, picked: r.picked_source || null, why: (r.picked_source || {}).why || "", palette: r.palette || {},
      seen: (r.accent_sources_seen || []).map(x => ({ hex: x.hex, kind: x.kind, temp: x.temp })), contrast: r.contrast || {} }))
      .catch(e => out(res, 500, { error: String(e.message || e).slice(0, 200) }));
    return true;
  }
  const c = comp(dir);
  if (m[2] === "graphics") {
    const L0 = () => readJ(path.join(dir, "live-graphics.json"), { rev: 0 });
    if (req.method === "GET") { out(res, 200, c ? info(id, dir, c) : { rev: +L0().rev || 0, g: {}, cuts: L0().cuts || [], rendered: {}, comp: null }); return true; }
    if (req.method !== "PUT") { out(res, 405, { error: "no" }); return true; }
    const o = req.headers.origin || req.headers.referer; if (!o || !isOwnPage(o)) { out(res, 403, { error: "no" }); return true; }
    body(req, 1e5).then(async t => {
      const b = JSON.parse(t || "{}"), f = path.join(dir, "live-graphics.json"), was = readJ(f, { rev: 0, hist: [] }), rev = Math.max(Date.now(), (+was.rev || 0) + 1), g = c ? clean(b) : {};
      const cuts = Array.isArray(b.cuts) ? cleanCuts(b.cuts) : (was.cuts || []), z = c ? (b.z ? cleanZ(b.z) : (was.z || {})) : {}, w = c ? (b.w ? cleanW(b.w) : (was.w || {})) : {}, tm = c ? (b.tm ? cleanTm(b.tm) : (was.tm || {})) : {}, k = c ? (b.k ? cleanK(b.k) : (was.k || {})) : {};
      const sp = c ? (b.sp ? cleanSp(b.sp) : (was.sp || {})) : {}, off = c ? (b.off ? cleanOff(b.off) : (was.off || {})) : {}, tr = c ? (b.tr ? cleanTr(b.tr) : (was.tr || {})) : {};
      const hist = [...(Array.isArray(was.hist) ? was.hist : []), { rev, at: Date.now(), g, z, w, tm, k, sp, off, tr }].slice(-40);
      const s = { rev, by: "Clyp live graphic sizes, crops, zooms, cuts, caption words, block times, colours, splits, deleted pieces and transitions (aura-ui/live-graphics-api.js)", g, z, w, tm, k, sp, off, tr, cuts, hist };
      const tmp = f + ".tmp-" + process.pid; fs.writeFileSync(tmp, JSON.stringify(s, null, 1)); fs.renameSync(tmp, f);
      if (!c) { out(res, 200, { rev, g: {}, cuts, rendered: {}, comp: null }); return; }
      const r = await patch(id); out(res, 200, { ...info(id, dir, c), patched: r });
    }).catch(e => out(res, 400, { error: String(e.message) }));
    return true;
  }
  if (req.method !== "GET" && req.method !== "HEAD") { out(res, 405, { error: "no" }); return true; }
  if (!c) { res.writeHead(404); res.end(); return true; }
  const rel = m[3], f = path.resolve(c.dir, rel);
  if (rel.split("/").some(s => s === ".." || s.startsWith(".")) || !f.startsWith(c.dir + path.sep)) { res.writeHead(404); res.end(); return true; }
  let ok = false; try { ok = fs.statSync(f).isFile(); } catch {}
  if (!ok) { res.writeHead(404); res.end(); return true; }
  // the composition's own page: the render engine gives it window.__timelines before its script runs; the player has to do the same,
  // or a composition that only writes window.__timelines["main"] (raw yap 1-2) stops there and nothing on it can be picked or moved
  if (f === path.join(c.dir, "index.html")) {
    const html = mountScenes(fs.readFileSync(f, "utf8"), c.dir), pre = "<script>window.__timelines = window.__timelines || {};</script>";
    const out2 = /<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, h => h + pre) : pre + html;
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache" }); res.end(req.method === "HEAD" ? undefined : out2); return true;
  }
  sendFile(req, res, f); return true;
};
