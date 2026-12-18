// Clyp (the owner 2026-11-20): "if i click my own has to show me the preview of the user b roll library. for all clyp system".
// "Your own" → "Your B-roll library": the creator's own B-roll (or, for a client's video, only that client's) as a grid of stills
// with each clip's description; hover or click one to watch it; "Use for this moment" puts it on the moment exactly like an upload.
// The Studio serves it (edit-studio/app/brolllib.js): GET /api/projects/<id>/broll-library, .../thumb/<clip>, .../play/<clip>
// (a short 480p preview, made once), POST /api/projects/<id>/broll-pick {clip} → the same object an upload returns.
// Uses library-panel.js's look (libWrap, libBox, libGrid, libCard). Upload stays one click away in the footer.
"use strict";

function brollPanel(sl, use, add) {
  const prev = $(".libWrap"); if (prev) prev.remove();
  const base = `/api/projects/${encodeURIComponent(cur.id)}/broll-library`;
  let all = [], shapeNote = "", q = "", folder = "", sel = null, take = null, busy = false;
  const close = () => { wrap.remove(); removeEventListener("keydown", onKey, true); };
  const onKey = e => { if (e.key === "Escape" && !busy) { e.preventDefault(); close(); } };
  const title = h("h2", {}, "Your ", h("em", {}, "B-roll"));
  const search = h("input", { class: "libSearch", type: "search", placeholder: "Search your clips: phone, beach, gym, walking…", "aria-label": "Search your B-roll",
    oninput: e => { q = e.target.value.trim().toLowerCase(); paint(); } });
  const chips = h("div", { class: "libChips", role: "group", "aria-label": "Folder" }), grid = h("div", { class: "libGrid" }), status = h("div", { class: "small muted libStatus" }, "Loading your B-roll…");
  const useBtn = h("button", { class: "btn primary", disabled: true, onclick: () => pick() }, "Use for this moment"), pickName = h("div", { class: "libPicked small" }, "Pick a scene.");
  const takesRow = h("div", { class: "brTakes", hidden: true });
  const upBtn = h("button", { class: "btn", type: "button", onclick: () => { close(); cuPick(add); } }, "Upload a file instead");
  const box = h("div", { class: "libBox", role: "dialog", "aria-modal": "true", "aria-label": "Your B-roll" },
    h("div", { class: "libHead" }, h("div", {}, title, h("div", { class: "small muted" }, `${fmt1(sl.t0)}–${fmt1(sl.t1)}`, sl.line ? ` · “${String(sl.line).slice(0, 90)}${String(sl.line).length > 90 ? "…" : ""}”` : "")),
      h("button", { class: "libX", type: "button", "aria-label": "Close", onclick: () => { if (!busy) close(); } }, "×")),
    h("div", { class: "libTools" }, search, chips), status, grid, takesRow,
    h("div", { class: "libFoot" }, pickName, h("div", { class: "small dim" }, "One tile per scene. Hover to watch; pick a take below. You choose where it starts after."), upBtn, useBtn));
  const wrap = h("div", { class: "libWrap", onclick: e => { if (e.target === wrap && !busy) close(); } }, box);
  const wide = typeof isWide === "function" && isWide(); grid.classList.toggle("wide", wide);
  document.body.append(wrap); addEventListener("keydown", onKey, true); search.focus();

  const len = d => d ? (d >= 60 ? Math.floor(d / 60) + ":" + String(Math.round(d % 60)).padStart(2, "0") : Math.round(d) + "s") : "";
  const play = (c, it, tid) => { const t = $(".libThumb", c); const old = $("video", t); if (old && old.dataset.id === (tid || it.id)) return; if (old) old.remove();
    const v = h("video", { class: "libLive", "data-id": tid || it.id, src: `${base}/play/${encodeURIComponent(tid || it.id)}`, autoplay: true, loop: true, muted: true, playsinline: true });
    v.oncanplay = () => v.classList.add("on"); v.onerror = () => { v.remove(); if (it.onDrive) t.dataset.note = "Can't preview this one from Drive"; }; t.append(v); };
  const stop = c => { if (c.classList.contains("on")) return; const v = $(".libThumb video", c); if (v) v.remove(); };
  function card(it) {
    let hov = 0;
    const c = h("button", { type: "button", class: "libCard" + (sel && sel.id === it.id ? " on" : ""), title: it.what,
      onclick: () => { sel = it; take = it.id; $$(".libCard", grid).forEach(x => { x.classList.toggle("on", x === c); if (x !== c) stop(x); }); play(c, it); pickName.innerHTML = ""; pickName.append(h("b", {}, it.what)); useBtn.disabled = false; paintTakes(c, it); },
      onmouseenter: () => { clearTimeout(hov); hov = setTimeout(() => play(c, it), it.onDrive ? 450 : 150); }, onmouseleave: () => { clearTimeout(hov); stop(c); } },
      h("div", { class: "libThumb" }, h("img", { src: `${base}/thumb/${encodeURIComponent(it.id)}`, alt: "", loading: "lazy", style: { objectFit: "cover" }, onerror: e => { e.target.style.visibility = "hidden"; } }),
        it.duration ? h("span", { class: "brLen" }, len(it.duration)) : null, it.takes && it.takes.length > 1 ? h("span", { class: "brTakesN", title: "One scene, several cuts of it" }, it.takes.length + " takes") : null, it.onDrive ? h("span", { class: "brDrive", title: "On Drive: it comes to this Mac when you use it" }, "Drive") : null,
        it.crop ? h("span", { class: "brCrop", title: "Another shape: it is cropped to fill this edit's frame, on its action" }, "Cropped to fit") : null),
      h("div", { class: "libName" }, it.what), it.tags && it.tags.length ? h("div", { class: "libAbout" }, it.tags.join(" · ")) : null);
    return c;
  }
  // the scene's takes: watch one in the tile, use the one you like (each is a different cut of the same scene)
  function paintTakes(c, it) {
    takesRow.innerHTML = ""; const ts = it.takes || []; takesRow.hidden = ts.length < 2; if (ts.length < 2) return;
    takesRow.append(h("span", { class: "small muted" }, `${ts.length} takes of this scene:`));
    ts.forEach((t, i) => takesRow.append(h("button", { type: "button", class: "libChip" + (t.id === take ? " on" : ""), title: t.what,
      onclick: () => { take = t.id; play(c, it, t.id); paintTakes(c, it); pickName.innerHTML = ""; pickName.append(h("b", {}, t.what || it.what)); } },
      `Take ${i + 1}`, h("span", {}, [t.at != null ? len(t.at) + " in" : "", t.duration ? len(t.duration) : "", t.onDrive ? "Drive" : ""].filter(Boolean).join(" · ")))));
  }
  function paintChips() {
    const n = {}; all.forEach(it => { if (it.folder) n[it.folder] = (n[it.folder] || 0) + 1; });
    const fs = Object.entries(n).sort((a, b) => b[1] - a[1]); chips.innerHTML = ""; if (fs.length < 2) return;
    [["", all.length], ...fs.slice(0, 14)].forEach(([f, k]) => chips.append(h("button", { type: "button", class: "libChip" + (f === folder ? " on" : ""), "aria-pressed": String(f === folder),
      onclick: () => { folder = f; paintChips(); paint(); } }, f || "All", h("span", {}, String(k)))));
  }
  function paint() {
    const words = q.split(/\s+/).filter(Boolean);
    const show = all.filter(it => (!folder || it.folder === folder) && words.every(w => (it.what + " " + (it.tags || []).join(" ") + " " + it.folder).toLowerCase().includes(w)));
    grid.innerHTML = ""; show.slice(0, 240).forEach(it => grid.append(card(it)));
    if (!show.length) grid.append(h("div", { class: "muted libEmpty" }, all.length ? "No clip matches that. Try other words." : "No clips here yet."));
    const cuts = all.reduce((n, it) => n + Math.max(1, (it.takes || []).length), 0);
    status.textContent = `${show.length} of ${all.length} scenes` + (cuts > all.length ? ` (${cuts} clips, grouped by scene)` : "") + (show.length > 240 ? " (the first 240 shown: search to narrow it)" : "") + (shapeNote ? " · " + shapeNote : "");
  }
  async function pick() {
    if (!sel || busy) return; busy = true; useBtn.disabled = true; upBtn.disabled = true;
    const t = (sel.takes || []).find(x => x.id === take), drive = t ? t.onDrive : sel.onDrive;
    useBtn.textContent = drive ? "Getting it from Drive…" : "Adding…";
    try { const r = await api(`/api/projects/${encodeURIComponent(cur.id)}/broll-pick`, { method: "POST", body: { clip: take || sel.id } }); busy = false; close(); await use(r); }
    catch (e) { busy = false; useBtn.disabled = false; upBtn.disabled = false; useBtn.textContent = "Use for this moment"; toast(errText(e), 7000); }
  }
  (async () => {
    try {
      const r = await api(base);
      if (r.who) { title.innerHTML = ""; title.append(r.who + (/s$/i.test(r.who) ? "' " : "'s "), h("em", {}, "B-roll")); }
      all = r.clips || []; shapeNote = r.shapeNote || ""; if (r.note && !all.length) { grid.innerHTML = ""; grid.append(h("div", { class: "muted libEmpty" }, r.note)); status.textContent = ""; return; }
      paintChips(); paint();
    } catch (e) { status.textContent = "Couldn't open the B-roll library: " + (e.message || e); }
  })();
}

// small badges on the cards (the rest is library-panel.js's look)
(() => { const s = document.createElement("style"); s.textContent =
  ".libThumb .brLen,.libThumb .brDrive{position:absolute;z-index:2;bottom:6px;font-size:11px;font-weight:700;line-height:1;padding:4px 6px;border-radius:6px;background:rgba(0,0,0,.62);color:#fff}" +
  ".libThumb .brTakesN{position:absolute;z-index:2;top:6px;right:6px;font-size:11px;font-weight:700;line-height:1;padding:4px 6px;border-radius:6px;background:rgba(0,0,0,.62);color:#fff}" +
  ".brTakes{display:flex;flex-wrap:wrap;gap:6px;align-items:center;padding:8px 24px}.brTakes[hidden]{display:none}" +
  ".libThumb .brCrop{position:absolute;z-index:2;top:6px;left:6px;font-size:11px;font-weight:700;line-height:1;padding:4px 6px;border-radius:6px;background:rgba(0,0,0,.62);color:#fff}" +
  ".libThumb .brLen{right:6px}.libThumb .brDrive{left:6px}.libThumb .libLive{opacity:0;transition:opacity .15s;object-fit:cover}.libThumb .libLive.on{opacity:1}" +
  ".cuGoneAll .om{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;text-align:center;padding:10px}.cuGoneAll .om span{font-size:12px}";
  document.head.append(s); })();
