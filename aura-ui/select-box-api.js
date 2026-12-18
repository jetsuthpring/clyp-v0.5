// Where a picked timeline item sits on the video (the owner 2026-11-12: "when i click these i still dont know which is this, its not
// selecting on the video"). Captions, picture cards and tables are burnt into the render, so the page can't ask the composition
// where they are. This finds them from the pixels, for every template:
//   overlay(t) = edited frame - original footage frame (review/original_720.mp4, same clock: what the edit added at t)
//   the item  = what the overlay shows inside its time and not just after it (or just before, at the end of the video)
// The biggest patch of that is the item; its box goes back as fractions of the frame.
//   GET /aurai/selbox/<id>?t0=&t1=[&kind=text][&src=<project-relative video>]   (kind=text: a caption, headline or bar; &ref=t0:t1,... other captions, for the line they sit on)   -> {box: [x, y, w, h] | null, why}
"use strict";
const fs = require("fs"), path = require("path"), { execFile } = require("child_process");
const W = 288;                                         // analysis width (height from the video's shape)
const CACHE = new Map();

function frame(file, t, w, h) {
  return new Promise(ok => execFile("ffmpeg", ["-v", "error", "-ss", String(Math.max(0, t)), "-i", file, "-frames:v", "1",
    "-vf", `scale=${w}:${h},format=gray`, "-f", "rawvideo", "-"], { encoding: "buffer", maxBuffer: 1 << 22, timeout: 20000 },
    (e, out) => ok(!e && out && out.length >= w * h ? out.subarray(0, w * h) : null)));
}
function size(file) {
  return new Promise(ok => execFile("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height:format=duration",
    "-of", "json", file], { timeout: 10000 }, (e, out) => { try { const j = JSON.parse(out); ok({ w: j.streams[0].width, h: j.streams[0].height, d: +j.format.duration || 0 }); } catch { ok(null); } }));
}
// the biggest connected patch of the mask (after a small grow so letters join), plus the patches on its line (a caption's other words)
function biggest(m, w, h, text, line) {
  const g = new Uint8Array(w * h), R = 4;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (m[y * w + x])
    for (let dy = -R; dy <= R; dy++) for (let dx = -R - 1; dx <= R + 1; dx++) { const X = x + dx, Y = y + dy; if (X >= 0 && Y >= 0 && X < w && Y < h) g[Y * w + X] = 1; }
  const seen = new Uint8Array(w * h), all = [];
  for (let i = 0; i < w * h; i++) {
    if (!g[i] || seen[i]) continue;
    const st = [i]; seen[i] = 1; let real = 0, x0 = w, y0 = h, x1 = 0, y1 = 0;
    while (st.length) { const j = st.pop(), x = j % w, y = (j / w) | 0; if (m[j]) real++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      for (const k of [j - 1, j + 1, j - w, j + w]) if (k >= 0 && k < w * h && g[k] && !seen[k] && Math.abs((k % w) - x) <= 1) { seen[k] = 1; st.push(k); } }
    all.push({ real, x0, y0, x1, y1 });
  }
  if (!all.length) return null;
  all.sort((a, b) => b.real - a.real);
  // a caption is one short line: prefer patches no taller than that, so a card landing at the same moment isn't picked instead
  const tall = all.filter(c => c.y1 - c.y0 + 1 > 0.09 * h && c.real >= 0.3 * all[0].real);
  const inside = c => tall.some(T => c.x0 >= T.x0 - 2 && c.x1 <= T.x1 + 2 && c.y0 >= T.y0 - 2 && c.y1 <= T.y1 + 2);   // words on a card belong to the card
  const pool = text ? all.filter(c => c.y1 - c.y0 + 1 <= 0.09 * h && !inside(c)) : all;
  let top = (pool.length ? pool : all)[0];
  if (text && line != null && pool.length > 1) {                       // the caption line this video uses (learned from its other captions)
    const cy = c => (c.y0 + c.y1) / 2 / h, ok = pool.filter(c => c.real >= 0.12 * pool[0].real);
    top = ok.sort((a, b) => Math.abs(cy(a) - line) - Math.abs(cy(b) - line))[0] || top;
  }
  const b = { ...top };
  if (text && line != null) for (const c of pool) { const cy = (c.y0 + c.y1) / 2 / h;      // every piece of words on that line (faint letters split it up)
    if (c !== top && Math.abs(cy - line) < 0.035 && Math.abs(cy - (top.y0 + top.y1) / 2 / h) < 0.035) { b.x0 = Math.min(b.x0, c.x0); b.x1 = Math.max(b.x1, c.x1); b.y0 = Math.min(b.y0, c.y0); b.y1 = Math.max(b.y1, c.y1); } }
  for (const c of (pool.length ? pool : all)) { if (c === top) continue;                                     // same line, near it, not a speck
    const ov = Math.min(b.y1, c.y1) - Math.max(b.y0, c.y0), hh = Math.min(b.y1 - b.y0, c.y1 - c.y0) + 1;
    const gap = Math.max(c.x0 - b.x1, b.x0 - c.x1);
    if (c.real >= 0.08 * top.real && ov >= 0.5 * hh && gap <= 0.12 * w) { b.x0 = Math.min(b.x0, c.x0); b.x1 = Math.max(b.x1, c.x1); b.y0 = Math.min(b.y0, c.y0); b.y1 = Math.max(b.y1, c.y1); }
  }
  return b;
}
async function locate(proj, src, t0, t1, text, line) {
  const orig = path.join(proj, "review", "original_720.mp4");
  if (!fs.existsSync(orig) || !fs.existsSync(src)) return { box: null, why: "no original footage to compare with" };
  const s = await size(src); if (!s) return { box: null, why: "can't read the video" };
  const w = W, h = Math.round(W * s.h / s.w / 2) * 2, d = s.d || 1e9;
  const tm = Math.min(t1 - 0.04, t0 + Math.min(0.6, Math.max(0.12, (t1 - t0) / 2)));
  // what it is: different from just before it AND just after it (a caption's neighbours, a card before it lands and after it flies off)
  const others = [t0 - 0.3 > 0 ? t0 - 0.3 : null, t1 + 0.3 < d - 0.1 ? t1 + 0.3 : null].filter(v => v != null);
  const [Em, Om, ...rest] = await Promise.all([frame(src, tm, w, h), frame(orig, tm, w, h), ...others.flatMap(t => [frame(src, t, w, h), frame(orig, t, w, h)])]);
  if (!Em || !Om) return { box: null, why: "can't read the frames" };
  const pairs = []; for (let k = 0; k < rest.length; k += 2) if (rest[k] && rest[k + 1]) pairs.push([rest[k], rest[k + 1]]);
  const m = new Uint8Array(w * h); let on = 0;
  for (let i = 0; i < w * h; i++) {
    const a = Em[i] - Om[i]; if (Math.abs(a) <= 14) continue;
    // the edit changed here (dE) more than the footage under it moved (dO): an opaque table over a moving person changes nothing in E
    let ok = true; for (const [E, O] of pairs) { const dE = Math.abs(Em[i] - E[i]), dO = Math.abs(Om[i] - O[i]); if (dE <= 22 || dE <= dO + 16) { ok = false; break; } }
    if (ok) { m[i] = 1; on++; }
  }
  if (on < w * h * 0.0004) return { box: null, why: "nothing of it on screen here" };
  const b = biggest(m, w, h, text, line); if (!b) return { box: null, why: "nothing found" };
  const box = [b.x0 / w, b.y0 / h, (b.x1 - b.x0 + 1) / w, (b.y1 - b.y0 + 1) / h].map(v => Math.round(v * 1000) / 1000);
  if (box[2] * box[3] > 0.8) return { box: null, why: "covers the whole frame" };
  return { box, why: "ok", at: tm };
}

module.exports = function selbox(req, res, p, studio) {
  const m = p.match(/^\/aurai\/selbox\/([A-Za-z0-9_-]+)$/); if (!m) return false;
  const out = (st, b) => { res.writeHead(st, { "Content-Type": "application/json", "Cache-Control": "no-store" }); res.end(JSON.stringify(b)); };
  const u = new URL(req.url, "http://x"), t0 = +u.searchParams.get("t0"), t1 = +u.searchParams.get("t1");
  if (!isFinite(t0) || !isFinite(t1) || t1 <= t0) { out(400, { box: null, why: "bad times" }); return true; }
  const proj = path.join(studio, "projects", m[1]); let rel = u.searchParams.get("src") || "";
  if (!rel) { try { rel = JSON.parse(fs.readFileSync(path.join(proj, "preview.json"), "utf8")).video || ""; } catch {} }
  const src = path.resolve(proj, rel);
  if (!rel || !src.startsWith(proj + path.sep)) { out(404, { box: null, why: "no preview" }); return true; }
  let st; try { st = fs.statSync(src); } catch { out(404, { box: null, why: "no preview" }); return true; }
  const text = u.searchParams.get("kind") === "text", key = `${src}|${st.mtimeMs}|${t0}|${t1}|${text}`;
  const one = (a, b, line) => { const k = `${src}|${st.mtimeMs}|${a}|${b}|${text}|${line == null ? "" : line.toFixed(3)}`;
    if (!CACHE.has(k)) { if (CACHE.size > 400) CACHE.clear(); CACHE.set(k, locate(proj, src, a, b, text, line)); } return CACHE.get(k); };
  // ref=t0:t1,... other captions of this video: where they sit is the caption line, so a card landing at the same moment loses
  const refs = text ? (u.searchParams.get("ref") || "").split(",").map(x => x.split(":").map(Number)).filter(r => r.length === 2 && r[1] > r[0] && isFinite(r[0])).slice(0, 4) : [];
  (refs.length ? Promise.all(refs.map(([a, b]) => one(a, b))).then(rs => { const ys = rs.filter(r => r && r.box).map(r => r.box[1] + r.box[3] / 2).sort((a, b) => a - b);
      return one(t0, t1, ys.length ? ys[ys.length >> 1] : null); }) : one(t0, t1))
    .then(r => out(200, r), () => out(500, { box: null, why: "failed" }));
  return true;
};
