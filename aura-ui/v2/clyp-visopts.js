// Preview › Edit › Visuals shows the same suggestions as the Visuals step (the owner 2026-11-27: "still on the preview page when we
// select the visual tab, it should show us the ones it show us on the step 5 visual suggestion, so that the ones that we mis on
// visual tab, we can still update on the preview page"). Loaded after edits.js (v2.js).
//
// edits.js lists every Visuals moment (visuals.json) with Use my own file / Remove / Our library. This adds, under the moment
// that is open, its options as cards: the one in the edit (Claude's pick), the variations, each with its thumb, label and why.
// Picking another one is an ordinary waiting edit: `slot-media` on that moment with `to.option` (its index in visuals.json),
// `to.build` (the exact call that makes it in the template) and `to.html` / `to.src`, through EX.lm.swapTo, so it undoes, sends
// and shows like any other swap. It plays live at once: an animated option's page (`html`) plays over the preview for the
// moment's time (here, any template), a clip or picture through clyp-livemp4.js on templates that render a plain video.
// "Send edits" or Export has Claude build that option with the template's own engine. Nothing here writes a file.
(() => {
const R = window.__rv; if (!R) return;
const { S, EX, video, $ } = R;
const T = s => (R.T ? R.T(s) : s);
const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const V = { id: null, slots: [], loading: null };
const fileUrl = s => !s ? "" : /^(https?:|blob:|data:)/.test(s) || /^\/(media|rv|aurai|play)\//.test(s) ? s      // a full file path goes through /media/<id>/abs (as clyp-livemp4.js)
  : s.startsWith("/") || s.startsWith("~") ? `/media/${encodeURIComponent(S.id)}/abs?p=${encodeURIComponent(s)}` : `/media/${encodeURIComponent(S.id)}/` + String(s).split("/").map(encodeURIComponent).join("/");
const VID = /\.(mp4|mov|m4v|webm)(\?|$)/i;
(() => { const st = document.createElement("style"); st.textContent = `
.voStrip{display:grid;grid-template-columns:repeat(auto-fill,minmax(92px,1fr));gap:8px;padding:6px 2px 10px}
.voCard{position:relative;display:flex;flex-direction:column;gap:4px;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.1);border-radius:10px;padding:5px;color:inherit;font:inherit;text-align:left;cursor:pointer}
.voCard:hover{border-color:rgba(255,255,255,.3)} .voCard.on{border-color:#ffd28a;box-shadow:0 0 0 1px #ffd28a inset}
.voCard img{width:100%;aspect-ratio:9/16;object-fit:contain;border-radius:6px;background:#111;display:block} .voCard.wide img{aspect-ratio:16/9}
.voCard b{font-size:11px;font-weight:600;line-height:1.25;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
.voBadge{position:absolute;top:9px;left:9px;font:600 9.5px/1.3 Inter,system-ui,sans-serif;background:rgba(0,0,0,.7);color:#fff;padding:2px 6px;border-radius:999px}
.voHead{font-size:11.5px;opacity:.7;padding:4px 2px 0}
.voNo{width:100%;aspect-ratio:9/16;border-radius:6px;background:linear-gradient(160deg,#24242a,#141417);display:flex;align-items:center;padding:8px;font-size:10.5px;line-height:1.3;color:rgba(255,255,255,.82);font-weight:500} .voCard.wide .voNo{aspect-ratio:16/9}
#voLive{position:absolute;z-index:6;pointer-events:none;overflow:hidden} #voLive.hidden{display:none}
#voLive iframe{position:absolute;left:0;top:0;border:0;transform-origin:0 0;background:transparent;color-scheme:dark}
#voLive .voTag{position:absolute;top:8px;right:8px;font:600 11px/1.3 Inter,system-ui,sans-serif;background:rgba(0,0,0,.6);color:#fff;padding:3px 9px;border-radius:999px}`;
  document.head.append(st); })();

async function load() {
  const id = S.id; if (!id || V.loading === id) return; V.loading = id;
  try { const r = await fetch(`/api/projects/${encodeURIComponent(id)}`, { cache: "no-store" }), j = r.ok ? await r.json() : null;
    if (S.id !== id) return; V.slots = (j && j.visuals && Array.isArray(j.visuals.slots)) ? j.visuals.slots : []; }
  catch { V.slots = []; } finally { V.id = id; V.loading = null; paint(); }
}
const slot = id => V.slots.find(s => s && String(s.id) === String(id));
const ev = s => ({ slot: s.id, id: s.id, t0: +s.t0 || 0, t1: +s.t1 || 0, type: "slot", text: s.label || s.line || "" });
const chosen = s => { const m = EX.lm && EX.lm.swapOf ? EX.lm.swapOf(ev(s)) : null; return m && Number.isInteger(m.option) ? m.option : (m ? -1 : (+s.pick || 0)); };

function pickOption(s, n) {
  if (!EX.lm || !EX.lm.swapTo) return;
  const o = (s.options || [])[n]; if (!o) return;
  if (n === (+s.pick || 0)) { EX.lm.swapTo(ev(s), null); }          // back to the one in the edit
  else {
    const src = o.src || o.thumb || "";
    EX.lm.swapTo(ev(s), { src, kind: VID.test(src) ? "video" : "image", name: o.label || `Option ${n + 1}`, option: n, build: o.build || "", ...(o.html ? { html: o.html } : {}),
      ...(o.why ? { why: o.why } : {}), show: { thumb: o.thumb || src } });
  }
  setTimeout(() => { paint(); live(true); }, 0);
}

// the cards, under the open moment in edits.js's list (#dSlots)
function paint() {
  const box = $("#dSlots"); if (!box) return;
  for (const x of box.querySelectorAll(".voStrip,.voHead")) x.remove();
  const row = box.querySelector(".dSlotRow.on"); if (!row) return;
  const s = slot(row.dataset.slot); if (!s || !Array.isArray(s.options) || s.options.length < 2) return;
  const cur = chosen(s), pick = +s.pick || 0;
  const head = document.createElement("div"); head.className = "voHead"; head.textContent = T("Claude's pick and the other options for this moment");
  const strip = document.createElement("div"); strip.className = "voStrip";
  s.options.forEach((o, n) => {
    const b = document.createElement("button"); b.type = "button"; b.className = "voCard" + (n === cur ? " on" : "") + (o.wide || video.videoWidth > video.videoHeight ? " wide" : "");      // the edit's own shape
    b.title = [o.label, o.why].filter(Boolean).join("\n");
    const pic = o.thumb || (o.src && !VID.test(o.src) ? o.src : "");      // no empty box: with no picture the card says what it is
    b.innerHTML = (pic ? `<img alt="" loading="lazy" src="${esc(fileUrl(pic))}">` : `<div class="voNo">${esc(T("No preview yet: Claude makes it when it builds"))}</div>`) + `<b>${esc(o.label || T("Option") + " " + (n + 1))}</b>` +
      (n === pick ? `<span class="voBadge">${esc(T("Claude's pick"))}</span>` : n === cur ? `<span class="voBadge">${esc(T("Your pick"))}</span>` : "");
    const im = b.querySelector("img"); if (im) im.onerror = () => { const d = document.createElement("div"); d.className = "voNo"; d.textContent = T("No preview yet: Claude makes it when it builds"); im.replaceWith(d); };
    b.onclick = () => pickOption(s, n);
    strip.append(b);
  });
  row.after(head, strip);
}
const obs = new MutationObserver(() => { const box = $("#dSlots"); if (box && box.querySelector(".dSlotRow.on") && !box.querySelector(".voStrip")) paint(); });

// live: an animated option picked here plays over the preview for its moment
let layer = null, frame = null, inSlot = null;
function ensure() {
  const st = $("#stage"); if (!st) return false; if (layer && layer.isConnected) return true;
  layer = document.createElement("div"); layer.id = "voLive"; layer.className = "hidden";
  const tag = document.createElement("div"); tag.className = "voTag"; tag.textContent = T("Your pick, live"); tag.title = T("Send edits or Export and Claude builds it in the template's own look.");
  layer.append(tag); st.append(layer); return true;
}
function live(force) {
  if (!ensure() || !V.slots.length) return;
  const t = video.currentTime || 0;
  const s = V.slots.find(x => x && t >= (+x.t0 || 0) && t < (+x.t1 || 0) && (() => { const m = EX.lm && EX.lm.swapOf ? EX.lm.swapOf(ev(x)) : null; return m && m.html; })());
  if (!s) { if (inSlot) { layer.classList.add("hidden"); if (frame) { frame.remove(); frame = null; } inSlot = null; } return; }
  const m = EX.lm.swapOf(ev(s)), key = s.id + "|" + m.html;
  const wide = !!((s.options || [])[m.option] || {}).wide, W = wide ? 1920 : 1080, H = wide ? 1080 : 1920;
  const vw = video.clientWidth, vh = video.clientHeight, k = Math.min(vw / W, vh / H);
  Object.assign(layer.style, { left: video.offsetLeft + (vw - W * k) / 2 + "px", top: video.offsetTop + (vh - H * k) / 2 + "px", width: W * k + "px", height: H * k + "px" });
  if (force || inSlot !== key || !frame) {
    if (frame) frame.remove();
    frame = document.createElement("iframe"); frame.title = "Your pick"; frame.tabIndex = -1;
    frame.src = `/play/${encodeURIComponent(S.id)}?f=${encodeURIComponent(m.html)}&s=${Math.max(0.5, (+s.t1 || 0) - (+s.t0 || 0)).toFixed(1)}`;
    layer.insertBefore(frame, layer.firstChild); inSlot = key;
  }
  Object.assign(frame.style, { width: W + "px", height: H + "px", transform: `scale(${k})` });
  layer.classList.remove("hidden");
}
for (const e of ["timeupdate", "seeked", "play", "loadeddata"]) video.addEventListener(e, () => live(false));
addEventListener("resize", () => live(false));

let seen = null;
setInterval(() => { if (S.id && S.id !== seen) { seen = S.id; V.slots = []; load(); } }, 700);
const start = () => { obs.observe(document.body, { childList: true, subtree: true }); if (S.id) { seen = S.id; load(); } };
if (document.readyState === "loading") addEventListener("DOMContentLoaded", start); else start();
EX.visopts = { reload: load, paint };
})();
