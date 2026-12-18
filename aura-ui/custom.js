// Clyp: the creator's own controls. This template, Pacing, Move me down, the mixer, hook timing (The look); own media, graphic text, add and
// remove a moment (Visuals); who stays in frame (Faces); their rules (The look, Settings). Loaded before studio.js; every name here starts with cu.
// The app never edits: each control records a choice (or, once a preview exists, a direct edit) and Claude does the work (references/protocol.md).
// Nothing is written until the creator changes something, so pressing Next through every stage gives the same edit as before.
const CU = { edits: [], editsId: null, offered: new Set(), mix: null, open: {} };
const cuBase = (s = styleOf()) => (s && s.mine ? CAT.styles.find(x => x.id === s.base) : s) || s || {};      // a saved style has its template's settings, pacing and headroom
const cuNum = v => String(+(+v).toFixed(3));
const cuRow = (label, el, cls) => h("div", { class: "hopt cuRow" + (cls ? " " + cls : "") }, h("span", { class: "small muted" }, label), el);
const cuSeg = (items, now, pick, attrs) => { const seg = h("div", { class: "seg sm", ...attrs }, ...items.map(([k, n, t]) => h("button", { class: now === k ? "on" : "", title: t || "", "data-v": String(k), onclick: e => { $$("button", seg).forEach(b => b.classList.toggle("on", b === e.currentTarget)); pick(k); } }, n))); return seg; };
const cuSlide = (o, input, change) => { const lab = h("span", { class: "small cuVal" }), i = h("input", { type: "range", min: o.min, max: o.max, step: o.step || 1, value: o.value, oninput: e => { lab.textContent = o.show(+e.target.value); input(+e.target.value); }, onchange: e => { if (change) change(+e.target.value); } }); lab.textContent = o.label !== undefined ? o.label : o.show(+o.value); return h("div", { class: "cuSl", ...(o.attrs || {}) }, i, lab); };

// ---------- The Panel tab on The look (catalog style bottomPanel, the numbers each panel skill's 06_crops.py uses on the 1080x1920 frame): their framing in the panel, their head over its edge
const cuRises = (L, b) => !(L.tplFor === b.id && L.tpl && L.tpl.headRisesAbovePanel === false);      // "Your setup" is drawn as on, the template's default
function cuPanelFit(B, rises) {
  const F = (P && P.faces) || {}, ar = F.width && F.height ? F.width / F.height : 9 / 16, m = cuMain(), bx = (m && m.boxes) || [], med = k => { const a = bx.map(b => b[k]).sort((x, y) => x - y); return a[a.length >> 1]; };
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v)), fy = bx.length ? med(2) : .28, fb = bx.length ? med(4) : .18, cx = bx.length ? med(1) + med(3) / 2 : .5;
  const top = fy - .35 * fb, chin = fy + 1.1 * fb, head = rises ? B.head : 0, ph = B.h + head, Ho = Math.max(270 / (chin - top), B.w / ar, ph), Wo = Ho * ar;      // a face box stops short of the hair and the chin
  const vy = clamp(top * Ho - (rises ? B.head - B.rise : 30), 0, Ho - ph), vx = clamp(cx * Wo - B.w / 2, 0, Wo - B.w), headTop = B.y - head + top * Ho - vy;
  return { B, rises, head, ph, Wo, Ho, vx, vy, cx: cx * Wo, cy: (top + chin) / 2 * Ho, rx: (chin - top) * Ho * .42, ry: (chin - top) * Ho * .58, spot: { x: .5, y: +((rises ? Math.min(B.cap, headTop - 52) : B.y - 70) / 1920).toFixed(3) } };
}
function cuPanelMock(G, vid) {
  const { B, head, ph } = G, pc = (v, of) => +(v / of * 100).toFixed(3) + "%", place = { left: pc(-G.vx, B.w), top: pc(-G.vy, ph), width: pc(G.Wo, B.w), height: pc(G.Ho, ph) };
  Object.assign(vid.style, place);
  const win = h("div", { class: "bpWin", style: { left: pc(B.x, 1080), top: pc(B.y - head, 1920), width: pc(B.w, 1080), height: pc(ph, 1920) } });
  win.append(h("div", { class: "bpBody", style: { clipPath: `inset(${pc(head, ph)} 0 0 0 round ${pc(B.r, B.w)} ${pc(B.r, B.w)} 0 0 / ${pc(B.r, ph)} ${pc(B.r, ph)} 0 0)` } }, vid));
  if (head) {      // above the edge only the speaker shows: an oval around the head stands in for the cut-out here
    const top = vid.cloneNode(); Object.assign(top.style, place, { clipPath: `ellipse(${pc(G.rx, G.Wo)} ${pc(G.ry, G.Ho)} at ${pc(G.cx, G.Wo)} ${pc(G.cy, G.Ho)})` });
    win.append(h("div", { class: "bpHead", style: { clipPath: `inset(0 0 ${pc(B.h, ph)} 0)` } }, top));
  }
  return win;
}

// Before-and-after pictures for a template setting, by setting id: [option, words, picture]. No picture = drawn here, in the creator's accent. A card presses that option's button
const CU_DEMO = {
  headRisesAbovePanel: [[true, "Head rises above the edge"], [false, "Head stays inside"]],   // text demo (the pack's photos were removed 2026-12-07)
  headingLine2: [["block", "On an accent block"], ["underline", "Plain with an underline"]]
};
const cuDemo = (st, rowEl, now, demos) => {
  const items = CU_DEMO[st.id]; if (!items) return null;
  const cards = items.map(([v, name, img]) => h("button", { class: "cuDemoCard", "data-demo": String(v), onclick: () => { const b = rowEl.querySelector(`[data-v="${v}"]`); if (b) b.click(); } },
    img ? h("img", { src: img, alt: name }) : h("div", { class: "cuDemoHd" }, h("span", {}, "Stop Losing Viewers"), h("span", { class: v }, "In The First 3 Seconds")), h("span", { class: "small" }, name)));
  demos.push(() => cards.forEach((c, i) => c.classList.toggle("on", String(now()) === String(items[i][0]))));
  return h("div", { class: "cuDemo" }, ...cards);
};

// ---------- This template: catalog style `settings`, saved as look.tpl = {id: value}, only what differs from the template (look.tplFor = the template they were set on)
function cuTplPanel(L, save) {
  const b = cuBase(), list = Array.isArray(b.settings) ? b.settings : [], sid = b.id; if (!list.length) return null;
  const T = () => (L.tplFor === sid && L.tpl) || {}, reset = h("a", { href: "#", class: "small hidden", onclick: e => { e.preventDefault(); delete L.tpl; delete L.tplFor; save(); render(); } }, "Back to the template's way");
  const demos = [], paint = () => { reset.classList.toggle("hidden", !Object.keys(T()).length); demos.forEach(d => d()); };
  // st.setup: the default comes from this creator's own setup answers, so "Your setup" is a choice of its own and any value is written as it is
  const set = (st, v) => { const n = { ...T() }; if (v === undefined || (v === st.default && !st.setup)) delete n[st.id]; else n[st.id] = v; if (Object.keys(n).length) { L.tpl = n; L.tplFor = sid; } else { delete L.tpl; delete L.tplFor; } save(); paint(); if (st.id === "headRisesAbovePanel") render(); };      // the Panel mock-up draws this one
  const row = st => {
    const cur = T()[st.id], attrs = { "data-tpl": st.id }, fmtv = v => cuNum(v);
    if (st.type === "seg") return cuRow(st.label, cuSeg([...(st.setup ? [["", "Your setup", "What you answered when you set this template up"]] : []), ...st.options.map(o => [o.id, o.name])], cur !== undefined ? cur : st.setup ? "" : st.default, k => set(st, k === "" ? undefined : k), attrs), "col");
    if (st.type === "slider") return cuRow(st.label, cuSlide({ min: st.min, max: st.max, step: st.step, value: cur !== undefined ? cur : st.default, show: fmtv, label: cur === undefined && st.setup ? "Your setup" : undefined, attrs }, v => set(st, v)), "col");
    if (st.type === "color") return cuRow(st.label, h("input", { type: "color", class: "swatch", value: cur || st.default, ...attrs, oninput: e => set(st, e.target.value) }));
    if (st.setup) return cuRow(st.label, cuSeg([["", "Your setup"], [true, "On"], [false, "Off"]], cur !== undefined ? cur : "", k => set(st, k === "" ? undefined : k), attrs), "col");
    const on = cur !== undefined ? cur : st.default;
    return cuRow(st.label, h("label", { class: "switch small", ...attrs }, h("input", { type: "checkbox", checked: !!on, onchange: e => set(st, e.target.checked) }), h("i")));
  };
  const rows = []; for (const st of list) {
    const r = row(st); rows.push(r); if (st.hint) rows.push(h("div", { class: "hint cuHint" }, st.hint));
    const d = cuDemo(st, r, () => T()[st.id] !== undefined ? T()[st.id] : st.setup ? undefined : st.default, demos); if (d) rows.push(d);
  }
  paint(); return h("div", { class: "cuSec", id: "cuTpl" }, h("h3", {}, "This template"), h("div", { class: "small muted cuTplNote" }, "Claude applies these when it builds, so most of them only show up in your preview video."), h("div", { class: "hopts cuBox" }, ...rows, reset));
}

// ---------- Pacing: look.pace = {graphics, zooms, cuts, broll}, each less | normal | more. Only what this template has (catalog style `pace`), only what isn't normal is saved
const CU_PACE = { graphics: ["Graphics", "How many graphics Claude adds"], zooms: ["Zooms", "How often the camera pushes in"], cuts: ["Cuts", "How often the picture changes"], broll: ["B-roll", "How many clips and pictures Claude cuts to"] };
function cuPacePanel(L, save) {
  const has = Array.isArray(cuBase().pace) ? cuBase().pace : []; if (!has.length) return null;
  const P0 = () => L.pace || {}, set = (k, v) => { const n = { ...P0() }; if (v === "normal") delete n[k]; else n[k] = v; if (Object.keys(n).length) L.pace = n; else delete L.pace; save(); };
  return h("div", { class: "cuSec", id: "cuPace" }, h("h3", {}, "Pacing"), h("div", { class: "hopts cuBox" }, ...has.map(k => cuRow(CU_PACE[k][0], cuSeg([["less", "Less"], ["normal", "Normal"], ["more", "More"]], P0()[k] || "normal", v => set(k, v), { "data-pace": k, title: CU_PACE[k][1] }))),
    h("div", { class: "hint cuHint" }, "Normal is how the template does it. Claude moves one step either way and keeps the template's own rules.")));
}

// ---------- room above the head: media.json headTop against catalog headroom (styles with headroomAuto deal with it themselves)
const cuMovedPx = () => { const m = CH && CH.moveDown; return m != null ? +m : Math.round((+(P && P.suggest && P.suggest.reframe && P.suggest.reframe.dy) || 0) * 1920); };
function cuRoom(s) {
  const b = cuBase(s), M = (P && P.media) || {}; if (!b.headroom || b.headroomAuto || M.headTop == null || b.aspect === "16:9" || isLong(s)) return null;
  const px = Math.max(0, Math.ceil((b.headroom - M.headTop) * 1920 / 10) * 10), moved = cuMovedPx(), short = (M.headTop + moved / 1920) < b.headroom - .002;
  return { need: b.headroom, top: M.headTop, px, moved, short };
}
// on a Style card: this recording has too little room above the head for that template (The look offers Move me down)
const cuRoomTag = s => { const R = P && P.media ? cuRoom(s) : null; return R && R.short ? h("div", { class: "cuRoomTag", title: `The top of your head needs to sit about ${R.px} px lower for this style. You can move yourself down on The look.` }, "Your head sits high for this one. You can move down on The look.") : null; };
// live on the real frame: the camera slides down in The look's frame and the band above it is its own top rows, stretched as move_down.py stretches them
function cuMovePanel(phone, vid, save, render) {
  const R = cuRoom(); if (!R || !(R.px > 0 || R.moved > 0)) return null;
  const S = styleOf(), band = h("canvas", { class: "cuBand", width: 108, height: 40 }), line = h("i", { class: "cuNeed", style: { top: R.need * 100 + "%" } }, h("b", {}, "Top of your head sits below here"));
  const paintBand = px => { if (!vid) return; vid.style.top = px / 19.2 + "%"; band.style.height = px / 19.2 + "%"; try { if (vid.videoWidth) { const c = band.getContext("2d"), w = Math.min(vid.videoWidth, vid.videoHeight * 9 / 16), x = (vid.videoWidth - w) / 2; c.drawImage(vid, x, 0, w, 6, 0, 0, band.width, band.height); } } catch {} };
  if (vid) { phone.append(band, line); vid.addEventListener("loadeddata", () => paintBand(cuMovedPx())); vid.addEventListener("seeked", () => paintBand(cuMovedPx())); requestAnimationFrame(() => paintBand(cuMovedPx())); }
  const max = Math.max(R.px + 160, R.moved, 300), val = h("span", {});
  const commit = v => { const was = !!(P.suggest && P.suggest.reframe && P.suggest.reframe.dy); CH.moveDown = v || was ? v : null; save(); render(); };
  const sl = cuSlide({ min: 0, max, step: 10, value: R.moved, show: v => v ? `${v} px` : "Not moved", attrs: { id: "cuMove" } }, v => paintBand(v), commit);
  return h("div", { class: "cuSec", id: "cuRoom" }, h("h3", {}, "Room above your head"),
    h("div", { class: "hint", style: { marginTop: 0 } }, R.short ? `${S.name} needs the top of your head lower in the frame, or its pictures sit on your face. Slide yourself down and watch the frame.` : "You've made room for this style. Slide to change it."),
    h("div", { class: "hopts cuBox" }, cuRow("Move me down", sl, "col"), R.px > 0 ? h("button", { class: "btn sm", id: "cuMoveFit", onclick: () => commit(R.px) }, `Use what ${S.name} needs (${R.px} px)`) : null,
      h("div", { class: "hint cuHint" }, "Claude moves your camera down when you press Next. The top of the picture stretches to fill the gap, and captions under your chin move with you.")));
}

// ---------- hook timing (More options): look.hookTiming = {in, hold, out} seconds, the same three as the Edit tab's hook-timing edit: comes in over, holds, goes out over
function cuHookTiming(L, save, hk) {
  const box = h("div", { class: "hopts cuBox", id: "cuHookT" });
  const play = () => { const t = L.hookTiming; if (!t || !hk.isConnected) return; const a = t.in + t.hold + t.out || 1; hk.animate([{ opacity: 0 }, { opacity: 1, offset: t.in / a }, { opacity: 1, offset: (t.in + t.hold) / a }, { opacity: 0 }], { duration: a * 1000, easing: "linear" }); };
  const paint = () => { box.innerHTML = ""; const t = L.hookTiming;
    box.append(cuRow("Timing", cuSeg([["tpl", "Template's"], ["mine", "My timing"]], t ? "mine" : "tpl", k => { if (k === "mine") L.hookTiming = L.hookTiming || { in: .3, hold: 2.5, out: .2 }; else delete L.hookTiming; save(); paint(); }, { "data-hook": "mode" })));
    if (!t) return; const sl = (k, label, min, max) => cuRow(label, cuSlide({ min, max, step: .1, value: t[k], show: v => v.toFixed(1) + " s", attrs: { "data-hookt": k } }, v => { t[k] = +v.toFixed(1); save(); }, play), "col");
    box.append(sl("in", "Comes in over", 0, 1.5), sl("hold", "Holds for", .5, 8), sl("out", "Goes out over", 0, 1.5), h("button", { class: "btn sm", onclick: play }, "▶ Play it on the frame"), h("div", { class: "hint cuHint" }, "It appears as the video starts unless your hook opening says otherwise. Longer than the hook's words? Claude keeps it on the words it belongs to.")); };
  paint(); return box;
}

// ---------- the mixer (More options): sound.mix = {voice, music, sfx, duck} dB. Missing = as the template mixes it. duck = how far the music dips under speech, as designed = 6 dB
const CU_MIX = [["voice", "Voice", -6, 6], ["music", "Music", -12, 12], ["sfx", "Sound effects", -12, 12], ["duck", "Music dips under your voice", 0, 18]];
function cuMixer(SD, save, S) {
  const box = h("div", { class: "hopts cuBox", id: "cuMix" });
  const set = (k, v) => { const m = { ...(SD.mix || {}) }; if (k === "duck" ? v === 6 : v === 0) delete m[k]; else m[k] = v; if (Object.keys(m).length) SD.mix = m; else delete SD.mix; save(); };
  const paint = () => { box.innerHTML = ""; const M = SD.mix || {}, raw = !!SD.voiceRaw;
    for (const [k, label, min, max] of CU_MIX) {
      if ((k === "music" || k === "duck") && !SD.music) continue; if (k === "sfx" && SD.sfx === "off") continue;
      const dflt = k === "duck" ? 6 : 0, show = v => v === dflt ? (k === "duck" ? "As designed" : "As mixed") : k === "duck" ? (v ? `${v} dB` : "No dip") : `${v > 0 ? "+" : ""}${v} dB`;
      box.append(cuRow(label, cuSlide({ min, max, step: 1, value: M[k] !== undefined ? M[k] : dflt, show, attrs: { "data-mix": k } }, v => set(k, v)), "col"));
    }
    if (S.voice !== "raw") box.append(h("label", { class: "switch small", id: "cuRaw" }, h("input", { type: "checkbox", checked: raw, onchange: e => { if (e.target.checked) SD.voiceRaw = true; else delete SD.voiceRaw; save(); } }), h("i"), "Leave my voice as recorded"));
    box.append(h("div", { class: "hint cuHint" }, "Claude sets the voice to one steady level and mixes around it. These move each part from there. With your voice left as recorded, Claude skips the levelling.")); };
  CU.mix = paint; paint(); return box;
}

// ---------- their rules: the ones for this style on The look (each can be left off this video), and the offer, until it is answered, the second time they make the same change
async function cuRulesBox() {
  const box = h("div", { class: "cuSec hidden", id: "cuRules" }), id = cur.id;
  try {
    const r = await api(`/api/projects/${id}/rules`); if (id !== cur.id) return box; const off = () => CH.rulesOff || [];
    if (r.rules && r.rules.length) { box.classList.remove("hidden"); box.append(h("h3", {}, "Your rules"), h("div", { class: "hopts cuBox" }, ...r.rules.map(u => h("label", { class: "switch small" }, h("input", { type: "checkbox", "data-rule": u.id, checked: !off().includes(u.id), onchange: e => { const n = new Set(off()); if (e.target.checked) n.delete(u.id); else n.add(u.id); CH.rulesOff = n.size ? [...n] : null; save(); } }), h("i"), u.text)),
      h("div", { class: "hint cuHint" }, "Claude follows these on this video unless you switch one off here. ", h("a", { href: "#/settings" }, "Change them in Settings")))); }
    if (r.offer) cuOffer(r.offer);
  } catch {}
  return box;
}
function cuAfterSave() { clearTimeout(CU.offerT); CU.offerT = setTimeout(async () => { if (!cur.id || cur.stage === "settings") return; try { const r = await api(`/api/projects/${cur.id}/rules`); if (r.offer) cuOffer(r.offer); } catch {} }, 900); }
function cuOffer(o) {
  const key = o.style + "|" + o.key; if (CU.offered.has(key) || $("#cuOffer")) return; const id = cur.id, say = answer => { CU.offered.add(key); return api("/api/rules", { method: "POST", body: { project: id, key: o.key, answer } }); }, card = h("div", { id: "cuOffer", role: "status" });
                                                                                 // it counts as offered once answered, so leaving the page doesn't lose it
  card.append(h("b", {}, `Make this your rule for ${o.styleName}?`), h("div", { class: "small" }, `${o.text}. You did the same on “${o.other}”.`), h("div", { class: "small dim" }, "Claude would do it on every video in this style, and you'd see it on The look. Nothing changes unless you say yes."),
    h("div", { class: "row", style: { gap: "8px", marginTop: "10px" } }, h("button", { class: "btn primary sm", onclick: e => busy(e.currentTarget, "Saving…", async () => { await say("yes"); card.remove(); toast("Saved as your rule. Find it in Settings."); if (cur.stage === "look") render(); }) }, "Save as my rule"), h("button", { class: "btn sm quiet", onclick: () => { say("no").catch(() => {}); card.remove(); } }, "No thanks")));
  document.body.append(card);
}
function cuRulesCard() {
  const box = h("div", { class: "card setSec", id: "cuRulesCard" }, h("h2", {}, "Your rules"), h("p", { class: "small muted", style: { margin: "0 0 12px" } }, "When you make the same change on two videos in a style, the Studio offers to remember it. Claude follows these on every video in that style, and each one shows on The look, where you can switch it off for one video."));
  const list = h("div", {}, h("div", { class: "small dim" }, "Loading…")); box.append(list);
  const paint = async () => { let r; try { r = await api("/api/rules"); } catch { list.innerHTML = ""; list.append(h("div", { class: "small dim" }, "Couldn't read your rules.")); return; }
    list.innerHTML = ""; if (!r.rules.length) { list.append(h("div", { class: "small dim" }, "None yet.")); return; }
    for (const name of [...new Set(r.rules.map(u => u.styleName))]) { list.append(h("div", { class: "small muted cuRuleHead" }, name));
      for (const u of r.rules.filter(x => x.styleName === name)) list.append(h("div", { class: "row cuRule" }, h("span", { class: "grow small" }, u.text), h("span", { class: "small dim" }, (window.auraiLang && window.auraiLang() === "my" ? window.auraiDate(new Date(u.at), { day: "numeric", month: "short", year: "numeric" }) : new Date(u.at).toLocaleDateString())), h("button", { class: "btn sm quiet", "data-rule": u.id, onclick: async e => { e.currentTarget.disabled = true; try { await api("/api/rules/" + u.id, { method: "DELETE" }); toast("Rule removed"); } catch (er) { toast(errText(er), 6000); } paint(); } }, "Remove"))); } };
  paint(); return box;
}

// A top-level choice is cleared by sending null (the server merges, and null removes it), so these set null and never delete.
// ---------- Visuals: once a preview exists, changes wait as direct edits for "Send edits" on Preview. Before that they are ordinary choices
const cuAfter = () => !!(P && P.preview && P.preview.video);
const cuLocked = () => !!(P && finishedOnce());
const cuEditOf = (kind, target) => CU.edits.find(x => x.kind === kind && x.target === target && x.status === "pending");
const cuSent = (kind, target) => CU.edits.find(x => x.kind === kind && x.target === target && x.status === "sent");
async function cuLoadEdits() { if (!cuAfter()) { CU.edits = []; CU.editsId = cur.id; return; } try { const r = await api(`/api/projects/${cur.id}/edits`); CU.edits = r.items || []; CU.editsId = cur.id; } catch { CU.edits = []; } }
async function cuPut(kind, o) {
  const was = o.target != null ? cuEditOf(kind, o.target) : null, at = new Date().toISOString(), item = { id: was ? was.id : "v" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), kind, ...o, status: "pending", at: was ? was.at : at, updatedAt: at };
  const r = await api(`/api/projects/${cur.id}/edits`, { method: "PUT", body: { items: [item] } }); CU.edits = r.items || []; return item;
}
async function cuDrop(id) { const r = await api(`/api/projects/${cur.id}/edits`, { method: "PUT", body: { items: [], deleted: [id] } }); CU.edits = r.items || []; }
const cuFrom = sl => ({ type: "slot", t0: sl.t0, t1: sl.t1, text: sl.label || sl.line || "" });

async function cuUpload(file, tile) {
  const was = tile ? tile.textContent : ""; if (tile) { tile.classList.add("busy"); tile.dataset.was = was; }
  try { const r = await fetch(`/api/projects/${cur.id}/upload?name=${encodeURIComponent(file.name)}`, { method: "POST", body: file }), j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || r.statusText); return j; }
  catch (e) { toast(errText(e), 6000); return null; } finally { if (tile) tile.classList.remove("busy"); }
}
const cuPick = fn => { const i = h("input", { type: "file", accept: "video/*,image/*,.mov,.mkv,.heic", style: { display: "none" }, onchange: () => { const f = i.files[0]; i.remove(); if (f) fn(f); } }); document.body.append(i); i.click(); };
const cuDropOn = (el, fn) => { el.ondragover = e => { e.preventDefault(); e.stopPropagation(); el.classList.add("over"); }; el.ondragleave = () => el.classList.remove("over"); el.ondrop = e => { e.preventDefault(); e.stopPropagation(); el.classList.remove("over"); const f = e.dataTransfer.files[0]; if (f) fn(f); }; };
const cuClean = m => { const o = { src: m.src }; if (m.start) o.start = m.start; if (m.crop) o.crop = m.crop; return o; };       // what Claude needs; the rest is for showing it

// this slot's own media: a waiting edit, else the choice
function cuMedia(sl) { const x = cuEditOf("slot-media", sl.id); return x ? { ...x.to, ...(x.to.show || {}) } : ((CH.slotMedia || {})[sl.id] || null); }
async function cuSetMedia(sl, m) {
  if (cuAfter()) await cuPut("slot-media", { t: sl.t0, t1: sl.t1, target: sl.id, from: cuFrom(sl), to: { ...cuClean(m), kind: m.kind, name: m.name, show: { name: m.name, thumb: m.thumb, kind: m.kind, duration: m.duration, width: m.width, height: m.height } } });
  else { CH.slotMedia = CH.slotMedia || {}; CH.slotMedia[sl.id] = m; save(); }
}
async function cuClearMedia(sl) { const x = cuEditOf("slot-media", sl.id); if (x) await cuDrop(x.id); if (CH.slotMedia && CH.slotMedia[sl.id]) { delete CH.slotMedia[sl.id]; if (!Object.keys(CH.slotMedia).length) CH.slotMedia = null; save(); } }
const cuAsOption = (m, sl) => ({ src: m.kind === "video" && !isVideoFile(m.src) ? m.thumb && (m.src.replace(/[^/]+$/, "") + m.thumb) : m.src, thumb: m.thumb ? m.src.replace(/[^/]+$/, "") + m.thumb : undefined, label: "Yours: " + (m.name || "your file"), in: m.start || 0, crop: m.crop, own: true });

// the tile after Claude's options: add yours, or yours once it's there. "off" = keep the file but use one of Claude's options
function cuOwnTile(sl, ctx) {
  const M = cuMedia(sl), on = !!M && !M.off, url = M ? fileUrl(M.kind === "video" && M.thumb ? M.src.replace(/[^/]+$/, "") + M.thumb : M.src) : null;
  // clyp-ownlib: a clip picked from the B-roll library (broll-panel.js) lands exactly like an upload
  const use = async r => { await cuSetMedia(sl, { ...r, start: 0, crop: null }); CU.open[sl.id] = true; toast(cuAfter() ? "Added. It goes to Claude with Send edits on Preview." : "Added. Claude uses it for this moment."); ctx.redraw(); requestAnimationFrame(() => { const m = cuMedia(sl); if (m) ctx.show(cuAsOption(m, sl)); }); };
  const add = async f => { const r = await cuUpload(f, tile); if (!r) return; await cuSetMedia(sl, { ...r, start: 0, crop: null }); CU.open[sl.id] = true; toast(cuAfter() ? "Added. It goes to Claude with Send edits on Preview." : "Added. Claude uses it for this moment."); ctx.redraw(); requestAnimationFrame(() => { const m = cuMedia(sl); if (m) ctx.show(cuAsOption(m, sl)); }); };
  const tile = h("div", { class: "opt cuOwn" + (on ? " on" : "") + (isLong() ? " wide" : ""), title: M ? "Your own file" : "Drop a clip, photo or screenshot here, or click to upload one or pick from our library", "data-own": sl.id,
    onclick: () => { if (cuLocked()) return; if (!M) return libChooser(tile, sl, add, use);   // AURAi: upload, or pick from our library (library-panel.js)
      if (M.off) { delete M.off; cuSetMedia(sl, M).then(ctx.redraw); return; } CU.open[sl.id] = !CU.open[sl.id]; ctx.redraw(); },
    onmouseenter: () => { if (M) ctx.show(cuAsOption(M, sl)); } },
    M ? h("div", { class: "om onv" + (isLong() ? " wide" : ""), style: { backgroundImage: url ? `url("${url}")` : "" } }) : h("div", { class: "om cuPlus" + (isLong() ? " wide" : "") }, h("b", {}, "+"), h("span", {}, "Your own")),
    h("span", { class: "pick" }, window.t ? window.t(M ? "Yours" : "Add yours") : (M ? "Yours" : "Add yours")), h("div", { class: "ol" }, M ? (M.name || (window.t ? window.t("Your file") : "Your file")) : (window.t ? window.t("Clip, photo or screenshot") : "Clip, photo or screenshot")));
  if (!cuLocked()) cuDropOn(tile, add); return tile;
}
// choose where a clip starts and how the file sits in this slot's shape
function cuMediaEditor(sl, M, o, ctx) {
  const sp = spotOf(sl, o || {}), long = isLong(), Fw = long ? 16 : 9, Fh = long ? 9 : 16, ar = Math.max(.2, Math.min(5, (sp.w * Fw) / (sp.h * Fh))), isV = M.kind === "video" && isVideoFile(M.src), mw = +M.width || (long ? 16 : 9), mh = +M.height || (long ? 9 : 16), mar = mw / mh;
  const C = M.crop ? { ...M.crop } : null, biggest = () => { let w = 1, hh = mar / ar; if (hh > 1) { hh = 1; w = ar / mar; } return { w, h: hh }; };
  let cc = C || (() => { const b = biggest(); return { x: (1 - b.w) / 2, y: (1 - b.h) / 2, w: b.w, h: b.h }; })();
  const pic = isV ? h("video", { src: fileUrl(M.src), muted: true, playsinline: true, preload: "auto" }) : h("img", { src: fileUrl(M.src), alt: "" });
  const rect = h("i", { class: "cuRect" }), stage = h("div", { class: "cuCrop", style: { aspectRatio: `${mw} / ${mh}` } }, pic, rect);
  const paint = () => { rect.style.left = cc.x * 100 + "%"; rect.style.top = cc.y * 100 + "%"; rect.style.width = cc.w * 100 + "%"; rect.style.height = cc.h * 100 + "%"; };
  const push = async () => { M.crop = { x: +cc.x.toFixed(4), y: +cc.y.toFixed(4), w: +cc.w.toFixed(4), h: +cc.h.toFixed(4) }; await cuSetMedia(sl, M); ctx.show(cuAsOption(M, sl)); };
  rect.onpointerdown = e => { e.preventDefault(); rect.setPointerCapture(e.pointerId); const r = stage.getBoundingClientRect(), a = { x: e.clientX, y: e.clientY, cx: cc.x, cy: cc.y };
    rect.onpointermove = m => { cc.x = Math.max(0, Math.min(1 - cc.w, a.cx + (m.clientX - a.x) / r.width)); cc.y = Math.max(0, Math.min(1 - cc.h, a.cy + (m.clientY - a.y) / r.height)); paint(); };
    rect.onpointerup = () => { rect.onpointermove = null; push(); }; };
  const zoom = cuSlide({ min: 30, max: 100, step: 1, value: Math.round(cc.w / biggest().w * 100), show: v => v + "%", attrs: { "data-own-zoom": sl.id } }, v => { const b = biggest(), cx = cc.x + cc.w / 2, cy = cc.y + cc.h / 2; cc.w = b.w * v / 100; cc.h = b.h * v / 100; cc.x = Math.max(0, Math.min(1 - cc.w, cx - cc.w / 2)); cc.y = Math.max(0, Math.min(1 - cc.h, cy - cc.h / 2)); paint(); }, () => push());
  const rows = [cuRow("Size", zoom, "col")];
  if (M.kind === "video" && cuBase(styleOf()).stillsOnly) rows.push(h("div", { class: "hint cuHint" }, "This template shows still pictures, so your clip shows as one frame, from where it starts."));
  if (M.kind === "video" && +M.duration > 0) rows.unshift(cuRow("Starts at", cuSlide({ min: 0, max: Math.max(0, +M.duration - .1).toFixed(2), step: .05, value: M.start || 0, show: v => fmt1(v), attrs: { "data-own-start": sl.id } }, v => { if (isV) try { pic.currentTime = v; } catch {} }, async v => { M.start = +v.toFixed(2); await cuSetMedia(sl, M); ctx.show(cuAsOption(M, sl)); }), "col"));
  if (isV) pic.addEventListener("loadedmetadata", () => { try { pic.currentTime = M.start || 0; } catch {} });
  requestAnimationFrame(paint);
  return h("div", { class: "cuEd" }, stage, h("div", { class: "cuEdSide" }, h("div", { class: "small muted" }, "Drag the box to choose the part that shows."), ...rows,
    h("div", { class: "row", style: { gap: "8px", marginTop: "8px" } }, h("button", { class: "btn sm", onclick: () => cuPick(async f => { const r = await cuUpload(f); if (r) { await cuSetMedia(sl, { ...r, start: 0, crop: null }); ctx.redraw(); } }) }, "Replace"), h("button", { class: "btn sm quiet", "data-own-del": sl.id, onclick: async () => { await cuClearMedia(sl); CU.open[sl.id] = false; ctx.redraw(); } }, "Remove"))));
}
// the box shows only the chosen part of the file: a picture by its background, a clip by sizing it past the box
function cuCropBox(box, c) {
  if (!c || !(c.w > 0) || !(c.h > 0)) return; const v = $("video", box);
  if (v) Object.assign(v.style, { position: "absolute", maxWidth: "none", objectFit: "fill", width: 100 / c.w + "%", height: 100 / c.h + "%", left: -c.x / c.w * 100 + "%", top: -c.y / c.h * 100 + "%" });
  else Object.assign(box.style, { backgroundSize: `${100 / c.w}% ${100 / c.h}%`, backgroundPosition: `${c.w < 1 ? c.x / (1 - c.w) * 100 : 50}% ${c.h < 1 ? c.y / (1 - c.h) * 100 : 50}%` });
}
// a graphic's words. The option lists them in visuals.json `fields`: [{id, label, text, max?, lines?}]. Only what changed is kept
function cuFields(sl, o, i) {
  const F = Array.isArray(o && o.fields) ? o.fields.filter(f => f && f.id) : []; if (!F.length) return null;
  const was = cuEditOf("graphic-text", sl.id), store = () => { CH.graphicText = CH.graphicText || {}; return (CH.graphicText[sl.id] = CH.graphicText[sl.id] || {}); }, vals = () => was ? was.to : (((CH.graphicText || {})[sl.id] || {})[i] || {});
  const gather = box => { const n = {}; $$("[data-field]", box).forEach(el => { const f = F.find(x => x.id === el.dataset.field); if (el.value !== String(f.text ?? "")) n[f.id] = el.value; }); return n; };
  const push = async box => { const n = gather(box);
    if (cuAfter()) { const x = cuEditOf("graphic-text", sl.id); if (Object.keys(n).length) await cuPut("graphic-text", { t: sl.t0, t1: sl.t1, target: sl.id, from: cuFrom(sl), to: n }); else if (x) await cuDrop(x.id); dispatchEvent(new CustomEvent("clyp-fields", { detail: sl.id })); return; }
    const s = store(); if (Object.keys(n).length) s[i] = n; else { delete s[i]; if (!Object.keys(s).length) delete CH.graphicText[sl.id]; if (!Object.keys(CH.graphicText).length) CH.graphicText = null; } save(); dispatchEvent(new CustomEvent("clyp-fields", { detail: sl.id })); };
  const box = h("div", { class: "cuFields", "data-fields": sl.id }, h("div", { class: "small muted" }, "The words in this graphic"));
  for (const f of F) { const v = vals()[f.id] !== undefined ? vals()[f.id] : String(f.text ?? ""), attrs = { "data-field": f.id, maxlength: f.max || null, disabled: cuLocked(), onchange: () => push(box) };
    box.append(h("label", { class: "cuField" }, h("span", { class: "small" }, window.t ? window.t(f.label || f.id) : (f.label || f.id)), (f.lines || 1) > 1 ? h("textarea", { rows: f.lines, ...attrs }, v) : h("input", { type: "text", value: v, ...attrs }))); }
  box.append(h("div", { class: "hint cuHint" }, (o.html && o.motion ? "The animation beside shows your words as soon as you press Enter or click away. " : "") + "Claude puts them in the graphic itself when it builds the preview.")); return box;
}
// remove a moment, or put it back
const cuGone = sl => !!(cuEditOf("slot-remove", sl.id) || cuSent("slot-remove", sl.id) || (CH.slotsRemoved || []).includes(sl.id));
async function cuToggleGone(sl, redraw) {
  const x = cuEditOf("slot-remove", sl.id), on = cuGone(sl);
  if (cuAfter()) { if (x) await cuDrop(x.id); else if (!on) await cuPut("slot-remove", { t: sl.t0, t1: sl.t1, target: sl.id, from: cuFrom(sl), to: true }); }
  else { const n = new Set(CH.slotsRemoved || []); if (on) n.delete(sl.id); else n.add(sl.id); CH.slotsRemoved = n.size ? [...n] : null; save(); }
  redraw();
}
// the length of the cut, for choosing a time
const cuCutLen = () => { try { if (P.cut && P.cut.variants) return finalKeeps().reduce((a, [s, e]) => a + e - s, 0); } catch {} return +(P.media && P.media.duration) || 0; };
const cuKinds = () => { const p = cuBase().pace || []; return [...(p.includes("broll") ? [["broll", "B-roll"], ["image", "Picture"]] : []), ...(p.includes("graphics") ? [["graphic", "Graphic"]] : [])]; };
const cuAdded = () => [...(CH.slotsAdded || []).map(a => ({ ...a, how: "choice" })), ...CU.edits.filter(x => x.kind === "slot-add" && (x.status === "pending" || x.status === "sent")).map(x => ({ id: x.id, t0: x.t, t1: x.t1, ...x.to, how: x.status }))];
function cuAddPanel(ctx) {
  const kinds = cuKinds(); if (!kinds.length || cuLocked()) return null;
  const len = cuCutLen(), open = CU.open.add, wrap = h("div", { class: "cuAdd", id: "cuAdd" });
  if (!open) { wrap.append(h("button", { class: "btn sm", id: "cuAddBtn", onclick: () => { CU.open.add = true; ctx.redraw(); } }, "+ Add a moment")); return wrap; }
  const F = CU.form = CU.form || { t0: Math.min(1, len / 2), t1: Math.min(len, Math.min(1, len / 2) + 2), kind: kinds[0][0], note: "", file: null };
  const img = h("img", { class: "cuFrame", alt: "", src: frameUrl(F.t0 + .05, isLong() ? "source" : "full") }), shot = () => { img.src = frameUrl(F.t0 + .05, isLong() ? "source" : "full"); };
  const tA = h("span", { class: "small" }), paintT = () => { tA.textContent = `${fmt1(F.t0)} to ${fmt1(F.t1)} (${(F.t1 - F.t0).toFixed(1)} s)`; };
  const inT = cuSlide({ min: 0, max: Math.max(.1, len - .1).toFixed(2), step: .05, value: F.t0, show: fmt1, attrs: { id: "cuAddT" } }, v => { const d = F.t1 - F.t0; F.t0 = +v.toFixed(2); F.t1 = +Math.min(len, F.t0 + d).toFixed(2); paintT(); }, shot);
  const lenT = cuSlide({ min: .5, max: 10, step: .1, value: +(F.t1 - F.t0).toFixed(1), show: v => v.toFixed(1) + " s", attrs: { id: "cuAddLen" } }, v => { F.t1 = +Math.min(len, F.t0 + v).toFixed(2); paintT(); });
  const note = h("textarea", { rows: 2, id: "cuAddNote", placeholder: "What should go here? Claude finds or makes it. Or add your own file below.", oninput: e => F.note = e.target.value }, F.note);
  const fileLab = h("span", { class: "small dim" }, F.file ? F.file.name : "No file added");
  const pickF = () => cuPick(async f => { const r = await cuUpload(f); if (r) { F.file = r; fileLab.textContent = r.name; } });
  const done = async () => { if (!F.note.trim() && !F.file) return toast("Say what goes here, or add your own file"); const kind = F.kind, base = { kind, ...(F.note.trim() ? { note: F.note.trim() } : {}), ...(F.file ? { src: F.file.src, name: F.file.name, media: F.file.kind } : {}) };
    if (cuAfter()) await cuPut("slot-add", { t: F.t0, t1: F.t1, to: base }); else { CH.slotsAdded = CH.slotsAdded || []; CH.slotsAdded.push({ id: "u" + Date.now().toString(36), t0: F.t0, t1: F.t1, ...base }); save(); }
    CU.form = null; CU.open.add = false; toast(cuAfter() ? "Added. It goes to Claude with Send edits on Preview." : "Moment added."); ctx.redraw(); };
  wrap.append(h("div", { class: "cuAddBox" }, h("div", { class: "cuAddPic" + (isLong() ? " wide" : "") }, img),
    h("div", { class: "cuAddForm" }, h("div", { class: "row" }, h("b", {}, "A new moment"), h("span", { class: "spacer" }), tA), cuRow("Starts at", inT, "col"), cuRow("Lasts", lenT, "col"), cuRow("What", cuSeg(kinds, F.kind, k => F.kind = k, { id: "cuAddKind" })), note,
      h("div", { class: "row", style: { gap: "8px" } }, h("button", { class: "btn sm", onclick: pickF }, "Add your own file"), fileLab),
      h("div", { class: "row", style: { gap: "8px", marginTop: "8px" } }, h("button", { class: "btn primary sm", id: "cuAddSave", onclick: e => busy(e.currentTarget, "Adding…", done, true) }, "Add this moment"), h("button", { class: "btn sm quiet", onclick: () => { CU.open.add = false; CU.form = null; ctx.redraw(); } }, "Cancel")))));
  paintT(); return wrap;
}
const CU_KIND = { broll: "B-roll", image: "Picture", graphic: "Graphic" };
function cuAddedRows(ctx) {
  return cuAdded().map(a => h("div", { class: "slot cuNew", "data-added": a.id }, h("div", {}, h("div", { class: "when" }, `${fmt1(a.t0)}–${fmt1(a.t1)}`), h("div", { class: "what" }, `Your moment · ${CU_KIND[a.kind] || a.kind}`),
    a.how === "sent" ? h("div", { class: "small dim", style: { marginTop: "6px" } }, "With Claude") : cuLocked() ? null : h("a", { href: "#", class: "small cuDel", "data-del-added": a.id, onclick: async e => { e.preventDefault(); if (a.how === "choice") { CH.slotsAdded = CH.slotsAdded.filter(x => x.id !== a.id); if (!CH.slotsAdded.length) CH.slotsAdded = null; save(); } else await cuDrop(a.id); ctx.redraw(); } }, "Remove this moment")),
    h("div", { class: "small" }, a.note ? `“${a.note}”` : null, a.name ? h("div", { class: "dim" }, "Your file: " + a.name) : null)));
}
// what Visuals adds to one slot: the tile goes in with the options, the rest under them
function cuSlotBits(sl, pick, ctx) {
  const M = cuMedia(sl), own = !!M && !M.off, gone = cuGone(sl), o = sl.options[pick], bits = [];
  if (!own && !gone) { const f = cuFields(sl, o, pick); if (f) bits.push(f); }
  if (M && !M.off && CU.open[sl.id] && !cuLocked()) bits.push(cuMediaEditor(sl, M, o, ctx));
  if (cuSent("slot-media", sl.id) || cuSent("graphic-text", sl.id)) bits.push(h("div", { class: "hint" }, "A change to this moment is with Claude."));
  return { bits, remove: cuLocked() || (cuBase(styleOf()).cantEdit || {})["slot-remove"] ? null : h("a", { href: "#", class: "small cuDel", "data-gone": sl.id, onclick: e => { e.preventDefault(); if (!cuSent("slot-remove", sl.id)) cuToggleGone(sl, ctx.redraw); } }, cuSent("slot-remove", sl.id) ? "Claude is removing this" : gone ? "Put this moment back" : "Remove this moment") };
}
const cuAfterNote = () => cuAfter() && !cuLocked() ? h("div", { class: "banner", style: { marginBottom: "14px" } }, h("div", { class: "grow small" }, h("b", {}, "You already have a preview. "), "Your own files, removed moments, new moments and text here wait as edits: send them with Send edits on Preview."), h("a", { class: "btn sm", href: `#/p/${cur.id}/preview` }, "Go to Preview")) : null;

// ---------- Faces: who stays in frame when the video is cropped to fit. choices.framing = {person}; nothing saved = the main face, as before
const cuFramingOn = () => { const b = cuBase(); return !isLong() && b.kind !== "caption" && !!(P.faces && Array.isArray(P.faces.people) && P.faces.people.length >= 2); };
const cuKeepId = () => { const p = P.faces && P.faces.people, w = CH.framing && CH.framing.person; return (p && p.find(x => x.id === w) ? w : p && p[0] && p[0].id) || null; };
const cuMain = () => { const p = P && P.faces && P.faces.people; if (!p || !p.length) return null; const w = CH && CH.framing && CH.framing.person; return p.find(x => x.id === w) || p[0]; };    // the face the frame follows
function cuKeepBtn(p, paintAll) {
  const first = P.faces.people[0], b = h("button", { class: "btn sm cuKeep", "data-keep": p.id, onclick: () => { CH.framing = p.id === first.id ? null : { person: p.id }; save(); paintAll(); } });
  b.paint = () => { const on = cuKeepId() === p.id; b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on)); b.textContent = on ? "✓ In frame" : "Keep in frame"; }; b.paint(); return b;
}
// the part of the recording the 9:16 frame keeps, drawn on the Faces player
function cuFrameMask(ctx, ox, oy, dw, dh, F) {
  const p = cuMain(), B = p && p.boxes; if (!B || !B.length || dw / dh <= 9 / 16 + .01) return; const med = k => { const a = B.map(b => b[k]).sort((x, y) => x - y); return a[a.length >> 1]; };
  const cw = dh * 9 / 16, cx = med(1) + med(3) / 2, x = Math.min(dw - cw, Math.max(0, cx * dw - cw / 2)); ctx.fillStyle = "rgba(0,0,0,.55)"; ctx.fillRect(ox, oy, x, dh); ctx.fillRect(ox + x + cw, oy, dw - x - cw, dh);
}
