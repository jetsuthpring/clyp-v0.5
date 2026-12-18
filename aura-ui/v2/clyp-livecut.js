// Clyp: cuts changed live on every template (the owner 2026-11-22: "all our template should be editable, moveable and removable,
// extendable live. not needing to wait"). A cut on the "Cuts & zooms" row is where the rough cut joined two kept parts of the
// recording (work/edl_seconds.json keeps, cut clock = the preview's clock):
//   - Delete on a cut (a "remove" edit, to = {restore: [s, e]} in recording seconds): that removed part is put back. Playing through
//     the cut, the player holds the edit and plays the part of the recording that comes back (picture and voice, from proxy.mp4,
//     framed like the template's full layout), then carries on. Paused on the cut: its first frame, tagged.
//   - A cut's edge dragged out (a "move" edit, to = {t0, t1} wider than the cut): that stretch of the edit is cut out as well. Playing,
//     the player jumps over it; paused inside it: dimmed and tagged.
// Also here: the one-click x on the selected timeline block (bottom).
// Nothing here writes: the changes stay waiting edits (edits.json) and Send edits / Export has Claude re-lock the cut and render
// (edit-studio protocol.md, Direct edits: remove / move on a cut). If the preview's clock is not the cut's (a template that
// retimes the cut), nothing is shown and the edit still renders.
(() => {
const R = window.__rv; if (!R) return;
const { S, EX, video } = R;
(() => { const st = document.createElement("style"); st.textContent = `
.lcLayer{position:absolute;inset:0;z-index:6;pointer-events:none;overflow:hidden;background:#000}
.lcLayer.dim{background:rgba(0,0,0,.55)}
.lcVid{position:absolute;object-fit:cover}
.lcTag{position:absolute;top:8px;left:8px;font:600 11px/1.3 Inter,system-ui,sans-serif;background:rgba(0,0,0,.65);color:#fff;padding:3px 9px;border-radius:999px}
.lcLayer.hidden,.lcVid.hidden{display:none}
#tl .lcX{position:absolute;z-index:6;width:18px;height:18px;border-radius:50%;border:0;padding:0;background:#111;color:#fff;font:700 12px/18px Inter,system-ui,sans-serif;text-align:center;cursor:pointer;box-shadow:0 1px 4px rgba(0,0,0,.35)}
#tl .lcX:hover{background:#d33}
#tl .ev.dCutBack{outline:2px solid #3a9d5d;outline-offset:1px}`; document.head.append(st); })();
const C = { id: null, loading: null, edl: null, src: null, crop: null, layer: null, vid: null, tag: null, ins: null, done: null, prev: 0, rate: 1 };
const L = () => EX.lm;
const main = () => !R.VQ || R.VQ === "?v=main";
const T = s => R.T ? R.T(s) : s;
const fmt = t => { const m = Math.floor(t / 60), s = t - m * 60; return `${m}:${s < 10 ? "0" : ""}${s.toFixed(2)}`; };
const media = p => `/media/${encodeURIComponent(S.id)}/` + p;

async function load() {
  const id = S.id; if (!id || C.loading === id) return; C.loading = id;
  try {
    const j = await fetch(media("work/edl_seconds.json"), { cache: "no-store" }).then(r => r.ok ? r.json() : null).catch(() => null);
    if (S.id !== id) return;
    C.edl = j && Array.isArray(j.keeps) && j.keeps.length > 1 ? j : null;
    if (C.edl) {
      const ok = u => fetch(u, { method: "HEAD" }).then(r => r.ok).catch(() => false);
      C.src = (await ok(media("proxy.mp4"))) ? media("proxy.mp4") : null;
      const mf = await fetch(media("media/manifest.json"), { cache: "no-store" }).then(r => r.ok ? r.json() : null).catch(() => null);
      C.crop = mf && mf.crops && Array.isArray(mf.crops.cam_full) ? mf.crops.cam_full : null;
    }
  } finally { C.id = id; C.loading = null; }
}
// the joins of the cut on its own clock: [{t, g0, g1}] (g0..g1 = what was taken out of the recording there)
function joins() {
  const k = C.edl && C.edl.keeps; if (!k) return [];
  const out = []; let acc = 0;
  for (let i = 0; i < k.length - 1; i++) { acc += k[i][1] - k[i][0]; const g0 = k[i][1], g1 = k[i + 1][0]; out.push({ t: acc, g0, g1, ok: g1 - g0 > 0.02 && g1 - g0 < 30 }); }
  return out;
}
// the clock is the cut's: the preview is as long as the cut (a few frames either way)
const sameClock = () => !!(C.edl && video.duration && Math.abs(video.duration - C.edl.dur) < 0.25);
const joinOf = e => { const c = (e.t0 + e.t1) / 2; let best = null; for (const j of joins()) if (Math.abs(j.t - c) < 0.12 && (!best || Math.abs(j.t - c) < Math.abs(best.t - c))) best = j; return best; };
// for edits.js: what Delete on this cut puts back (recording seconds), and a line for the panel
EX.cutGap = e => { const j = e && e.type === "cut" ? joinOf(e) : null; return j && j.ok ? [Math.round(j.g0 * 1000) / 1000, Math.round(j.g1 * 1000) / 1000] : null; };
// cut-clock seconds -> the recording's, as [[s, e], ...] (a stretch can span a join): what a widened cut also takes out
EX.cutSrc = (a, b) => { const k = C.edl && C.edl.keeps; if (!k || !(b > a)) return null; const out = []; let acc = 0;
  for (const [s, e] of k) { const L = e - s, x0 = Math.max(a, acc), x1 = Math.min(b, acc + L); if (x1 > x0 + 0.001) out.push([Math.round((s + x0 - acc) * 1000) / 1000, Math.round((s + x1 - acc) * 1000) / 1000]); acc += L; }
  return out.length ? out : null; };
EX.cutHint = (e, o) => {
  const g = EX.cutGap(e), mv = o && o.move && o.move.to, extra = mv ? Math.max(0, e.t0 - mv.t0) + Math.max(0, mv.t1 - e.t1) : 0;
  if (o && o.remove) return g ? T("Put back") + `: ${(g[1] - g[0]).toFixed(2)} s ` + T("of the recording. Play through the cut to see and hear it.") : T("Put back when Claude renders it.");
  return (g ? T("Taken out here") + `: ${(g[1] - g[0]).toFixed(2)} s ` + T("of the recording.") + " " : "") + (extra > 0.01 ? T("Cutting") + ` ${extra.toFixed(2)} s ` + T("more (skipped as it plays).") + " " : "") + T("Delete puts it back; drag an edge out to cut more.");
};

function plan() {
  const l = L(); if (!l || !S.man || !sameClock()) return { ins: [], skip: [] };
  const evs = S.man.events || [], ins = [], skip = [];
  for (const e of evs) {
    if (!e || e.type !== "cut") continue; const o = l.askOf(e);
    if (o.remove) { const j = joinOf(e); if (j && j.ok && C.src) ins.push({ id: e.id, at: j.t, g0: j.g0, g1: j.g1 }); continue; }
    if (o.move && o.move.to) { const a = Math.min(+o.move.to.t0, e.t0), b = Math.max(+o.move.to.t1, e.t1); if (b - a > e.t1 - e.t0 + 0.02) skip.push({ id: e.id, a, b }); }
  }
  return { ins, skip };
}
const active = () => { const l = L(); return !!(l && S.man && main() && S.version === "edited" && !l.D.cmp && !l.D.locked); };

function ensure() {
  if (C.layer && C.layer.isConnected) return true;
  if (!video.parentNode) return false;
  C.layer = document.createElement("div"); C.layer.className = "lcLayer hidden";
  C.vid = document.createElement("video"); C.vid.className = "lcVid"; C.vid.playsInline = true; C.vid.preload = "auto"; C.vid.setAttribute("playsinline", "");
  C.tag = document.createElement("div"); C.tag.className = "lcTag";
  C.layer.append(C.vid, C.tag); video.after(C.layer); return true;
}
// framed like the template's full layout (media manifest crops.cam_full, fractions of the upright recording)
function frame() {
  const v = C.vid, c = C.crop;
  if (c && c[2] > 0 && c[3] > 0) Object.assign(v.style, { width: 100 / c[2] + "%", height: 100 / c[3] + "%", left: -100 * c[0] / c[2] + "%", top: -100 * c[1] / c[3] + "%" });
  else Object.assign(v.style, { width: "100%", height: "100%", left: "0", top: "0" });
}
function srcOn() { if (!C.src || !ensure()) return false; if (C.vid.dataset.src !== C.src) { C.vid.dataset.src = C.src; C.vid.src = C.src; } frame(); return true; }
function hide() { if (C.layer && !C.layer.classList.contains("hidden")) { C.layer.classList.add("hidden"); C.layer.classList.remove("dim"); if (!C.vid.paused) C.vid.pause(); } }
function show(dim, text) { if (!ensure()) return; C.layer.classList.remove("hidden"); C.layer.classList.toggle("dim", !!dim); C.vid.classList.toggle("hidden", !!dim); C.tag.textContent = text; }

// ---- playing through a put-back cut: the edit holds (rate 0, so the play button stays as it is) while the recording plays
function startIns(x) {
  if (!ensure() || !srcOn()) return;
  C.ins = x; C.rate = video.playbackRate || 1; video.playbackRate = 0;
  try { video.currentTime = x.at; } catch {}
  show(false, T("Put back") + ` · ${(x.g1 - x.g0).toFixed(2)} s`);
  // the live sound mutes the video while it plays the stems (edits.js lmStart): that is not the creator muting it, so the part put
  // back is heard (the owner 2026-12-05: "audio glitch" at a put-back cut: it played silent, then the stems came back)
  const lmMute = !!(EX.live && EX.live.muted);
  C.vid.muted = (video.muted && !lmMute) || !!((L() && L().D.live.mute) || {}).voice; C.vid.volume = video.volume;
  const go = () => { try { C.vid.currentTime = x.g0; } catch {} C.vid.play().catch(() => endIns(true)); };
  if (C.vid.readyState >= 1) go(); else C.vid.addEventListener("loadedmetadata", go, { once: true });
}
function endIns(resume) {
  const x = C.ins; if (!x) return; C.ins = null; C.done = x.at; if (!C.vid.paused) C.vid.pause();
  if (video.playbackRate === 0) video.playbackRate = C.rate || 1;
  hide(); if (resume && video.paused) video.play().catch(() => {});
}
video.addEventListener("pause", () => { if (C.ins) endIns(false); });
video.addEventListener("seeking", () => { if (C.ins && Math.abs(video.currentTime - C.ins.at) > 0.05) endIns(false); C.done = null; C.prev = video.currentTime; });

function step() {
  if (!active()) { if (C.ins) endIns(false); return hide(); }
  if (C.id !== S.id && C.loading !== S.id) { C.edl = null; C.src = null; load(); return hide(); }
  if (C.ins) {                                                          // the recording playing: back to the edit at its end
    if (C.vid.currentTime >= C.ins.g1 - 0.02 || C.vid.ended) endIns(true);
    return;
  }
  const P = plan(), t = video.currentTime, playing = !video.paused && video.playbackRate > 0;
  if (!P.ins.length && !P.skip.length) { C.prev = t; return hide(); }
  if (playing) {
    const s = P.skip.find(x => t >= x.a - 0.01 && t < x.b - 0.03);
    if (s) { C.prev = s.b; try { video.currentTime = s.b; } catch {} return hide(); }
    const x = P.ins.find(x => C.prev < x.at - 0.001 && t >= x.at - 0.03 && C.done !== x.at);
    C.prev = t; if (x) return startIns(x);
    if (C.done != null && Math.abs(t - C.done) > 0.3) C.done = null;
    return hide();
  }
  C.prev = t;
  const s = P.skip.find(x => t >= x.a && t < x.b);                      // paused: say what happens here
  if (s) return show(true, T("Cut out") + ` · ${T("plays on from")} ${fmt(s.b)}`);
  const x = P.ins.find(x => Math.abs(t - x.at) < 0.06);
  if (x && srcOn()) { show(false, T("Put back here") + ` · ${(x.g1 - x.g0).toFixed(2)} s · ${T("press play to see it")}`);
    if (C.vid.readyState >= 1 && Math.abs(C.vid.currentTime - (x.g0 + 0.04)) > 0.05) try { C.vid.currentTime = x.g0 + 0.04; } catch {}
    if (!C.vid.paused) C.vid.pause(); return; }
  hide();
}
let raf = 0; function loop() { raf = 0; step(); if ((!video.paused || C.ins) && active()) raf = requestAnimationFrame(loop); }
function tick() { if (!raf) raf = requestAnimationFrame(loop); }
for (const ev of ["play", "pause", "seeked", "timeupdate", "ratechange", "loadeddata"]) video.addEventListener(ev, tick);
setInterval(tick, 400);
// ---- one click deletes (the owner 2026-11-22: "delete with one click"): a small x beside the selected block on the timeline. It does what
// the Delete key does: takes a piece out, mutes a sound, puts a cut's part back. Not on a piece already taken out (its panel brings it back)
let xBtn = null, xRaf = 0;
function placeX() {
  xRaf = 0; const l = L(), d = document.querySelector("#lanes .ev.sel[data-id]");
  const e = d && S.man ? (S.man.events || []).find(x => x.id === d.dataset.id) : null;
  const gone = e && (l.askOf(e).remove || d.classList.contains("dGone"));
  if (!d || !e || !l || l.D.locked || gone || (l.D.cant || {})["remove-" + e.type] || !main()) { if (xBtn) xBtn.remove(); return; }
  if (!xBtn) { xBtn = document.createElement("button"); xBtn.type = "button"; xBtn.className = "lcX"; xBtn.textContent = "×";
    xBtn.addEventListener("pointerdown", ev => { ev.stopPropagation(); ev.preventDefault(); });
    xBtn.addEventListener("click", ev => { ev.stopPropagation(); ev.preventDefault(); const k = L(); if (k && k.del) k.del(); }); }
  xBtn.title = e.type === "cut" ? T("Put this part back (Delete key)") : T("Delete (Delete key)");
  const lane = d.parentNode; if (xBtn.parentNode !== lane) lane.append(xBtn);
  xBtn.style.left = (d.offsetLeft + d.offsetWidth - 7) + "px"; xBtn.style.top = (d.offsetTop - 9) + "px";
}
const kickX = () => { if (!xRaf) xRaf = requestAnimationFrame(placeX); };
const xBoot = setInterval(() => { const g = document.querySelector("#lanes"); if (!g) return; clearInterval(xBoot);
  new MutationObserver(ms => { if (ms.some(m => m.target !== xBtn && !(m.addedNodes.length === 1 && m.addedNodes[0] === xBtn))) kickX(); }).observe(g, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "style"] }); kickX(); }, 300);
EX.lcState = C; EX.lcPlan = plan;
})();
