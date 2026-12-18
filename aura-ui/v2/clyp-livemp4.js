// Live editing for templates that build a plain video (the owner 2026-11-21: "why cant we fix live? i cant clikc on the footage as well
// its not selecting. all our clyp system should be fixable live - trim/ cut/ extend / swtich live"). Loaded after edits.js and
// clyp-slip.js (v2.js).
//
// Templates built as a web page (HyperFrames) already play live: the player shows the page itself over the video (edits.js LG,
// clyp-slip.js). A template whose engine renders an MP4 (Personal Short-Form Reels and every Python / ffmpeg engine) has no page,
// so until now a click on the video did nothing and a moved, trimmed, removed or swapped B-roll only showed after Claude rendered
// it again. This layer shows those changes at once, over the preview:
//   - a B-roll or picture moved, trimmed, extended or swapped: its own clip (visuals.json, the option it uses, from its in-point;
//     or the creator's own file) plays at its new times, full frame
//   - where a clip, picture or graphic no longer is (removed, moved away, trimmed shorter): the face, from the untouched footage
//     on the same clock (the "Original" video), muted and in sync
//   - over either, the captions of that moment (their words as edited), so the words never disappear while the change shows
//   - a graphic moved or trimmed: the preview's own frames of it play at its new times
//   - a caption's words changed (or the caption moved): that moment is covered and the new words drawn, over the B-roll that
//     is there anyway (its own clip) or the face
//   - a click on the video picks what is on screen at the playhead (low in the frame: the caption; else the graphic, then the
//     B-roll or picture), the same as clicking it on the timeline
// Every change is still a waiting edit (edits.json): "Send edits" or Export has Claude render it with the template's own engine,
// so the finished video has it in the template's real look. Nothing here writes a file.
(() => {
const R = window.__rv; if (!R) return;
const { S, EX, video, $ } = R;
const VIS = new Set(["broll", "image", "screenshot"]);
const GFX = new Set(["graphic", "headline", "animation", "panel", "insert", "definition", "logo", "text", "bar", "transition", "zoom"]);
const SKIP = new Set(["cut", "music", "sfx", "layout", "camera", "voice"]);
const IMG = /\.(jpe?g|png|webp|gif|avif|heic)(\?|$)/i;
(() => { const st = document.createElement("style"); st.textContent = `
.lmLayer{position:absolute;inset:0;z-index:4;pointer-events:none;overflow:hidden;background:#000}
.lmVid{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.lmCap{position:absolute;left:50%;bottom:9%;transform:translateX(-50%);max-width:84%;text-align:center;color:#fff;font-weight:800;font-family:Inter,system-ui,sans-serif;line-height:1.15;text-shadow:0 2px 6px rgba(0,0,0,.65),0 0 2px #000;padding:.1em .35em;white-space:pre-wrap}
.lmTag{position:absolute;top:8px;left:8px;font:600 11px/1.3 Inter,system-ui,sans-serif;background:rgba(0,0,0,.6);color:#fff;padding:3px 9px;border-radius:999px}
.lmHit{position:absolute;inset:0;z-index:5;cursor:pointer}
.lmLayer.hidden,.lmVid.hidden,.lmCap.hidden,.lmHit.hidden{display:none}`; document.head.append(st); })();
const M = { id: null, slots: [], sig: "", plan: null, pool: new Map(), lastSig: 0, loading: null };
const main = () => !R.VQ || R.VQ === "?v=main";
const L = () => EX.lm;
// on for a template with no page behind its preview (a page has its own live layer), on the edited video of the main version
const active = () => { const l = L(); return !!(l && S.man && l.LG.ready && main() && S.version === "edited" && !l.D.cmp); };
// a page-built template plays its own changes live (edits.js hides what was removed); this layer only fills in the face where a
// full-screen piece was removed, or there would be nothing under it
const pageMode = () => { const l = L(); return !!(l && l.LG.st.comp); };
const fileUrl = s => !s ? null : /^(https?:|blob:|data:)/.test(s) ? s : s.startsWith("/media/") || s.startsWith("/rv/") || s.startsWith("/aurai/") ? s
  : s.startsWith("/") || s.startsWith("~") ? `/media/${encodeURIComponent(S.id)}/abs?p=${encodeURIComponent(s)}` : `/media/${encodeURIComponent(S.id)}/` + String(s).split("/").map(encodeURIComponent).join("/");

// ---------- what this preview's slots use (visuals.json: each slot's options and the one it picked)
async function loadSlots() {
  const id = S.id; if (M.loading === id) return; M.loading = id;
  try { const r = await fetch(`/api/projects/${encodeURIComponent(id)}`, { cache: "no-store" }), j = r.ok ? await r.json() : null;      // the Studio's own answer (the player's /rv one has no visuals)
     if (S.id !== id) return; M.slots = (j && j.visuals && Array.isArray(j.visuals.slots)) ? j.visuals.slots : []; }
  catch { M.slots = []; } finally { M.id = id; M.loading = null; M.sig = ""; tick(); }
}
const slotOpt = id => { const s = M.slots.find(x => x && x.id === id); if (!s) return null; const o = Array.isArray(s.options) ? s.options[+s.pick || 0] : null; return o || null; };
// a slot's option stands for this piece only when it is the same thing: the Visuals list can be planned again after the build, and
// then the slot's pick is another picture from the one in the preview (the owner 2026-11-27: a removed archer left a stray "a good thing" pill)
const same = (a, b) => { const n = x => String(x || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim(); a = n(a); b = n(b); return !!a && !!b && (a === b || a.includes(b) || b.includes(a)); };
function optFor(e) {
  if (!e.slot) return null; const s = M.slots.find(x => x && x.id === e.slot), ops = s && Array.isArray(s.options) ? s.options.filter(Boolean) : [];
  if (!ops.length) return null; if (!ops.some(o => o.label || o.text)) return slotOpt(e.slot);      // an engine that doesn't name its options: its pick
  const p = slotOpt(e.slot); return p && same(p.label || p.text, e.text) ? p : ops.find(o => same(o.label || o.text, e.text)) || null;
}

// ---------- the plan: which stretches the layer draws, and with what
function capText(e, o) {
  const x = o["caption-lines"] || o["caption-text"]; if (x) return String(x.to).replace(/\s*\n\s*/g, " ");
  try { return L().wordsOf(e); } catch { return String(e.words || e.text || ""); }
}
function build() {
  const page = pageMode(), l = L(), evs = S.man.events || [], live = l.D.items.filter(x => x.status === "pending" || x.status === "sent");
  const by = new Map(); for (const x of live) if (x.target != null) { const o = by.get(x.target) || {}; o[x.kind] = x; by.set(x.target, o); }
  const clips = [], holes = [], bgs = [];      // bgs: the B-roll and pictures nobody changed, so a covered stretch still shows them
  for (const e of evs) {
    if (!e || e.clypAdd) continue; const o = by.get(e.id) || {}, so = e.slot ? by.get(e.slot) || {} : {};
    if (page) {
      // a B-roll or picture trimmed on the timeline: the part cut off shows what is under it, the face (the owner 2026-11-27: "the trimmed part
      // shows what's underneath"); the clip itself plays on in the page, from the right in-point
      const tm = VIS.has(e.type) ? ((l.LG.st || {}).tm || {})[e.id] : null;
      if (tm && !o.remove) { if (tm.t0 > tm.w0 + 0.02) holes.push({ t0: tm.w0, t1: tm.t0 }); if (tm.t1 < tm.w1 - 0.02) holes.push({ t0: tm.t1, t1: tm.w1 }); }
      if (!o.remove && !so["slot-remove"]) continue;
      const slip = EX.brollEls && EX.brollEls(e) !== undefined;      // a B-roll the page's own layer took out (clyp-slip.js)
      const full = e.type === "animation" || (VIS.has(e.type) && !slip) || (GFX.has(e.type) && evs.some(y => y && y.type === "layout" && /anim/i.test(String(y.text || "") + " " + String(y.layout || ""))
        && Math.min(y.t1, e.t1) - Math.max(y.t0, e.t0) > 0.5 * (e.t1 - e.t0)));
      if (full) holes.push({ t0: e.t0, t1: e.t1 }); continue;
    }
    if (VIS.has(e.type)) {
      const gone = o.remove || so["slot-remove"], mv = o.move, sw = so["slot-media"];
      // (only its own clip: the preview's frames of that stretch hold the very piece being covered, so with no clip known the face shows)
      if (!gone && !mv && !sw) { const op0 = optFor(e);
        if (op0 && op0.src) bgs.push({ t0: e.t0, t1: e.t1, src: op0.src, in: +op0.in || 0, still: IMG.test(op0.src), thumb: op0.thumb || null }); continue; }
      holes.push({ t0: e.t0, t1: e.t1 }); if (gone) continue;
      const nt = mv && mv.to ? { t0: +mv.to.t0, t1: +mv.to.t1 } : { t0: e.t0, t1: e.t1 };
      let src = null, inn = 0, still = false, thumb = null; const op = optFor(e);
      if (sw && sw.to && sw.to.src) { src = sw.to.src; inn = +sw.to.start || 0; still = sw.to.kind === "image" || sw.to.media === "image" || IMG.test(src); }
      else if (op && op.src) { src = op.src; inn = +op.in || 0; still = IMG.test(src); thumb = op.thumb || null; }
      // trimmed from the left (the end stayed): the clip starts later, as the template does
      if (mv && Math.abs((nt.t1 - nt.t0) - (e.t1 - e.t0)) > 0.02 && Math.abs(nt.t1 - e.t1) < 0.02) inn += nt.t0 - e.t0;
      // no clip known for it (an engine that doesn't list its options): the preview's own frames of that piece
      if (!src) { src = "@preview"; inn = e.t0 + Math.max(0, nt.t0 - e.t0 > 0 && Math.abs(nt.t1 - e.t1) < 0.02 ? nt.t0 - e.t0 : 0); }
      clips.push({ id: e.id, t0: nt.t0, t1: nt.t1, src, in: Math.max(0, inn), still, thumb });
    } else if (o.remove && GFX.has(e.type)) holes.push({ t0: e.t0, t1: e.t1, tail: true });
    else if (o.move && GFX.has(e.type) && o.move.to) {                     // a graphic moved or trimmed: the preview's own frames of it play at its new times
      const nt = { t0: +o.move.to.t0, t1: +o.move.to.t1 }; let inn = e.t0;      // (its words are in those frames, so no captions are drawn over it: none show with a word graphic)
      if (Math.abs((nt.t1 - nt.t0) - (e.t1 - e.t0)) > 0.02 && Math.abs(nt.t1 - e.t1) < 0.02) inn += nt.t0 - e.t0;
      holes.push({ t0: e.t0, t1: e.t1, tail: true }); clips.push({ id: e.id, t0: nt.t0, t1: Math.min(nt.t1, nt.t0 + (e.t1 - inn)), src: "@preview", in: inn, still: false, noCaps: true });
    }
    else if (e.type === "caption" && o.remove) holes.push({ t0: e.t0, t1: e.t1 });      // a caption taken out (or the Text row hidden): its moment covered, no words drawn
    else if (e.type === "caption" && (o["caption-text"] || o["caption-lines"] || o.move)) {      // new words: the baked ones are covered for that moment and the new ones drawn
      holes.push({ t0: e.t0, t1: e.t1 }); if (o.move && o.move.to) holes.push({ t0: +o.move.to.t0, t1: +o.move.to.t1 });
    }
  }
  // the Layout row hidden: plain full screen where the edit had another layout (the footage on the same clock, captions over it)
  if (!page) for (const x of live) if (x.kind === "layout" && x.to === "full" && x.from && x.from.lane === "layout") holes.push({ t0: +x.t, t1: +x.t1 });
  if (!page) for (const x of live) if (x.kind === "slot-add" && x.to && x.to.src && x.to.kind !== "graphic")      // the creator's own clip or picture added on the timeline
    clips.push({ id: x.id, t0: +x.t, t1: +(x.t1 || x.t + 2), src: x.to.src, in: +x.to.start || 0, still: x.to.media === "image" || x.to.kind === "image" || IMG.test(x.to.src) });
  // a graphic fades out after its listed end (the template's exit takes about 0.3 s): its stretch stays covered through the fade,
  // up to whatever comes next on screen (the owner 2026-11-27: the removed coins still showed at 0:07 under "but")
  for (const h of holes) if (h.tail) { const nx = evs.filter(y => y && !SKIP.has(y.type) && y.type !== "caption" && y.t0 >= h.t1 - 0.01).map(y => y.t0);
    h.t1 = Math.min(h.t1 + 0.45, ...nx.filter(x => x > h.t1 - 0.01)); }
  // two frames past each end: the baked piece's own first or last frame never shows (the owner 2026-11-26: "glitch picture popping")
  const pad = 2 / ((S.man && +S.man.fps > 0 && +S.man.fps) || 29.97);
  for (const h of holes) { h.t0 = Math.max(0, h.t0 - pad); h.t1 += pad; }
  const caps = evs.filter(e => e && e.type === "caption" && !(by.get(e.id) || {}).remove).map(e => {
    const o = by.get(e.id) || {}, tt = o.move && o.move.to ? { t0: +o.move.to.t0, t1: +o.move.to.t1 } : { t0: e.t0, t1: e.t1 };
    return { t0: tt.t0, t1: tt.t1, text: capText(e, o) };
  }).filter(c => c.text.trim()).sort((a, b) => a.t0 - b.t0);
  return { clips, holes, caps, bgs };
}
function sigNow() { const l = L(); return JSON.stringify([S.id, S.sig || "", M.slots.length, pageMode(), (l.LG.st || {}).tm || null, l.D.items.filter(x => x.status === "pending" || x.status === "sent").map(x => [x.id, x.kind, x.target, x.to, x.t, x.t1])]); }

// ---------- the layer
let layer = null, face = null, img = null, cap = null, tag = null, hit = null;
function ensure() {
  const st = $("#stage"); if (!st) return false; if (layer && layer.isConnected) return true;
  layer = document.createElement("div"); layer.id = "lmLayer"; layer.className = "lmLayer hidden";
  face = mkVid(); face.className = "lmVid"; img = document.createElement("img"); img.className = "lmVid lmImg hidden"; img.alt = "";
  cap = document.createElement("div"); cap.className = "lmCap hidden";
  tag = document.createElement("div"); tag.className = "lmTag"; tag.textContent = R.T ? R.T("Your change, live") : "Your change, live";
  tag.title = R.T ? R.T("A quick look at your change. Send edits or Export and Claude renders it in the template's own look.") : "A quick look at your change. Send edits or Export and Claude renders it in the template's own look.";
  layer.append(face, img, cap, tag); video.after(layer);
  hitLayer(st); return true;
}
function mkVid() { const v = document.createElement("video"); v.muted = true; v.playsInline = true; v.preload = "auto"; v.setAttribute("muted", ""); v.setAttribute("playsinline", ""); return v; }
function poolVid(src) {
  let v = M.pool.get(src); if (v && v.isConnected) return v;
  v = mkVid(); v.className = "lmVid hidden"; v.src = src === "@preview" ? video.currentSrc || video.src : fileUrl(src); layer.insertBefore(v, cap); M.pool.set(src, v); return v;
}
function sync(v, want) {
  if (!(v.readyState >= 1)) return; const d = v.duration || Infinity; want = Math.max(0, Math.min(want, d - 0.04));
  if (Math.abs(v.currentTime - want) > (video.paused ? 0.035 : 0.3)) { try { v.currentTime = want; } catch {} }
  if (v.playbackRate !== video.playbackRate) v.playbackRate = video.playbackRate;
  if (video.paused || video.seeking) { if (!v.paused) v.pause(); } else if (v.paused) v.play().catch(() => {});
}
function showFace(t) { faceSrc(); face.classList.remove("hidden"); sync(face, t); }
// every clip the plan can show starts loading now, parked on its first frame, so it is there the moment the playhead reaches it
// the face as the edit shows it: the style's own camera (graded, framed, on the cut's clock), else the recording itself
// (the owner 2026-11-27: the face under a trimmed B-roll came up washed out, the ungraded recording)
function faceSrc() {
  if (face.dataset.id === S.id) return; face.dataset.id = S.id;
  const cam = `/footage/${encodeURIComponent(S.id)}/cam_full`, org = (R.BASE || "/rv") + `/media/${S.id}/original`;
  face.onerror = () => { if (face.dataset.src !== org) { face.dataset.src = org; face.src = org; } }; face.dataset.src = cam; face.src = cam;
}
// the speaker's footage under a covered stretch: loaded as soon as there is one, and parked on the next one's first frame while
// hidden, so the stretch opens on the right frame (it used to load on the first one: the removed picture showed until it did)
function parkFace(P, t) {
  if (!P || !P.holes.length || !face || !face.classList.contains("hidden")) return; faceSrc();
  const nx = P.holes.filter(h => h.t1 > t).sort((a, b) => a.t0 - b.t0)[0]; if (!nx || !(face.readyState >= 1)) return;
  const at = Math.max(nx.t0, t); if (!face.paused) face.pause(); if (Math.abs(face.currentTime - at) > 0.05 && !face.seeking) try { face.currentTime = at; } catch {}
}
function preload(P) { if (!P || !ensure()) return; if (P.holes.length) faceSrc(); const near = x => P.holes.some(h => x.t0 < h.t1 && x.t1 > h.t0);      // only the B-roll a covered stretch needs, not every clip in the video
  for (const x of [...P.clips, ...(P.bgs || []).filter(near)]) { if (x.still || x.src === "@preview") continue; const v = poolVid(x.src);
  if (v.readyState >= 1) { if (v.paused && Math.abs(v.currentTime - x.in) > 0.5 && v.classList.contains("hidden")) try { v.currentTime = x.in; } catch {} } else v.addEventListener("loadedmetadata", () => { if (v.classList.contains("hidden")) try { v.currentTime = x.in; } catch {} }, { once: true }); } }
function hide() { if (layer && !layer.classList.contains("hidden")) { layer.classList.add("hidden"); for (const v of [face, ...M.pool.values()]) if (v && !v.paused) v.pause(); } }
function draw() {
  if (hitOn() && !(hit && hit.isConnected)) ensure();
  if (!active()) return hide();
  if (M.id !== S.id && M.loading !== S.id) { M.pool.forEach(v => v.remove()); M.pool.clear(); M.slots = []; loadSlots(); }
  const now = performance.now(); if (now - M.lastSig > 250 || !M.plan) { M.lastSig = now; const s = sigNow(); if (s !== M.sig) { M.sig = s; M.plan = build(); preload(M.plan); } }
  const P = M.plan; if (!P || (!P.clips.length && !P.holes.length)) return hide();
  const t = video.currentTime, c = [...P.clips].reverse().find(x => t >= x.t0 - 0.005 && t < x.t1), hl = !c && P.holes.find(x => t >= x.t0 - 0.005 && t < x.t1);
  if (!c && !hl) { stallEnd(); if (layer) { face.classList.add("hidden"); parkFace(P, t); } return hide(); }
  if (!ensure()) return; layer.classList.remove("hidden");
  // a covered stretch (something removed, moved away, or new words): the B-roll that is there anyway, else the face
  const bg = !c ? [...(P.bgs || [])].reverse().find(x => t >= x.t0 - 0.005 && t < x.t1) : null, m = c || bg;
  for (const [src, v] of M.pool) if (!m || m.still || src !== m.src) { v.classList.add("hidden"); if (!v.paused) v.pause(); }
  if (m && m.still) { const u = fileUrl(m.src); if (img.dataset.src !== u) { img.dataset.src = u; img.src = u; } img.classList.remove("hidden"); face.classList.add("hidden"); if (!face.paused) face.pause(); }
  else if (m) { img.classList.add("hidden"); const v = poolVid(m.src); v.classList.remove("hidden"); sync(v, m.in + (t - m.t0));
    if (v.readyState >= 2 && !v.seeking) { face.classList.add("hidden"); if (!face.paused) face.pause(); }
    else if (m.thumb) { const u = fileUrl(m.thumb); if (img.dataset.src !== u) { img.dataset.src = u; img.src = u; } img.classList.remove("hidden"); face.classList.add("hidden"); }      // until its first frame is in: its thumbnail,
    else showFace(t); }      // or the face under it, never black
  else { img.classList.add("hidden"); showFace(t); }
  // what covers this frame must be on this frame: while it is still loading or seeking, the preview waits for it rather than
  // let the old piece show through for a few frames, then carries on by itself
  const cov = [face, img, ...M.pool.values()].find(x => x && !x.classList.contains("hidden"));
  const onFrame = !cov ? false : cov === img ? img.complete && img.naturalWidth > 0
    : cov.readyState >= 2 && !cov.seeking && (cov === face ? Math.abs(cov.currentTime - t) < 0.12 : true);
  if (!onFrame && !video.paused) stallStart(); else if (onFrame) stallEnd();
  const k = c && c.noCaps ? null : P.caps.find(x => t >= x.t0 && t < x.t1);
  if (k) { if (cap.textContent !== k.text) cap.textContent = k.text; cap.classList.remove("hidden"); } else cap.classList.add("hidden");
  const h = layer.clientHeight || 1; cap.style.fontSize = Math.max(11, Math.round(h * 0.052)) + "px";
}
function stallStart() { if (M.stall) return; M.stall = { at: performance.now() }; video.pause(); }
function stallEnd() { if (!M.stall) return; const st = M.stall; M.stall = null; if (performance.now() - st.at < 4000) video.play().catch(() => {}); }
let raf = 0; function loop() { raf = 0; draw(); if ((!video.paused || M.stall) && active()) raf = requestAnimationFrame(loop); }
function tick() { if (!raf) raf = requestAnimationFrame(loop); }
for (const ev of ["play", "pause", "seeked", "seeking", "timeupdate", "ratechange", "loadeddata"]) video.addEventListener(ev, tick);
setInterval(tick, 400);      // an edit made, undone or sent shows within a moment, even while paused

// ---------- a click on the video picks what is on screen (a page-built template has its own picker: edits.js lgHitLayer)
function hitLayer(st) {
  if (hit && hit.isConnected) return; hit = document.createElement("div"); hit.id = "lmHit"; hit.className = "lmHit"; st.append(hit);
  hit.addEventListener("pointerdown", ev => {
    if (ev.button || !hitOn()) return; ev.preventDefault(); ev.stopPropagation();
    const r = st.getBoundingClientRect(), y = (ev.clientY - r.top) / Math.max(1, r.height), e = pickAt(video.currentTime, y);
    if (e) { L().pick(e); tick(); } else video.paused ? video.play() : video.pause();
  });
  const show = () => { hit.classList.toggle("hidden", !hitOn()); }; setInterval(show, 500); show();
}
const hitOn = () => { const l = L(); return !!(l && S.man && l.LG.ready && !l.LG.st.comp && main() && S.version === "edited" && !l.D.cmp && !$("#dHit")); };
function pickAt(t, y) {
  const l = L(), on = (S.man.events || []).filter(e => { if (!e || SKIP.has(e.type)) return false; let tt; try { tt = l.timesOf(e); } catch { tt = e; } return t >= tt.t0 - 0.02 && t < tt.t1 + 0.02; });
  if (!on.length) return null;
  const rank = e => e.type === "caption" ? (y > 0.62 ? 0 : 3) : GFX.has(e.type) ? 1 : VIS.has(e.type) ? 2 : 4;
  return on.sort((a, b) => rank(a) - rank(b) || (b.t0 - a.t0))[0];
}
// the hit layer only exists once the stage does
const boot = setInterval(() => { if ($("#stage") && L()) { clearInterval(boot); if (hitOn()) ensure(); tick(); } }, 300);
EX.lmDraw = tick; EX.lmState = M;
// what covers the preview right now, for the frame-by-frame check (clyp-livecheck.js): is the layer up, and is its cover on this frame
EX.lmCover = () => { draw(); const P = M.plan, t = video.currentTime; if (!P || !layer) return { want: false, up: false, ok: false };
  const want = P.clips.some(x => t >= x.t0 - 0.005 && t < x.t1) || P.holes.some(x => t >= x.t0 - 0.005 && t < x.t1), up = !layer.classList.contains("hidden");
  const cov = [face, img, ...M.pool.values()].find(x => x && !x.classList.contains("hidden"));
  const ok = !!cov && (cov === img ? img.complete && img.naturalWidth > 0 : cov.readyState >= 2 && !cov.seeking && (cov !== face || Math.abs(cov.currentTime - t) < 0.12));
  return { want, up, ok }; };
})();
