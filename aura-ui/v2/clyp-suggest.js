// A B-roll's own suggestions in the Edit tab's side panel (the owner 2026-11-22: "when i click the specific b-roll on that side panel it
// should show me the suggestion/variation that it show on the visual tab"). Loaded after edits.js, clyp-slip.js and clyp-livemp4.js.
//
// Picking a B-roll on the timeline shows, under its times, the clips that could stand in that spot, as pictures:
//   - most templates: that moment's Visuals options (visuals.json), the same list the Visuals tab shows
//   - a video made only of B-roll (a montage): the clips its plan would use for that shot instead (the montage's own candidates)
// One click swaps it and the preview shows it at once:
//   - a template built as a web page: the clip is cut for that block and written into the composition (clyp-slip.js, live_slip.py)
//   - a template that renders a plain video: a slot-media edit, played over the preview at once (clyp-livemp4.js)
// The one in use has a ring. Nothing here plays sound or writes anything but those edits.
(() => {
const R = window.__rv; if (!R) return;
const { S, EX, $, esc, toast } = R;
const T = R.T || ((s, v) => s.replace(/\{(\w+)\}/g, (m, k) => v && k in v ? v[k] : m));
const C = new Map();                 // event id -> {at, list} | {at, wait: Promise}
(() => { const st = document.createElement("style"); st.textContent = `
.sgStrip{margin:10px 0 4px}
.sgStrip .sgHead{display:flex;align-items:baseline;gap:8px;font:600 12px/1.3 Inter,system-ui,sans-serif;color:inherit;margin-bottom:6px}
.sgStrip .sgHead span{font-weight:500;opacity:.6}
.sgGrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(64px,1fr));gap:6px}
.sgTile{position:relative;padding:0;border:2px solid transparent;border-radius:8px;overflow:hidden;background:rgba(127,127,127,.18);cursor:pointer;aspect-ratio:9/16}
.sgGrid.wide .sgTile{aspect-ratio:16/9}
.sgTile img{width:100%;height:100%;object-fit:cover;display:block}
.sgTile:hover{border-color:rgba(127,127,127,.6)} .sgTile.on{border-color:#4f8cff} .sgTile.busy{opacity:.5;pointer-events:none}
.sgTile b{position:absolute;left:0;right:0;bottom:0;font:600 9px/1.2 Inter,system-ui,sans-serif;color:#fff;background:linear-gradient(transparent,rgba(0,0,0,.8));padding:8px 4px 3px;text-align:left;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sgStrip .dHint{margin:0}`; document.head.append(st); })();

const fileUrl = s => !s ? null : /^(https?:|blob:|data:|\/aurai\/|\/media\/|\/rv\/)/.test(s) ? s
  : s.startsWith("/") ? `/media/${encodeURIComponent(S.id)}/abs?p=${encodeURIComponent(s)}` : `/media/${encodeURIComponent(S.id)}/` + String(s).split("/").map(encodeURIComponent).join("/");
const shotNo = e => { const m = String(e.slot || e.id || "").match(/(\d+)\s*$/); return m ? +m[1] : null; };
let visuals = null, visualsFor = null;
async function slotsNow() {
  const st = EX.lmState; if (st && st.id === S.id && st.slots && st.slots.length) return st.slots;
  if (visualsFor === S.id && visuals) return visuals;
  try { const r = await fetch(`/api/projects/${encodeURIComponent(S.id)}`, { cache: "no-store" }), j = r.ok ? await r.json() : null; visuals = (j && j.visuals && j.visuals.slots) || []; visualsFor = S.id; } catch { visuals = []; }
  return visuals;
}
// the list for one B-roll: [{thumb, label, why, src | lib, in, cur}]
async function listFor(e) {
  if (R.seqMode && R.seqMode()) {                                            // a montage: the clips its plan would use for this shot instead
    const n = shotNo(e); if (n != null) try {
      const r = await fetch(`/aurai/mt/v/${encodeURIComponent(S.id)}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "cands", slot: n }) });
      const j = await r.json();
      if (r.ok && Array.isArray(j.cands) && j.cands.length) return j.cands.filter(x => x.src).map(x => ({ thumb: x.thumb, label: (x.clip && x.clip.what) || "", why: x.why || "", lib: x.src, in: +x.in || 0, cur: !!x.was }));
    } catch {}
  }
  const slots = await slotsNow(), sl = slots.find(x => x && x.id === e.slot) || slots.filter(x => x && Math.abs((+x.t0 || 0) - e.t0) < 0.35).sort((a, b) => Math.abs(a.t0 - e.t0) - Math.abs(b.t0 - e.t0))[0];
  if (!sl || !Array.isArray(sl.options) || !sl.options.length) return [];
  // only clips that are really there (a Visuals option can name a file that has since moved): its own piece, else its source clip
  const there = async u => { try { const r = await fetch(fileUrl(u), { headers: { Range: "bytes=0-1" } }); return r.ok; } catch { return false; } };
  const out = await Promise.all(sl.options.map(async (o, i) => {
    let src = null; for (const u of [o.src, o.clip]) if (u && await there(u)) { src = u; break; }
    return src ? { thumb: o.thumb ? fileUrl(o.thumb) : null, label: o.label || "", why: o.why || "", src, in: src === o.src ? +o.in || 0 : +o.in || 0, cur: i === (+sl.pick || 0), i } : null;
  }));
  return out.filter(Boolean);
}
function useIt(e, x) {
  if (EX.brollOwns && EX.brollOwns(e)) {                                     // a page template: cut for this block, live in the composition
    const j = x.lib ? { lib: x.lib, in: x.in } : /^\//.test(x.src) ? { lib: x.src, in: x.in } : { src: x.src, in: x.in };
    return EX.brollSwap(e, j);
  }
  const l = EX.lm; if (!l || !l.swapTo) return;                              // a plain-video template: a waiting swap, played over the preview now
  if (x.cur) { l.swapTo(e, null); return toast(T("Back to the one Claude picked"), 2600); }
  l.swapTo(e, { src: x.lib || x.src, start: x.in, kind: /\.(jpe?g|png|webp|gif|avif|heic)$/i.test(x.lib || x.src) ? "image" : "video", name: x.label || "", option: x.i });
  toast(T("Swapped. You see it now; Export renders it."), 3000);
}
EX.suggestStrip = e => {
  const box = document.createElement("div"); box.className = "sgStrip"; box.id = "dSuggest";
  box.innerHTML = `<div class="sgHead">${esc(T("Other clips for this spot"))}<span>${esc(T("click one to swap it in"))}</span></div><div class="sgGrid"></div>`;
  const grid = box.querySelector(".sgGrid"); grid.classList.toggle("wide", R.video.videoWidth > R.video.videoHeight);
  const draw = list => {
    if (!box.isConnected && !grid.childElementCount && list) { /* drawn before it was attached: fine */ }
    if (!list) { grid.innerHTML = `<div class="dHint">${esc(T("Finding them…"))}</div>`; return; }
    if (!list.length) { box.remove(); return; }
    const sw = EX.lm && EX.lm.swapOf ? EX.lm.swapOf(e) : null, bc = EX.brollClip ? EX.brollClip(e) : null;
    grid.innerHTML = "";
    for (const x of list) {
      const on = sw ? (sw.src === (x.lib || x.src)) : bc && bc.swap ? false : x.cur;
      const t = document.createElement("button"); t.type = "button"; t.className = "sgTile" + (on ? " on" : ""); t.title = [x.label, x.why].filter(Boolean).join("\n");
      t.innerHTML = (x.thumb ? `<img src="${esc(x.thumb)}" alt="" loading="lazy">` : "") + `<b>${esc(x.label || "")}</b>`;
      t.onclick = () => { if (on && !sw) return; t.classList.add("busy"); Promise.resolve(useIt(e, x)).finally(() => t.classList.remove("busy")); };
      grid.append(t);
    }
  };
  const k = S.id + "|" + e.id, c = C.get(k);
  if (c && c.list && Date.now() - c.at < 60000) draw(c.list);
  else { draw(null); const p = c && c.wait ? c.wait : listFor(e).then(list => { C.set(k, { at: Date.now(), list }); return list; }).catch(() => []);
    if (!c || !c.wait) C.set(k, { at: Date.now(), wait: p }); p.then(draw); }
  return box;
};
})();
