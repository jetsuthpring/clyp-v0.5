// Direct editing on the Preview stage. Loaded only when Clyp embeds the player (v2.js, last lines); Edit Review never loads it.
// The app never edits: every control here records one structured instruction in edits.json and Claude does the work with the template's own
// engine (references/protocol.md, Direct edits). "pending" edits are the creator's: they can be changed, undone and removed until "Send edits".
(() => {
const R = window.__rv; if (!R) return;
const { S, EX, video, $, $$, fmt, parseT, esc, dur, api, toast, seek, setTab, selectEvent, startNote, renderTimeline, buildLanes, sizeTimeline, setVersion, fitStage, COL, NAME, LANE, timeAt, VQ } = R;

const D = { items: [], locked: false, working: false, sample: false, layouts: [], sound: true, slots: [], kinds: [], mix: {}, music: true, slotSel: null, dirty: new Map(), deleted: new Set(), rev: 0, undo: [], redo: [], words: [], snaps: [], compare: [], cmp: null, stretch: null, sfx: null, addSel: null, drag: null, sig: "" };
const DRAG = new Set(["graphic", "animation", "panel", "zoom", "image", "broll", "screenshot", "insert", "definition", "logo", "sfx", "headline", "bar"]);   // captions follow their words; cuts and music aren't moved here
const CAP = new Set(["caption", "headline", "bar"]), MIN = 0.1;
const LAY = { full: "Full screen", split: "Split screen", anim: "Animation" }, LAYC = { full: "#8fb5ff", split: "#c39bd3", anim: "#bb8fce" };
const WORD = { pending: "Pending", sent: "Sent", done: "Done", failed: "Failed" };
const uid = () => "e" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), iso = () => new Date().toISOString();
const r2 = t => Math.round(t * 100) / 100, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const fmt2 = t => { t = Math.max(0, +t || 0); const m = Math.floor(t / 60), s = (t - m * 60).toFixed(2); return `${m}:${s.padStart(5, "0")}`; };
const pending = () => D.items.filter(x => x.status === "pending"), live = x => x.status === "pending" || x.status === "sent";
const evById = id => (S.man && S.man.events || []).find(e => e.id === id);
// the words on screen. A build lists them in the event's `words` and the stressed ones in `emphasis` (protocol.md, events.json); older builds described the element in `text`, so the known wordings are taken off here
function wordsOf(e) {
  if (Array.isArray(e.words) && e.words.length) return e.words.join(" "); if (typeof e.words === "string" && e.words.trim()) return e.words;
  return String(e.text || "").replace(/^\s*(stacked hook text|hook|left of head|right of head|step title[^:]*|bottom band[^:]*|agenda):\s*/i, "").replace(/^\s*big word\s+/i, "").replace(/\s*\(glowing:[^)]*\)\s*$/i, "").replace(/\s*\[[^\]]*\]\s*$/, "").replace(/\*([^*]+)\*/g, "$1").trim();
}
function emphOf(e) {
  if (Array.isArray(e.emphasis)) return e.emphasis.map(String); const t = String(e.text || ""), out = []; let m = /\(glowing:\s*([^)]+)\)/i.exec(t); if (m) out.push(...m[1].split(/[,\s]+/));
  if ((m = /^\s*big word\s+(.+)$/i.exec(t))) out.push(...m[1].split(/\s+/)); for (const x of t.matchAll(/\*([^*]+)\*/g)) out.push(...x[1].split(/\s+/));
  return [...new Set(out.map(w => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "")).filter(Boolean))];
}
const base = e => wordsOf(e).replace(/\s+\/\s+/g, "\n");
const flat = s => String(s || "").replace(/\s+/g, " ").trim(), bare = w => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
const snapFrom = e => ({ type: e.type, t0: e.t0, t1: e.t1, text: e.text });
const hookEv = () => (S.man.events.filter(e => e.type === "headline").sort((a, b) => a.t0 - b.t0)[0]) || null, isHook = e => !!e && !D.noHook && e === hookEv() && e.t0 < 5;
// what is asked of each element (pending and sent), by kind
function asked() { const m = new Map(); for (const x of D.items) if (live(x) && x.target != null) { const o = m.get(x.target) || {}; o[x.kind] = x; m.set(x.target, o); } return m; }
const askOf = e => asked().get(e.id) || {}, sentOn = e => Object.values(askOf(e)).some(x => x.status === "sent");
const timesOf = (e, o = askOf(e)) => o.move ? { t0: o.move.to.t0, t1: o.move.to.t1 } : { t0: e.t0, t1: e.t1 };
const textOf = (e, o = askOf(e)) => o["caption-lines"] ? String(o["caption-lines"].to) : o["caption-text"] ? String(o["caption-text"].to) : base(e);
const canDrag = e => !D.locked && DRAG.has(e.type) && !sentOn(e) && !askOf(e).remove;

// ---------- recording an edit: every change goes through op(), so it can be undone. One waiting edit per element and kind: changing it again replaces it
const mine = (kind, target) => D.items.find(x => x.status === "pending" && x.kind === kind && x.target === target);
function put(kind, e, to) { const x = mine(kind, e.id); if (x) x.to = to; else D.items.push({ id: uid(), kind, t: e.t0, t1: e.t1, target: e.id, from: snapFrom(e), to, status: "pending", at: iso() }); }
function drop(kind, e) { const x = mine(kind, e.id); if (x) D.items = D.items.filter(y => y !== x); }
function changed(prev) {                                                    // prev: the waiting edits before this change
  const was = new Map(prev.map(x => [x.id, JSON.stringify(x)])), now = pending(), at = iso(); D.rev++;
  for (const x of now) if (was.get(x.id) !== JSON.stringify(x)) { x.updatedAt = at; D.dirty.set(x.id, D.rev); D.deleted.delete(x.id); }
  for (const x of prev) if (!now.some(y => y.id === x.id)) { D.deleted.add(x.id); D.dirty.delete(x.id); }
  save(); paint(); renderTimeline(); EX.transcript();
}
function op(fn) {
  if (D.locked) return toast("This edit is finished. Make a new version to change it.", 3500);
  const before = JSON.stringify(pending()), prev = JSON.parse(before); fn();
  if (JSON.stringify(pending()) === before) return;
  D.undo.push(before); if (D.undo.length > 200) D.undo.shift(); D.redo = []; keepStack(); changed(prev);
}
function restore(snap) { const prev = JSON.parse(JSON.stringify(pending())); D.items = [...D.items.filter(x => x.status !== "pending"), ...JSON.parse(snap)]; keepStack(); changed(prev); }
const undo = () => { if (!D.undo.length) return; D.redo.push(JSON.stringify(pending())); restore(D.undo.pop()); toast("Undone"); };
const redo = () => { if (!D.redo.length) return; D.undo.push(JSON.stringify(pending())); restore(D.redo.pop()); toast("Done again"); };
const stackKey = () => "rv-edit-undo:" + S.id + ":" + VQ, stashKey = () => "rv-edits:" + S.id + ":" + VQ;
function keepStack() { try { sessionStorage.setItem(stackKey(), JSON.stringify({ undo: D.undo.slice(-50), redo: D.redo.slice(-50) })); } catch {} }
function loadStack() {                                                      // only what is still waiting can be undone: anything sent since drops the list
  D.undo = []; D.redo = []; try { const s = JSON.parse(sessionStorage.getItem(stackKey()) || "null"), have = new Set(D.items.filter(x => x.status !== "pending").map(x => x.id));
    if (s && [...s.undo, ...s.redo].every(j => JSON.parse(j).every(x => !have.has(x.id)))) { D.undo = s.undo; D.redo = s.redo; } } catch {}
}

// ---------- saving: only what changed here; the server merges by id under edits.json.lock. Kept in this browser until it lands, and sent again if the app was away
let saveT = null, saving = false, retry = 0;
const unsaved = () => D.dirty.size > 0 || D.deleted.size > 0;
function stash() { try { if (!unsaved()) return localStorage.removeItem(stashKey()); localStorage.setItem(stashKey(), JSON.stringify({ items: D.items.filter(x => D.dirty.has(x.id)), deleted: [...D.deleted] })); } catch {} }
function save(ms) { stash(); saveState("saving"); clearTimeout(saveT); saveT = setTimeout(doSave, ms ?? 200); }
async function doSave() {
  saveT = null; if (saving) return save(150); if (!S.id || !unsaved()) return saveState("saved");
  saving = true; const id = S.id, rev = D.rev, del = [...D.deleted], items = D.items.filter(x => D.dirty.has(x.id));
  try {
    const r = await api(`/api/projects/${id}/edits` + VQ, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ items, deleted: del }) });
    if (S.id !== id) return;
    for (const [i, k] of [...D.dirty]) if (k <= rev) D.dirty.delete(i); del.forEach(i => D.deleted.delete(i));
    adopt(r.edits); retry = 0; stash(); paint(); renderTimeline(); saveState(unsaved() ? "saving" : "saved"); if (unsaved()) save();
  } catch (e) {
    if (S.id !== id) return;
    if (e.status === 409) { D.dirty.clear(); D.deleted.clear(); stash(); await refresh(); return toast(e.message, 4000); }
    retry = Math.min(30000, (retry || 1000) * 2); saveState("failed"); clearTimeout(saveT); saveT = setTimeout(doSave, retry);
  } finally { saving = false; }
}
async function flush() { if (saveT) { clearTimeout(saveT); await doSave(); } for (let i = 0; saving && i < 100; i++) await new Promise(r => setTimeout(r, 40)); }
window.addEventListener("pagehide", () => { if (!S.id || !unsaved()) return; stash(); try { fetch(`/rv/api/projects/${S.id}/edits` + VQ, { method: "PUT", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ items: D.items.filter(x => D.dirty.has(x.id)), deleted: [...D.deleted] }) }); } catch {} });
function restoreStash() {
  let st = null; try { st = JSON.parse(localStorage.getItem(stashKey()) || "null"); } catch {}
  if (!st) return; const have = new Map(D.items.map(x => [x.id, x])); D.rev++;
  for (const n of st.items || []) { const d = have.get(n.id); if (d && d.status !== "pending") continue; D.items = D.items.filter(x => x.id !== n.id); D.items.push(n); D.dirty.set(n.id, D.rev); }
  for (const i of st.deleted || []) { const d = have.get(i); if (d && d.status === "pending") { D.items = D.items.filter(x => x.id !== i); D.deleted.add(i); } }
  if (unsaved()) { save(0); toast("Sending edits that hadn't saved yet", 3000); } else stash();
}
function adopt(e) {                                                         // the server's list, plus what hasn't reached it yet
  if (!e) return; D.locked = !!e.locked; D.working = !!e.working; D.sample = !!e.sample; D.layouts = Array.isArray(e.layouts) ? e.layouts : []; D.sound = e.sound !== false; D.noMedia = !!e.noMedia; D.noHook = !!e.noHook; D.stills = !!e.stills; D.sfxOff = !!e.sfxOff; D.slots = Array.isArray(e.slots) ? e.slots : []; D.kinds = Array.isArray(e.kinds) ? e.kinds : []; D.mix = e.mix && typeof e.mix === "object" ? e.mix : {}; D.music = e.music !== false; D.cant = e.cant && typeof e.cant === "object" ? e.cant : {};
  const keep = D.items.filter(x => D.dirty.has(x.id)), ids = new Set(keep.map(x => x.id));
  D.items = [...(e.items || []).filter(x => !ids.has(x.id) && !D.deleted.has(x.id)), ...keep];
}
async function refresh() { try { adopt(await api(`/api/projects/${S.id}/edits` + VQ)); paint(); renderTimeline(); } catch {} }
const tell = extra => { if (parent !== window) parent.postMessage({ type: "rv-edits", pending: pending().length, sent: D.items.filter(x => x.status === "sent").length, ...extra }, "*"); };

// ---------- Send edits
async function sendAll() {
  const n = pending().length; if (!n) return toast("Nothing to send yet: change something on the timeline first");
  if (D.locked) return toast("This edit is finished. Make a new version to change it.", 3500);
  // the owner 2026-11-21 ("i cant edit / remove / fix live"): edits send while Claude is building too. They wait in the queue and
  // Claude does them as soon as the build it is on finishes (one project's presses never overlap).
  const busyNow = D.working;
  await flush(); if (unsaved()) return toast("Your edits aren't saved yet: is the app running?", 4000);
  $$(".dSend").forEach(b => { b.disabled = true; b.textContent = "Sending…"; });
  try {
    const res = await fetch(`/api/projects/${S.id}/next`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ stage: "preview", action: "edits", message: `Claude is working on ${n} edit${n > 1 ? "s" : ""}…` }) }), r = await res.json().catch(() => ({}));
    if (!res.ok) { toast(r.error || "That didn't send: try again", 4000); await refresh(); return; }
    if (r.sample) { toast("This is the sample: on your own videos Claude does this part", 5000); paint(); return; }
    D.undo = []; D.redo = []; keepStack(); await refresh(); tell({ pressed: true }); toast(`Sent ${n} edit${n > 1 ? "s" : ""} to Claude` + (busyNow ? ": done as soon as this build finishes" : ""), busyNow ? 4500 : undefined);
  } catch { toast("Can't reach the app: is it running?", 4000); } finally { paint(); }
}

// ---------- the timeline: pending edits drawn on it; drag to move, pull an end to trim, with snapping to cuts and word boundaries
function rebuildSnaps() {
  const L = []; for (const e of S.man.events) if (e.type === "cut") L.push({ t: (e.t0 + e.t1) / 2, kind: "Cut" });
  for (const [s, e, w] of D.words) { L.push({ t: s, kind: "Word", label: w }); L.push({ t: e, kind: "Word", label: w }); }
  D.snaps = L.sort((a, b) => a.t - b.t);
}
function snapAt(t, off) {                                                   // the nearest cut within 8 px, else word edge within 6 px, else the playhead; Alt turns snapping off
  if (off) return null; const lim = k => (k === "Cut" ? 8 : 6) / S.pps, A = D.snaps; let lo = 0, hi = A.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (A[m].t < t - 10 / S.pps) lo = m + 1; else hi = m; }
  let best = null;
  for (let i = lo; i < A.length && A[i].t <= t + 10 / S.pps; i++) { const a = A[i], d = Math.abs(a.t - t); if (d > lim(a.kind)) continue; if (!best || (a.kind === "Cut") > (best.kind === "Cut") || ((a.kind === "Cut") === (best.kind === "Cut") && d < best.d)) best = { ...a, d }; }
  const p = video.currentTime; if (!best && Math.abs(p - t) <= 6 / S.pps) best = { t: p, kind: "Playhead", d: Math.abs(p - t) };
  return best;
}
function dragTo(mode, s, dt, off) {
  const len = s.t1 - s.t0, end = dur(); let t0 = s.t0, t1 = s.t1, hit = null;
  if (mode === "move") {
    t0 = clamp(s.t0 + dt, 0, Math.max(0, end - len)); const a = snapAt(t0, off), b = snapAt(t0 + len, off);
    if (a && (!b || a.d <= b.d)) { t0 = a.t; hit = a; } else if (b) { t0 = b.t - len; hit = b; }
    t0 = clamp(t0, 0, Math.max(0, end - len)); t1 = t0 + len;
  } else if (mode === "l") { t0 = clamp(s.t0 + dt, 0, s.t1 - MIN); const a = snapAt(t0, off); if (a && a.t <= s.t1 - MIN) { t0 = a.t; hit = a; } }
  else { t1 = clamp(s.t1 + dt, s.t0 + MIN, end); const a = snapAt(t1, off); if (a && a.t >= s.t0 + MIN) { t1 = a.t; hit = a; } }
  return { t0: r2(t0), t1: r2(t1), hit };
}
function guide(res) {
  const g = $("#dGuide"), b = $("#dTip"); if (!res) { g.classList.add("hidden"); b.classList.add("hidden"); return; }
  b.classList.remove("hidden"); b.textContent = `${fmt2(res.t0)} – ${fmt2(res.t1)}` + (res.hit ? `  ·  ${res.hit.kind}${res.hit.label ? " “" + res.hit.label + "”" : ""}` : "");
  b.style.left = res.t0 * S.pps + "px";
  g.classList.toggle("hidden", !res.hit); if (res.hit) g.style.left = res.hit.t * S.pps + "px";
}
function evDown(ev, d, e) {                                                 // e: an element on the timeline, or a new sound effect (e.added = its edit)
  if (ev.button) return; ev.preventDefault(); ev.stopPropagation();
  const movable = e.added ? !D.locked : canDrag(e), r = d.getBoundingClientRect(), x = ev.clientX - r.left, edge = r.width >= 16 ? 6 : 0;
  const mode = !movable ? null : e.added ? "move" : x < edge ? "l" : x > r.width - edge ? "r" : "move";
  const s = e.added ? { t0: e.t0, t1: e.t1 } : timesOf(e), sx = ev.clientX; let moved = false, res = null;
  const mv = m => { if (!mode) return; const dx = m.clientX - sx; if (!moved && Math.abs(dx) < 3) return; moved = true; D.drag = true; res = dragTo(mode, s, dx / S.pps, m.altKey);
    d.style.left = res.t0 * S.pps + "px"; d.style.width = Math.max(3, (res.t1 - res.t0) * S.pps) + "px"; d.classList.add("dDragging"); guide(res); };
  const stop = () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); window.removeEventListener("keydown", esc2, true); D.drag = false; guide(null); };
  const up = () => { stop(); if (!moved) return pick(e, true); res.hit = undefined; if (e.added) op(() => { e.added.t = res.t0; }); else setTimes(e, res); pick(e, false); };
  const esc2 = k => { if (k.key === "Escape") { k.stopPropagation(); stop(); renderTimeline(); } };
  window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up); window.addEventListener("keydown", esc2, true);
}
function setTimes(e, tt) {                                                  // a drag, a trim or typed times. Back where it started: nothing to do
  op(() => { if (Math.abs(tt.t0 - e.t0) < 0.005 && Math.abs(tt.t1 - e.t1) < 0.005) drop("move", e); else put("move", e, { t0: tt.t0, t1: tt.t1 }); });
}
function pick(e, jump) {
  if (e.added) { D.addSel = e.added.id; S.sel = null; $$("#lanes .ev").forEach(d => d.classList.toggle("sel", d.dataset.add === e.added.id)); if (jump) seek(e.added.t + 0.01); }
  else { D.addSel = null; selectEvent(e.id, jump); }
  if (!S.locked) setTab("direct"); paint();
}
EX.lanes = have => { have.add("layout"); if (D.sound) have.add("audio"); };
EX.laneDown = (e, l) => {                                                   // the Layout lane (or Shift anywhere): drag a stretch
  if (D.locked || (l.dataset.lane !== "layout" && !e.shiftKey)) return false;
  e.preventDefault(); const start = timeAt(e), sn = snapAt(start, e.altKey), a = sn ? sn.t : start; let res = null;
  const mv = m => { const t = timeAt(m), h = snapAt(t, m.altKey), b = h ? h.t : t; res = { t0: r2(Math.min(a, b)), t1: r2(Math.max(a, b)), hit: h }; D.drag = true; D.stretch = res.t1 - res.t0 >= MIN ? { t: res.t0, t1: res.t1 } : null; drawStretch(); guide(res); };
  const up = () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); D.drag = false; guide(null); if (D.stretch) { setTab("direct"); paint(); const c = $("#dStretch"); if (c) c.scrollIntoView({ block: "nearest" }); } else seek(start); };
  window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up); return true;
};
function drawStretch() { const l = $('.lane[data-lane="layout"]'); if (!l) return; let s = $("#dSel"); if (!D.stretch) { if (s) s.remove(); return; } if (!s) { s = document.createElement("div"); s.id = "dSel"; l.append(s); } s.style.left = D.stretch.t * S.pps + "px"; s.style.width = (D.stretch.t1 - D.stretch.t) * S.pps + "px"; }
EX.timeline = () => {
  const lane = $('.lane[data-lane="layout"]');
  if (lane) {                                                               // what the sections say now, then what was asked for
    const blocks = [];
    for (const s of S.man.sections || []) { const m = /^(Full screen|Split screen|Full-screen animation)/.exec(s.label || ""); if (m) blocks.push(`<div class="dLay base" style="left:${s.t0 * S.pps}px;width:${Math.max(3, (s.t1 - s.t0) * S.pps)}px" title="${esc(s.label)}"></div>`); }
    for (const x of D.items) if (live(x) && (x.kind === "layout" || x.kind === "keep-version")) {
      const w = Math.max(3, (x.t1 - x.t) * S.pps), lab = x.kind === "layout" ? LAY[x.to] || x.to : "Keep " + x.version;
      blocks.push(`<div class="dLay ${x.status} ${x.kind === "keep-version" ? "keep" : ""}" data-e="${esc(x.id)}" style="left:${x.t * S.pps}px;width:${w}px;${x.kind === "layout" ? `background:${LAYC[x.to] || "#aaa"}` : ""}" title="${esc(lab)} ${fmt2(x.t)}–${fmt2(x.t1)}">${w > 46 ? esc(lab) : ""}</div>`);
    }
    lane.innerHTML = blocks.join(""); drawStretch();
  }
  const ov = asked();
  $$("#lanes .ev[data-id]").forEach(d => {
    const e = evById(d.dataset.id); if (!e) return; const o = ov.get(e.id) || {}, sent = Object.values(o).some(x => x.status === "sent");
    if (o.move) { const m = o.move.to; d.style.left = m.t0 * S.pps + "px"; d.style.width = Math.max(3, (m.t1 - m.t0) * S.pps) + "px"; d.parentNode.insertAdjacentHTML("afterbegin", `<div class="dGhost" data-of="${esc(e.id)}" style="left:${e.t0 * S.pps}px;width:${Math.max(3, (e.t1 - e.t0) * S.pps)}px"></div>`); }
    if (Object.keys(o).length) d.classList.add(sent ? "dSentEv" : "dPend");
    if (o.remove) d.classList.add("dGone"); if (o["sfx-mute"]) d.classList.add("dMuted");
    if ((o["caption-text"] || o["caption-lines"]) && d.textContent) d.textContent = flat(textOf(e, o));
    if (canDrag(e)) d.classList.add("dg");
    d.onmousedown = null; d.onpointerdown = ev => evDown(ev, d, e);
  });
  const al = $('.lane[data-lane="audio"]');
  if (al) for (const x of D.items) if (live(x) && x.kind === "sfx-add") {     // a new sound effect: on the timeline until Claude's new preview has it
    const n = document.createElement("div"); n.className = `ev dNew ${x.status === "sent" ? "dSentEv" : "dPend dg"} ${D.addSel === x.id ? "sel" : ""}`; n.dataset.add = x.id; n.style.left = x.t * S.pps + "px"; n.style.width = Math.max(8, 0.35 * S.pps) + "px"; n.style.background = COL("sfx"); n.title = "New sound effect at " + fmt2(x.t);
    const ev = { added: x, t0: x.t, t1: x.t + 0.35 }; if (x.status === "pending") n.onpointerdown = e => evDown(e, n, ev); al.append(n);
  }
  const g = $("#tlInner"); if (g && !$("#dGuide")) g.insertAdjacentHTML("beforeend", `<div id="dGuide" class="hidden"></div><div id="dTip" class="hidden"></div>`);
  stackLanes();
};
// elements that overlap would hide each other on one row (a panel over a zoom over a graphic), so a lane grows a row for each: every one can be reached and dragged
function stackLanes() {
  let total = 0; const labels = $$("#tlLabels div");
  $$(".lane").forEach((l, i) => {
    const evs = [...l.querySelectorAll(".ev")].map(d => ({ d, a: parseFloat(d.style.left) || 0, b: (parseFloat(d.style.left) || 0) + (parseFloat(d.style.width) || 3) })).sort((x, y) => x.a - y.a || y.b - x.b), ends = [];
    for (const v of evs) { let r = ends.findIndex(x => x <= v.a + 0.5); if (r < 0) { r = ends.length; ends.push(0); } ends[r] = v.b; v.d.style.top = 4 + r * 20 + "px"; const g = v.d.dataset.id && l.querySelector(`.dGhost[data-of="${CSS.escape(v.d.dataset.id)}"]`); if (g) g.style.top = 4 + r * 20 + "px"; }
    const h = Math.max(24, ends.length * 20 + 4); l.style.height = h + "px"; if (labels[i]) labels[i].style.height = h + "px"; total += h;
  });
  const n = Math.ceil(total / 24); if (n !== S.laneN) { S.laneN = n; sizeTimeline(); }
}
EX.select = () => { D.addSel = null; paintInspect(); };
EX.busy = () => D.drag || saving || !!saveT;
EX.load = d => {
  closeCompare(true); D.stretch = null; D.addSel = null; D.dirty = new Map(); D.deleted = new Set(); D.items = []; adopt(d.edits); D.compare = Array.isArray(d.compare) ? d.compare : []; D.sig = sigOf(); restoreStash(); loadStack(); D.words = []; rebuildSnaps();
  const id = S.id; api(`/api/projects/${id}/snap` + VQ).then(r => { if (S.id === id) { D.words = r.words || []; rebuildSnaps(); } }).catch(() => {});
  build(); paint();
};
const sigOf = () => JSON.stringify([D.items.map(x => [x.id, x.status, x.reply || ""]), D.locked, D.working, D.compare.map(c => c.key)]);
EX.poll = d => { if (D.drag || saving || saveT) return; adopt(d.edits); if (Array.isArray(d.compare)) D.compare = d.compare; const s = sigOf(); if (s !== D.sig) { D.sig = s; paint(); renderTimeline(); } };
EX.transcript = () => {                                                     // the transcript's words, as the captions that show them: click one to change it
  if ($("#tSearch").value.trim()) return; const L = S.man.transcript || [], ev = S.man.events; let caps = ev.filter(e => e.type === "caption"); if (!caps.length) caps = ev.filter(e => CAP.has(e.type)); if (!caps.length) return;
  $$("#tList .line").forEach(el => {
    const i = +el.dataset.i, a = L[i].t, b = i + 1 < L.length ? L[i + 1].t : Infinity, c = caps.filter(e => { const m = (e.t0 + e.t1) / 2; return m >= a - 0.05 && m < b - 0.05; }); if (!c.length) return;
    el.lastElementChild.innerHTML = c.map(e => `<span class="capW" data-id="${esc(e.id)}" title="Change this caption">${esc(flat(textOf(e)))}</span>`).join(" ");
  });
  $$("#tList .capW").forEach(w => w.onclick = ev => { ev.stopPropagation(); const e = evById(w.dataset.id); if (e) pick(e, true); });
};

// ---------- the Edit tab
function build() {
  if ($("#tab-direct")) return;
  $("#tabs").insertBefore(Object.assign(document.createElement("button"), { id: "dTabBtn", innerHTML: `Edit <span id="dCount" class="count">0</span>`, onclick: () => setTab("direct") }), $('#tabs [data-tab="edits"]'));
  $("#dTabBtn").dataset.tab = "direct";
  $("#panel").append(Object.assign(document.createElement("div"), { id: "tab-direct", className: "tab hidden", innerHTML: `
    <div id="dLock" class="dInfo hidden"></div>
    <div id="dInspect" class="dCard"></div>
    <div id="dStretch" class="dCard"></div>
    <div id="dAdd" class="dCard"></div>
    <div id="dSlots" class="dCard"></div>
    <div id="dMix" class="dCard"></div>
    <div id="dList"></div>` }));
  const bar = document.createElement("div"); bar.id = "dBar"; bar.innerHTML = `<button id="dUndo" class="icon sm" title="Undo (⌘Z)">↶</button><button id="dRedo" class="icon sm" title="Redo (⇧⌘Z)">↷</button><span id="dWait" class="dWait"></span><button id="dSendBar" class="btn sm dSend"></button><span id="dSaved" class="dSaved"></span>`;
  $(".tlBar").insertBefore(bar, $("#zoomOut")); $("#dUndo").onclick = undo; $("#dRedo").onclick = redo; $("#dSendBar").onclick = sendAll;
  const cmp = document.createElement("button"); cmp.id = "cmpBtn"; cmp.className = "btn sm hidden"; cmp.title = "Watch two versions side by side, in sync"; cmp.textContent = "Compare"; cmp.onclick = () => D.cmp ? closeCompare() : openCompare();
  $("#transport").insertBefore(cmp, $("#versionToggle"));
  const k = $("#keysDialog .keys"); if (k) k.insertAdjacentHTML("beforeend", `<dt>Delete</dt><dd>Remove the selected element (an edit, until you send it)</dd><dt>⌘Z ⇧⌘Z</dt><dd>Undo / redo an edit</dd><dt>Alt</dt><dd>Hold while dragging: no snapping</dd><dt>Shift + drag</dt><dd>Select a stretch on any row</dd>`);
}
const lockMsg = () => "This edit is finished, so it can't be changed here. Make a new version to change it.";
function paint() {
  if (!$("#tab-direct")) return; D.sig = sigOf();
  const n = pending().length, sentN = D.items.filter(x => x.status === "sent").length, c = $("#dCount"); c.textContent = n; c.classList.toggle("dHot", n > 0);
  $("#dLock").classList.toggle("hidden", !D.locked); $("#dLock").textContent = D.locked ? lockMsg() : "";
  $("#dUndo").disabled = !D.undo.length || D.locked; $("#dRedo").disabled = !D.redo.length || D.locked;
  $("#dWait").textContent = D.locked ? "" : n ? `${n} edit${n > 1 ? "s" : ""} not sent yet` : sentN ? `${sentN} with Claude` : "";
  const sb = $("#dSendBar"); sb.classList.toggle("hidden", D.locked); sb.textContent = n ? `Send ${n} edit${n > 1 ? "s" : ""}` : "Send edits"; sb.disabled = !n; sb.classList.toggle("primary", n > 0); sb.title = D.working && n ? "Claude is building: these go in as soon as it finishes" : n ? "Claude applies these and makes a new preview" : "Change something on the timeline first";
  paintInspect(); paintStretch(); paintAdd(); paintSlots(); paintMix(); paintList();
  $("#cmpBtn").classList.toggle("hidden", D.compare.length < 2); $("#cmpBtn").classList.toggle("on", !!D.cmp); $("#cmpBtn").textContent = D.cmp ? "Close compare" : "Compare";
  tell();
}
function saveState(st) { const el = $("#dSaved"); if (!el) return; el.textContent = st === "saving" ? "Saving…" : st === "failed" ? "Not saved: is the app running?" : ""; el.classList.toggle("bad", st === "failed"); }
function field(label, value, onset, attrs) { const w = document.createElement("label"); w.className = "dField"; w.innerHTML = `<span>${esc(label)}</span>`; const i = document.createElement("input"); i.value = value; Object.assign(i, attrs || {}); i.onchange = () => onset(i.value, i); i.addEventListener("keydown", e => { if (e.key === "Enter") i.blur(); e.stopPropagation(); }); w.append(i); return w; }
const btn = (label, cls, fn, title) => { const b = document.createElement("button"); b.type = "button"; b.className = "btn sm " + (cls || ""); b.textContent = label; b.onclick = fn; if (title) b.title = title; return b; };
function paintInspect() {
  const box = $("#dInspect"); if (!box) return; const a = document.activeElement; if (a && box.contains(a) && /INPUT|TEXTAREA/.test(a.tagName)) return;      // never redraw under the creator's hands
  box.innerHTML = "";
  if (D.addSel) { const x = D.items.find(y => y.id === D.addSel); if (x) return paintNewSfx(box, x); D.addSel = null; }
  const e = S.sel != null ? evById(S.sel) : null;
  if (!e) { box.innerHTML = D.locked ? `<div class="dHint">Everything you changed on this edit is listed below.</div>` : `<div class="dHint"><b>Click anything on the timeline to change it.</b> Drag it to move it, pull an end to trim it, press Delete to remove it. Claude makes the change when you send your edits.</div>`; return; }
  const o = askOf(e), tt = timesOf(e, o), ro = D.locked || sentOn(e);
  box.insertAdjacentHTML("beforeend", `<div class="dHead"><i class="dot" style="background:${COL(e.type)}"></i><b>${esc(isHook(e) ? "Hook" : NAME(e.type))}</b><button type="button" class="timePill" id="dSeek">${fmt2(tt.t0)}</button>${sentOn(e) ? `<span class="dPill sent">Sent</span>` : ""}</div>`);
  $("#dSeek").onclick = () => seek(tt.t0 + 0.03);
  if (CAP.has(e.type) || e.words != null) {                                  // a graphic or text card with words on screen gets the same box
    const w = document.createElement("label"); w.className = "dField col"; w.innerHTML = (D.cant || {})["caption-lines"] ? `<span>Words</span>` : `<span>Words <small>(Enter starts a new line)</small></span>`;
    const ta = document.createElement("textarea"); ta.id = "dWords"; ta.rows = Math.min(4, base(e).split("\n").length + 1); ta.value = textOf(e, o); ta.disabled = ro; let was = ta.value;
    ta.addEventListener("focus", () => video.pause());
    ta.addEventListener("keydown", k => { k.stopPropagation(); if (k.key === "Escape") { ta.value = was; ta.blur(); } else if ((k.metaKey || k.ctrlKey) && k.key === "Enter") ta.blur(); });
    ta.addEventListener("blur", () => { if (ta.value !== was) { commitText(e, ta.value); was = ta.value; } });
    w.append(ta); box.append(w);
    if ((D.cant || {})["caption-lines"]) box.insertAdjacentHTML("beforeend", `<div class="dHint" id="dNoLines">${esc(D.cant["caption-lines"])}</div>`);
    if ((D.cant || {})["caption-emphasis"]) box.insertAdjacentHTML("beforeend", `<div class="dHint" id="dNoEm">${esc(D.cant["caption-emphasis"])}</div>`);
    else { const em = emNow(e, o), on = new Set(em.map(x => String(x).toLowerCase())), words = [...new Set(flat(textOf(e, o)).split(" ").map(bare).filter(Boolean))];
    const row = document.createElement("div"); row.className = "dField col"; row.innerHTML = `<span>Emphasised words <small>(tap the ones that should stand out)</small></span>`;
    const chips = document.createElement("div"); chips.className = "dChips";
    for (const wd of words) { const c = document.createElement("button"); c.type = "button"; c.id = "dEm-" + words.indexOf(wd); c.className = "dChip" + (on.has(wd.toLowerCase()) ? " on" : ""); c.textContent = wd; c.disabled = ro; c.onclick = () => toggleEm(e, wd); chips.append(c); }
    row.append(chips); box.append(row); }
  }
  if (DRAG.has(e.type)) {
    const r = document.createElement("div"); r.className = "dLine";
    const set = k => (v, i) => { const x = parseT(v); if (x === null || isNaN(x)) { i.value = fmt2(tt[k]); return toast("Type a time like 1:30.5"); } const n = { ...tt, [k]: r2(clamp(x, 0, dur())) }; if (n.t1 < n.t0 + MIN) { i.value = fmt2(tt[k]); return toast("The end has to be after the start"); } setTimes(e, n); };
    r.append(field("Starts", fmt2(tt.t0), set("t0"), { id: "dT0", disabled: ro || !canDrag(e) }), field("Ends", fmt2(tt.t1), set("t1"), { id: "dT1", disabled: ro || !canDrag(e) })); box.append(r);
  }
  if (isHook(e)) {
    const h = o["hook-timing"] ? o["hook-timing"].to : { in: 0.3, hold: r2(Math.max(0.5, tt.t1 - tt.t0 - 0.5)), out: 0.2 }, r = document.createElement("div"); r.className = "dLine"; r.id = "dHookT";
    const set = k => (v, i) => { const x = parseFloat(v); if (!(x >= 0) || x > 60) { i.value = h[k]; return toast("Type seconds, like 0.3"); } op(() => put("hook-timing", e, { ...h, [k]: r2(x) })); };
    r.append(field("Comes in over (s)", h.in, set("in"), { id: "dHookIn", disabled: ro }), field("Holds (s)", h.hold, set("hold"), { id: "dHookHold", disabled: ro }), field("Goes out over (s)", h.out, set("out"), { id: "dHookOut", disabled: ro })); box.append(r);
  }
  const acts = document.createElement("div"); acts.className = "dLine acts";
  if (e.type === "sfx" && !ro) acts.append(btn(o["sfx-mute"] ? "Unmute" : "Mute", "", () => op(() => o["sfx-mute"] ? drop("sfx-mute", e) : put("sfx-mute", e, true))));
  if ((D.cant || {})["remove-" + e.type]) box.insertAdjacentHTML("beforeend", `<div class="dHint">${esc(D.cant["remove-" + e.type])}</div>`);
  else if (e.type !== "cut" && !ro) acts.append(btn(o.remove ? "Keep it" : "Delete", o.remove ? "" : "dDanger", () => toggleRemove(e), "Delete key"));
  acts.append(btn("Write a note instead", "ghost", () => startNote(e.id), "For anything these controls can't do")); box.append(acts);
}
function paintNewSfx(box, x) {
  box.innerHTML = `<div class="dHead"><i class="dot" style="background:${COL("sfx")}"></i><b>New sound effect</b><button type="button" class="timePill" id="dSeek">${fmt2(x.t)}</button></div>`;
  $("#dSeek").onclick = () => seek(x.t); const acts = document.createElement("div"); acts.className = "dLine acts";
  const sel = document.createElement("select"); sel.id = "dSfxPick2"; sfxOptions(sel, x.to && x.to.file); sel.onchange = () => { op(() => { x.to = sel.value ? { file: sel.value } : {}; }); hear(sel.value); }; box.append(sel);
  acts.append(btn("Delete", "dDanger", () => { D.addSel = null; op(() => { D.items = D.items.filter(y => y !== x); }); })); box.append(acts);
}
function commitText(e, raw) {
  const val = ((D.cant || {})["caption-lines"] ? raw.replace(/\s*\n\s*/g, " ") : raw).replace(/[ \t]+/g, " ").replace(/ *\n */g, "\n").trim(), b = base(e);
  if (!val) { toast("To take a caption away, use Delete"); return paintInspect(); }
  op(() => {
    if (flat(val) === flat(b)) drop("caption-text", e); else put("caption-text", e, flat(val));
    if (val !== b && (val.includes("\n") || b.includes("\n"))) put("caption-lines", e, val); else drop("caption-lines", e);
  });
}
const emNow = (e, o = askOf(e)) => o["caption-emphasis"] && Array.isArray(o["caption-emphasis"].to) ? o["caption-emphasis"].to.map(String) : emphOf(e);      // what stands out now: the chips start from it
function toggleEm(e, wd) {
  const here = new Set(flat(textOf(e, askOf(e))).split(" ").map(bare).filter(Boolean).map(x => x.toLowerCase())), cur = emNow(e).filter(x => here.has(x.toLowerCase())), has = cur.some(x => x.toLowerCase() === wd.toLowerCase()), next = has ? cur.filter(x => x.toLowerCase() !== wd.toLowerCase()) : [...cur, wd], key = l => l.map(x => x.toLowerCase()).sort().join("\n");
  op(() => key(next) === key(emphOf(e)) ? drop("caption-emphasis", e) : put("caption-emphasis", e, next));
}
function toggleRemove(e) { op(() => mine("remove", e.id) ? drop("remove", e) : put("remove", e, true)); }
function deleteSelected() {
  if (D.addSel) { const x = D.items.find(y => y.id === D.addSel); D.addSel = null; if (x) op(() => { D.items = D.items.filter(y => y !== x); }); return; }
  const e = S.sel != null ? evById(S.sel) : null; if (!e) return;
  if (e.type === "cut") return toast("Cuts can't be removed here: write a note instead", 3500);
  if ((D.cant || {})["remove-" + e.type]) return toast(D.cant["remove-" + e.type], 3500);
  if (sentOn(e)) return toast("That's with Claude already"); toggleRemove(e);
}
function paintStretch() {
  const box = $("#dStretch"); if (!box) return; const a = document.activeElement; if (a && box.contains(a) && a.tagName === "INPUT") return; box.innerHTML = ""; box.classList.toggle("hidden", D.locked);
  if (D.locked) return; const st = D.stretch;
  box.insertAdjacentHTML("beforeend", `<div class="dHead"><b>A stretch of the video</b>${st ? `<span class="dHintI">${fmt2(st.t)} – ${fmt2(st.t1)}</span>` : ""}</div>`);
  if (!st) box.insertAdjacentHTML("beforeend", `<div class="dHint">Drag along the Layout row on the timeline, or mark it here at the playhead.</div>`);
  const r = document.createElement("div"); r.className = "dLine";
  const mark = k => () => { const p = r2(video.currentTime), s = D.stretch, n = k === "t" ? { t: p, t1: s && s.t1 >= p + MIN ? s.t1 : r2(Math.min(dur(), p + 2)) } : { t: s && s.t <= p - MIN ? s.t : r2(Math.max(0, p - 2)), t1: p };
    if (n.t1 - n.t >= MIN) { D.stretch = n; drawStretch(); paintStretch(); } else toast("The end has to be after the start"); };
  r.append(btn("Start here", "", mark("t")), btn("End here", "", mark("t1"))); if (st) r.append(btn("Clear", "ghost", () => { D.stretch = null; drawStretch(); paintStretch(); })); box.append(r);
  if (st && D.layouts.length) { const l = document.createElement("div"); l.className = "dLine"; for (const k of D.layouts) { const b = btn(LAY[k], "", () => setLayout(k)); b.dataset.lay = k; l.append(b); } box.append(l); }
  else if (!D.layouts.length) box.insertAdjacentHTML("beforeend", `<div class="dHint">This template has one layout, so there's nothing to switch here.</div>`);
  if (st && D.cmp) { const l = document.createElement("div"); l.className = "dLine"; for (const c of [cmpOpt(D.cmp.a), cmpOpt(D.cmp.b)]) { const b = btn("Keep " + c.label + " here", "", () => keepVersion(c)); b.dataset.keep = c.label; l.append(b); } box.append(l); }
}
function carve(st) {                                                        // a new stretch replaces whatever waiting layout stretch it overlaps
  for (const x of pending().filter(y => y.kind === "layout" && y.t < st.t1 && y.t1 > st.t)) {
    if (x.t >= st.t && x.t1 <= st.t1) { D.items = D.items.filter(y => y !== x); continue; }
    if (x.t < st.t && x.t1 > st.t1) D.items.push({ ...x, id: uid(), t: st.t1, at: iso() });
    if (x.t < st.t) x.t1 = st.t; else x.t = st.t1;
  }
}
function setLayout(k) { const st = D.stretch; if (!st) return; op(() => { carve(st); D.items.push({ id: uid(), kind: "layout", t: st.t, t1: st.t1, to: k, status: "pending", at: iso() }); }); D.stretch = null; renderTimeline(); paint(); toast(`${LAY[k]} from ${fmt2(st.t)} to ${fmt2(st.t1)}`); }
function keepVersion(c) {
  const st = D.stretch; if (!st) return; const other = [cmpOpt(D.cmp.a), cmpOpt(D.cmp.b)].find(x => x !== c);
  op(() => { for (const x of pending().filter(y => y.kind === "keep-version" && y.t < st.t1 && y.t1 > st.t)) D.items = D.items.filter(y => y !== x); D.items.push({ id: uid(), kind: "keep-version", t: st.t, t1: st.t1, version: c.label, to: c.label, from: other ? other.label : undefined, status: "pending", at: iso() }); });
  D.stretch = null; renderTimeline(); paint(); toast(`Keeping ${c.label} from ${fmt2(st.t)} to ${fmt2(st.t1)}`);
}
function sfxOptions(sel, val) {
  const fill = () => { sel.innerHTML = `<option value="">Claude picks the sound</option>` + (D.sfx || []).map(f => `<option value="${esc(f.file)}">${esc(f.name)}</option>`).join(""); sel.value = val || ""; };
  fill(); if (!D.sfx) api("/api/sfx").then(r => { D.sfx = r.files || []; fill(); }).catch(() => { D.sfx = []; });
}
let hearing = null; function hear(f) { try { if (hearing) hearing.pause(); if (f) { hearing = new Audio("/rv/sfx?p=" + encodeURIComponent(f)); hearing.play().catch(() => {}); } } catch {} }
function paintAdd() {
  const box = $("#dAdd"); if (!box) return; if (document.activeElement && box.contains(document.activeElement)) return; box.innerHTML = ""; box.classList.toggle("hidden", D.locked || !D.sound); if (D.locked || !D.sound) return;
  box.insertAdjacentHTML("beforeend", `<div class="dHead"><b>Sound effects</b></div>`);
  const sel = document.createElement("select"); sel.id = "dSfxPick"; sfxOptions(sel, ""); sel.onchange = () => hear(sel.value); const r = document.createElement("div"); r.className = "dLine"; r.append(sel, btn("Add at the playhead", "", () => addSfx(sel.value))); box.append(r);
  box.insertAdjacentHTML("beforeend", `<div class="dHint">To mute one, click it on the Sound row.</div>`);
}
function addSfx(file) { const t = r2(video.currentTime), x = { id: uid(), kind: "sfx-add", t, to: file ? { file } : {}, status: "pending", at: iso() }; op(() => D.items.push(x)); D.addSel = x.id; S.sel = null; renderTimeline(); paint(); }
// ---------- Visuals on the Edit tab: every moment from visuals.json, and new ones at the playhead. These go through op() like the rest, so they undo and send the same way
const KIND = { broll: "B-roll", image: "Picture", graphic: "Graphic" };
const slotEv = sl => ({ id: sl.id, t0: sl.t0, t1: sl.t1, type: "slot", text: sl.label || sl.line || "" });
async function upFile(f) {
  try { const r = await fetch(`/api/projects/${S.id}/upload?name=${encodeURIComponent(f.name)}`, { method: "POST", body: f }), j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || "failed"); return j; }
  catch (e) { toast("That file didn't upload: " + e.message, 5000); return null; }
}
function pickFile(fn) { const i = document.createElement("input"); i.type = "file"; i.accept = "video/*,image/*,.mov,.mkv,.heic"; i.style.display = "none"; i.onchange = async () => { const f = i.files[0]; i.remove(); if (!f) return; const r = await upFile(f); if (r) fn(r); }; document.body.append(i); i.click(); }
function paintSlots() {
  const box = $("#dSlots"); if (!box) return; const a = document.activeElement; if (a && box.contains(a) && /INPUT|TEXTAREA|SELECT/.test(a.tagName)) return;
  box.innerHTML = ""; const hide = D.locked || (!D.slots.length && !D.kinds.length); box.classList.toggle("hidden", hide); if (hide) return;
  box.insertAdjacentHTML("beforeend", `<div class="dHead"><b>Pictures, clips and graphics</b></div>`);
  for (const sl of D.slots) {
    const e = slotEv(sl), o = askOf(e), on = D.slotSel === sl.id, sent = Object.values(o).some(x => x.status === "sent"), gone = !!o["slot-remove"];
    const b = document.createElement("button"); b.type = "button"; b.className = "dSlotRow" + (on ? " on" : "") + (gone ? " dGoneRow" : "") + (Object.keys(o).length ? " dHas" : ""); b.dataset.slot = sl.id; b.innerHTML = `<span class="timePill">${fmt2(sl.t0)}</span><span class="dSlotName">${esc(sl.label || sl.kind)}</span>`; b.onclick = () => { D.slotSel = on ? null : sl.id; if (!on) seek(sl.t0 + 0.03); paintSlots(); }; box.append(b);
    if (!on) continue; const r = document.createElement("div"); r.className = "dLine acts";
    if (!sent) { r.append(btn(o["slot-media"] ? "Replace my file" : "Use my own file", "", () => pickFile(j => op(() => put("slot-media", e, { src: j.src, kind: j.kind, name: j.name, show: { thumb: j.thumb, duration: j.duration, width: j.width, height: j.height } })))));
      if (o["slot-media"]) r.append(btn("Back to Claude's", "ghost", () => op(() => drop("slot-media", e)))); if (!(D.cant || {})["slot-remove"]) r.append(btn(gone ? "Keep it" : "Remove", gone ? "" : "dDanger", () => op(() => gone ? drop("slot-remove", e) : put("slot-remove", e, true)))); }
    else r.insertAdjacentHTML("beforeend", `<span class="dHint">With Claude</span>`);
    box.append(r);
    const m = o["slot-media"]; if (m && !sent) { box.insertAdjacentHTML("beforeend", `<div class="dHint">Your file: ${esc(m.to.name || m.to.src)}${m.to.kind === "video" && D.stills ? ". This template shows still pictures, so your clip shows as one frame, from where it starts." : ""}</div>`); if (m.to.kind === "video") { const l = document.createElement("div"); l.className = "dLine"; l.append(field("Starts at (s)", m.to.start || 0, (v, i) => { const x = parseFloat(v); if (!(x >= 0)) { i.value = m.to.start || 0; return toast("Type seconds, like 1.5"); } op(() => put("slot-media", e, { ...m.to, start: r2(x) })); }, { id: "dSlotStart" })); box.append(l); } }
    if (Array.isArray(sl.fields) && !gone) { const g = o["graphic-text"], w = document.createElement("div"); w.className = "dFieldsBox";
      for (const f of sl.fields) { if (!f || !f.id) continue; const now = g && g.to[f.id] !== undefined ? g.to[f.id] : String(f.text ?? ""); w.append(field(f.label || f.id, now, v => { const n = { ...(g ? g.to : {}) }; if (v === String(f.text ?? "")) delete n[f.id]; else n[f.id] = v; op(() => Object.keys(n).length ? put("graphic-text", e, n) : drop("graphic-text", e)); }, { disabled: sent, maxLength: f.max || 500 })); }
      box.append(w); }
  }
  if (D.noMedia) box.insertAdjacentHTML("beforeend", `<div class="dHint">This template's graphics are your own words, so there's no picture or clip to swap. Say what you'd like and Claude adds it.</div>`);
  if (!D.kinds.length) return;
  const r = document.createElement("div"); r.className = "dLine"; const sel = document.createElement("select"); sel.id = "dNewKind"; sel.innerHTML = D.kinds.map(k => `<option value="${k}">${KIND[k] || k}</option>`).join("");
  const note = document.createElement("input"); note.id = "dNewNote"; note.placeholder = "What goes here?"; note.addEventListener("keydown", k => k.stopPropagation()); r.append(sel, note); box.append(r);
  const add = extra => { const t = r2(video.currentTime), t1 = r2(Math.min(dur(), t + 2)), to = { kind: sel.value, ...(note.value.trim() ? { note: note.value.trim() } : {}), ...extra }; if (!to.note && !to.src) return toast("Say what goes here, or use your own file"); op(() => D.items.push({ id: uid(), kind: "slot-add", t, t1, to, status: "pending", at: iso() })); note.value = ""; };
  const l = document.createElement("div"); l.className = "dLine"; l.append(btn("Add at the playhead", "", () => add({}))); if (!D.noMedia) l.append(btn("Add my own file here", "ghost", () => pickFile(j => add({ src: j.src, name: j.name, media: j.kind })))); box.append(l);
}
// ---------- the sound mix: the same four as The look's mixer. 0 (the dip: 6) = as designed. The base is the last one Claude applied, else The look's
const MIXEV = { id: "mix", t0: 0, t1: 0, type: "mix", text: "" }, MIXR = [["voice", "Voice", -6, 6], ["music", "Music", -12, 12], ["sfx", "Sound effects", -12, 12], ["duck", "Music dips under your voice", 0, 18]];
const mixBase = () => { const d = D.items.filter(x => x.kind === "mix" && x.status === "done").pop(); return d ? d.to : D.mix; };
function paintMix() {
  const box = $("#dMix"); if (!box) return; const a = document.activeElement; if (a && box.contains(a) && a.type === "range") return; box.innerHTML = ""; const hide = D.locked || !D.sound; box.classList.toggle("hidden", hide); if (hide) return;
  const o = askOf(MIXEV), sent = o.mix && o.mix.status === "sent", cur = { ...mixBase(), ...(o.mix ? o.mix.to : {}) }; box.insertAdjacentHTML("beforeend", `<div class="dHead"><b>Sound mix</b></div>`);
  for (const [k, label, min, max] of MIXR) { if (k === "sfx" && D.sfxOff && !D.items.some(x => x.kind === "sfx-add")) continue; if ((D.cant || {})["mix-" + k]) continue;
    if ((k === "music" || k === "duck") && !D.music) continue; const d0 = k === "duck" ? 6 : 0, w = document.createElement("label"); w.className = "dField col"; const show = v => v === d0 ? "as designed" : k === "duck" ? (v ? v + " dB" : "no dip") : (v > 0 ? "+" : "") + v + " dB";
    w.innerHTML = `<span>${label} <small data-v>${show(cur[k] ?? d0)}</small></span>`; const i = document.createElement("input"); i.type = "range"; i.min = min; i.max = max; i.step = 1; i.value = cur[k] ?? d0; i.dataset.mix = k; i.disabled = !!sent || D.locked;
    i.oninput = () => { w.querySelector("[data-v]").textContent = show(+i.value); }; i.onchange = () => { const n = { ...cur, [k]: +i.value }, b0 = mixBase(); if (n[k] === d0) delete n[k]; const same = ["voice", "music", "sfx", "duck"].every(x => (n[x] ?? (x === "duck" ? 6 : 0)) === (b0[x] ?? (x === "duck" ? 6 : 0))); op(() => same ? drop("mix", MIXEV) : put("mix", MIXEV, n)); i.blur(); }; w.append(i); box.append(w);
  }
  if (sent) box.insertAdjacentHTML("beforeend", `<div class="dHint">With Claude.</div>`);
}
function describe(x) {
  const f = x.from || {}, nm = f.type ? (f.type === "headline" ? "Headline" : NAME(f.type)) : "Edit", to = x.to, tt = to && typeof to === "object" ? to : {}, q = s => "“" + String(s).replace(/\n/g, " / ").slice(0, 70) + "”";
  switch (x.kind) {
    case "caption-text": return `Words changed to ${q(to)}`;
    case "caption-emphasis": return Array.isArray(to) && to.length ? `Emphasis on ${to.join(", ")}` : "No emphasis on this caption";
    case "caption-lines": return `Lines: ${q(to)}`;
    case "move": return `${nm} now ${fmt2(tt.t0)} – ${fmt2(tt.t1)}`;
    case "remove": return `${nm} removed` + (f.text ? `: ${q(f.text)}` : "");
    case "layout": return `${LAY[to] || to} from ${fmt2(x.t)} to ${fmt2(x.t1)}`;
    case "hook-timing": return `Hook comes in over ${tt.in} s, holds ${tt.hold} s, goes out over ${tt.out} s`;
    case "sfx-mute": return `Sound effect muted` + (f.text ? `: ${q(f.text)}` : "");
    case "sfx-add": return `Sound effect added at ${fmt2(x.t)}` + (tt.file ? `: ${tt.file.split("/").pop().replace(/\.[^.]+$/, "")}` : "");
    case "keep-version": return `Keep ${x.version} from ${fmt2(x.t)} to ${fmt2(x.t1)}`;
    case "slot-add": return `Add ${KIND[tt.kind] || "a visual"} from ${fmt2(x.t)} to ${fmt2(x.t1)}` + (tt.note ? `: ${q(tt.note)}` : "");
    case "slot-remove": return `Moment removed` + (f.text ? `: ${q(f.text)}` : ""); case "slot-media": return `Your own file in this moment` + (f.text ? `: ${q(f.text)}` : "");
    case "graphic-text": return `Graphic text: ${Object.values(tt).map(q).join(", ")}`;
    case "mix": return `Sound mix: ${Object.entries(tt).map(([k, v]) => `${k} ${v} dB`).join(", ")}`;
    default: return String(x.kind);
  }
}
const whenOf = x => x.t != null ? x.t : (x.from && x.from.t0) || 0;
function paintList() {
  const box = $("#dList"); if (!box) return; if (!D.items.length) { box.innerHTML = ""; return; }
  const order = { pending: 0, sent: 1, failed: 2, done: 3 }, L = [...D.items].sort((a, b) => order[a.status] - order[b.status] || whenOf(a) - whenOf(b));
  const row = x => { const gone = x.status === "pending" && x.target != null && !evById(x.target) && !/^slot|^graphic|^mix/.test(x.kind);
    return `<div class="dItem ${x.status}" data-id="${esc(x.id)}"><div class="dTop"><span class="dPill ${x.status}">${WORD[x.status] || x.status}</span><button type="button" class="timePill" data-seek="${whenOf(x)}">${fmt2(whenOf(x))}</button><span class="dSp"></span>${x.status === "pending" ? `<button type="button" class="dX" data-del title="Take this edit back">Remove</button>` : ""}${x.status === "failed" ? `<button type="button" class="dX" data-retry title="Put it back in the waiting list">Try again</button><button type="button" class="dX" data-del>Remove</button>` : ""}</div><div class="dTxt">${esc(describe(x))}</div>${gone ? `<div class="dHint">This part changed in the new preview: check it, or remove this edit.</div>` : ""}${x.reply ? `<div class="reply ${x.status === "failed" ? "bad" : ""}"><b>Claude:</b> ${esc(x.reply)}</div>` : ""}</div>`; };
  const open = L.filter(x => x.status !== "done"), done = L.filter(x => x.status === "done");
  const wasOpen = !!(box.querySelector("details[open]"));
  box.innerHTML = `<div class="dListHead">Your edits</div>` + open.map(row).join("") + (done.length ? `<details ${wasOpen ? "open" : ""}><summary>${done.length} done</summary>${done.map(row).join("")}</details>` : "");
  $$("#dList [data-seek]").forEach(b => b.onclick = () => seek(+b.dataset.seek));
  $$("#dList .dItem").forEach(el => {
    const x = D.items.find(y => y.id === el.dataset.id), del = el.querySelector("[data-del]"), re = el.querySelector("[data-retry]");
    if (del) del.onclick = () => { if (x.status === "failed") { D.items = D.items.filter(y => y !== x); D.deleted.add(x.id); save(); paint(); return; } op(() => { D.items = D.items.filter(y => y !== x); }); };
    if (re) re.onclick = () => op(() => { D.items.push({ ...x, id: uid(), status: "pending", reply: undefined, repliedAt: undefined, sentAt: undefined, at: iso() }); });
  });
}

// ---------- Compare versions: two versions side by side on one clock. The player's own video is the left one, so the transport, the timeline and the keys drive both
const cmpOpt = k => D.compare.find(c => c.key === k) || D.compare[D.compare.length - 1];
EX.two = () => !!D.cmp;
EX.fit = (w, h) => { const s = $("#stage2"); if (s) Object.assign(s.style, { width: w + "px", height: h + "px" }); };
function openCompare() {
  if (D.compare.length < 2) return; const L = D.compare, n = L.length;
  D.cmp = { a: L[n - 2].key, b: L[n - 1].key, sound: "b", t: video.currentTime }; video.pause();
  const wrap = $("#stageWrap"), s2 = document.createElement("div"); s2.id = "stage2"; s2.innerHTML = `<video id="twin" playsinline preload="auto"></video><div class="cmpTag" id="tagB"></div>`; wrap.append(s2);
  $("#stage").insertAdjacentHTML("beforeend", `<div class="cmpTag" id="tagA"></div>`);
  const bar = document.createElement("div"); bar.id = "cmpBar"; $("#viewer").insertBefore(bar, wrap); document.body.classList.add("cmpOn");
  $("#twin").addEventListener("click", () => video.paused ? video.play() : video.pause());
  paintCompare(); loadPair(); fitStage(); setTab("direct"); paint(); twinLoop();
}
function closeCompare(quiet) {
  if (!D.cmp) return; const t = video.currentTime; D.cmp = null; document.body.classList.remove("cmpOn");
  for (const q of ["#stage2", "#tagA", "#cmpBar"]) { const n = $(q); if (n) n.remove(); }
  video.muted = false; if (!quiet) { fitStage(); setVersion("edited"); video.onloadedmetadata = () => { video.currentTime = Math.min(t, video.duration || t); }; paint(); }
}
function paintCompare() {
  const c = D.cmp, bar = $("#cmpBar"); if (!c || !bar) return; const opt = sel => D.compare.map(o => `<option value="${esc(o.key)}" ${o.key === sel ? "selected" : ""}>${esc(o.label)}</option>`).join("");
  bar.innerHTML = `<span class="muted small">Left</span><select id="cmpA">${opt(c.a)}</select><span class="muted small">Right</span><select id="cmpB">${opt(c.b)}</select><div class="seg" id="cmpSound" title="Which one you hear"><button data-s="a" class="${c.sound === "a" ? "on" : ""}">Hear left</button><button data-s="b" class="${c.sound === "b" ? "on" : ""}">Hear right</button></div><span id="cmpWarn" class="cmpWarn"></span><div class="spacer"></div><span class="muted small">To keep a stretch, drag it on the Layout row</span>`;
  $("#cmpA").onchange = e => { c.a = e.target.value; loadPair(); paintStretch(); }; $("#cmpB").onchange = e => { c.b = e.target.value; loadPair(); paintStretch(); };
  $$("#cmpSound button").forEach(b => b.onclick = () => { c.sound = b.dataset.s; paintCompare(); mute(); });
}
function mute() { const c = D.cmp, tw = $("#twin"); if (!c || !tw) return; video.muted = c.sound !== "a"; tw.muted = c.sound !== "b"; }
function loadPair() {
  const c = D.cmp, a = cmpOpt(c.a), b = cmpOpt(c.b), tw = $("#twin"), t = video.currentTime, on = !video.paused; if (!tw) return;
  $("#tagA").textContent = a.label; $("#tagB").textContent = b.label; video.pause();
  const asA = new URL(a.url, location.href).href; if (video.src !== asA) { video.src = a.url; video.onloadedmetadata = () => { video.currentTime = Math.min(t, video.duration || t); if (on) video.play(); warn(); }; }
  const asB = new URL(b.url, location.href).href; if (tw.src !== asB) { tw.src = b.url; tw.onloadedmetadata = () => { tw.currentTime = Math.min(t, tw.duration || t); warn(); }; } mute();
}
function warn() { const tw = $("#twin"), w = $("#cmpWarn"); if (!tw || !w) return; const a = video.duration, b = tw.duration; w.textContent = a && b && Math.abs(a - b) > 0.5 ? "These two are different lengths, so they drift apart after the change" : ""; }
function twinLoop() {
  const tw = $("#twin"); if (!D.cmp || !tw) return; const t = Math.min(video.currentTime, (tw.duration || Infinity) - 0.04);
  if (Math.abs(tw.currentTime - t) > (video.paused ? 0.03 : 0.12) && tw.readyState >= 1) tw.currentTime = t;
  if (video.paused !== tw.paused) { if (video.paused) tw.pause(); else tw.play().catch(() => {}); } if (tw.playbackRate !== video.playbackRate) tw.playbackRate = video.playbackRate;
  requestAnimationFrame(twinLoop);
}

// ---------- keys (the player's own stay as they are)
window.addEventListener("keydown", e => {
  if (document.querySelector("dialog[open]")) return; const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName), k = e.key.toLowerCase();
  if ((e.metaKey || e.ctrlKey) && !typing && (k === "z" || k === "y")) { e.preventDefault(); (e.shiftKey || k === "y") ? redo() : undo(); return; }
  if (typing || e.metaKey || e.ctrlKey) return;
  if (e.key === "Delete" || e.key === "Backspace") { if (D.locked) return; e.preventDefault(); deleteSelected(); }
  else if (e.key === "Escape" && D.stretch) { D.stretch = null; drawStretch(); paintStretch(); }
});
})();
