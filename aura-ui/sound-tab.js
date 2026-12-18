// The Visuals step's Sound tab (the owner 2026-11-27: "make anoter tab ( sound ) then we can switch and pick the soudn effect we want
// to use on those moemt" ... "ofc we can still choose here [Preview's Edit tab], but like that proces on the visual tab shold come
// first"). A "Visuals | Sound" switch on step 5. Sound lists every sound moment like the visual moments: its time and line,
// Claude's pick, 2-3 other sounds (the template's own first, then new Drive sounds, then older ones), each with a play button and
// a one-line reason, and "Your own" from the library.
//   Before a preview: the moments are Claude's draft (aurai-sound sound_pairs.py moments); a pick is saved in choices.json
//   "sfxPicks" and the build plays it on the sound nearest its time.
//   After a preview: the moments are the preview's real sounds; a pick is a live swap (live-sound.json, the same file the
//   Preview's Edit tab writes), heard at once and kept in every later mix.
// Uses studio.js's globals (h, api, CH, cur, P, save, render, fmt1, toast, tt). studio.js calls soundTab.wrap(v) at the top of rVisuals.
"use strict";
(function () {
  const css = `
.sndSw{display:flex;gap:4px;padding:3px;border-radius:12px;background:var(--panel2,rgba(127,127,127,.12));width:max-content;margin:18px 24px 0}
.sndSw button{border:0;background:transparent;color:inherit;font:inherit;font-size:13px;font-weight:600;padding:6px 16px;border-radius:9px;cursor:pointer;opacity:.7}
.sndSw button.on{background:var(--bg,#fff);opacity:1;box-shadow:0 1px 3px rgba(0,0,0,.12)}
.sndSw button i{font-style:normal;font-weight:500;opacity:.6;margin-left:6px;font-size:11.5px}
.sndRow{display:grid;grid-template-columns:minmax(160px,230px) 1fr;gap:16px;padding:14px 0;border-top:1px solid var(--line,rgba(127,127,127,.18))}
.sndRow:first-child{border-top:0}
.sndWhen{font-variant-numeric:tabular-nums;font-size:12.5px;font-weight:600}
.sndLine{font-size:13px;margin-top:3px}
.sndWhy{font-size:12px;opacity:.65;margin-top:4px;line-height:1.35}
.sndOpts{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px}
.sndOpt{position:relative;border:1.5px solid var(--line,rgba(127,127,127,.22));border-radius:12px;padding:9px 10px 9px 44px;cursor:pointer;min-height:58px;background:var(--bg,transparent)}
.sndOpt:hover{border-color:var(--dim,rgba(127,127,127,.5))}
.sndOpt.on{border-color:var(--accent,#ff7a1a);background:rgba(255,122,26,.07)}
.sndOpt .pk{font-size:10.5px;font-weight:600;text-transform:uppercase;letter-spacing:.04em;opacity:.6;display:block}
.sndOpt.on .pk{color:var(--accent,#ff7a1a);opacity:1}
.sndOpt b{font-size:12.5px;font-weight:600;display:block;margin-top:1px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sndOpt small{display:block;font-size:11.5px;opacity:.65;line-height:1.3;margin-top:2px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.sndOpt .tg{font-size:10px;font-weight:600;padding:1px 6px;border-radius:999px;background:rgba(255,122,26,.14);color:var(--accent,#ff7a1a);margin-left:4px;vertical-align:1px}
.sndPlay{position:absolute;left:9px;top:50%;transform:translateY(-50%);width:28px;height:28px;border-radius:50%;border:1px solid var(--line,rgba(127,127,127,.3));background:transparent;color:inherit;font-size:10px;cursor:pointer;padding:0}
.sndPlay.on{background:var(--accent,#ff7a1a);border-color:transparent;color:#111}
.sndOwn{padding-left:12px;border-style:dashed}
.sndLib{grid-column:1/-1;border:1px solid var(--line,rgba(127,127,127,.22));border-radius:12px;padding:8px}
.sndLib input{width:100%;box-sizing:border-box;padding:7px 10px;border-radius:8px;border:1px solid var(--line,rgba(127,127,127,.3));background:transparent;color:inherit;font:inherit;font-size:13px}
.sndCats{display:flex;gap:6px;margin-top:6px}
.sndCats button{border:1px solid var(--line,rgba(127,127,127,.3));background:transparent;color:inherit;border-radius:99px;padding:4px 10px;font:inherit;font-size:12px;cursor:pointer}
.sndCats button i{font-style:normal;opacity:.6;margin-left:4px}
.sndCats button.on{background:rgba(127,127,127,.28);border-color:currentColor;font-weight:700}
.sndLibList{max-height:240px;overflow:auto;margin-top:6px;display:flex;flex-direction:column;gap:2px}
.sndLibRow{display:grid;grid-template-columns:30px 1fr auto;align-items:center;gap:8px;padding:3px 6px;border-radius:8px;font-size:12.5px}
.sndLibRow:hover{background:rgba(127,127,127,.1)}
.sndLibRow .sndPlay{position:static;transform:none}
.sndLibRow span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
@media (max-width:760px){.sndRow{grid-template-columns:1fr}}`;
  const st = document.createElement("style"); st.textContent = css; document.head.append(st);

  let lastV = null, dataSig = "";
  let mode = "visuals", data = null, dataFor = "", loading = false, live = null, lib = null, ownCat = "all", openOwn = "", playing = "", audio = null;
  const enc = encodeURIComponent, nameOf = f => String(f || "").split("/").pop().replace(/\.[a-z0-9]+$/i, "");
  const url = f => `/aurai/live/${enc(cur.id)}/audio?p=${enc(f)}`;
  function hear(f, btn) {
    try { if (audio) audio.pause(); document.querySelectorAll(".sndPlay.on").forEach(b => { b.classList.remove("on"); b.textContent = "▶"; });
      if (!f || playing === f) { playing = ""; return; }
      audio = new Audio(url(f)); audio.play().catch(() => toast("Couldn't play that sound")); playing = f; if (btn) { btn.classList.add("on"); btn.textContent = "■"; }
      audio.onended = () => { playing = ""; if (btn) { btn.classList.remove("on"); btn.textContent = "▶"; } };
    } catch {}
  }
  const playBtn = f => { const b = h("button", { type: "button", class: "sndPlay" + (playing === f ? " on" : ""), title: "Listen", onclick: ev => { ev.stopPropagation(); hear(f, b); } }, playing === f ? "■" : "▶"); return b; };

  async function load(force) {
    if (!cur || !cur.id || loading) return; loading = true;
    try {
      dataSig = sigNow(); const r = await fetch(`/aurai/live/${enc(cur.id)}/moments`, { cache: "no-store" }); data = await r.json(); dataFor = cur.id;
      if (data.phase === "built") { const l = await fetch(`/aurai/live/${enc(cur.id)}`, { cache: "no-store" }); live = l.ok ? await l.json() : { rev: 0 }; }
    } catch (e) { data = { ok: false, why: String(e.message || e), moments: [] }; dataFor = cur.id; }
    loading = false; if (mode === "sound" && cur.stage === "visuals") redraw();
  }
  const redraw = () => { const v = lastV, y = v ? v.scrollTop : 0; render(); if (v) v.scrollTop = y; };
  // the moments are made again when the pictures change or a preview is built (the server checks the files; this only asks again)
  const sigNow = () => JSON.stringify([((P && P.visuals && P.visuals.slots) || []).map(x => x.t0), P && P.preview && P.preview.video, P && P.preview && P.preview.at]);

  // what is playing at this moment now: pre-build = the creator's pick (choices.json sfxPicks) else Claude's; post-build = a live swap else the preview's
  const picks = () => (CH.sfxPicks = CH.sfxPicks || {});
  const liveAdd = m => ((live && live.add) || []).find(x => x.swapOf === "snd:" + m.id) || null;
  const nowFile = m => data.phase === "built" ? ((liveAdd(m) || {}).file || m.file) : ((picks()[m.id] || {}).file || m.file);
  async function putLive(fn) {
    const r = await fetch(`/aurai/live/${enc(cur.id)}`, { cache: "no-store" }); const s = r.ok ? await r.json() : { rev: 0 }; fn(s);
    const w = await fetch(`/aurai/live/${enc(cur.id)}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(s) });
    if (!w.ok) throw new Error("couldn't save"); live = await w.json();
  }
  async function choose(m, f, name) {
    hear(""); if (typeof readOnly === "function" && readOnly()) return toast("This edit is finished. Make a new version to change it.", 3500);
    const back = f === m.file;
    try {
      if (data.phase === "built") {          // live: the preview's sound goes (kept, so choosing it again brings it back), the new one plays at its time
        const key = String(m.t);
        await putLive(s => { s.add = (s.add || []).filter(x => x.swapOf !== "snd:" + m.id); s.sfx = s.sfx || {};
          if (back) { if (s.sfx[key] && s.sfx[key].id === "snd:" + m.id) delete s.sfx[key]; return; }
          s.sfx[key] = { off: true, id: "snd:" + m.id, file: m.file }; s.add.push({ id: "s" + Date.now().toString(36), t: m.t, file: f, name, kind: m.kind, swapOf: "snd:" + m.id, r: Date.now() }); });
        toast(back ? "Back to the preview's sound" : `“${name}” plays here now`, 2600);
      } else {
        if (back) delete picks()[m.id]; else picks()[m.id] = { t: m.t, file: f, name, kind: m.kind };
        save(); toast(back ? "Back to Claude's pick" : `“${name}” here, in the next build`, 2600);
      }
    } catch (e) { toast("Couldn't save: " + (e.message || e), 5000); }
    redraw();
  }

  function ownPanel(m) {
    const q = h("input", { type: "search", placeholder: "Search our sound library", onkeydown: e => e.stopPropagation() }), list = h("div", { class: "sndLibList" }), cats = h("div", { class: "sndCats" });
    const isMeme = f => /\bmeme\b/.test((f.name + " " + nameOf(f.file)).toLowerCase());   // the meme pack (library/sfx/meme-*.wav), the owner 2026-11-29
    const fill = () => {
      list.innerHTML = ""; cats.innerHTML = ""; if (!lib) { list.append(h("div", { class: "small muted" }, "Loading…")); return; }
      const nm = lib.filter(isMeme).length;
      if (nm) for (const [k, label, n] of [["all", "All", lib.length], ["meme", "Meme", nm]])
        cats.append(h("button", { type: "button", class: ownCat === k ? "on" : "", onclick: () => { ownCat = k; fill(); list.scrollTop = 0; } }, h("span", {}, label), h("i", {}, String(n))));
      const s = q.value.trim().toLowerCase(), rows = lib.filter(f => (ownCat !== "meme" || isMeme(f)) && (!s || (f.name + " " + (f.folder || "") + " " + nameOf(f.file)).toLowerCase().includes(s)))
        .sort((a, b) => (nameOf(b.file).startsWith("ds-") - nameOf(a.file).startsWith("ds-"))).slice(0, 200);      // new Drive sounds first
      if (!rows.length) list.append(h("div", { class: "small muted" }, "Nothing matches that."));
      for (const f of rows) list.append(h("div", { class: "sndLibRow" }, playBtn(f.file), h("span", { title: f.name }, f.name + (f.folder ? "  ·  " + f.folder : "")),
        h("button", { type: "button", class: "btn sm primary", onclick: () => { openOwn = ""; choose(m, f.file, f.name); } }, "Use")));
    };
    q.oninput = fill; fill();
    if (!lib) api("/rv/api/sfx").then(r => { lib = r.files || []; fill(); }).catch(() => { lib = []; fill(); });
    setTimeout(() => q.focus(), 0);
    return h("div", { class: "sndLib" }, q, cats, list);
  }

  function row(m) {
    const now = nowFile(m), built = data.phase === "built";
    const tile = (f, name, label, why, tag) => h("div", { class: "sndOpt" + (now === f ? " on" : ""), title: name, onclick: () => { if (now !== f) choose(m, f, name); } },
      playBtn(f), h("span", { class: "pk" }, label), h("b", {}, name, tag ? h("span", { class: "tg" }, tag) : null), why ? h("small", {}, why) : null);
    const opts = h("div", { class: "sndOpts" }, tile(m.file, m.name || nameOf(m.file), built ? "In the preview" : "Claude's pick", m.why));
    (m.opts || []).forEach((o, i) => opts.append(tile(o.file, o.name || nameOf(o.file), "Option " + (i + 2), o.why, o.src === "kit" ? "style's own" : o.new ? "new" : "")));
    const mine = now !== m.file && !(m.opts || []).some(o => o.file === now);
    opts.append(h("div", { class: "sndOpt sndOwn" + (mine ? " on" : ""), onclick: () => { openOwn = openOwn === m.id ? "" : m.id; redraw(); } },
      h("span", { class: "pk" }, "Your own"), h("b", {}, mine ? nameOf(now) : "From the library"), h("small", {}, mine ? "your pick" : "Search every sound")));
    if (openOwn === m.id) opts.append(ownPanel(m));
    return h("div", { class: "sndRow" }, h("div", {}, h("div", { class: "sndWhen" }, fmt1(m.t)), m.line ? h("div", { class: "sndLine" }, "“" + m.line + "”") : null, h("div", { class: "sndWhy" }, m.why || "")), opts);
  }

  function renderSound(v) {
    const w = h("div", { class: "wrap" });
    w.append(h("h1", { html: "Sound <em>effects</em>" }));
    if (dataFor !== cur.id) { data = null; live = null; }
    if (!data) { w.append(h("p", { class: "sub" }, "Finding the sound for each moment…"), h("div", { class: "card muted" }, h("span", { class: "libSpin", "aria-hidden": "true" }), " Claude is picking a sound and two or three others for every moment.")); v.append(w); load(); return; }
    const off = ((CH.sound || {}).sfx) === "off";
    w.append(h("p", { class: "sub" }, data.phase === "built"
      ? "Every sound in your preview, with other sounds that fit that moment. Press ▶ to listen, click one to use it: you hear it in the preview at once. You can still change any sound later in Preview › Edit."
      : "Claude's pick for each moment where something lands, and other sounds that fit it. Press ▶ to listen, click one to use it. The preview is built with the sounds you pick here. The build may add a few small sounds (a tick on a list row); change those later in Preview › Edit."));
    if (off) w.append(h("div", { class: "card muted" }, "Sound effects are off for this edit (Sound & music). Turn them on there to hear these."));
    if (!data.ok && !(data.moments || []).length) { w.append(h("div", { class: "card muted" }, "Couldn't list the sounds yet. " + (data.why ? "(" + String(data.why).split("\n").pop() + ")" : ""))); v.append(w); return; }
    if (!(data.moments || []).length) { w.append(h("div", { class: "card muted" }, "This edit has no sound effects to pick.")); v.append(w); return; }
    const n = data.moments.filter(m => nowFile(m) !== m.file).length;
    if (n) w.append(h("div", { class: "small muted", style: { margin: "0 0 8px" } }, `${n} of ${data.moments.length} moments use a sound you picked.`));
    const list = h("div", { class: "card" }); data.moments.forEach(m => list.append(row(m))); w.append(list); v.append(w);
  }

  window.soundTab = {
    // studio.js rVisuals: draw the switch; true = the Sound side is drawn (rVisuals stops), false = draw the visuals under it
    wrap(v) {
      lastV = v;
      if (dataFor && dataFor !== cur.id) { data = null; live = null; mode = "visuals"; openOwn = ""; }
      if (data && dataFor === cur.id && !loading && dataSig !== sigNow()) data = null;      // new pictures or a new preview: ask again
      const n = data && data.moments ? data.moments.length : null;
      const sw = h("div", { class: "sndSw", role: "tablist" },
        h("button", { type: "button", class: mode === "visuals" ? "on" : "", onclick: () => { if (mode !== "visuals") { hear(""); mode = "visuals"; redraw(); } } }, "Visuals"),
        h("button", { type: "button", class: mode === "sound" ? "on" : "", onclick: () => { if (mode !== "sound") { mode = "sound"; redraw(); } } }, "Sound", n != null ? h("i", {}, String(n)) : null));
      v.append(sw);
      if (mode !== "sound") { if (!data && !loading && cur && cur.id) load(); return false; }      // the count shows on the switch once known
      renderSound(v); return true;
    },
    reload() { data = null; dataFor = ""; },
  };
})();
