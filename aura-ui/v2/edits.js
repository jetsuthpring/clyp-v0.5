// Direct editing on the Preview stage. Loaded only when Clyp embeds the player (v2.js, last lines); Edit Review never loads it.
// The app never edits: every control here records one structured instruction in edits.json and Claude does the work with the template's own
// engine (references/protocol.md, Direct edits). "pending" edits are the creator's: they can be changed, undone and removed until "Send edits".
(() => {
const R = window.__rv; if (!R) return;
const { S, EX, video, $, $$, fmt, parseT, esc, dur, api, toast, seek, setTab, selectEvent, startNote, renderTimeline, buildLanes, sizeTimeline, setVersion, fitStage, COL, NAME, LANE, timeAt, VQ } = R;
const T = R.T || ((s, v) => s.replace(/\{(\w+)\}/g, (m, k) => v && k in v ? v[k] : m)), NAMEt = R.NAMEt || NAME;      // AURAi: Myanmar or English (i18n.js)

const D = { live: { rev: 0 }, items: [], locked: false, working: false, sample: false, layouts: [], sound: true, slots: [], kinds: [], mix: {}, music: true, slotSel: null, dirty: new Map(), deleted: new Set(), rev: 0, undo: [], redo: [], words: [], snaps: [], compare: [], cmp: null, stretch: null, sfx: null, addSel: null, drag: null, sig: "" };
const DRAG = new Set(["caption", "text", "transition", "layout", "graphic", "animation", "panel", "zoom", "image", "broll", "screenshot", "insert", "definition", "logo", "sfx", "headline", "bar", "card"]);   // captions follow their words; cuts and music aren't moved here
const CAP = new Set(["caption", "headline", "bar"]), MIN = 0.1;
const LAY = { full: "Full screen", split: "Split screen", anim: "Animation" }, LAYC = { full: "#2d5a86", split: "#5b4bb0", anim: "#7a5ad8" };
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
  return [...new Set(out.map(w => w.replace(/^[^\p{L}\p{M}\p{N}]+|[^\p{L}\p{M}\p{N}]+$/gu, "")).filter(Boolean))];
}
const base = e => wordsOf(e).replace(/\s+\/\s+/g, "\n");
const flat = s => String(s || "").replace(/\s+/g, " ").trim(), bare = w => w.replace(/^[^\p{L}\p{M}\p{N}]+|[^\p{L}\p{M}\p{N}]+$/gu, "").replace(/[။၊]+$/u, "");      // \p{M}: Burmese vowel signs and asat are marks, never trim them
const snapFrom = e => ({ type: e.type, t0: e.t0, t1: e.t1, text: e.text });
const hookEv = () => (S.man.events.filter(e => e.type === "headline").sort((a, b) => a.t0 - b.t0)[0]) || null, isHook = e => !!e && !D.noHook && e === hookEv() && e.t0 < 5;
// what is asked of each element (pending and sent), by kind
function asked() { const m = new Map(); for (const x of D.items) if (live(x) && x.target != null) { const o = m.get(x.target) || {}; o[x.kind] = x; m.set(x.target, o); } return m; }
const askOf = e => asked().get(e.id) || {}, sentOn = e => Object.values(askOf(e)).some(x => x.status === "sent");
const timesOf = (e, o = askOf(e)) => { const L2 = (LG.st.tm || {})[e.id]; if (L2) return { t0: L2.t0, t1: L2.t1 };
  if (e.type === "zoom") { const z = (LG.st.z || {})[lgKey(e)]; if (z && z.ot0 != null && Math.abs(z.t0 - z.ot0) > 0.004) { const d = z.t0 - z.ot0; return { t0: e.t0 + d, t1: e.t1 + d }; } } if (e.type === "music" && D.live.musicAt) return { t0: D.live.musicAt.t0, t1: D.live.musicAt.t1 }; if (e.type === "sfx") { const L = liveOf(e); if (L && L.t != null) return { t0: L.t, t1: L.t + (e.t1 - e.t0) }; } return o.move ? { t0: o.move.to.t0, t1: o.move.to.t1 } : { t0: e.t0, t1: e.t1 }; };
const textOf = (e, o = askOf(e)) => (LG.st.words || {})[e.id] ? LG.st.words[e.id].text : o["caption-lines"] ? String(o["caption-lines"].to) : o["caption-text"] ? String(o["caption-text"].to) : base(e);
// a cut and the music move too (the owner 2026-11-22: "all our template should be editable, moveable and removable, extendable live"):
// a cut's edges drag out to cut more (clyp-livecut.js skips it live), the music trims from either end or slides (live sound `musicAt`)
const canDrag = e => isSound(e) ? !D.locked && !liveGone(e) : !D.locked && (DRAG.has(e.type) || e.type === "cut") && !askOf(e).remove && !fixedWhy(e);
// a layout block with no piece of its own (Framed Keywords: the face between two B-roll clips) moves with the B-roll around it
const fixedWhy = e => e.type === "layout" && LG.ready && LG.st.comp && lgIdx().length && !lgOwn(e) ? "This is the face between two B-roll clips. Drag the B-roll next to it to change where it starts or ends." : "";
// ---------- live sound (the owner 2026-11-10: "can we make the timeline live? ... fix the volume live, remove the thing i dont want live, change
// sound etc without needing to wait for claude every single time"). Sound changes (the levels, the song, music off, a sound removed,
// moved, swapped or added) are heard at once (the live player below) and saved to the project's live-sound.json (aura-ui/live-sound-api.js),
// never to edits.json: they are not edits for Claude and never wait for "Send edits". aurai-sound's mixer reads that file in every mix,
// so every later preview and the export carry them. D.live = {rev, mix, song, musicOff, sfx: {"<t0>": {off} | {t}}, add: [...]}
const LIVEK = ["mix", "song", "musicOff", "sfx", "add", "mute"];     // mute: {voice, music, sfx} = a whole track off from its name (lane mute, below)
LIVEK.push("musicAt", "musicSp", "musicGap");     // musicSp / musicGap: the music split at the playhead, a stretch of it silent (liveMusicSplit)                                                    // the music trimmed or slid: {t0, t1, shift} (liveMusicAt, below)
const isSound = e => !!e && (e.type === "sfx" || e.type === "music");
const near = (a, b) => Math.abs(a - b) < 0.06;
const liveCore = () => { const o = {}; for (const k of LIVEK) if (D.live[k] != null) o[k] = D.live[k]; return JSON.parse(JSON.stringify(o)); };
function tidyLive() { const L = D.live; if (L.mix && !Object.keys(L.mix).length) delete L.mix; if (L.sfx && !Object.keys(L.sfx).length) delete L.sfx; if (L.add && !L.add.length) delete L.add; if (!L.musicOff) delete L.musicOff; if (!L.song) delete L.song; if (L.musicSp && !L.musicSp.length) delete L.musicSp; if (L.musicGap && !L.musicGap.length) delete L.musicGap; if (L.mute) { for (const k of Object.keys(L.mute)) if (L.mute[k] !== true) delete L.mute[k]; if (!Object.keys(L.mute).length) delete L.mute; } }
function setLiveCore(o) { for (const k of LIVEK) delete D.live[k]; Object.assign(D.live, JSON.parse(JSON.stringify(o || {}))); tidyLive(); }
const sfxKey = e => Object.keys(D.live.sfx || {}).filter(k => near(+k, e.t0)).sort((a, b) => Math.abs(a - e.t0) - Math.abs(b - e.t0))[0];
const liveOf = e => { const k = sfxKey(e); return k != null ? D.live.sfx[k] : null; };
const cueOf = e => { let best = null; for (const c of (LM.meta && LM.meta.cues) || []) if (near(c.t0, e.t0) && (!best || Math.abs(c.t0 - e.t0) < Math.abs(best.t0 - e.t0))) best = c; return best; };
const liveRevNow = () => (LM.meta && LM.meta.liveRev) || 0;
// a sound added live that this render already has (a mix read it): it is a real sound on the timeline now, and changing it changes the add too
const liveAddOf = e => { const c = cueOf(e), rv = liveRevNow(); return (D.live.add || []).find(x => (x.r || 0) <= rv && near(x.t, e.t0) && (!c || !x.file || c.file === x.file)) || null; };
const liveGone = e => e.type === "music" ? !!D.live.musicOff : !!(liveOf(e) || {}).off;
const liveSong = () => D.live.song && !(LM.meta && LM.meta.music && LM.meta.music.song === D.live.song.path) ? D.live.song : null;
const swapFor = e => (D.live.add || []).find(x => x.swapOf === e.id) || null;
// one sound's own volume (the owner 2026-11-10: "right now i cant adjust volume as well"): dB on top of the level Claude gave it, 0 = as built.
// On the sound's live entry ({gain}, with or without a move), or on the sound itself when it was added live
const GAIN = [-24, 12], cueKey = c => "c:" + c.t0;
const gainOf = e => { const a = liveAddOf(e); if (a) return +a.gain || 0; const L = liveOf(e); return L && typeof L.gain === "number" ? L.gain : 0; };
function setGain(e, db) {
  op(() => {
    const a = liveAddOf(e); if (a) { if (db) a.gain = db; else delete a.gain; return; }
    const k = sfxKey(e), cur = k != null ? D.live.sfx[k] : null, c = cueOf(e); D.live.sfx = D.live.sfx || {};
    if (cur) { if (db) cur.gain = db; else { delete cur.gain; if (!cur.off && cur.t == null && cur.fi == null && cur.fo == null) delete D.live.sfx[k]; } }
    else if (db) D.live.sfx[String(e.t0)] = { gain: db, id: e.id, ...(c ? { file: c.file } : {}) };
    tidyLive();
  });
}
// one sound's fade in / fade out (the owner 2026-12-04: "it should show when i clcik specific sound effect so that i can adjust volume ect"):
// seconds, on the same live entry as its volume (fi, fo), or on the sound itself when it was added live. 0 = as built (the 0.12 s
// tail every sound has). The live player, make_stems.py (Export) and sound_pairs.py (a new mix) shape the sound the same way
const FADE_MAX = 2;
const ownOf = v => { const o = {}; if (v) for (const q of ["gain", "fi", "fo"]) if (typeof v[q] === "number") o[q] = v[q]; return o; };
const fadeOf = (e, x, q) => { if (x) return +x[q] || 0; const a = liveAddOf(e); if (a) return +a[q] || 0; const L = liveOf(e); return L && typeof L[q] === "number" ? L[q] : 0; };
function setFade(e, x, q, v) {
  v = Math.round(clamp(v, 0, FADE_MAX) * 100) / 100;
  op(() => {
    const a = x || liveAddOf(e); if (a) { if (v) a[q] = v; else delete a[q]; return; }
    const k = sfxKey(e), cur = k != null ? D.live.sfx[k] : null, c = cueOf(e); D.live.sfx = D.live.sfx || {};
    if (cur) { if (v) cur[q] = v; else { delete cur[q]; if (!cur.off && cur.t == null && cur.gain == null && cur.fi == null && cur.fo == null) delete D.live.sfx[k]; } }
    else if (v) D.live.sfx[String(e.t0)] = { [q]: v, id: e.id, ...(c ? { file: c.file } : {}) };
    tidyLive();
  });
}
function liveRemove(e) {                                                    // Delete on a sound or the music, and "Bring it back"
  op(() => {
    if (e.type === "music") { if (D.live.musicOff) delete D.live.musicOff; else D.live.musicOff = true; return; }
    const k = sfxKey(e), cur = k != null ? D.live.sfx[k] : null, c = cueOf(e), a = liveAddOf(e); D.live.sfx = D.live.sfx || {};
    if (cur && cur.off) { delete D.live.sfx[k]; if (cur.add) (D.live.add = D.live.add || []).push(cur.add); else if (Object.keys(ownOf(cur)).length) D.live.sfx[k] = { ...ownOf(cur), id: e.id, ...(cur.file ? { file: cur.file } : {}) }; }
    else { if (k != null) delete D.live.sfx[k]; const n = { off: true, id: e.id, ...(c ? { file: c.file } : {}), ...ownOf(cur) }; if (a) { n.add = a; D.live.add = D.live.add.filter(x => x !== a); } D.live.sfx[String(e.t0)] = n; }
    tidyLive();
  });
}
function liveMove(e, t0) {                                                  // a sound dragged or given a new start: back where it was = no change
  op(() => {
    const k = sfxKey(e), cur = k != null ? D.live.sfx[k] : null, c = cueOf(e), a = liveAddOf(e); D.live.sfx = D.live.sfx || {};
    if (cur && cur.off) return; if (k != null) delete D.live.sfx[k]; if (a) a.t = r2(t0);
    const g = ownOf(cur);
    if (Math.abs(t0 - e.t0) >= 0.005) D.live.sfx[String(e.t0)] = { t: r2(t0), id: e.id, ...(c ? { file: c.file } : {}), ...g };
    else if (Object.keys(g).length) D.live.sfx[String(e.t0)] = { id: e.id, ...(c ? { file: c.file } : {}), ...g };
    tidyLive();
  });
}
// the music trimmed from either end or slid along (the owner 2026-11-22): live sound `musicAt` = {t0, t1, shift}. It plays only between t0 and
// t1 (short fades), and the song runs `shift` seconds later than it did. Heard at once; aurai-sound's mix reads it for every render
function liveMusicAt(e, tt) {
  const was = D.live.musicAt || { t0: e.t0, t1: e.t1, shift: 0 }, a = r2(clamp(tt.t0, 0, dur())), b = r2(clamp(tt.t1, a + MIN, dur()));
  const slid = Math.abs((b - a) - (was.t1 - was.t0)) < 0.02 && Math.abs(a - was.t0) > 0.005, shift = r2((was.shift || 0) + (slid ? a - was.t0 : 0));
  op(() => { if (Math.abs(a - e.t0) < 0.02 && Math.abs(b - e.t1) < 0.02 && Math.abs(shift) < 0.005) delete D.live.musicAt; else D.live.musicAt = { t0: a, t1: b, shift }; });
  toast(`${T("Music")} ${fmt2(a)} – ${fmt2(b)}  ·  ` + T("You hear it now; Export renders it."), 2600);
}
// saving: the whole state, a moment after the last change; sent again if the page server was away
let lsT = null, lsBusy = false, lsDirty = false;
const liveUrl = () => `/aurai/live/${encodeURIComponent(S.id)}`;
function saveLive() { lsDirty = true; clearTimeout(lsT); saveState("saving"); lsT = setTimeout(doSaveLive, 200); }
async function doSaveLive() {
  lsT = null; if (lsBusy) return saveLive(); if (!S.id || !lsDirty || !D.liveReady) return; lsBusy = true; lsDirty = false; const id = S.id;
  try { const r = await fetch(liveUrl(), { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(liveCore()) }); if (!r.ok) throw new Error(r.status); const j = await r.json(); if (S.id === id) D.live.rev = j.rev; saveState(lsDirty || unsaved() ? "saving" : "saved"); }
  catch { lsDirty = true; saveState("failed"); clearTimeout(lsT); lsT = setTimeout(doSaveLive, 3000); } finally { lsBusy = false; }
}
function liveChanged() { saveLive(); paint(); renderTimeline(); lmApply(); }
async function loadLive() {
  const id = S.id; D.liveReady = false; let r = null; try { const x = await fetch(liveUrl(), { cache: "no-store" }); r = x.ok ? await x.json() : null; } catch {}
  if (S.id !== id) return; setLiveCore(r || {}); D.live.rev = (r && r.rev) || 0; D.liveReady = true;
  if (!migrateSound()) { paint(); renderTimeline(); lmApply(); }
}
// sound edits left waiting from before the timeline was live (mix, sfx-mute, sfx-add, a sound or the music removed or moved) become live
// sound, once: the owner heard none of them and they were never sent. Sent and done ones stay with Claude
function migrateSound() {
  if (D.locked) return false;
  const mv = pending().filter(x => ["mix", "sfx-mute", "sfx-add"].includes(x.kind) || ((x.kind === "remove" || x.kind === "move") && x.from && isSound(x.from)));
  if (!mv.length) return false; const L = D.live;
  for (const x of [...mv].sort((a, b) => String(a.at || "").localeCompare(String(b.at || "")))) {
    const to = x.to && typeof x.to === "object" ? x.to : {};
    if (x.kind === "mix") { if (to.song) { L.song = { path: to.song, name: to.songName || String(to.song).split("/").pop().replace(/\.[^.]+$/, "") }; delete L.musicOff; } for (const [k] of MIXR) if (typeof to[k] === "number") (L.mix = L.mix || {})[k] = to[k]; }
    else if (x.kind === "sfx-add") (L.add = L.add || []).push({ id: x.id, t: x.t, ...(to.file ? { file: to.file } : {}), ...(to.name ? { name: to.name } : {}), ...(to.kind ? { kind: to.kind } : {}), ...(to.swapOf ? { swapOf: to.swapOf } : {}), r: Date.now() });
    else if (x.from && x.from.type === "music") { if (x.kind === "remove") L.musicOff = true; }
    else { const t0 = x.from && x.from.t0 != null ? x.from.t0 : x.t; L.sfx = L.sfx || {}; L.sfx[String(t0)] = x.kind === "move" && to.t0 != null ? { t: to.t0, id: x.target } : { off: true, id: x.target }; }
  }
  D.items = D.items.filter(x => !mv.includes(x)); D.rev++; for (const x of mv) { D.dirty.delete(x.id); D.deleted.add(x.id); }
  tidyLive(); D.undo = []; D.redo = []; keepStack(); save(); saveLive(); paint(); renderTimeline(); lmApply();
  toast(`${mv.length} sound change${mv.length > 1 ? "s" : ""} now play${mv.length > 1 ? "" : "s"} live: nothing to send`, 4000);
  return true;
}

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
// one undo step = the waiting edits and the live sound together, so ⌘Z takes back a removed sound as well as a caption change
// ... and the B-roll (clyp-slip.js, 2026-11-16: moves, trims, slides, deletes, swaps and the creator's own clips undo too)
const snapAll = () => JSON.stringify({ p: pending(), s: liveCore(), g: LG.st.g, k: LG.st.cuts || [], z: LG.st.z || {}, c: LG.st.k || {}, t: LG.st.tm || {}, q: LG.st.sp || {}, o: LG.st.off || {}, r: LG.st.tr || {}, v: vSplits().slice(), b: EX.brollSnap ? EX.brollSnap() : null });
function after(before) {                                                    // what changed since the snapshot: edits are saved for Claude, live sound is saved and heard
  const b = JSON.parse(before), liveMoved = JSON.stringify(b.s) !== JSON.stringify(liveCore()), editsMoved = JSON.stringify(b.p) !== JSON.stringify(pending());
  if ((b.g && JSON.stringify(b.g) !== JSON.stringify(LG.st.g)) || (b.k && JSON.stringify(b.k) !== JSON.stringify(LG.st.cuts || [])) || (b.z && JSON.stringify(b.z) !== JSON.stringify(LG.st.z || {})) || (b.c && JSON.stringify(b.c) !== JSON.stringify(LG.st.k || {})) || (b.q && JSON.stringify(b.q) !== JSON.stringify(LG.st.sp || {})) || (b.o && JSON.stringify(b.o) !== JSON.stringify(LG.st.off || {})) || (b.r && JSON.stringify(b.r) !== JSON.stringify(LG.st.tr || {}))) lgSave();
  if (liveMoved) saveLive(); if (editsMoved) changed(b.p); else { paint(); renderTimeline(); } if (liveMoved) lmApply();
}
function op(fn) {
  if (D.locked) return toast("This edit is finished. Make a new version to change it.", 3500);
  const before = snapAll(); fn(); tidyLive();
  if (snapAll() === before) return;
  D.undo.push(before); if (D.undo.length > 200) D.undo.shift(); D.redo = []; keepStack(); after(before);
}
function restore(snap) {
  const before = snapAll(); let v = JSON.parse(snap); if (Array.isArray(v)) v = { p: v, s: liveCore() };
  const tmWas = JSON.stringify(LG.st.tm || {});
  D.items = [...D.items.filter(x => x.status !== "pending"), ...v.p]; setLiveCore(v.s); if (v.t) LG.st.tm = v.t; if (v.g) LG.st.g = v.g; if (v.k) LG.st.cuts = v.k; if (v.z) LG.st.z = v.z; if (v.c) LG.st.k = v.c; if (v.q) LG.st.sp = v.q; if (v.o) LG.st.off = v.o; if (v.r) LG.st.tr = v.r; if (v.v) vsSet(v.v); keepStack(); after(before);
  if (v.b && EX.brollPut && EX.brollSnap && JSON.stringify(v.b) !== JSON.stringify(EX.brollSnap())) EX.brollPut(v.b);   // the B-roll as it was (cut again on the server)
  if (v.t && JSON.stringify(v.t) !== tmWas) { renderTimeline(); paintInspect(); lgSave().then(() => { if (EX.lgReload) EX.lgReload(); }); }   // blocks back at the times they had
}
const brBusy = () => !!(EX.brollBusy && EX.brollBusy());
const undo = () => { if (!D.undo.length) return; if (brBusy()) return toast("One moment: a B-roll change is still saving", 2000); D.redo.push(snapAll()); restore(D.undo.pop()); toast("Undone"); };
const redo = () => { if (!D.redo.length) return; if (brBusy()) return toast("One moment: a B-roll change is still saving", 2000); D.undo.push(snapAll()); restore(D.redo.pop()); toast("Done again"); };
// a change made outside op() (a B-roll change saved on the server): one undo step from the snapshot taken before it
EX.snapAll = snapAll;
EX.pushUndo = before => { if (!before || before === snapAll()) return; D.undo.push(before); if (D.undo.length > 200) D.undo.shift(); D.redo = []; keepStack(); paint(); };
const stackKey = () => "rv-edit-undo:" + S.id + ":" + VQ, stashKey = () => "rv-edits:" + S.id + ":" + VQ;
function keepStack() { try { sessionStorage.setItem(stackKey(), JSON.stringify({ undo: D.undo.slice(-50), redo: D.redo.slice(-50) })); } catch {} }
function loadStack() {                                                      // only what is still waiting can be undone: anything sent since drops the list
  D.undo = []; D.redo = []; try { const s = JSON.parse(sessionStorage.getItem(stackKey()) || "null"), have = new Set(D.items.filter(x => x.status !== "pending").map(x => x.id));
    if (s && [...s.undo, ...s.redo].every(j => { const v = JSON.parse(j); return (Array.isArray(v) ? v : v.p).every(x => !have.has(x.id)); })) { D.undo = s.undo; D.redo = s.redo; } } catch {}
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
window.addEventListener("pagehide", () => { if (S.id && D.liveReady && (lsDirty || lsT)) try { fetch(liveUrl(), { method: "PUT", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify(liveCore()) }); } catch {}
  if (!S.id || !unsaved()) return; stash(); try { fetch(`/rv/api/projects/${S.id}/edits` + VQ, { method: "PUT", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ items: D.items.filter(x => D.dirty.has(x.id)), deleted: [...D.deleted] }) }); } catch {} });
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

// ---------- Send edits (AURAi: the open notes go in the same round: the brief lists them with the edits, protocol.md)
const openNotesN = () => { try { return typeof openNotes === "function" ? openNotes().length : 0; } catch { return 0; } };
async function sendAll() {
  const n = pending().length; if (!n) return toast("Nothing to send yet: change something on the timeline first");
  if (D.locked) return toast("This edit is finished. Make a new version to change it.", 3500);
  // the owner 2026-11-21 ("i cant edit / remove / fix live"): edits send while Claude is building too. They wait in the queue and
  // Claude does them as soon as the build it is on finishes (one project's presses never overlap).
  const busyNow = D.working;
  await flush(); if (unsaved()) return toast("Your edits aren't saved yet: is the app running?", 4000);
  $$(".dSend").forEach(b => { b.disabled = true; b.textContent = "Sending…"; });
  try {
    const res = await fetch(`/api/projects/${S.id}/next`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ stage: "preview", action: "edits", message: `Claude is working on ${n} edit${n > 1 ? "s" : ""}${openNotesN() ? ` and ${openNotesN()} note${openNotesN() > 1 ? "s" : ""}` : ""}…` }) }), r = await res.json().catch(() => ({}));
    if (!res.ok) { toast(r.error || "That didn't send: try again", 4000); await refresh(); return; }
    if (r.sample) { toast("This is the sample: on your own videos Claude does this part", 5000); paint(); return; }
    D.undo = []; D.redo = []; keepStack(); await refresh(); tell({ pressed: true }); toast(`Sent ${n} edit${n > 1 ? "s" : ""}${openNotesN() ? ` and ${openNotesN()} note${openNotesN() > 1 ? "s" : ""}` : ""} to Claude` + (busyNow ? ": done as soon as this build finishes" : ""), busyNow ? 4500 : undefined);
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
  if (!e.added && EX.slipDown && EX.slipDown(ev, d, e, pick)) return;       // a B-roll's body: slide its footage under it (clyp-slip.js), the block stays put
  const movable = e.added ? !D.locked : canDrag(e), r = d.getBoundingClientRect(), x = ev.clientX - r.left, edge = r.width >= 16 ? 6 : r.width >= 6 ? Math.floor(r.width / 3) : 0;   // a narrow block still has an edge to grab
  const vo = e.added && e.added.vo;                                          // your recording: trim either end (the owner 2026-12-05: "i cant trim or cut")
  const mode = !movable ? null : vo ? (x < edge ? "l" : x > r.width - edge ? "r" : "move") : e.added || e.type === "sfx" ? "move" : e.type === "cut" ? (x < r.width / 2 ? "l" : "r") : x < edge ? "l" : x > r.width - edge ? "r" : "move";   // a sound keeps its length; a cut only widens from the side grabbed
  const s = e.added ? { t0: e.t0, t1: e.t1 } : timesOf(e), sx = ev.clientX; let moved = false, res = null;
  const mv = m => { if (!mode) return; const dx = m.clientX - sx; if (!moved && Math.abs(dx) < 3) return; moved = true; D.drag = true; res = dragTo(mode, s, dx / S.pps, m.altKey);
    if (e.type === "cut") res = mode === "l" ? { ...res, t0: Math.min(res.t0, e.t0), t1: s.t1 } : { ...res, t0: s.t0, t1: Math.max(res.t1, e.t1) };   // never narrower than the cut itself
    if (vo && mode !== "move") { const a = e.added, off = +a.off || 0, full = +a.full || off + a.dur;   // a trim stays inside the recording itself
      if (mode === "l") res = { ...res, t0: clamp(res.t0, a.t - off, a.t + a.dur - 0.1) }; else res = { ...res, t1: clamp(res.t1, a.t + 0.1, a.t + full - off) }; }
    d.style.left = res.t0 * S.pps + "px"; d.style.width = Math.max(3, (res.t1 - res.t0) * S.pps) + "px"; d.classList.add("dDragging"); guide(res);
    if (!e.added && !isSound(e)) EX.dragLive(e, res, mode, s); };
  const stop = () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); window.removeEventListener("keydown", esc2, true); D.drag = false; guide(null); };
  const up = () => { stop(); if (!moved) { pickPiece(e, ev); return pick(e, true); } res.hit = undefined; if (!e.added) EX.dragDone(e, true); if (e.added) op(() => { const a = e.added, r3 = v => Math.round(v * 1000) / 1000;
    if (vo) a.full = a.full || r3((+a.off || 0) + a.dur);                    // the recording's whole length, before any trim
    if (vo && mode === "l") { a.off = r3(Math.max(0, (+a.off || 0) + res.t0 - a.t)); a.dur = r3(res.t1 - res.t0); }
    else if (vo && mode === "r") a.dur = r3(res.t1 - a.t);
    a.t = res.t0; }); else setTimes(e, res); pick(e, false); };
  const esc2 = k => { if (k.key === "Escape") { k.stopPropagation(); stop(); EX.dragDone(e, false); renderTimeline(); } };
  window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up); window.addEventListener("keydown", esc2, true);
}
function pickPiece(e, ev) {                                                 // a block split in pieces: the piece clicked is the one Delete takes
  D.piece = null; if (e.added || !lgMain()) return; const music = e.type === "music";
  if (!(music ? D.live.musicSp : (LG.st.sp || {})[e.id])) return; const t = timeAt(ev), P = music ? musicPieces(e) : piecesOf(e); if (P.length < 2) return;
  const p = P.find(x => t >= x.da - 0.001 && t < x.db) || (t < P[0].da ? P[0] : P[P.length - 1]); D.piece = { id: e.id, i: p.i };
}
function setTimes(e, tt) {                                                  // a drag, a trim or typed times. Back where it started: nothing to do
  if (EX.brollTimes && EX.brollTimes(e, tt)) return;                        // a B-roll: moved / trimmed live (clyp-slip.js), nothing for Claude
  if (e.type === "sfx") return liveMove(e, tt.t0);
  if (e.type === "music") return liveMusicAt(e, tt);
  if (e.type === "zoom" && lgOn()) return zoomMove(e, tt);               // a template's zoom moved live (clyp-zoom.js), Export too
  if (e.type === "cut") return op(() => {                                    // a cut widened: also cut out that stretch (to.remove = it in recording seconds, for studio_cut.py)
    if (tt.t0 >= e.t0 - 0.005 && tt.t1 <= e.t1 + 0.005) return drop("move", e);
    const rm = EX.cutSrc ? [...(tt.t0 < e.t0 ? EX.cutSrc(tt.t0, e.t0) || [] : []), ...(tt.t1 > e.t1 ? EX.cutSrc(e.t1, tt.t1) || [] : [])] : [];
    put("move", e, { t0: Math.min(tt.t0, e.t0), t1: Math.max(tt.t1, e.t1), ...(rm.length ? { remove: rm } : {}) }); });
  if (!LIVEOFF.has(e.type) && !isSound(e) && liveTimes(e, tt)) return;     // a caption, text, graphic, transition ...: moved / trimmed live in the composition, nothing for Claude
  // the owner 2026-12-03 ("i still cant ... edit live"): a move the player can't show is never saved as a note for Claude behind his back.
  // It stays where it was and says why; an older waiting move on it is still taken off when it goes back to its own times.
  if (Math.abs(tt.t0 - e.t0) < 0.005 && Math.abs(tt.t1 - e.t1) < 0.005) { if (askOf(e).move) op(() => drop("move", e)); return; }
  renderTimeline(); paintInspect();
  toast(T("This one can't move live: the player has no piece for it. Put a note on it in Notes and Claude will move it."), 5200);
}
// ---------- captions and text blocks moved or trimmed live (the owner 2026-11-14: "we can edit live on timeline. trim cut ect"):
// the times go in live-graphics.json "tm", tools/live_graphics.py retimes that block's own animation in the composition page
// (in, hold, out, each word), the player plays that page at once and the Export render has it. A rebuild gets it put back.
const TMT = new Set(["caption", "text", "headline", "bar"]);
const LIVEOFF = new Set(["sfx", "sound", "music", "voice", "cut", "zoom", "camera"]);
function liveTimes(e, tt) {
  if (!lgOn() || !LG.fr) return false;
  const T0 = LG.st.tm || {}, was = T0[e.id], before = snapAll();
  let els = was ? was.els : e.type === "caption" ? (() => { const c = lgCapEl(e); return c ? [c] : null; })() : kinOwn(e);
  if ((!els || !els.length) && !was && LG.idx) { LG.idx = null; LG.capEls = null; els = e.type === "caption" ? (() => { const c = lgCapEl(e); return c ? [c] : null; })() : kinOwn(e); }   // the page's pieces read too early: once more, so the move is live, not a waiting edit
  if (!els || !els.length) return false;
  let a = r2(tt.t0), b = r2(tt.t1);
  if (e.type === "caption") {                                               // captions never sit on top of each other: the block stops at its neighbours
    const len = b - a, mv = Math.abs(len - (timesOf(e).t1 - timesOf(e).t0)) < 0.02;
    let lo = 0, hi = dur();
    const s0 = timesOf(e);                                                  // lines already on screen together with this one (a two-line card) are not walls
    for (const c of (S.man.events || [])) { if (c.type !== "caption" || c.id === e.id || askOf(c).remove) continue; const x = timesOf(c);
      if (x.t0 < s0.t1 - 0.01 && x.t1 > s0.t0 + 0.01) continue;
      if ((x.t0 + x.t1) / 2 <= (a + b) / 2) lo = Math.max(lo, x.t1); else hi = Math.min(hi, x.t0); }
    if (mv) { if (a < lo) { a = lo; b = lo + len; } if (b > hi) { b = hi; a = Math.max(lo, hi - len); } } else { a = Math.max(a, lo); b = Math.min(b, hi); }
    a = Math.max(r2(a), Math.ceil(lo * 100 - 1e-6) / 100); b = Math.min(r2(b), Math.floor(hi * 100 + 1e-6) / 100); if (b - a < 0.15) { const pv = was ? { t0: was.t0, t1: was.t1 } : { t0: r2(e.t0), t1: r2(e.t1) }, fr = (LG.tmFr || {})[e.id]; if (fr && lgRetimeLive(els, fr, pv)) LG.tmFr[e.id] = pv; renderTimeline(); return true; }     // no room: back where it was
  }
  const back = Math.abs(a - e.t0) < 0.01 && Math.abs(b - e.t1) < 0.01, TM = LG.st.tm = { ...T0 };
  if (back) delete TM[e.id]; else TM[e.id] = { els, w0: r2(e.t0), w1: r2(e.t1), t0: a, t1: b };
  if (askOf(e).move) op(() => drop("move", e));                            // the old way (a note for Claude): not needed now
  if (EX.pushUndo) EX.pushUndo(before);                                    // one step of Undo
  renderTimeline(); paintInspect();
  toast(`${fmt2(a)} – ${fmt2(b)}  ·  ` + T("You see it now; Export renders it."), 3000);
  const from = (LG.tmFr || {})[e.id] || { t0: r2(e.t0), t1: r2(e.t1) };
  const done = lgRetimeLive(els, from, { t0: a, t1: b });
  if (done) { LG.tmFr = LG.tmFr || {}; if (back) delete LG.tmFr[e.id]; else LG.tmFr[e.id] = { t0: a, t1: b }; }
  lgSave().then(() => { if (!done && EX.lgReload) EX.lgReload(); });      // the page on disk gets it too (Export, a reload)
  return true;
}
// ---------- Split at the playhead, on every track (the owner 2026-11-27: "Split at the playhead (button + S key), edge-drag trim, select +
// Delete, drag to move, and one shared Undo/Redo ... every change plays at once ... Export uses the same edit"). The selected block
// splits where the playhead is:
//   a caption, text or graphic   pieces: LG.st.sp {"<id>": [t, ...]} in the times it was built, so the marks go with it when it is moved
//                                or trimmed. A piece deleted (or the whole block) is hidden at once and in every render:
//                                LG.st.off {"<id>": {els, wins: [[a, b], ...]}} (built times; tools/live_graphics.py hides them on the
//                                page's own timeline, after any retime)
//   a B-roll                     two real clips (clyp-slip.js EX.brollSplit): each moves, trims and deletes on its own
//   the music                    stretches; a stretch deleted goes silent (liveMusicSplit, below)
//   nothing selected             the footage, on the Cuts row (a part cut out closes the gap: skipped live, taken out of the export)
const tmFwd = e => { const x = (LG.st.tm || {})[e.id]; if (!x || x.w1 - x.w0 < 0.02) return a => a; const k = (x.t1 - x.t0) / (x.w1 - x.w0); return a => a < x.w0 ? x.t0 + (a - x.w0) : a > x.w1 ? x.t1 + (a - x.w1) : x.t0 + (a - x.w0) * k; };
const tmBack = e => { const x = (LG.st.tm || {})[e.id]; if (!x || x.t1 - x.t0 < 0.02) return t => t; const k = (x.w1 - x.w0) / (x.t1 - x.t0); return t => t < x.t0 ? x.w0 + (t - x.t0) : t > x.t1 ? x.w1 + (t - x.t1) : x.w0 + (t - x.t0) * k; };
function offEls(e) {                                                        // the page pieces a deleted piece hides
  const o = (LG.st.off || {})[e.id]; if (o && o.els && o.els.length) return o.els; const x = (LG.st.tm || {})[e.id]; if (x && x.els && x.els.length) return x.els;
  if (e.type === "caption") { const c = lgCapEl(e); return c ? [c] : null; } const own = lgOwn(e), els = own && own.length ? own : lgEls(e);
  return els && els.length ? kinEls(e, els) : els;
}
// the parts of a graphic built beside its box under its own name (Minimal Cards: v3's arrow "v3ar" and labels "v3hb", "v3tf" sit on the
// root, not in #v3): deleted with it. Never another block's own part (v8 and v8b are two animations)
function kinEls(e, els) {
  try {
    const doc = LG.fr && LG.fr.contentDocument; if (!doc) return els; const out = [...els], others = new Set();
    for (const y of (S.man && S.man.events) || []) if (y !== e && !CAP.has(y.type) && y.type !== "caption") for (const i of lgEls(y) || []) others.add(i);
    for (const i of els) { if (!/^[A-Za-z]+\d+$/.test(i)) continue; const re = new RegExp("^" + i + "[a-z]{1,4}$");
      for (const n of doc.querySelectorAll(`[id^="${i}"]`)) { if (!re.test(n.id) || others.has(n.id) || out.includes(n.id)) continue;
        let inside = false; for (let up = n.parentElement; up; up = up.parentElement) if (up.id && out.includes(up.id)) { inside = true; break; } if (!inside) out.push(n.id); } }
    return out;
  } catch { return els; }
}
const pieceable = e => !!e && lgOn() && !!LG.fr && !LIVEOFF.has(e.type) && !isSound(e) && e.type !== "layout" && !(EX.brollOwns && EX.brollOwns(e)) && !askOf(e).remove && !!offEls(e);
const hasPieces = e => !!e && !!((LG.st.sp || {})[e.id] || (LG.st.off || {})[e.id]);
function piecesOf(e) {                                                      // built edges a..b, shown edges da..db, and whether it is deleted
  const sp = ((LG.st.sp || {})[e.id] || []).filter(t => t > e.t0 + 0.02 && t < e.t1 - 0.02), b = [e.t0, ...sp, e.t1], f = tmFwd(e), W = ((LG.st.off || {})[e.id] || {}).wins || [];
  return b.slice(0, -1).map((a, i) => { const z = b[i + 1], m = (a + z) / 2; return { i, a, b: z, da: f(a), db: f(z), off: W.some(w => m >= w[0] && m <= w[1]) }; });
}
const offAll = e => { if (!(LG.st.off || {})[e.id]) return false; const p = piecesOf(e); return p.length > 0 && p.every(x => x.off); };
const selPiece = e => { const P = e && D.piece && D.piece.id === e.id ? piecesOf(e) : null; return P && P.length > 1 ? P[D.piece.i] || null : null; };
function pieceWin(e, P, i) {                                                // the first and last pieces run through the block's own entrance and exit
  const g = lgGoneWin(e), p = P[i]; return [r2(i === 0 ? Math.min(p.a, g[0]) : p.a), r2(i === P.length - 1 ? Math.max(p.b, g[1]) : p.b)];
}
function pieceToggle(e, which) {                                            // which: a piece, or null = the whole block. Deleted again = back
  const els = offEls(e); if (!els || !els.length) return false; const P = piecesOf(e), whole = which == null || P.length < 2;
  const flags = P.map(p => p.off); if (whole) flags.fill(!flags.every(Boolean)); else flags[which] = !flags[which];
  op(() => {
    const O = LG.st.off = { ...(LG.st.off || {}) }, W = [];
    P.forEach((p, i) => { if (!flags[i]) return; const w = pieceWin(e, P, i), l = W[W.length - 1]; if (l && w[0] <= l[1] + 0.001) l[1] = w[1]; else W.push(w); });
    if (W.length) O[e.id] = { els: [...((O[e.id] || {}).els || els)], wins: W }; else delete O[e.id];
    if (!Object.keys(O).length) delete LG.st.off;
  });
  const now = whole ? flags[0] : flags[which];
  toast(T(now ? (whole ? "Deleted" : "Piece deleted") : (whole ? "It's back" : "Piece back")) + "  ·  " + T("You see it now; Export renders it."), 2600);
  renderTimeline(); paintInspect(); lgKick(); return true;
}
function splitAt(e, t) {                                                    // the selected block, at the playhead (t: shown time)
  if (D.locked) { toast(lockMsg(), 3500); return true; }
  if (EX.brollSplit && EX.brollSplit(e, t)) return true;
  if (e.type === "music") { if (MUSIC_SPLIT) return liveMusicSplit(e, t); toast(T("The music splits soon: for now drag its ends, or delete it"), 2600); return true; }
  if (e.type === "sfx") { toast(T("A sound effect is one hit: drag it, or delete it"), 2600); return true; }
  if (e.type === "cut" || e.type === "layout") return false;
  if (!pieceable(e)) { toast(T("This one can't be split here: write a note for Claude instead"), 3000); return true; }
  const P = piecesOf(e), w = r2(tmBack(e)(t)), p = P.find(x => w > x.a + 0.05 && w < x.b - 0.05);
  if (!p) { toast(T("Put the playhead inside it to split it"), 2200); return true; }
  op(() => { const SP = LG.st.sp = { ...(LG.st.sp || {}) }; SP[e.id] = [...(SP[e.id] || []), w].sort((a, b) => a - b); });
  D.piece = { id: e.id, i: p.i + 1 }; renderTimeline(); paintInspect();
  toast(T("Split at {t}: click a piece, then Delete takes out only that piece", { t: fmt2(t) }), 3200); return true;
}
// the music split into stretches: a stretch deleted goes silent (live sound musicGap [[a, b], ...], heard at once; the mix reads it)
function liveMusicSplit(e, t) {
  const a = timesOf(e), g = r2(t); if (D.live.musicOff) { toast(T("Bring the music back first"), 2200); return true; }
  if (g < a.t0 + 0.1 || g > a.t1 - 0.1) { toast(T("Put the playhead inside the music to split it"), 2200); return true; }
  if ((D.live.musicSp || []).some(x => Math.abs(x - g) < 0.05)) return true;
  op(() => { D.live.musicSp = [...(D.live.musicSp || []), g].sort((x, y) => x - y); });
  D.piece = { id: e.id, i: musicPieces(e).findIndex(p => g >= p.a - 0.001 && g < p.b) }; renderTimeline(); paintInspect();
  toast(T("Split at {t}: click a stretch, then Delete makes only that stretch silent", { t: fmt2(t) }), 3200); return true;
}
function musicPieces(e) {
  const a = timesOf(e), sp = (D.live.musicSp || []).filter(x => x > a.t0 + 0.05 && x < a.t1 - 0.05), b = [a.t0, ...sp, a.t1], G = D.live.musicGap || [];
  return b.slice(0, -1).map((x, i) => { const z = b[i + 1], m = (x + z) / 2; return { i, a: x, b: z, da: x, db: z, off: G.some(w => m >= w[0] && m <= w[1]) }; });
}
function musicPieceToggle(e, i) {
  const P = musicPieces(e); if (!P[i]) return; const was = P[i].off;
  op(() => { const G = (D.live.musicGap || []).filter(w => { const m = (P[i].a + P[i].b) / 2; return !(m >= w[0] && m <= w[1]); }); if (!was) G.push([r2(P[i].a), r2(P[i].b)]);
    const L = G.sort((x, y) => x[0] - y[0]), o = []; for (const w of L) { const l = o[o.length - 1]; if (l && w[0] <= l[1] + 0.01) l[1] = Math.max(l[1], w[1]); else o.push([...w]); }
    if (o.length) D.live.musicGap = o; else delete D.live.musicGap; });
  toast(T(was ? "Music back here" : "Silent here") + "  ·  " + T("You hear it now; Export renders it."), 2400); renderTimeline(); paintInspect();
}
// the music's stretches: live-sound-api.js keeps musicSp / musicGap and sound_pairs.py mix silences each gap in the Export (2026-11-27)
const MUSIC_SPLIT = true;
const canSplit = e => !!e && !D.locked && ((EX.brollOwns && EX.brollOwns(e) && !e.slipGone) || (MUSIC_SPLIT && e.type === "music" && !D.live.musicOff) || pieceable(e));
// the pieces on the block: a line at each split, deleted pieces struck through, the picked piece outlined
function pieceMarks(d, e) {
  const P = e.type === "music" ? musicPieces(e) : piecesOf(e); if (P.length < 2 && !P.some(p => p.off)) return;
  const t0 = e.type === "music" ? timesOf(e).t0 : P[0].da, sel = D.piece && D.piece.id === e.id && P.length > 1 ? D.piece.i : -1;
  for (const p of P) { const n = document.createElement("i"); n.className = "dPc" + (p.off ? " off" : "") + (p.i === sel ? " sel" : "") + (p.i ? " cutL" : "");
    n.style.left = (p.da - t0) * S.pps + "px"; n.style.width = Math.max(2, (p.db - p.da) * S.pps) + "px"; n.title = (p.off ? T("Deleted") + ": " : "") + fmt2(p.da) + " – " + fmt2(p.db); d.append(n); }
  if (P.every(p => p.off)) d.classList.add("dGone");
}
// ---------- the picture follows a drag (the owner 2026-11-18: "when i move left or right has to show me the changes live so that i can see if its
// alreday arriving to the area / moment tht i want ... just like davinchi resolve"): while a block is dragged (or its Starts / Ends typed), the
// player stands on the edge being moved and the block already plays at its new time in the page the player shows. Letting go saves it
// (live-graphics "tm", or the B-roll's own cut in clyp-slip.js); Escape puts it back.
function dragEls(e) {
  if (EX.brollEls) { const b = EX.brollEls(e); if (b !== undefined) return b; }       // a B-roll: its box, or the copy of it already moved
  if (LIVEOFF.has(e.type) || isSound(e)) return null;
  const x = (LG.st.tm || {})[e.id]; if (x) return x.els;
  if (e.type === "caption") { const c = lgCapEl(e); return c ? [c] : null; }
  return kinOwn(e);
}
const kinOwn = e => { const o = lgOwn(e); return o && o.length ? kinEls(e, o) : o; };     // its box and the parts built beside it under its name
EX.dragging = () => !!LG.tlDrag; EX.dragEls = dragEls;
EX.liveTimed = () => Object.keys(LG.st.tm || {}).length > 0;
EX.dragLive = (e, res, mode, s, now) => {
  if (!lgOn()) return;
  let st = LG.dl; if (!st || st.id !== e.id) { const els = dragEls(e), cur = (LG.tmFr || {})[e.id] || { t0: s.t0, t1: s.t1 };
    st = LG.dl = { id: e.id, els, broll: !!(EX.brollEls && EX.brollEls(e)), cur: { ...cur }, start: { ...cur }, at0: video.currentTime, raf: 0 }; }
  st.want = { t0: res.t0, t1: res.t1, mode }; LG.tlDrag = true; lgKick();
  if (now) return dragApply(st);
  if (!st.raf) st.raf = requestAnimationFrame(() => { st.raf = 0; dragApply(st); });
};
function dragApply(st) {
  const w = st.want; if (!w) return;
  if (st.els && st.els.length && (Math.abs(w.t0 - st.cur.t0) > 0.001 || Math.abs(w.t1 - st.cur.t1) > 0.001)) {
    const shift = st.broll && w.mode === "l" ? w.t0 - st.cur.t0 : 0;      // a B-roll's left end: its footage starts later by the same amount
    if (lgRetimeLive(st.els, st.cur, w, shift)) st.cur = { t0: w.t0, t1: w.t1 };
  }
  const edge = w.mode === "r" ? Math.max(w.t0, w.t1 - 0.04) : w.t0 + 0.02;  // the frame at the end being moved, as Resolve shows it
  if (Math.abs(video.currentTime - edge) > 0.01) { video.pause(); seek(edge); }
}
EX.dragDone = (e, keep) => {
  const st = LG.dl; LG.dl = null; LG.tlDrag = false; if (!st || st.id !== e.id) return;
  if (st.raf) { cancelAnimationFrame(st.raf); st.raf = 0; if (keep) dragApply(st); }
  if (!keep) {                                                              // Escape: the block back where it was, the player back where it stood
    if (st.els && (st.cur.t0 !== st.start.t0 || st.cur.t1 !== st.start.t1)) lgRetimeLive(st.els, st.cur, st.start, st.broll ? st.start.t0 - st.cur.t0 : 0);
    seek(st.at0); lgKick(); return;
  }
  if (st.els && (st.cur.t0 !== st.start.t0 || st.cur.t1 !== st.start.t1)) { LG.tmFr = LG.tmFr || {}; LG.tmFr[e.id] = { ...st.cur }; }
};
// the same retime tools/live_graphics.py writes into the page (clypRetime), run on the page the player shows: that block's own tweens and
// engine times go from its times now to the new ones (shift: a B-roll's footage starts that much later)
function lgRetimeLive(els, from, to, shift) {
  try {
    const fr = LG.fr, w = fr && fr.contentWindow, doc = fr && fr.contentDocument, tl = w && w.__timelines && w.__timelines.main;
    if (!tl || !doc || doc.readyState === "loading") return false;
    const bx = els.map(i => doc.getElementById(i)).filter(Boolean); if (!bx.length) return false;
    const w0 = from.t0, w1 = from.t1, t0 = to.t0, t1 = to.t1, k = (t1 - t0) / (w1 - w0);
    const map = a => a < w0 ? t0 + (a - w0) : a > w1 ? t1 + (a - w1) : t0 + (a - w0) * k;
    const inn = n => n && n.nodeType === 1 && bx.some(b => b === n || b.contains(n));
    const at = x => { let t = x.startTime(), p = x.parent; while (p && p !== tl) { t += p.startTime(); p = p.parent; } return t; };
    for (const tw of tl.getChildren(true, true, false)) { if (!tw.targets) continue; const T = tw.targets(); if (!T.length || !T.every(inn)) continue;
      const a = at(tw); if (a < w0 - 0.1 || a > w1 + 0.1) continue; tw.startTime(tw.startTime() + (map(a) - a)); }
    for (const b of bx) for (const n of [b, ...b.querySelectorAll("[data-start],[data-in]")]) { const d = n.dataset;
      if (d.start != null) { const st = +d.start, en = st + (+d.duration || 0), ns = map(st); d.start = ns.toFixed(4); if (d.duration != null) d.duration = Math.max(0.04, map(en) - ns).toFixed(4); }
      if (d.in != null) { d.in = map(+d.in).toFixed(4); if (d.out != null) d.out = map(+d.out).toFixed(4); } }
    if (shift) for (const b of bx) for (const v of [b, ...b.querySelectorAll("video")]) if (v.tagName === "VIDEO") v.dataset.mediaStart = Math.max(0, (+v.dataset.mediaStart || +v.dataset.playbackStart || 0) + shift).toFixed(4);
    LG.clipsDoc = null; LG.idx = null; LG.at = -1; lgKick(); return true;
  } catch { return false; }
}
// a Layout block: what that part of the video is (its layout and what it is about), and a layout to switch to
const secName = s => String(s.label || "").split(" · ")[0].trim() || "Part of the video";
function pickSection(i) {
  const s = (S.man.sections || [])[i]; if (!s) return;
  S.sel = null; D.addSel = null; $$("#lanes .ev").forEach(d => d.classList.remove("sel"));
  D.secSel = i; D.stretch = null; seek(s.t0 + Math.min(0.8, (s.t1 - s.t0) * 0.3));      // the block's own outline marks it; a layout button sets the stretch
  D.cat = "sel"; D.catSel = null; D.catSt = ""; if (!S.locked) setTab("direct"); renderTimeline(); paint();
}
function dropSection() { if (D.secSel == null) return; D.secSel = null; D.stretch = null; drawStretch(); $$("#lanes .dSec.sel").forEach(b => b.classList.remove("sel")); }
function paintSection(box, s) {
  const about = String(s.label || "").split(" · ").slice(1).join(" · ").trim();
  box.innerHTML = `<div class="dHead"><i class="dot" style="background:#3b4657"></i><b>${esc(secName(s))}</b><button type="button" class="timePill" id="dSeek">${fmt2(s.t0)}</button></div>${about ? `<div class="dWhat">${esc(about)}</div>` : ""}<div class="dWhen">${fmt2(s.t0)} – ${fmt2(s.t1)}</div>`;
  $("#dSeek").onclick = () => seek(s.t0 + 0.03);
  if (D.layouts.length && !D.locked) { const l = document.createElement("div"); l.className = "dLine"; for (const k of D.layouts) { const b = btn(LAY[k], "", () => { D.stretch = { t: r2(s.t0), t1: r2(s.t1) }; setLayout(k); }); b.dataset.lay = k; l.append(b); } box.append(l); }
  const acts = document.createElement("div"); acts.className = "dLine acts"; acts.append(btn("Write a note instead", "ghost", () => { seek(s.t0 + 0.03); startNote(null); })); box.append(acts);
}
function pick(e, jump) {
  dropSection();
  if (e.added) { D.addSel = e.added.id; S.sel = null; $$("#lanes .ev").forEach(d => d.classList.toggle("sel", d.dataset.add === e.added.id)); if (jump) seek(e.added.t + 0.01); }
  else { D.addSel = null; selectEvent(e.id, jump); }
  D.cat = "sel"; D.catSel = null;                                           // the owner 2026-11-10: "everything i click on timeline that side bar show me directly"
  if (!S.locked) setTab("direct"); paint();
}
// what was clicked on the video, found on the timeline (the owner 2026-11-10: "everything should link on the timeline"): scrolled into view, flashed
function tlShow(e) {
  const c = e && $(`#lanes .ev[data-id="${CSS.escape(e.id)}"]`), sc = $("#tlScroll"); if (!c || !sc) return;
  const r = c.getBoundingClientRect(), v = sc.getBoundingClientRect();
  if (r.left < v.left + 20 || r.right > v.right - 20) sc.scrollLeft += r.left - v.left - Math.max(20, (v.width - r.width) / 2);
  if (r.top < v.top || r.bottom > v.bottom) sc.scrollTop += r.top - v.top - (v.height - r.height) / 2;
  c.classList.remove("tlFlash"); void c.offsetWidth; c.classList.add("tlFlash"); setTimeout(() => c.classList.remove("tlFlash"), 900);
}
EX.timesOf = e => timesOf(e);
EX.dragTo = (mode, s, dt, free) => dragTo(mode, s, dt, free); EX.guide = r => guide(r); EX.pickFile = fn => pickFile(fn); EX.paintInspect = () => paintInspect(); EX.pick = (e, j) => pick(e, j);
EX.lanes = have => { have.add("layout"); if ((LG.st.cuts || []).length || (lgMain() && (vSplits().length || Object.values(LG.st.z || {}).some(z => z.u)))) have.add("cut"); if (D.sound) have.add("sfx"); };
EX.laneDown = (e, l) => {                                                   // the Layout lane (or Shift anywhere): drag a stretch
  if (!D.locked && !e.shiftKey && l.dataset.lane === "cut" && lgMain()) { const t = timeAt(e), p = pieceAt(t);     /* a click between two splits picks that piece */
    if (p) { e.preventDefault(); S.sel = null; D.addSel = null; D.lcut = null; $$("#lanes .ev").forEach(d => d.classList.remove("sel")); D.stretch = p; video.pause(); seek(t); drawStretch(); setTab("direct"); paint(); return true; } }
  if (D.locked || (l.dataset.lane !== "layout" && !e.shiftKey)) return false;
  e.preventDefault(); const start = timeAt(e), sn = snapAt(start, e.altKey), a = sn ? sn.t : start; let res = null;
  const mv = m => { const t = timeAt(m), h = snapAt(t, m.altKey), b = h ? h.t : t; res = { t0: r2(Math.min(a, b)), t1: r2(Math.max(a, b)), hit: h }; D.drag = true; D.stretch = res.t1 - res.t0 >= MIN ? { t: res.t0, t1: res.t1 } : null; drawStretch(); guide(res); };
  const up = () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); D.drag = false; guide(null); if (D.stretch) { setTab("direct"); paint(); const c = $("#dStretch"); if (c) c.scrollIntoView({ block: "nearest" }); } else seek(start); };
  window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up); return true;
};
function drawStretch() { const c = $('.lane[data-lane="cut"]'); let sc = $("#dSelC"); if (!D.stretch || !c || !vSplits().length) { if (sc) sc.remove(); } else { if (!sc) { sc = document.createElement("div"); sc.id = "dSelC"; } if (sc.parentNode !== c) c.append(sc); sc.style.left = D.stretch.t * S.pps + "px"; sc.style.width = (D.stretch.t1 - D.stretch.t) * S.pps + "px"; }
  const l = $('.lane[data-lane="layout"]'); if (!l) return; let s = $("#dSel"); if (!D.stretch) { if (s) s.remove(); return; } if (!s) { s = document.createElement("div"); s.id = "dSel"; l.append(s); } s.style.left = D.stretch.t * S.pps + "px"; s.style.width = (D.stretch.t1 - D.stretch.t) * S.pps + "px"; }
EX.timeline = () => {
  const lane = $('.lane[data-lane="layout"]');
  if (lane) {                                                               // what the sections say now, then what was asked for
    const blocks = [];
    (S.man.sections || []).forEach((s, i) => { const w = Math.max(3, (s.t1 - s.t0) * S.pps), nm = secName(s);       // the owner 2026-11-10: every block clickable, and it says what it is
      blocks.push(`<div class="dLay base dSec ${D.secSel === i ? "sel" : ""}" data-sec="${i}" style="left:${s.t0 * S.pps}px;width:${w}px" title="${esc(s.label)}  ${fmt2(s.t0)}–${fmt2(s.t1)}">${w > 46 ? esc(nm) : ""}</div>`); });
    for (const x of D.items) if (live(x) && (x.kind === "layout" || x.kind === "keep-version")) {
      const w = Math.max(3, (x.t1 - x.t) * S.pps), lab = x.kind === "layout" ? LAY[x.to] || x.to : "Keep " + x.version;
      blocks.push(`<div class="dLay ${x.status} ${x.kind === "keep-version" ? "keep" : ""}" data-e="${esc(x.id)}" style="left:${x.t * S.pps}px;width:${w}px;${x.kind === "layout" ? `background:${LAYC[x.to] || "#aaa"}` : ""}" title="${esc(lab)} ${fmt2(x.t)}–${fmt2(x.t1)}">${w > 46 ? esc(lab) : ""}</div>`);
    }
    lane.innerHTML = blocks.join(""); drawStretch();
    lane.querySelectorAll(".dSec").forEach(b => b.onpointerdown = ev => { if (ev.button) return; ev.preventDefault(); ev.stopPropagation(); pickSection(+b.dataset.sec); });
  }
  const ov = asked();
  $$("#lanes .ev[data-id]").forEach(d => {
    const e = evById(d.dataset.id); if (!e) return; const o = ov.get(e.id) || {}, sent = Object.values(o).some(x => x.status === "sent");
    if (o.move) { const m = o.move.to; d.style.left = m.t0 * S.pps + "px"; d.style.width = Math.max(3, (m.t1 - m.t0) * S.pps) + "px"; d.parentNode.insertAdjacentHTML("afterbegin", `<div class="dGhost" data-of="${esc(e.id)}" style="left:${e.t0 * S.pps}px;width:${Math.max(3, (e.t1 - e.t0) * S.pps)}px"></div>`); }
    const L2 = (LG.st.tm || {})[e.id];
    if (L2 && !o.move) { d.style.left = L2.t0 * S.pps + "px"; d.style.width = Math.max(3, (L2.t1 - L2.t0) * S.pps) + "px"; d.classList.add("dLiveEv"); d.title = (d.title || "") + "\n" + fmt2(L2.t0) + " – " + fmt2(L2.t1);
      d.parentNode.insertAdjacentHTML("afterbegin", `<div class="dGhost" data-of="${esc(e.id)}" style="left:${e.t0 * S.pps}px;width:${Math.max(3, (e.t1 - e.t0) * S.pps)}px"></div>`); }
    if (Object.keys(o).length) d.classList.add(sent ? "dSentEv" : "dPend");
    if (o.remove || (e.type === "zoom" && zGone(e))) d.classList.add("dGone"); if (o["sfx-mute"]) d.classList.add("dMuted");
    if (e.type === "zoom") { const z = (LG.st.z || {})[lgKey(e)];               // a template's zoom changed live: where it plays now, a ghost where it was
      if (z) { d.classList.add("dLiveEv"); const tt = timesOf(e); if (Math.abs(tt.t0 - e.t0) > 0.004) { d.style.left = tt.t0 * S.pps + "px"; d.parentNode.insertAdjacentHTML("afterbegin", `<div class="dGhost" data-of="${esc(e.id)}" style="left:${e.t0 * S.pps}px;width:${Math.max(3, (e.t1 - e.t0) * S.pps)}px"></div>`); } d.title = "Zoom " + fmt2(tt.t0) + "\n" + T("Changed live: you see it now, Export renders it"); } }
    if (e.type === "sfx") { const L = liveOf(e);                            // live sound: heard already, nothing to send
      if (L && L.off) d.classList.add("dGone", "dLiveEv");
      else if (L && L.t != null) { d.style.left = L.t * S.pps + "px"; d.classList.add("dLiveEv"); d.parentNode.insertAdjacentHTML("afterbegin", `<div class="dGhost" data-of="${esc(e.id)}" style="left:${e.t0 * S.pps}px;width:${Math.max(3, (e.t1 - e.t0) * S.pps)}px"></div>`); }
      else if ((L && L.gain != null) || (liveAddOf(e) || {}).gain) d.classList.add("dLiveEv");
      d.title += L ? "\nChanged live: you hear it now, nothing to send" : ""; }
    if (e.type === "music") { const sg = liveSong();
      if (D.live.musicOff) d.classList.add("dGone", "dLiveEv"); else if (sg) { d.classList.add("dLiveEv"); if (d.textContent) d.textContent = "Music: " + sg.name; d.title = "Music: " + sg.name + "\nChanged live: you hear it now, nothing to send"; } }
    if (e.type === "music" && D.live.musicAt) { const a = D.live.musicAt; d.style.left = a.t0 * S.pps + "px"; d.style.width = Math.max(3, (a.t1 - a.t0) * S.pps) + "px"; d.classList.add("dLiveEv");   // trimmed or slid live
      d.title = (d.title || "") + "\n" + fmt2(a.t0) + " – " + fmt2(a.t1) + (a.shift ? ` · ${a.shift > 0 ? "+" : ""}${a.shift.toFixed(2)} s` : "") + "\nChanged live: you hear it now, nothing to send";
      d.parentNode.insertAdjacentHTML("afterbegin", `<div class="dGhost" data-of="${esc(e.id)}" style="left:${e.t0 * S.pps}px;width:${Math.max(3, (e.t1 - e.t0) * S.pps)}px"></div>`); }
    if (e.type === "cut" && o.remove) { d.title = (d.title || "") + "\n" + (EX.cutHint ? EX.cutHint(e, o) : "Put back"); d.classList.add("dCutBack"); }   // a cut whose part comes back
    if ((o["caption-text"] || o["caption-lines"]) && d.textContent) d.textContent = flat(textOf(e, o));
    if ((LG.st.words || {})[e.id]) { const L = d.querySelector(".evL"); if (L) L.textContent = LG.st.words[e.id].text; d.classList.add("dLiveEv"); }
    if (lgMain() && (hasPieces(e) || (e.type === "music" && (D.live.musicSp || D.live.musicGap)))) pieceMarks(d, e);
    if (canDrag(e)) d.classList.add("dg"); else if (fixedWhy(e)) d.title = (d.title ? d.title + "\n" : "") + fixedWhy(e);
    d.onmousedown = null; d.onpointerdown = ev => evDown(ev, d, e);
  });
  mwDraw();                                                                 // the Music row's waveform and volume line
  const cl = $('.lane[data-lane="cut"]');                                  // parts cut out live: skipped as it plays, taken out of the export
  if (cl && lgMain()) (LG.st.cuts || []).forEach((c, i) => { const n = document.createElement("div"); n.className = "ev dLiveCut dLiveEv" + (D.lcut === i ? " sel" : ""); n.dataset.lcut = i;
    n.style.left = c[0] * S.pps + "px"; n.style.width = Math.max(4, (c[1] - c[0]) * S.pps) + "px"; n.title = T("Cut out") + " " + fmt2(c[0]) + " – " + fmt2(c[1]);
    n.onpointerdown = ev => { if (ev.button) return; ev.preventDefault(); ev.stopPropagation(); S.sel = null; D.addSel = null; D.lcut = i; D.stretch = { t: c[0], t1: c[1] }; video.pause(); seek(Math.max(0, c[0] - 0.6));
      drawStretch(); if (!S.locked) setTab("direct"); renderTimeline(); paint(); };
    cl.append(n); });
  if (cl && lgMain()) for (const x of vSplits()) if (!(cutAt(x - 0.03) && cutAt(x + 0.03))) { const m = document.createElement("div"); m.className = "dSplit"; m.style.left = x * S.pps + "px"; cl.append(m); }
  drawStretch();
  const al = $('.lane[data-lane="sfx"]');
  if (al) for (const x of D.live.add || []) {                               // a sound added or swapped in live: on the timeline until a render has it as its own sound
    if (!x.vo && (x.r || 0) <= liveRevNow() && S.man.events.some(v => v.type === "sfx" && near(v.t0, x.t) && !liveGone(v))) continue;
    const n = document.createElement("div"); n.className = `ev dNew dLiveEv ${x.vo ? "dVo" : ""} ${D.locked ? "" : "dg"} ${D.addSel === x.id ? "sel" : ""}`; n.dataset.add = x.id; n.style.left = x.t * S.pps + "px"; n.style.width = Math.max(8, (x.dur || 0.35) * S.pps) + "px"; n.style.background = x.vo ? "#0f766e" : COL("sfx");
    n.title = (x.swapOf ? "Swapped in live: " : "Added live: ") + (x.name || (x.file ? x.file.split("/").pop() : "a sound")) + " at " + fmt2(x.t) + "\nYou hear it now, nothing to send"; if (x.name && (x.dur || 0.35) * S.pps > 40) n.innerHTML = `<span class="dWaveName">${esc(x.name)}</span>`;
    const ev = { added: x, t0: x.t, t1: x.t + (x.dur || 0.35) }; if (!D.locked) n.onpointerdown = e => evDown(e, n, ev); al.append(n);
    if (x.file && x.dur) waveInto(n, x);                                    // its waveform (the owner 2026-12-05: "catn seee audio flow"), as loud as its volume
  }
  if (al) for (const x of D.items) if (live(x) && x.kind === "sfx-add") {     // a new sound effect: on the timeline until Claude's new preview has it
    const n = document.createElement("div"); n.className = `ev dNew ${x.status === "sent" ? "dSentEv" : "dPend dg"} ${D.addSel === x.id ? "sel" : ""}`; n.dataset.add = x.id; n.style.left = x.t * S.pps + "px"; n.style.width = Math.max(8, 0.35 * S.pps) + "px"; n.style.background = COL("sfx"); n.title = "New sound effect at " + fmt2(x.t);
    const ev = { added: x, t0: x.t, t1: x.t + 0.35 }; if (x.status === "pending") n.onpointerdown = e => evDown(e, n, ev); al.append(n);
  }
  const g = $("#tlInner"); if (g && !$("#dGuide")) g.insertAdjacentHTML("beforeend", `<div id="dGuide" class="hidden"></div><div id="dTip" class="hidden"></div>`);
  stackLanes();
};
// elements that overlap would hide each other on one row (a panel over a zoom over a graphic), so a lane grows a row for each: every one can be reached and dragged
function stackLanes() {
  let total = 0; const labels = $$("#tlLabels .ln");
  $$(".lane").forEach((l, i) => {
    const ch = parseFloat(l.style.getPropertyValue("--ch")) || 30, row = ch + 2;   // the row's clip height (v2.js applyLaneH: the creator can resize rows)
    const evs = [...l.querySelectorAll(".ev")].map(d => { let a = parseFloat(d.style.left) || 0, b = a + (parseFloat(d.style.width) || 3); const o = d.dataset.id != null && evById(d.dataset.id);
      if (o && o.t0 != null) { a = Math.min(a, o.t0 * S.pps); b = Math.max(b, o.t1 * S.pps); }   // the owner 2026-11-09: shortening the hook moved the captions up a row; a clip keeps its row while you trim it
      return { d, a, b, over: !!(o && o.layer === "over") }; }).sort((x, y) => x.a - y.a || y.b - x.b), ends = [];
    // a layer over the others (the creator's own clip dropped on a montage: it plays over the shots under it) gets its own rows on top,
    // so the shots stay one line under it, the way an editor shows a clip on the track above (2026-11-23)
    const nOver = (() => { const e2 = []; for (const v of evs) if (v.over) { let r = e2.findIndex(x => x <= v.a + 0.5); if (r < 0) { r = e2.length; e2.push(0); } e2[r] = v.b; v.r = r; } return e2.length; })();
    for (let i = 0; i < nOver; i++) ends.push(Infinity);
    for (const v of evs) { let r = v.over ? v.r : ends.findIndex(x => x <= v.a + 0.5); if (r < 0) { r = ends.length; ends.push(0); } if (!v.over) ends[r] = v.b; v.d.style.top = 2 + r * row + "px"; const g = v.d.dataset.id && l.querySelector(`.dGhost[data-of="${CSS.escape(v.d.dataset.id)}"]`); if (g) g.style.top = 2 + r * row + "px"; }
    if (l.dataset.lane === "picture") { total += (parseFloat(l.style.height) || 60) + 10; return; }   // the filmstrip keeps its own height
    const h = Math.max(ch + 4, ends.length * row + 2); l.style.height = h + "px"; if (labels[i]) labels[i].style.height = h + "px"; total += h + 10;
  });
  if (total !== S.tlPx) { S.tlPx = total; sizeTimeline(); }
}
EX.select = () => { D.addSel = null; dropSection(); paintInspect(); };
EX.busy = () => D.drag || saving || !!saveT || lsBusy || !!lsT;
EX.load = d => {
  closeCompare(true); D.stretch = null; D.addSel = null; D.dirty = new Map(); D.deleted = new Set(); D.items = []; adopt(d.edits); D.compare = Array.isArray(d.compare) ? d.compare : []; D.sig = sigOf(); restoreStash(); loadStack(); D.words = []; rebuildSnaps();
  const id = S.id; api(`/api/projects/${id}/snap` + VQ).then(r => { if (S.id === id) { D.words = r.words || []; rebuildSnaps(); } }).catch(() => {});
  D.live = { rev: 0 }; D.liveReady = false; loadLive(); lgLoad();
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
    <div id="dCats" class="dCats" role="tablist"></div>
    <div id="dInspect" class="dCard" data-cat="sel"></div>
    <div id="dStretch" class="dCard" data-cat="stretch"></div>
    <div id="dAdd" class="dCard" data-cat="sound"></div>
    <div id="dSlots" class="dCard" data-cat="visuals"></div>
    <div id="dMix" class="dCard" data-cat="sound"></div>
    <div id="dList" data-cat="list"></div>` }));
  const bar = document.createElement("div"); bar.id = "dBar"; bar.innerHTML = `<button id="dUndo" class="tb" type="button" title="Undo (⌘Z)" aria-label="Undo"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg></button><button id="dRedo" class="tb" type="button" title="Redo (⇧⌘Z)" aria-label="Redo"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 14 5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/></svg></button><button id="dSplitB" class="tb" type="button" title="Split at the playhead (S): the picked block, else the footage" aria-label="Split"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M20 4 8.12 15.88"/><path d="M14.47 14.48 20 20"/><path d="M8.12 8.12 12 12"/></svg></button><span id="dWait" class="dWait"></span><button id="dSendBar" class="btn sm dSend"></button><span id="dSaved" class="dSaved"></span>`;
  $(".tlBar").insertBefore(bar, $(".tlBar .tlZoom")); $("#dUndo").onclick = undo; $("#dRedo").onclick = redo; $("#dSplitB").onclick = () => splitHere(); $("#dSendBar").onclick = sendAll;
  const cmp = document.createElement("button"); cmp.id = "cmpBtn"; cmp.className = "btn sm hidden"; cmp.title = "Watch two versions side by side, in sync"; cmp.textContent = "Compare"; cmp.onclick = () => D.cmp ? closeCompare() : openCompare();
  $("#transport").insertBefore(cmp, $("#versionToggle"));
  const k = $("#keysDialog .keys"); if (k) k.insertAdjacentHTML("beforeend", `<dt>Delete</dt><dd>Remove the selected element (an edit, until you send it)</dd><dt>⌘Z ⇧⌘Z</dt><dd>Undo / redo an edit</dd><dt>S or ⌘B</dt><dd>Split the picked block at the playhead (nothing picked: the footage); click a piece, then Delete takes only that piece</dd><dt>Alt</dt><dd>Hold while dragging: no snapping</dd><dt>Shift + drag</dt><dd>Select a stretch on any row</dd>`);
}
const lockMsg = () => "This edit is finished, so it can't be changed here. Make a new version to change it.";
function paint() {
  if (!$("#tab-direct")) return; D.sig = sigOf();
  const n = pending().length, sentN = D.items.filter(x => x.status === "sent").length, c = $("#dCount"); c.textContent = n || ""; c.classList.toggle("dHot", n > 0);
  $("#dLock").classList.toggle("hidden", !D.locked); $("#dLock").textContent = D.locked ? lockMsg() : "";
  $("#dUndo").disabled = !D.undo.length || D.locked; $("#dRedo").disabled = !D.redo.length || D.locked; $("#dSplitB").disabled = D.locked || !lgMain();
  $("#dWait").textContent = D.locked || n ? "" : sentN ? `${sentN} with Claude` : "";   // the owner 2026-11-10: "more neat and simple clean": the count lives on the button only
  const sb = $("#dSendBar"); sb.classList.toggle("hidden", D.locked || !n); sb.innerHTML = `<span>${esc(T("Send edits"))}</span><b class="dCount">${n}</b>`; sb.disabled = !n; sb.classList.toggle("primary", n > 0); sb.title = D.working && n ? "Claude is building: these go in as soon as it finishes" : n ? "Claude applies these and makes a new preview" : "Change something on the timeline first";
  paintInspect(); paintStretch(); paintAdd(); paintSlots(); paintMix(); paintList(); paintCats();
  $("#cmpBtn").classList.toggle("hidden", D.compare.length < 2); $("#cmpBtn").classList.toggle("on", !!D.cmp); $("#cmpBtn").textContent = D.cmp ? "Close compare" : "Compare";
  tell();
}
// ---------- the Edit tab in categories: one at a time instead of one long scroll. Every card stays in the page (hidden, not
// removed), so nothing it does changes. Clicking something on the timeline opens "Selected"; dragging a stretch opens "Stretch"
const CATS = [["sel", "Selected"], ["visuals", "Visuals"], ["sound", "Sound"], ["stretch", "Stretch"], ["list", "Your edits"]];
function paintCats() {
  const bar = $("#dCats"); if (!bar) return;
  const selNow = S.sel != null || D.addSel ? String(S.sel ?? "") + "|" + (D.addSel || "") : "", stNow = D.stretch ? D.stretch.t + "-" + D.stretch.t1 : "";
  if (selNow && selNow !== D.catSel) D.cat = "sel"; else if (stNow && stNow !== D.catSt) D.cat = "stretch";
  D.catSel = selNow; D.catSt = stNow;
  const cards = c => [...document.querySelectorAll(`#tab-direct [data-cat="${c}"]`)];
  const has = c => c === "sel" || (c === "list" ? D.items.length > 0 : cards(c).some(el => !el.classList.contains("hidden")));
  const avail = CATS.filter(([c]) => has(c)); if (!avail.some(([c]) => c === D.cat)) D.cat = "sel";
  const open = pending().length, key = avail.map(([c]) => c).join() + "|" + D.cat + "|" + open + "|" + (window.t ? window.t("Sound") : "");
  if (bar.dataset.key !== key) {
    bar.dataset.key = key; bar.innerHTML = "";
    for (const [c, label] of avail) {
      const b = document.createElement("button"); b.type = "button"; b.setAttribute("role", "tab"); b.dataset.c = c; b.className = "dCat" + (c === D.cat ? " on" : "");
      b.setAttribute("aria-selected", c === D.cat ? "true" : "false"); b.innerHTML = `<span>${esc(label)}</span>` + (c === "list" && open ? `<i class="dCatN">${open}</i>` : "");
      b.onclick = () => { D.cat = c; paintCats(); const p = $("#tab-direct"); if (p) p.scrollTop = 0; }; bar.append(b);
    }
  }
  for (const [c] of CATS) cards(c).forEach(el => el.classList.toggle("dOff", c !== D.cat));
}
function saveState(st) { const el = $("#dSaved"); if (!el) return; el.textContent = st === "saving" ? "Saving…" : st === "failed" ? "Not saved: is the app running?" : ""; el.classList.toggle("bad", st === "failed"); }
function field(label, value, onset, attrs) { const w = document.createElement("label"); w.className = "dField"; w.innerHTML = `<span>${esc(label)}</span>`; const i = document.createElement("input"); i.value = value; Object.assign(i, attrs || {}); i.onchange = () => onset(i.value, i); i.addEventListener("keydown", e => { if (e.key === "Enter") i.blur(); e.stopPropagation(); }); w.append(i); return w; }
const btn = (label, cls, fn, title) => { const b = document.createElement("button"); b.type = "button"; b.className = "btn sm " + (cls || ""); b.textContent = label; b.onclick = fn; if (title) b.title = title; return b; };
// the Words box is for words on screen; a B-roll clip or picture shows its own fields even when the engine noted a word drawn on it
// (the owner 2026-11-27: a trimmed B-roll's panel showed Words "LIVE")
const wordsBox = e => CAP.has(e.type) || (e.words != null && !/^(broll|image|screenshot)$/.test(e.type));
function paintInspect() {
  lgKick(); const box = $("#dInspect"); if (!box) return; const a = document.activeElement; if (a && box.contains(a) && /INPUT|TEXTAREA/.test(a.tagName)) return;      // never redraw under the creator's hands
  box.innerHTML = "";
  if (zmOf(D.trSel)) return paintUZoom(box, zmOf(D.trSel));
  if (tplOf(D.trSel)) return paintTpl(box, tplOf(D.trSel));
  if (D.trSel && (LG.st.tr || {})[D.trSel]) return paintTrans(box, D.trSel);
  if (D.addSel) { const x = (D.live.add || []).find(y => y.id === D.addSel) || D.items.find(y => y.id === D.addSel); if (x) { D.addSwap = x.swapOf || null; return paintNewSfx(box, x); }
    const sw = D.addSwap && (D.live.add || []).find(y => y.swapOf === D.addSwap); D.addSel = sw ? sw.id : null; if (sw) return paintNewSfx(box, sw);   // swapped again: the new one
    if (D.addSwap && evById(D.addSwap)) S.sel = D.addSwap; D.addSwap = null; }                                                                       // "Keep the original sound": the original
  if (D.secSel != null && S.sel == null) { const s = (S.man.sections || [])[D.secSel]; if (s) { stagePreview(null); return paintSection(box, s); } D.secSel = null; }
  const e = S.sel != null ? evById(S.sel) : null;
  if (!e) stagePreview(null);
  if (!e) { box.innerHTML = D.locked ? `<div class="dHint">Everything you changed on this edit is listed below.</div>` : `<div class="dHint"><b>Click anything on the timeline to change it.</b></div>`; return; }
  const o = askOf(e), tt = timesOf(e, o), snd = isSound(e), ro = D.locked, lv = snd && (e.type === "music" ? D.live.musicOff || liveSong() : liveOf(e) || swapFor(e));
  box.insertAdjacentHTML("beforeend", `<div class="dHead"><i class="dot" style="background:${COL(e.type)}"></i><b>${esc(isHook(e) ? T("Hook") : NAMEt(e.type))}</b><button type="button" class="timePill" id="dSeek">${fmt2(tt.t0)}</button>${lv ? `<span class="dPill live">Live</span>` : !snd && sentOn(e) ? `<span class="dPill sent">Sent</span>` : ""}</div>`);
  $("#dSeek").onclick = () => seek(tt.t0 + 0.03);
  if (e.type !== "music") $("#dSeek").closest(".dHead").insertAdjacentHTML("afterend", `<div class="dWhen" id="dWhenSel">${fmt2(tt.t0)} – ${fmt2(tt.t1)} · ${(tt.t1 - tt.t0).toFixed(1)} s</div>`);
  // what this one is (the owner 2026-11-10: "when i click i dont know which part it is"): its own words, unless the Words box below shows them
  const what = flat(String(e.text || "").replace(/<[^>]*>/g, " ")); if (what && !wordsBox(e) && e.type !== "music" && e.type !== "cut") $("#dSeek").closest(".dHead").insertAdjacentHTML("afterend", `<div class="dWhat">${esc(what)}</div>`);
  if (wordsBox(e)) {                                                        // a graphic or text card with words on screen gets the same box
    const w = document.createElement("label"); w.className = "dField col"; w.innerHTML = (D.cant || {})["caption-lines"] ? `<span>Words</span>` : `<span>Words</span>`;
    const ta = document.createElement("textarea"); ta.id = "dWords"; ta.rows = Math.min(4, base(e).split("\n").length + 1); ta.value = textOf(e, o); ta.disabled = ro; let was = ta.value;
    ta.addEventListener("focus", () => video.pause());
    ta.addEventListener("keydown", k => { k.stopPropagation(); if (k.key === "Escape") { ta.value = was; ta.blur(); } else if ((k.metaKey || k.ctrlKey) && k.key === "Enter") ta.blur(); });
    if (e.type === "caption") ta.addEventListener("input", () => liveWordsDraft(e, ta.value));
    ta.addEventListener("blur", () => { if (ta.value !== was) { commitText(e, ta.value); was = ta.value; } else liveWordsUndraft(e); });
    w.append(ta); box.append(w);
    if ((D.cant || {})["caption-lines"]) box.insertAdjacentHTML("beforeend", `<div class="dHint" id="dNoLines">${esc(D.cant["caption-lines"])}</div>`);
    if ((D.cant || {})["caption-emphasis"]) box.insertAdjacentHTML("beforeend", `<div class="dHint" id="dNoEm">${esc(D.cant["caption-emphasis"])}</div>`);
    else { const em = emNow(e, o), on = new Set(em.map(x => String(x).toLowerCase())), words = [...new Set(flat(textOf(e, o)).split(" ").map(bare).filter(Boolean))];
    const row = document.createElement("div"); row.className = "dField col"; row.innerHTML = `<span>Emphasised words</span>`;
    const chips = document.createElement("div"); chips.className = "dChips";
    for (const wd of words) { const c = document.createElement("button"); c.type = "button"; c.id = "dEm-" + words.indexOf(wd); c.className = "dChip" + (on.has(wd.toLowerCase()) ? " on" : ""); c.textContent = wd; c.disabled = ro; c.onclick = () => toggleEm(e, wd); chips.append(c); }
    row.append(chips); box.append(row); }
  }
  if (DRAG.has(e.type) || e.type === "music" || e.type === "cut") {
    const r = document.createElement("div"); r.className = "dLine";
    const set = k => (v, i) => { const x = parseT(v); if (x === null || isNaN(x)) { i.value = fmt2(tt[k]); return toast("Type a time like 1:30.5"); } const n = { ...tt, [k]: r2(clamp(x, 0, dur())) }; if (n.t1 < n.t0 + MIN) { i.value = fmt2(tt[k]); return toast("The end has to be after the start"); } if (!isSound(e)) { EX.dragLive(e, n, k === "t0" ? "l" : "r", tt, true); EX.dragDone(e, true); } setTimes(e, n); };
    r.append(field("Starts", fmt2(tt.t0), set("t0"), { id: "dT0", disabled: ro || !canDrag(e) }), field("Ends", fmt2(tt.t1), set("t1"), { id: "dT1", disabled: ro || !canDrag(e) || e.type === "sfx" })); box.append(r);
  }
  if (!D.locked && lgCan(e)) paintSize(box, e, tt);
  if (!D.locked && lgCan(e)) paintColour(box, e, tt);                       // its colours, live (the owner 2026-11-16: "select specific tab and change color")
  if (!D.locked && e.type === "zoom" && lgOn()) paintZoom(box, e);           // a zoom: how far in, live (the owner 2026-11-10: "i cant adjust the ... zoom in/out")
  if (isHook(e)) {
    const h = o["hook-timing"] ? o["hook-timing"].to : { in: 0.3, hold: r2(Math.max(0.5, tt.t1 - tt.t0 - 0.5)), out: 0.2 }, r = document.createElement("div"); r.className = "dLine"; r.id = "dHookT";
    const set = k => (v, i) => { const x = parseFloat(v); if (!(x >= 0) || x > 60) { i.value = h[k]; return toast("Type seconds, like 0.3"); } op(() => put("hook-timing", e, { ...h, [k]: r2(x) })); };
    r.append(field("Comes in over (s)", h.in, set("in"), { id: "dHookIn", disabled: ro }), field("Holds (s)", h.hold, set("hold"), { id: "dHookHold", disabled: ro }), field("Goes out over (s)", h.out, set("out"), { id: "dHookOut", disabled: ro })); box.append(r);
  }
  if (snd && !ro && !liveGone(e)) paintVol(box, e);                       // the volume first, then a new sound or song
  if ((e.type === "sfx" || e.type === "music") && !ro) paintSwap(box, e, o);       // AURAi: change this sound, or the song, from our library
  // AURAi (the owner 2026-11-09: "when i click them those related category should pop up and i can change then on side panel easily"):
  // a graphic opens our motion graphics, a picture or B-roll our pictures, the hook or a bar our text looks, ready to swap
  // its own suggestions first (the owner 2026-11-22: "when i click the specific b-roll on that side panel it should show me the suggestion/
  // variation that it show on the visual tab"): one click swaps it, live (clyp-suggest.js)
  if (/^(broll|image|screenshot)$/.test(e.type) && !ro && !o.remove && !e.slipGone && EX.suggestStrip) box.append(EX.suggestStrip(e));
  if (LIBG(e) && !ro && !o.remove) {
    const sl = slotFor(e), key = "ev:" + e.id;
    // the owner 2026-11-09: "everything i click on the timeline should show the related category in the side panel so i can fix fast":
    // a graphic, picture or B-roll opens on "Close to this one", our library ranked by what this moment shows (the same engine as search)
    const near = LIBG(e) === "text" ? "" : flat(String((sl && sl.label) || e.text || "").replace(/<[^>]*>/g, " ").replace(/&[#\w]+;/g, " ")).replace(/\s+/g, " ").trim().replace(/^(Picture|Graphic|B-roll|From your note)\s*:\s*/i, "").slice(0, 160);
    if (!D.lib || D.lib.for !== key) D.lib = { for: key, group: near ? "near" : LIBG(e), base: LIBG(e), near, q: "" };
    box.append(libBrowser(sl || { id: e.id, t0: e.t0, t1: e.t1, label: flat(e.text || ""), kind: NAME(e.type) }, sl ? slotEv(sl) : e, !sl));
  }
  const acts = document.createElement("div"); acts.className = "dLine acts";
  if (!ro && canSplit(e)) acts.append(btn("Split", "", () => splitAt(e, video.currentTime), "S: split it at the playhead"));
  const mp = !ro && selPieceMusic(e) ? musicPieces(e)[D.piece.i] : null, pc = !ro && !mp ? selPiece(e) : null;
  if (mp) acts.append(btn(mp.off ? "Music back in this stretch" : "Silence this stretch", mp.off ? "" : "dDanger", () => musicPieceToggle(e, mp.i), "Delete key"));
  else if (pc) acts.append(btn(pc.off ? "Bring this piece back" : "Delete this piece", pc.off ? "" : "dDanger", () => pieceToggle(e, pc.i), "Delete key"));
  else if (snd && !ro) acts.append(btn(liveGone(e) ? (e.type === "music" ? "Bring the music back" : "Bring it back") : "Delete", liveGone(e) ? "" : "dDanger", () => liveRemove(e), "Delete key"));
  else if (e.type === "zoom" && lgOn() && !ro) acts.append(btn(zGone(e) ? "Bring it back" : "Delete", zGone(e) ? "" : "dDanger", () => zoomDel(e), "Delete key"));
  else if ((D.cant || {})["remove-" + e.type]) box.insertAdjacentHTML("beforeend", `<div class="dHint">${esc(D.cant["remove-" + e.type])}</div>`);
  else if (e.type === "cut") { if (EX.cutHint) box.insertAdjacentHTML("beforeend", `<div class="dHint" id="dCutHint">${esc(EX.cutHint(e, o))}</div>`);
    if (!ro) acts.append(btn(o.remove ? "Keep it cut" : "Put this part back", o.remove ? "" : "dDanger", () => toggleRemove(e), "Delete key")); }
  else if (!ro && !o.remove && offAll(e)) acts.append(btn("Bring it back", "", () => toggleRemove(e), "Delete key"));
  else if (!ro) acts.append(btn(o.remove ? "Keep it" : "Delete", o.remove ? "" : "dDanger", () => toggleRemove(e), "Delete key"));
  if (EX.brollActs) EX.brollActs(box, e, acts);                             // a B-roll: Live, Delete / Bring it back, Swap, Back to Claude's (clyp-slip.js)
  acts.append(btn("Write a note instead", "ghost", () => startNote(e.id), "For anything these controls can't do")); box.append(acts);
  if (!box.querySelector(".lbBox")) stagePreview(null);
}
function paintNewSfx(box, x) {
  const isLive = (D.live.add || []).includes(x);
  box.innerHTML = `<div class="dHead"><i class="dot" style="background:${COL("sfx")}"></i><b>${x.vo ? esc(T("Your recording")) + (x.name ? " · " + esc(x.name) : "") : x.swapOf ? "Swapped sound" : "New sound effect"}</b><button type="button" class="timePill" id="dSeek">${fmt2(x.t)}</button>${isLive ? `<span class="dPill live">Live</span>` : `<span class="dPill sent">Sent</span>`}</div>`;
  $("#dSeek").onclick = () => seek(x.t); if (!isLive) return;
  const acts = document.createElement("div"); acts.className = "dLine acts"; paintVol(box, null, x);
  const orig = x.swapOf ? evById(x.swapOf) : null;
  if (orig) paintSwap(box, orig, {});                                       // a swapped sound: the same "Change this sound" list as the original had
  else if (x.vo) acts.append(btn("Play it", "", () => { seek(Math.max(0, x.t - 0.3)); video.play().catch(() => {}); }),   // a recording: its own voice, nothing to swap
    btn("Split", "", () => { if (!voSplit(x, video.currentTime)) toast(T("Put the playhead inside the recording to split it"), 2200); }, "S: split it at the playhead"));
  else { const sel = document.createElement("select"); sel.id = "dSfxPick2"; sfxOptions(sel, x.file); sel.onchange = () => { const f = (D.sfx || []).find(y => y.file === sel.value); op(() => { if (sel.value) { x.file = sel.value; x.name = f ? f.name : undefined; } else { delete x.file; delete x.name; } }); hear(sel.value); }; box.append(sel); }
  acts.append(btn("Delete", "dDanger", () => { D.addSel = null; op(() => { D.live.add = (D.live.add || []).filter(y => y !== x); }); })); box.append(acts);
}
function commitText(e, raw) {
  const val = ((D.cant || {})["caption-lines"] ? raw.replace(/\s*\n\s*/g, " ") : raw).replace(/[ \t]+/g, " ").replace(/ *\n */g, "\n").trim(), b = base(e);
  if (!val) { toast("To take a caption away, use Delete"); return paintInspect(); }
  if (e.type === "caption" && lgOn()) { const el = lgCapEl(e); if (el) return liveWords(e, el, val, b); }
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
const selPieceMusic = e => e.type === "music" && D.piece && D.piece.id === e.id && musicPieces(e).length > 1 && D.piece.i >= 0;
function toggleRemove(e) { if (EX.brollRemove && EX.brollRemove(e)) return; if (e.type === "zoom" && lgOn()) return zoomDel(e); if (e.type === "music" && selPieceMusic(e)) return musicPieceToggle(e, D.piece.i); if (isSound(e)) return liveRemove(e);
  if (pieceable(e) || (LG.st.off || {})[e.id]) return pieceToggle(e, selPiece(e) ? D.piece.i : null);
  // a cut: Delete puts the part it took out back (to.restore = that part of the recording, clyp-livecut.js plays it live)
  const to = e.type === "cut" && EX.cutGap && EX.cutGap(e) ? { restore: EX.cutGap(e) } : true;
  op(() => mine("remove", e.id) ? drop("remove", e) : (e.type === "cut" && drop("move", e), put("remove", e, to))); }
function deleteSelected() {
  if (D.addSel) { const x = (D.live.add || []).find(y => y.id === D.addSel); D.addSel = null; if (x) op(() => { D.live.add = D.live.add.filter(y => y !== x); }); return; }
  const e = S.sel != null ? evById(S.sel) : null; if (!e) return;
  if (EX.brollRemove && EX.brollRemove(e, true)) return;                    // a B-roll: taken out live (clyp-slip.js)
  if (e.type === "music" && selPieceMusic(e)) return musicPieceToggle(e, D.piece.i);   // one stretch of the music: silent there
  if (pieceable(e) || (LG.st.off || {})[e.id]) return pieceToggle(e, selPiece(e) ? D.piece.i : null);   // a caption, text or graphic: gone at once and from the Export
  if (isSound(e)) return liveGone(e) ? toast("Already removed: press “Bring it back” to keep it") : liveRemove(e);
  if ((D.cant || {})["remove-" + e.type]) return toast(D.cant["remove-" + e.type], 3500);
  if (e.type === "cut") toast(askOf(e).remove ? T("Kept cut") : T("Put back: you see it as it plays through the cut"), 2600);
  toggleRemove(e);
}
function paintStretch() {
  const box = $("#dStretch"); if (!box) return; const a = document.activeElement; if (a && box.contains(a) && a.tagName === "INPUT") return; box.innerHTML = ""; const off = D.locked || (!D.layouts.length && !D.cmp && !D.stretch); box.classList.toggle("hidden", off);   // one layout and no compare: nothing a stretch can do
  if (off) return; const st = D.stretch;
  box.insertAdjacentHTML("beforeend", `<div class="dHead"><b>A stretch of the video</b>${st ? `<span class="dHintI">${fmt2(st.t)} – ${fmt2(st.t1)}</span>` : ""}</div>`);
  const r = document.createElement("div"); r.className = "dLine";
  const mark = k => () => { const p = r2(video.currentTime), s = D.stretch, n = k === "t" ? { t: p, t1: s && s.t1 >= p + MIN ? s.t1 : r2(Math.min(dur(), p + 2)) } : { t: s && s.t <= p - MIN ? s.t : r2(Math.max(0, p - 2)), t1: p };
    if (n.t1 - n.t >= MIN) { D.stretch = n; drawStretch(); paintStretch(); } else toast("The end has to be after the start"); };
  r.append(btn("Start here", "", mark("t")), btn("End here", "", mark("t1"))); if (st) r.append(btn("Clear", "ghost", () => { D.stretch = null; D.lcut = null; drawStretch(); paintStretch(); })); box.append(r);
  if (st && lgMain()) {                                                     // cut it out live: skipped at once, taken out of the export (the owner 2026-11-10)
    const L = LG.st.cuts || [], hit = L.filter(c => c[0] < st.t1 - 0.01 && c[1] > st.t + 0.01), l = document.createElement("div"); l.className = "dLine";
    l.append(btn(hit.length ? "Put it back" : "Cut this part", "", stretchCut));
    box.append(l); }
  if (st && D.layouts.length) { const l = document.createElement("div"); l.className = "dLine"; for (const k of D.layouts) { const b = btn(LAY[k], "", () => setLayout(k)); b.dataset.lay = k; l.append(b); } box.append(l); }
  if (st && D.cmp) { const l = document.createElement("div"); l.className = "dLine"; for (const c of [cmpOpt(D.cmp.a), cmpOpt(D.cmp.b)]) { const b = btn("Keep " + c.label + " here", "", () => keepVersion(c)); b.dataset.keep = c.label; l.append(b); } box.append(l); }
}
function stretchCut() {                                                    // cut the stretch out live, or put back the cut parts it covers
  const st = D.stretch; if (!st || D.locked || !lgMain()) return; const L = LG.st.cuts || [], hit = L.filter(c => c[0] < st.t1 - 0.01 && c[1] > st.t + 0.01);
  op(() => { LG.st.cuts = hit.length ? L.filter(c => !hit.includes(c)) : cutsMerge([...L, [r2(st.t), r2(st.t1)]]); }); D.stretch = null; D.lcut = null; drawStretch(); renderTimeline(); paint();
  if (!hit.length) toast(T("Cut out") + " " + fmt2(st.t) + " – " + fmt2(st.t1));
}
// splits (the owner 2026-11-10: "same short cut for our editing paenl as well"): ⌘B or S marks the playhead on the Cuts row, a click between
// two marks picks that piece and ⌫ cuts it (or puts a cut part back), the same as Rough cut's strip. Kept per video in this browser
const VS = { k: null, a: [] };
const vSplits = () => { const k = "clyp.vsplits." + S.id; if (VS.k !== k) { VS.k = k; try { VS.a = JSON.parse(localStorage.getItem(k) || "[]").filter(x => typeof x === "number"); } catch { VS.a = []; } } return VS.a; };
// a recording split at the playhead (the owner 2026-12-05: "i cant trim or cut"): two clips of the same file, the second starting where the
// first stops; the first keeps the fade in, the second the fade out. One Undo step
function voSplit(x, t) {
  const a = Math.round((t - x.t) * 1000) / 1000; if (D.locked || !x || !x.vo || a < 0.05 || a > x.dur - 0.05) return false;
  const off = +x.off || 0, full = +x.full || off + x.dur, y = { ...x, id: uid(), t: r2(x.t + a), off: Math.round((off + a) * 1000) / 1000, dur: Math.round((x.dur - a) * 1000) / 1000, full, r: Date.now() };
  delete y.fi; op(() => { x.full = full; x.dur = a; delete x.fo; (D.live.add = D.live.add || []).push(y); });
  D.addSel = y.id; renderTimeline(); paint(); toast(T("Split at {t}", { t: fmt2(x.t + a) }), 1800); return true;
}
function splitHere() {
  if (D.locked || !S.id) return; const t = r2(video.currentTime);
  if (D.addSel) { const x = (D.live.add || []).find(y => y.id === D.addSel); if (x && x.vo) { if (!voSplit(x, video.currentTime)) toast(T("Put the playhead inside the recording to split it"), 2200); return; } }
  if (!lgMain()) return;
  const se = S.sel != null ? evById(S.sel) : null, st = se && timesOf(se);         // a block picked on the timeline, the playhead on it: that block splits
  if (se && st && t > st.t0 + 0.05 && t < st.t1 - 0.05 && splitAt(se, t)) return;
  if (cutAt(t)) return toast(T("Move the playhead onto a kept part first"), 2200);
  if (t < MIN || t > dur() - MIN || vSplits().some(x => Math.abs(x - t) < 0.02)) return;
  op(() => vsSet([...vSplits(), t]));                                       // one Undo step (2026-12-03)
}
const pieceAt = t => { const sp = vSplits(); if (!sp.length || cutAt(t)) return null; const b = [0, dur(), ...sp, ...(LG.st.cuts || []).flat()], isS = x => sp.some(y => Math.abs(y - x) < 0.005);
  const lo = Math.max(...b.filter(x => x <= t)), hi = Math.min(...b.filter(x => x > t)); return (isS(lo) || isS(hi)) && hi - lo >= MIN ? { t: r2(lo), t1: r2(hi) } : null; };
const cutsMerge = a => { const L = a.map(x => [x[0], x[1]]).sort((x, y) => x[0] - y[0]), o = []; for (const x of L) { const p = o[o.length - 1]; if (p && x[0] <= p[1] + 0.01) p[1] = Math.max(p[1], x[1]); else o.push(x); } return o; };
// playing over a part cut out live: jump to its end (every frame while it plays)
const cutAt = t => (LG.st.cuts || []).find(c => t >= c[0] - 0.005 && t < c[1] - 0.02);
const cutOn = () => (LG.st.cuts || []).length && lgMain() && !D.cmp && S.version === "edited";
const cutSkip = () => { if (!cutOn()) return; const c = cutAt(video.currentTime); if (c) video.currentTime = Math.min(dur() - 0.01, c[1]); };
function cutWatch() {                                                       // every video frame where the browser can say so, else every screen frame
  cutWatch.raf = 0; if (video.paused || !cutOn()) return; cutSkip();
  cutWatch.raf = video.requestVideoFrameCallback ? video.requestVideoFrameCallback(cutWatch) : requestAnimationFrame(cutWatch);
}
video.addEventListener("play", () => { cutSkip(); if (!cutWatch.raf) cutWatch(); });
video.addEventListener("timeupdate", () => { if (!video.paused) { cutSkip(); if (!cutWatch.raf) cutWatch(); } });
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
// ---------- AURAi (the owner 2026-11-08): "when i click the sound effect and the music, beside it should pop up the selection so when i dont
// like the ones its being used, i can just click it and change it". A sound effect: listen to sounds from our library and swap it
// (sfx-mute on this one + sfx-add of the new file at the same time, so it goes through Send edits like any edit). The music: listen to
// the songs in the music folder and swap it (a mix edit carrying the song; aurai-sound's mixer reads it).
const SWAP_LIKE = { slide: /whoosh|swoosh|swish|sweep|air/i, woosh: /whoosh|swoosh|swish|sweep|air/i, swish: /whoosh|swoosh|swish|sweep/i, swoosh: /whoosh|swoosh|swish|sweep/i, whoosh: /whoosh|swoosh|swish|sweep/i,
  pop: /pop|tap|bubble|click|ui/i, pops: /pop|tap|tick/i, tick: /tick|tap|click|key/i, line: /tick|tap|key|typ/i, dtext: /typ|key|tick/i, count: /count|tick|number/i, data: /count|tick|number/i,
  section: /chime|bell|success/i, reveal: /riser|rise|sweep|swell|up/i, payoff: /ding|bell|success|correct|chime/i, accept: /correct|success|ding/i, access: /toggle|lock|click/i };
// "Close to this one" for any sound on the timeline (the owner 2026-11-09: "the rule we made before still doesnt apply to new videos"):
// the style's own cue names ("slide", "pop"), and the names the Studio's add_sfx.py writes ("whoosh-soft (hook)", "bell_chime (graphic)"):
// the cue name, else its first word, else the kind of sound its file name is (SFX_KINDS), so every sound opens on sounds like it
function likeOf(e) {
  const t = String((e && e.text) || "").toLowerCase().trim(); if (SWAP_LIKE[t]) return SWAP_LIKE[t];
  const name = t.replace(/\s*\([^)]*\)\s*$/, "").trim(); if (SWAP_LIKE[name]) return SWAP_LIKE[name];
  const w = name.split(/[\s_\-.]+/).find(Boolean); if (w && SWAP_LIKE[w]) return SWAP_LIKE[w];
  const k = name && SFX_KINDS.find(([, re]) => re.test(name)); return k ? k[1] : null;
}
let swapAudio = null, swapPlaying = "", sfxCat = "";
const SFX_KINDS = [   // the kinds of sound in our library, matched on the file's name, first match wins
  ["Meme", /\bmeme\b/],   // the meme pack (library/sfx/meme-*.wav, the owner 2026-11-29: "make a meme sound effect category ... so when we edit we can choose it")
  ["Whooshes", /whoosh|woosh|swoosh|swish|sweep|slide|drag|air\b|transition/],
  ["Title moves", /title|stretch|grow|shrink|zoom|fly-by|flicker/],
  ["Pops & clicks", /pop|click|tap|tick|select|toggle|switch|hover|mouse|modal|panel|appear|disappear|back-nav|send|copy|access|accept|\bui\b|cp-ui/],
  ["Phone & UI", /ios|backspace|enter|info|highlight|fill|lock|shutter|signal|charging|siri/],
  ["Typing & paper", /typ|keyboard|keys?\b|key-|pencil|paper|page|book|scroll|tape|dtext|writ/],
  ["Chimes & dings", /bell|chime|ding|success|notif|alert|beep|question|correct|error|check/],
  ["Yes / no", /positive|negative|decline|wrong|fail/],
  ["Risers & hits", /riser|rise|swell|stinger|impact|hit|boom|punch|sub\b|sub[-_]|thump|thud|knock|drop|downlifter|reverse|cymbal|glitch|stamp|whip|drum|gears|ignition|suction/],
  ["Money & numbers", /cash|coin|purchase|count|calculator|data|number|register|money/],
  ["Places & life", /amb|room|bird|cricket|distant|footstep|door|heart|breath|body|phone|camera|film|clock|sizzle|heat|walla|office|city|park|rain|wind|traffic|jingle|water|splash/] ];
function swapHear(url, btnEl) {
  try { if (swapAudio) swapAudio.pause(); $$(".swPlay.on").forEach(b => { b.classList.remove("on"); b.textContent = "▶"; });
    if (!url || swapPlaying === url) { swapPlaying = ""; return; }
    swapAudio = new Audio(url); swapAudio.play().catch(() => {}); swapPlaying = url; if (btnEl) { btnEl.classList.add("on"); btnEl.textContent = "■"; }
    swapAudio.onended = () => { swapPlaying = ""; if (btnEl) { btnEl.classList.remove("on"); btnEl.textContent = "▶"; } };
  } catch {}
}
function paintSwap(box, e, o) {
  const music = e.type === "music", w = document.createElement("div"); w.className = "swBox"; w.id = "dSwap"; if (sfxCat && D.swapFor !== e.id) sfxCat = ""; D.swapFor = e.id;
  const swapOf = () => swapFor(e);
  const curSong = () => { const g = liveSong(); return g ? { song: g.path, songName: g.name } : null; };
  const now = music ? (curSong() ? curSong().songName : String(e.text || "").replace(/^Music:\s*/, "")) : (swapOf() ? swapOf().name : null);
  w.insertAdjacentHTML("beforeend", `<div class="swHead"><b>${music ? "Change the song" : "Change this sound"}</b>${now ? `<span class="swNow">${music && !curSong() ? "Now: " : "Picked: "}${esc(now)}</span>` : ""}</div>`);
  const qi = document.createElement("input"); qi.type = "search"; qi.className = "swSearch"; qi.placeholder = music ? "Search songs, artists or moods" : "Search our sound library"; qi.addEventListener("keydown", k => k.stopPropagation());
  const list = document.createElement("div"); list.className = "swList"; w.append(qi, list);
  const like = !music && likeOf(e);
  // Suggested for this moment (the owner 2026-11-27: "give us a suggeston varaiton of sound effect that it use, so that we can pick the ones
  // taht we like, or choose our own from libary, like we do on visual"): the mix saves Claude's pick with its reason and 2-3 other
  // sounds for every moment (stems.json "suggest": the template's own versions first, then new Drive sounds, then older ones)
  const sug = !music && (() => { const c = cueOf(e), t = c ? c.t0 : e.t0; let b = null; for (const x of (LM.meta && LM.meta.suggest) || []) if (Math.abs(x.t0 - t) < .12 && (!b || Math.abs(x.t0 - t) < Math.abs(b.t0 - t))) b = x; return b; })();
  if (sug && (sug.opts || []).length) {
    const sb = document.createElement("div"); sb.className = "swSug"; sb.insertAdjacentHTML("beforeend", `<div class="sgGroup">Suggested for this moment</div>`);
    const nameOf = f => String(f || "").split("/").pop().replace(/\.[a-z0-9]+$/i, "");
    const row = (f, nm, why, tag, mine) => {
      const url = audioUrls(f)[0], cur = swapOf(), picked = mine ? !cur : !!(cur && cur.file === f);
      const r = document.createElement("div"); r.className = "swRow swSugRow" + (picked ? " on" : "");
      const play = document.createElement("button"); play.type = "button"; play.className = "swPlay"; play.textContent = swapPlaying === url ? "■" : "▶"; play.title = "Listen"; play.onclick = ev => { ev.stopPropagation(); swapHear(url, play); };
      const t = document.createElement("span"); t.className = "swName swSugText"; t.innerHTML = `<b>${esc(nm)}</b>${tag ? ` <i class="swTag">${esc(tag)}</i>` : ""}<small>${esc(why)}</small>`; t.title = nm;
      const use = btn(picked ? (mine ? "In use" : "Picked") : "Use", picked ? "" : "primary", ev => { if (ev) ev.stopPropagation();
        if (mine) { op(() => { D.live.add = (D.live.add || []).filter(x => x.swapOf !== e.id); const k = sfxKey(e), c0 = k != null ? D.live.sfx[k] : null; if (c0) { delete D.live.sfx[k]; if (c0.add) (D.live.add = D.live.add || []).push(c0.add); } }); toast(`Back to Claude's pick, “${nm}”`, 2600); }
        else useSound({ file: f, name: nm }); }); use.disabled = picked;
      r.append(play, t, use); r.onclick = () => swapHear(url, play); return r; };
    sb.append(row(sug.file, nameOf(sug.file), sug.why || "", "Claude's pick", true));
    for (const o of sug.opts) sb.append(row(o.file, o.name || nameOf(o.file), o.why || "", o.src === "kit" ? "this style's own" : o.new ? "new" : "", false));
    sb.insertAdjacentHTML("beforeend", `<div class="sgGroup">Or pick from the library</div>`);
    w.insertBefore(sb, qi);
  }
  // the songs, AURAi style (the owner 2026-11-09: "make our music selection like this and sepeate in category"): cover, title, artist,
  // Use on the row you're on; a chip per mood (the library's vibes, from music-profile.json) and, under All, one section per mood
  let cat = music ? null : "all"; const chips = document.createElement("div"); chips.className = "sgChips";     // the song: null until we know its mood
  w.insertBefore(chips, list); list.classList.add("sgList");
  const prof = f => (D.songProf && D.songProf.get(f.path)) || null;
  const vibesOf = f => { const p = prof(f); return p && p.vibes && p.vibes.length ? p.vibes : ["More songs"]; };
  const paintChips = () => {
    const all = D.songs || [], n = new Map(); all.forEach(f => vibesOf(f).forEach(v => n.set(v, (n.get(v) || 0) + 1)));
    if (cat === null && D.songs && D.songProf) {      // opens on the mood of the song playing now (the one picked, else the build's), like "Close to this one" on a sound
      const nm = (curSong() ? curSong().songName : String(e.text || "").replace(/^Music:\s*/i, "")).trim().toLowerCase(), path = curSong() && curSong().song;
      const f = all.find(x => x.path === path) || all.find(x => { const p = prof(x) || {}; return [x.name, p.title].some(v => v && String(v).trim().toLowerCase() === nm); }) || all.find(x => nm && x.name.toLowerCase().startsWith(nm));
      cat = f && (prof(f) || {}).vibes && prof(f).vibes.length ? prof(f).vibes[0] : "all"; }
    const picks = all.filter(f => (prof(f) || {}).jet_taste).length, cats = [["all", "All", all.length], ...(picks ? [["picks", "Top picks", picks]] : []), ...[...n].sort((a, b) => b[1] - a[1]).map(([v, c]) => [v, v, c])];
    chips.innerHTML = ""; for (const [k, label, c] of cats) { const b = document.createElement("button"); b.type = "button"; b.className = "sgChip" + (cat === k ? " on" : ""); b.innerHTML = `${esc(label)} <i>${c}</i>`; b.onclick = () => { cat = k; paintChips(); fill(); list.scrollTop = 0; }; chips.append(b); }
  };
  const songRow = f => {
    const p = prof(f) || {}, url = `/media/${S.id}/abs?p=${encodeURIComponent(f.path)}`, picked = !!(curSong() && curSong().song === f.path);
    const title = p.title || f.name.replace(/\s+-\s+[^-]+$/, ""), artist = p.artist || (p.title ? "Your song" : (/\s-\s(.+)$/.exec(f.name) || [, "Your song"])[1]);
    const r = document.createElement("div"); r.className = "sgRow" + (picked ? " on" : "") + (swapPlaying === url ? " playing" : ""); r.title = "Click to listen";
    r.innerHTML = `<div class="sgCover">${p.cover ? `<img src="/aurai/libfile?p=${encodeURIComponent(p.cover)}" alt="" loading="lazy">` : ""}<span class="sgPlay"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path class="pl" d="M8 5v14l11-7z"/><path class="pa" d="M7 5h4v14H7zM13 5h4v14h-4z"/></svg></span></div><div class="sgText"><b>${esc(title)}</b><span>${esc(artist)}</span></div>`;
    const use = btn(picked ? "Picked" : "Use", picked ? "" : "primary", ev => { if (ev) ev.stopPropagation(); useSong(f); }); use.disabled = picked; use.classList.add("sgUse"); r.append(use);
    r.onclick = () => { swapHear(url); $$(".sgRow.playing").forEach(x => x.classList.remove("playing")); if (swapPlaying === url) { r.classList.add("playing"); if (swapAudio) swapAudio.addEventListener("ended", () => r.classList.remove("playing")); } };
    return r;
  };
  const fillSongs = () => {
    const all = D.songs || [], q = qi.value.trim().toLowerCase(); list.innerHTML = "";
    if (!all.length) { list.innerHTML = `<div class="dHint">${D.songs ? "No songs in the music folder." : "Loading…"}</div>`; return; }
    const hit = f => { const p = prof(f) || {}; return !q || [f.name, p.title, p.artist, ...(p.vibes || [])].some(s => s && String(s).toLowerCase().includes(q)); };
    let rows = all.filter(hit);
    if (cat === "picks") rows = rows.filter(f => (prof(f) || {}).jet_taste); else if (cat !== "all") rows = rows.filter(f => vibesOf(f).includes(cat));
    if (!rows.length) { list.innerHTML = `<div class="dHint">Nothing matches that.</div>`; return; }
    const cur = rows.find(f => curSong() && curSong().song === f.path);
    if (cat === "all" && !q) {                                              // one section per mood (a song sits under its main mood)
      const groups = new Map(); rows.forEach(f => { const v = vibesOf(f)[0]; if (!groups.has(v)) groups.set(v, []); groups.get(v).push(f); });
      for (const [v, fs] of [...groups].sort((a, b) => b[1].length - a[1].length)) { list.insertAdjacentHTML("beforeend", `<div class="sgGroup">${esc(v)} <i>${fs.length}</i></div>`); fs.forEach(f => list.append(songRow(f))); }
    } else rows.forEach(f => list.append(songRow(f)));
    if (cur) { const el = list.querySelector(".sgRow.on"); if (el && !list.dataset.scrolled) { list.dataset.scrolled = 1; el.scrollIntoView({ block: "nearest" }); } }
  };
  const fill = () => {
    if (music) { paintChips(); return fillSongs(); }
    // sound effects by kind (the owner 2026-11-09: "make this edit section with category as well, cuz rn i gotta scroll down alot"): a chip per kind,
    // "Close to this one" first when we know what this sound does; the kind comes from the file's own name
    const all = D.sfx || [], q = qi.value.trim().toLowerCase(), sk = f => (f.name + " " + String(f.file || "").split("/").pop()).toLowerCase();
    const kindOf = f => (SFX_KINDS.find(([, re]) => re.test(sk(f))) || ["Other"])[0];
    if (!sfxCat) sfxCat = like ? "like" : "all";
    const counts = new Map(); all.forEach(f => { const k = kindOf(f); counts.set(k, (counts.get(k) || 0) + 1); });
    const nLike = like ? all.filter(f => like.test(sk(f))).length : 0;
    const cats = [...(nLike ? [["like", "Close to this one", nLike]] : []), ["all", "All", all.length], ...[...SFX_KINDS.map(([k]) => k), "Other"].filter(k => counts.get(k)).map(k => [k, k, counts.get(k)])];
    if (!cats.some(([k]) => k === sfxCat)) sfxCat = "all";
    chips.innerHTML = ""; if (!chips.parentNode) w.insertBefore(chips, list);
    for (const [k, label, c] of cats) { const b = document.createElement("button"); b.type = "button"; b.className = "sgChip" + (sfxCat === k ? " on" : ""); b.innerHTML = `${esc(label)} <i>${c}</i>`; b.onclick = () => { sfxCat = k; fill(); list.scrollTop = 0; }; chips.append(b); }
    let rows = all.filter(f => !q || sk(f).includes(q));
    if (sfxCat === "like") rows = rows.filter(f => like.test(sk(f))); else if (sfxCat !== "all") rows = rows.filter(f => kindOf(f) === sfxCat);
    list.innerHTML = "";
    if (!rows.length) { list.innerHTML = `<div class="dHint">${all.length ? "Nothing matches that." : "Loading…"}</div>`; return; }
    const grouped = sfxCat === "all" && !q, order = [...SFX_KINDS.map(([k]) => k), "Other"];
    if (grouped) rows.sort((a, b) => order.indexOf(kindOf(a)) - order.indexOf(kindOf(b)));
    let lastK = null;
    for (const f of rows) {
      if (grouped && kindOf(f) !== lastK) { lastK = kindOf(f); list.insertAdjacentHTML("beforeend", `<div class="sgGroup">${esc(lastK)} <i>${counts.get(lastK)}</i></div>`); }
      const path = music ? f.path : f.file, url = music ? `/media/${S.id}/abs?p=${encodeURIComponent(path)}` : `/rv/sfx?p=${encodeURIComponent(path)}`;
      const picked = music ? !!(curSong() && curSong().song === path) : !!(swapOf() && swapOf().file === path);
      const r = document.createElement("div"); r.className = "swRow" + (picked ? " on" : "");
      const play = document.createElement("button"); play.type = "button"; play.className = "swPlay"; play.textContent = swapPlaying === url ? "■" : "▶"; play.title = "Listen"; play.onclick = ev => { ev.stopPropagation(); swapHear(url, play); };
      const nm = document.createElement("span"); nm.className = "swName"; nm.textContent = f.name + (f.folder ? `  ·  ${f.folder}` : ""); nm.title = f.name;
      const use = btn(picked ? "Picked" : "Use", picked ? "" : "primary", ev => { if (ev) ev.stopPropagation(); music ? useSong(f) : useSound(f); }); use.disabled = picked;
      r.append(play, nm, use); r.onclick = () => swapHear(url, play); list.append(r);
    }
  };
  // live: the old sound goes (it keeps its record, so "Keep the original sound" brings it back) and the new one plays at its time, at once
  const useSound = f => { swapHear(""); const t = r2(timesOf(e).t0); op(() => { D.live.add = (D.live.add || []).filter(x => x.swapOf !== e.id);
    const k = sfxKey(e), c = cueOf(e), a = liveAddOf(e); D.live.sfx = D.live.sfx || {}; if (k != null) delete D.live.sfx[k];
    const n = { off: true, id: e.id, ...(c ? { file: c.file } : {}) }; if (a) { n.add = a; D.live.add = D.live.add.filter(x => x !== a); } D.live.sfx[String(e.t0)] = n;
    D.live.add = D.live.add || []; D.live.add.push({ id: uid(), t, file: f.file, name: f.name, kind: e.text, swapOf: e.id, r: Date.now() }); }); toast(`You hear “${f.name}” now`, 2600); };
  const useSong = f => { swapHear(""); op(() => { if (LM.meta && LM.meta.music && LM.meta.music.song === f.path) delete D.live.song; else D.live.song = { path: f.path, name: f.name }; delete D.live.musicOff; });
    const k = (LM.meta && LM.meta.inMusic || []).length;        // sounds still inside the old music: they play on with the new song (and in the Export)
    toast(`You hear “${f.name}” now` + (k && D.live.song ? `  ·  ${k} sound${k > 1 ? "s" : ""} mixed into the old music ${k > 1 ? "play" : "plays"} on by ${k > 1 ? "themselves" : "itself"}, in the Export too` : ""), k ? 5200 : 2600); };
  qi.oninput = fill; fill();
  if (music && !D.songs) fetch("/api/music").then(r => r.json()).then(async r => {
    D.songs = r.files || [];
    try { const pr = await (await fetch("/aurai/libfile?p=" + encodeURIComponent((r.dir || "") + "/music-profile.json"))).json(); D.songProf = new Map((pr.songs || []).map(s => [s.file, s])); } catch { D.songProf = new Map(); }
    fill();
  }).catch(() => { D.songs = []; fill(); });
  if (!music && !D.sfx) api("/api/sfx").then(r => { D.sfx = r.files || []; fill(); }).catch(() => { D.sfx = []; fill(); });
  if (music && curSong()) { const u = btn("Keep the original song", "ghost", () => op(() => { delete D.live.song; })); w.append(u); }
  if (!music && swapOf()) { const u = btn("Keep the original sound", "ghost", () => op(() => { D.live.add = (D.live.add || []).filter(x => x.swapOf !== e.id); const k = sfxKey(e), cur = k != null ? D.live.sfx[k] : null; if (cur) { delete D.live.sfx[k]; if (cur.add) (D.live.add = D.live.add || []).push(cur.add); } })); w.append(u); }
  box.append(w);
}
function paintAdd() {
  const box = $("#dAdd"); if (!box) return; if (document.activeElement && box.contains(document.activeElement)) return; box.innerHTML = ""; box.classList.toggle("hidden", D.locked || !D.sound); if (D.locked || !D.sound) return;
  box.insertAdjacentHTML("beforeend", `<div class="dHead"><b>Sound effects</b></div>`);
  const sel = document.createElement("select"); sel.id = "dSfxPick"; sfxOptions(sel, ""); sel.onchange = () => hear(sel.value); const r = document.createElement("div"); r.className = "dLine"; r.append(sel, btn("Add at the playhead", "", () => addSfx(sel.value))); box.append(r);
}
// the Sound effects library on the left rail (clyp-sfxlib.js; the owner 2026-12-04: "make it so that i can pick and drag and drop"): every
// sound we have, heard with a click and dropped onto the timeline. A drop is a sound added live (D.live.add), picked at once, so its
// own panel (volume, fades, delete) opens beside the video
window.__clypSfx = {
  ready: () => !!S.id && !D.locked && D.sound && D.liveReady,
  why: () => !S.id ? T("Open a video first") : D.locked ? T("This edit is finished. Make a new version to change it.") : !D.sound ? T("This style has no sound effects") : T("The sound is still loading"),
  list: () => D.sfx ? Promise.resolve(D.sfx) : api("/api/sfx").then(r => (D.sfx = r.files || [])).catch(() => (D.sfx = [])),
  kinds: () => SFX_KINDS.map(([k]) => k),
  kindOf: f => (SFX_KINDS.find(([, re]) => re.test((f.name + " " + String(f.file || "").split("/").pop()).toLowerCase())) || ["Other"])[0],
  hear: f => hear(f), stop: () => hear(""), pps: () => S.pps, dur: () => dur(),
  drop(t, file) {
    const f = (D.sfx || []).find(y => y.file === file), x = { id: uid(), t: r2(clamp(t, 0, Math.max(0, dur() - 0.05))), file, ...(f ? { name: f.name } : {}), r: Date.now() };
    op(() => { (D.live.add = D.live.add || []).push(x); }); D.addSel = x.id; S.sel = null; D.trSel = null; renderTimeline(); paint();
    toast(T("Added “{name}” at {t}: you hear it now", { name: (f && f.name) || "sound", t: fmt2(x.t) }), 2400);
  },
  add(file) { this.drop(video.currentTime, file); },
};
// a sound's waveform on its timeline block: the page server's peaks (live-sound-api.js /peaks, 50 a second, cached beside the file),
// drawn to the block's width and scaled by its own volume, so you see where the words are and how loud it plays
const PEAKS = new Map();
const waveOf = f => { if (!PEAKS.has(f)) PEAKS.set(f, fetch(`${liveUrl()}/peaks?p=${encodeURIComponent(f)}`).then(r => r.ok ? r.json() : null).catch(() => null)); return PEAKS.get(f); };
function waveInto(n, x) {
  waveOf(x.file).then(w => {
    if (!w || !Array.isArray(w.peaks) || !w.peaks.length || !n.isConnected) return;
    const W = Math.max(8, Math.round(parseFloat(n.style.width) || n.clientWidth)), H = Math.max(10, n.clientHeight || 28), dpr = window.devicePixelRatio || 1;
    const c = document.createElement("canvas"); c.className = "dWave"; c.width = W * dpr; c.height = H * dpr; c.style.width = W + "px"; c.style.height = H + "px";
    const g = c.getContext("2d"); g.scale(dpr, dpr); const pk = w.peaks, rate = w.rate || 50, len = x.dur || pk.length / rate, o0 = Math.max(0, +x.off || 0) * rate;   // a trimmed clip draws its own part
    const top = Math.max(0.05, ...pk), vol = Math.min(2, Math.pow(10, (+x.gain || 0) / 20)); g.fillStyle = "rgba(255,255,255,.62)";
    for (let px = 0; px < W; px++) {
      let m = 0; for (let i = Math.floor(o0 + px / W * len * rate), e = Math.min(pk.length, Math.ceil(o0 + (px + 1) / W * len * rate)); i < e; i++) if (pk[i] > m) m = pk[i];
      const h = Math.max(1, Math.min(1, m / top * 0.9 * vol) * (H - 4)); g.fillRect(px, (H - h) / 2, 1, h);
    }
    n.prepend(c);
  });
}
// your own voice, recorded here (clyp-reclib.js; the owner 2026-12-05: "add the audio mic so that when they edit they can just click it and our
// editing system record, we can drop it on the time line then use ... loud and clear, able to adjust volume, maintain until export").
// The page records the mic, live-sound-api.js cleans the take (-16 LUFS, like the voice) into the video's uploads/, and a take dropped
// on the timeline is a sound added live with vo: true: full length, on the voice, its own volume and fades, mixed in by Export.
let recHear = null;
window.__clypRec = {
  ready: () => !!S.id && !D.locked && D.liveReady,
  why: () => !S.id ? T("Open a video first") : D.locked ? T("This edit is finished. Make a new version to change it.") : T("The sound is still loading"),
  takes: () => fetch(`${liveUrl()}/takes`, { cache: "no-store" }).then(r => r.json()).then(j => j.takes || []).catch(() => []),
  forget: f => fetch(`${liveUrl()}/takes?p=${encodeURIComponent(f)}`, { method: "DELETE" }).then(r => r.json()).then(j => j.takes || []),
  upload: blob => fetch(`${liveUrl()}/record`, { method: "POST", headers: { "Content-Type": blob.type || "application/octet-stream" }, body: blob })
    .then(async r => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || "The take didn't save"); return j; }),
  hear(f) { try { if (recHear) { recHear.pause(); recHear = null; } if (f) { recHear = new Audio(`${liveUrl()}/audio?p=${encodeURIComponent(f)}`); recHear.play().catch(() => {}); return recHear; } } catch {} return null; },
  pps: () => S.pps, dur: () => dur(), now: () => video.currentTime, video: () => video,
  drop(t, take) {
    const x = { id: uid(), t: r2(clamp(t, 0, Math.max(0, dur() - 0.05))), file: take.file, name: take.name, vo: true, dur: Math.round(take.dur * 1000) / 1000, full: Math.round(take.dur * 1000) / 1000, r: Date.now() };
    op(() => { (D.live.add = D.live.add || []).push(x); }); D.addSel = x.id; S.sel = null; D.trSel = null; renderTimeline(); paint();
    toast(T("{name} is on the timeline at {t}: you hear it now", { name: take.name, t: fmt2(x.t) }), 2600);
  },
};
function addSfx(file) { const t = r2(video.currentTime), f = (D.sfx || []).find(y => y.file === file), x = { id: uid(), t, ...(file ? { file } : {}), ...(f ? { name: f.name } : {}), r: Date.now() }; op(() => { (D.live.add = D.live.add || []).push(x); }); D.addSel = x.id; S.sel = null; renderTimeline(); paint(); }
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
    if (!sent) { r.append(btn(o["slot-media"] ? "Replace my file" : "Use my own file", "", () => pickFile(j => (EX.brollSwap && EX.brollSwap(e, j)) || op(() => put("slot-media", e, { src: j.src, kind: j.kind, name: j.name, show: { thumb: j.thumb, duration: j.duration, width: j.width, height: j.height } })))));
      if (o["slot-media"]) r.append(btn("Back to Claude's", "ghost", () => op(() => drop("slot-media", e)))); if (!(D.cant || {})["slot-remove"]) r.append(btn(gone ? "Keep it" : "Remove", gone ? "" : "dDanger", () => op(() => gone ? drop("slot-remove", e) : put("slot-remove", e, true)))); }
    else r.insertAdjacentHTML("beforeend", `<span class="dHint">With Claude</span>`);
    if (!sent && !gone) r.append(btn("Our library", D.lib && D.lib.for === sl.id ? "primary" : "", () => { D.lib = D.lib && D.lib.for === sl.id ? null : { for: sl.id, group: "", q: "" }; paintSlots(); }));
    box.append(r);
    if (D.lib && D.lib.for === sl.id && !sent) box.append(libBrowser(sl, e));
    const m = o["slot-media"]; if (m && !sent) { box.insertAdjacentHTML("beforeend", `<div class="dHint">${Number.isInteger(m.to.option) ? "Your pick" : "Your file"}: ${esc(m.to.name || m.to.src)}${m.to.kind === "video" && D.stills ? ". This template shows still pictures, so your clip shows as one frame, from where it starts." : ""}</div>`); if (m.to.kind === "video") { const l = document.createElement("div"); l.className = "dLine"; l.append(field("Starts at (s)", m.to.start || 0, (v, i) => { const x = parseFloat(v); if (!(x >= 0)) { i.value = m.to.start || 0; return toast("Type seconds, like 1.5"); } op(() => put("slot-media", e, { ...m.to, start: r2(x) })); }, { id: "dSlotStart" })); box.append(l); } }
    if (Array.isArray(sl.fields) && !gone) { const g = o["graphic-text"], w = document.createElement("div"); w.className = "dFieldsBox";
      for (const f of sl.fields) { if (!f || !f.id) continue; const now = g && g.to[f.id] !== undefined ? g.to[f.id] : String(f.text ?? ""); w.append(field(f.label || f.id, now, v => { const n = { ...(g ? g.to : {}) }; if (v === String(f.text ?? "")) delete n[f.id]; else n[f.id] = v; op(() => Object.keys(n).length ? put("graphic-text", e, n) : drop("graphic-text", e)); }, { disabled: sent, maxLength: f.max || 500 })); }
      box.append(w); }
  }
  if (!D.kinds.length) return;
  const r = document.createElement("div"); r.className = "dLine"; const sel = document.createElement("select"); sel.id = "dNewKind"; sel.innerHTML = D.kinds.map(k => `<option value="${k}">${KIND[k] || k}</option>`).join("");
  const note = document.createElement("input"); note.id = "dNewNote"; note.placeholder = "What goes here?"; note.addEventListener("keydown", k => k.stopPropagation()); r.append(sel, note); box.append(r);
  const add = extra => { const t = r2(video.currentTime), t1 = r2(Math.min(dur(), t + 2)), to = { kind: sel.value, ...(note.value.trim() ? { note: note.value.trim() } : {}), ...extra }; if (!to.note && !to.src) return toast("Say what goes here, or use your own file"); op(() => D.items.push({ id: uid(), kind: "slot-add", t, t1, to, status: "pending", at: iso() })); note.value = ""; };
  const l = document.createElement("div"); l.className = "dLine"; l.append(btn("Add at the playhead", "", () => add({}))); box.append(l);
  const l2 = document.createElement("div"); l2.className = "dLine";
  if (!D.noMedia) l2.append(btn("My own file", "ghost", () => pickFile(j => add({ src: j.src, name: j.name, media: j.kind }))));
  l2.append(btn("Our library", D.lib && D.lib.for === "new" ? "primary" : "ghost", () => { D.lib = D.lib && D.lib.for === "new" ? null : { for: "new", group: "", q: "" }; paintSlots(); })); box.append(l2);
  if (D.lib && D.lib.for === "new") box.append(libBrowser(null, null));
}
// ---------- AURAi (the owner 2026-11-09): "on this graphic tab make our library available as well just like we do on visual tab". The same library
// as Visuals → Add yours (aura-ui/library-api.js: what this style allows, searched by meaning). A pick is an ordinary edit, sent with the rest:
// a picture on a moment = slot-media with the library file; a motion graphic or text look on a moment = slot-remove + slot-add carrying
// to.library {id, name, group} and to.replaces; nothing selected = slot-add at the playhead. Claude builds it (asset-search SKILL.md).
// which part of our library a clicked element opens (layout blocks such as "Full screen" are the Layout row's, not graphics)
const LIBG = e => { if (!e || e.layout || /^(Full screen|Split screen|Full-screen animation)$/.test(String(e.text || "").trim())) return null;
  return /^(graphic|animation|panel|zoom|insert|definition|logo)$/.test(e.type) ? "motion" : /^(image|broll|screenshot)$/.test(e.type) ? "picture" : /^(headline|bar)$/.test(e.type) ? "text" : null; };
// the Visuals moment a timeline element is (the same start, give or take a few frames), so a swap goes through that moment
const slotFor = e => (D.slots || []).filter(s => Math.abs((+s.t0 || 0) - e.t0) < 0.35).sort((a, b) => Math.abs(a.t0 - e.t0) - Math.abs(b.t0 - e.t0))[0] || null;
function libBrowser(sl, e, viaRemove) {
  const L = D.lib, wrap = document.createElement("div"); wrap.className = "swBox lbBox";
  wrap.innerHTML = `<div class="swHead"><b>${sl ? "Swap it for one from our library" : "Add one from our library"}</b><span class="swNow">${sl ? T("at {1}", { 1: fmt2(sl.t0) }) : T("at the playhead")}</span></div>`;
  const qi = document.createElement("input"); qi.type = "search"; qi.className = "swSearch"; qi.placeholder = "Search: a number counting up, a quote card…"; qi.value = L.q || ""; qi.addEventListener("keydown", k => k.stopPropagation());
  const chips = document.createElement("div"), grid = document.createElement("div"), foot = document.createElement("div");
  chips.className = "sgChips"; grid.className = "lbGrid"; foot.className = "lbFoot"; wrap.append(qi, chips, grid, foot);
  const draw = () => {
    const r = L.data; chips.innerHTML = ""; foot.innerHTML = "";
    if (!r) { grid.innerHTML = `<div class="dHint">Loading our library…</div>`; return; }
    if (r.error || !r.items) { grid.innerHTML = `<div class="dHint">${esc(r.error || "Our library isn't available right now.")}</div>`; return; }
    const nearItems = L.near && !L.q && L.relData && L.relData.items ? L.relData.items.filter(i => !L.base || i.group === L.base).slice(0, 24) : null;
    if (L.group === "near" && L.near && !L.q && !L.relData) { grid.innerHTML = `<div class="dHint">Finding ones close to this…</div>`; }
    if (L.group === "near" && (L.q || (nearItems && !nearItems.length))) L.group = L.base || "";
    if (L.group && L.group !== "near" && !(r.groups || []).some(g => g.id === L.group)) L.group = "";      // e.g. pictures, on a style that has none
    const total = (r.groups || []).reduce((a, g) => a + g.count, 0);
    for (const [k, label, c] of [...(nearItems && nearItems.length ? [["near", "Close to this one", nearItems.length]] : L.near && !L.q && !L.relData ? [["near", "Close to this one", "…"]] : []), ["", "All", total], ...(r.groups || []).map(g => [g.id, g.name, g.count])]) { const b = document.createElement("button"); b.type = "button"; b.className = "sgChip" + ((L.group || "") === k ? " on" : ""); b.innerHTML = `${esc(label)} <i>${c}</i>`; b.onclick = () => { L.group = k; L.sel = null; draw(); grid.scrollTop = 0; }; chips.append(b); }
    if (L.group === "near" && !nearItems) return;                                    // still finding them
    const items = L.group === "near" ? nearItems : r.items.filter(i => !L.group || i.group === L.group).slice(0, 150);
    grid.innerHTML = items.length ? "" : `<div class="dHint">Nothing in our library matches that.</div>`;
    // like Visuals → Our library: each one full screen in this edit's own frame, playing while you point at it or have it picked
    const F = video.videoWidth > video.videoHeight ? "w" : "v", FW = F === "w" ? 1920 : 1080, FH = F === "w" ? 1080 : 1920; grid.classList.toggle("wide", F === "w");
    // the owner 2026-11-09: "i want to see them live": every card on screen plays, on a frame of this video instead of a dark backdrop
    const bg = frameNow(), live = (t, it) => { const full = it.full && it.full[F], b = t.querySelector(".lbImg"); if (!full || b.querySelector("iframe") || !b.clientWidth) return; const fr = document.createElement("iframe"); fr.className = "lbLive"; fr.src = full.page; fr.tabIndex = -1; fr.title = ""; Object.assign(fr.style, { width: FW + "px", height: FH + "px", transform: `scale(${b.clientWidth / FW})` }); fr.onload = () => { if (bg) clearGround(fr); fr.classList.add("on"); b.classList.add("isLive"); }; b.append(fr); };
    const still = t => { if (t.classList.contains("on")) return; const x = t.querySelector(".lbLive"); if (x) x.remove(); t.querySelector(".lbImg").classList.remove("isLive"); };
    if (L.io) L.io.disconnect();
    L.io = new IntersectionObserver(es => { for (const x of es) { const t = x.target; if (x.isIntersecting) live(t, t._it); else still(t); } }, { root: grid, rootMargin: "60px 0px" });
    for (const it of items) { const full = it.full && it.full[F], t = document.createElement("button"); t.type = "button"; t.className = "lbTile" + (L.sel === it.id ? " on" : ""); t.title = it.about || it.name; t._it = it; t.innerHTML = `<span class="lbImg${full ? " full" : ""}"${bg && full ? ` style="background-image:url(${bg})"` : ""}>${full || it.thumb ? `<img src="${esc(full ? full.poster : it.thumb)}" alt="" loading="lazy">` : ""}</span><span class="lbName">${esc(it.name)}</span>`;
      t.onclick = k => { if (k.target.closest(".lbUse")) return; L.sel = L.sel === it.id ? null : it.id; draw(); };
      if (L.sel === it.id) { const u = btn(sl ? "Use it here" : "Add it", "primary lbUse", () => libUse(it, sl, e, viaRemove)); t.querySelector(".lbImg").append(u); }
      grid.append(t); L.io.observe(t); }
    const it = items.find(i => i.id === L.sel);
    stagePreview(it && it.full && it.full[F], FW, FH, it && it.name);          // the picked one plays on the video itself, so the change is visible before Claude renders it
    if (it) { foot.innerHTML = `<div class="lbAbout"><b>${esc(it.name)}</b>${it.about ? `<span>${esc(it.about)}</span>` : ""}</div>`; const row = document.createElement("div"); row.className = "dLine"; if (it.full && (it.full.v || it.full.w)) row.append(btn("See it moving", "ghost", () => window.open((it.full.v || it.full.w).page, "_blank", "noopener"))); row.append(btn(sl ? "Use it here" : "Add it at the playhead", "primary", () => libUse(it, sl, e, viaRemove))); foot.append(row);
      requestAnimationFrame(() => { const tl = grid.querySelector(".lbTile.on"); if (tl) tl.scrollIntoView({ block: "nearest" }); foot.scrollIntoView({ block: "nearest", behavior: "smooth" }); }); }
  };
  // a horizontal video asks for motion with a 16:9 page only (library-api.js frame=w): vertical-only effects and vibes sat between black bars
  const load = () => { const my = L.q || ""; L.data = null; L.sel = null;
    if (!my && D.libAll) { L.data = D.libAll; draw(); return; }                // the whole list once per visit; only searches ask again
    draw();
    fetch(`/aurai/library?project=${encodeURIComponent(S.id)}` + (my ? `&q=${encodeURIComponent(my)}` : "") + (window.auraiLang && auraiLang() === "my" ? "&lang=my" : "") + (video.videoWidth > video.videoHeight ? "&frame=w" : "")).then(r => r.json()).then(j => { if (!my && !j.error) D.libAll = j; if (D.lib !== L || (L.q || "") !== my) return; L.data = j; draw(); })
      .catch(() => { if (D.lib === L) { L.data = { error: "Our library isn't answering: is the Clyp page server running?" }; draw(); } }); };
  let tmr = 0; qi.oninput = () => { clearTimeout(tmr); tmr = setTimeout(() => { L.q = qi.value.trim(); load(); }, 350); };
  if (L.near && !L.relData) fetch(`/aurai/library?project=${encodeURIComponent(S.id)}&q=${encodeURIComponent(L.near)}` + (window.auraiLang && auraiLang() === "my" ? "&lang=my" : "") + (video.videoWidth > video.videoHeight ? "&frame=w" : ""))
    .then(r => r.json()).then(j => { L.relData = j && j.items ? j : { items: [] }; if (D.lib === L) draw(); }).catch(() => { L.relData = { items: [] }; if (D.lib === L) draw(); });
  if (L.data) draw(); else load();
  return wrap;
}
function libUse(it, sl, e, viaRemove) {
  const file = it.group === "picture" ? new URLSearchParams(String(it.thumb || "").split("?")[1] || "").get("p") : null, lib = { id: it.id, name: it.name, group: it.group };
  const words = e && e.type && /^(headline|bar|caption)$/.test(e.type);
  if (sl && it.group === "text" && words) {                                 // a text look on the hook or a bar restyles the same words; nothing is removed
    op(() => D.items.push({ id: uid(), kind: "slot-add", t: r2(sl.t0), t1: r2(sl.t1), to: { kind: "graphic", note: `Restyle “${sl.label}” with our text look ${it.name} [${it.id}] (same words, same timing)`, library: lib, restyles: e.id }, status: "pending", at: iso() }));
  } else if (sl && viaRemove) {                                             // a timeline element with no Visuals moment: remove it, add the pick over its times
    op(() => { if (!mine("remove", e.id)) put("remove", e, true); D.items.push({ id: uid(), kind: "slot-add", t: r2(sl.t0), t1: r2(sl.t1), to: { kind: file ? "image" : "graphic", ...(file ? { src: file, name: it.name, media: "image" } : {}), note: `From our library: ${it.name} [${it.id}], in place of “${sl.label || sl.kind}”`, library: lib, replaces: e.id }, status: "pending", at: iso() }); });
  } else if (sl) {
    if (file) op(() => put("slot-media", e, { src: file, kind: "image", name: it.name, library: lib }));
    else op(() => { put("slot-remove", e, true); D.items.push({ id: uid(), kind: "slot-add", t: r2(sl.t0), t1: r2(sl.t1), to: { kind: "graphic", note: `From our library: ${it.name} [${it.id}], in place of “${sl.label || sl.kind}”`, library: lib, replaces: sl.id }, status: "pending", at: iso() }); });
  } else {
    const t = r2(video.currentTime), t1 = r2(Math.min(dur(), t + 2));
    op(() => D.items.push({ id: uid(), kind: "slot-add", t, t1, to: { kind: file ? "image" : "graphic", ...(file ? { src: file, name: it.name, media: "image" } : {}), note: `From our library: ${it.name} [${it.id}]`, library: lib }, status: "pending", at: iso() }));
  }
  D.lib = null; stagePreview(null); toast(`“${it.name}” goes in when you send your edits`, 3200); paint();
}
// a still of the video where it is now, behind the library cards (same origin, so the canvas can be read)
function frameNow() {
  const k = Math.round(video.currentTime * 4); if (D.libFrame && D.libFrame.k === k) return D.libFrame.url;
  if (video.readyState < 2 || !video.videoWidth) return null;
  try { const c = document.createElement("canvas"), w = 270; c.width = w; c.height = Math.round(w * video.videoHeight / video.videoWidth); c.getContext("2d").drawImage(video, 0, 0, c.width, c.height); D.libFrame = { k, url: c.toDataURL("image/jpeg", 0.7) }; return D.libFrame.url; } catch { return null; }
}
const clearGround = fr => { try { const d = fr.contentDocument; d.querySelectorAll("style[data-aurai-ground]").forEach(x => x.remove()); d.documentElement.style.background = d.body.style.background = "transparent"; } catch {} };
// the picked library piece, live over the video (the old one stays burned in until Claude renders the new preview)
function stagePreview(full, FW, FH, name) {
  const st = $("#stage"); let ov = $("#lbStage");
  if (!full || !st) { if (ov) ov.remove(); return; }
  if (ov && ov.dataset.page === full.page) return; if (ov) ov.remove();
  ov = document.createElement("div"); ov.id = "lbStage"; ov.dataset.page = full.page;
  ov.innerHTML = `<span class="lbStageTag" title="${esc(name || "")}: not in the video until you send your edits">Preview</span>`;
  const fr = document.createElement("iframe"); fr.src = full.page; fr.tabIndex = -1; fr.title = "";
  const fit = () => { Object.assign(fr.style, { width: FW + "px", height: FH + "px", transform: `scale(${st.clientWidth / FW})` }); };
  fit(); fr.onload = () => { clearGround(fr); fr.classList.add("on"); }; ov.append(fr); st.append(ov);
  if (!stagePreview.ro) { stagePreview.ro = new ResizeObserver(() => { const f = $("#lbStage iframe"); if (f) f.style.transform = `scale(${st.clientWidth / parseFloat(f.style.width)})`; }); stagePreview.ro.observe(st); }
}
// ---------- live graphic sizes (the owner 2026-11-10: "make the size a bit small or big my self, no need claude sent edit"). A graphic
// made bigger or smaller is shown at once: the player plays the composition the preview was made from (its index.html, served by
// live-graphics-api.js) over the video, in sync, with the new size, until a new preview has it. Saved in live-graphics.json;
// tools/live_graphics.py writes the sizes into that index.html, so the next render (and the final) has them. Never sent to Claude
const LG = { st: { rev: 0, g: {}, rendered: {}, comp: null, els: [] }, ready: false, fr: null, drag: null, raf: 0, at: -1, loadedG: {}, css: "" };
const lgUrl = () => `/aurai/live/${encodeURIComponent(S.id)}/graphics`;
// ---------- caption words changed live: the composition the player plays shows them at once, the Export render has them
// (tools/live_graphics.py writes them into its page). Nothing waits for Claude.
const CAPRE = /(^|\s)(\w*cap\w*|cgrp|caption\w*|subtitle\w*)(\s|$)/i;
const lgCapLike = n => !!n && !!n.id && (CAPRE.test(typeof n.className === "string" ? n.className : "") || /^(cap|cg)\d+$/.test(n.id));
function clypWords(box,text){var ws=String(text).split(/\s+/).filter(Boolean),sp=[].slice.call(box.querySelectorAll("[id]")).filter(function(n){return !n.querySelector("[id]")&&n.textContent.trim();});if(!sp.length){box.textContent=text;return;}sp.forEach(function(n,i){var last=i===sp.length-1;n.textContent=i<ws.length?(last?ws.slice(i).join(" "):ws[i]):"";if(!last&&i<ws.length)n.textContent=ws[i];});}
function lgCapEl(e) {                                                       // the caption's own box in the composition
  const w = (LG.st.words || {})[e.id]; if (w) return w.el; const b = LG.bind && LG.bind["cap:" + e.id]; if (b) return b;
  const c = lgCapOf(e); if (c) return c;
  try {
    const fr = LG.fr, doc = fr.contentDocument, win = fr.contentWindow, tl = win.__timelines && win.__timelines.main; if (!tl) return null;
    tl.seek((e.t0 + e.t1) / 2, false); LG.at = -1;
    const vis = n => { for (let y = n; y && y !== doc.body; y = y.parentElement) { const cs = win.getComputedStyle(y); if (cs.display === "none" || cs.visibility === "hidden" || +cs.opacity < 0.05) return false; } return true; };
    const want = new Set(flat(base(e)).toLowerCase().split(" ").map(bare).filter(Boolean));
    const score = n => flat(n.textContent).toLowerCase().split(" ").map(bare).filter(x => want.has(x)).length;
    const all = [...doc.querySelectorAll("[id]")].filter(n => lgCapLike(n) && !(n.parentElement && [...ancestors(n)].some(lgCapLike)) && n.textContent.trim() && vis(n)).sort((a, b) => score(b) - score(a));
    tl.seek(video.currentTime, false);
    if (all[0] && score(all[0]) > 0) { (LG.bind = LG.bind || {})["cap:" + e.id] = all[0].id; return all[0].id; }
  } catch {}
  return null;
}
// a caption the page times with its own animation: found once by its words on screen (lgCapEl), a miss remembered per page load
function lgCapFind(e) { const m = LG.capMiss = LG.capMiss && LG.capMiss.fr === LG.fr ? LG.capMiss : { fr: LG.fr, ids: new Set() }; if (!LG.fr || m.ids.has(e.id)) return null;
  const c = lgCapEl(e); if (!c) { m.ids.add(e.id); return null; } return [c]; }
function* ancestors(n) { for (let y = n.parentElement; y && y.tagName !== "BODY"; y = y.parentElement) yield y; }
function liveWords(e, el, val, b) {
  if (LG.wDraft) delete LG.wDraft[e.id];
  const W = LG.st.words = LG.st.words || {}, same = flat(val) === flat(b), had = !!W[e.id];
  if (same) delete W[e.id]; else W[e.id] = { el, text: flat(val), t0: e.t0 };
  const o = askOf(e); if (o["caption-text"] || o["caption-lines"]) op(() => { drop("caption-text", e); drop("caption-lines", e); });   // the old way (a note for Claude): not needed now
  LG.wKey = ""; lgSave(); if (same && had && EX.lgReload) EX.lgReload(); renderTimeline(); paintInspect();
  toast(same ? T("Back to the words you said") : T("Words changed. You see it now; Export renders it."), 3000);
}
// typed words show in the video at once, letter by letter; leaving the box saves them (liveWords)
function liveWordsDraft(e, raw) {
  if (!lgOn()) return; const val = flat(raw); if (!val) return; const el = lgCapEl(e); if (!el) return;
  const W = LG.st.words = LG.st.words || {}, D0 = LG.wDraft = LG.wDraft || {};
  if (!(e.id in D0)) D0[e.id] = W[e.id] ? { ...W[e.id] } : null;            // what was saved, for Escape
  W[e.id] = { el, text: val, t0: e.t0 }; LG.wKey = ""; lgKick();
  const L = document.querySelector(`#lanes .ev[data-id="${CSS.escape(e.id)}"] .evL`); if (L) L.textContent = val;
}
function liveWordsUndraft(e) {                                              // Escape, or left with nothing changed: back to what was saved
  const D0 = LG.wDraft || {}; if (!(e.id in D0)) return; const W = LG.st.words = LG.st.words || {}, was = D0[e.id]; delete D0[e.id];
  if (was) { W[e.id] = was; LG.wKey = ""; lgKick(); } else { delete W[e.id]; LG.wKey = ""; if (EX.lgReload) EX.lgReload(); }
  renderTimeline();
}
function lgWordsApply(doc) {
  const W = LG.st.words || {}, key = JSON.stringify(W) + "|" + (LG.fr ? LG.fr.src : ""); if (LG.wKey === key) return; LG.wKey = key;
  for (const k in W) { const box = doc.getElementById(W[k].el); if (box) clypWords(box, W[k].text); }
}
const wordsDiffer = () => { const a = LG.st.words || {}, r = (LG.st.rendered || {})["~w"] || {}; return [...new Set([...Object.keys(a), ...Object.keys(r)])].some(k => !a[k] || !r[k] || a[k].text !== r[k].text); };
// ---------- colours (the owner 2026-11-16: "make it avaible on all template edit that we can select specific tab and change color"): the piece
// picked on the timeline gets a Text and an Accent colour, live in the player like its size, saved in live-graphics.json (k) and written
// into the composition for Export by tools/live_graphics.py. The sorting of plain and coloured parts is one function, v2/clyp-colours.js
(() => { if (window.clypColours) return; const s = document.createElement("script"); s.src = "/v2/clyp-colours.js?v=1"; s.onload = () => { LG.kKey = ""; lgKick(); }; document.head.append(s); })();
// the swatches are never a random set (the owner 2026-11-16: "everything we use on the edit has intention, we dont thorw randomly"): the colours
// this edit was built with (the template's own design) and the creator's brand kit, then any colour as a last resort
const kHex = s => { const m = /rgba?\(([^)]*)\)/.exec(s || ""); if (!m) return null; const p = m[1].split(/[\s,\/]+/).filter(Boolean).map(parseFloat); if (p.length < 3 || (p.length > 3 && p[3] < 0.5)) return null; return "#" + p.slice(0, 3).map(v => Math.round(v).toString(16).padStart(2, "0")).join("").toUpperCase(); };
function kPalette() {                                                      // the edit's own colours, most used first (pictures, video and picked colours left out)
  let doc = null; try { doc = LG.fr && LG.fr.contentDocument; } catch {} if (!doc || !doc.body) return [];
  if (LG.kPal && LG.kPal.doc === doc && LG.kPal.list.length) return LG.kPal.list;
  const n = new Map(), win = doc.defaultView;
  for (const e of [...doc.body.querySelectorAll("*")].slice(0, 4000)) {
    if (/^(IMG|VIDEO|CANVAS|SCRIPT|STYLE|AUDIO|IFRAME|SOURCE)$/i.test(e.tagName) || e.hasAttribute("data-clyp-k")) continue;
    const cs = win.getComputedStyle(e), txt = e.childNodes.length && [...e.childNodes].some(c => c.nodeType === 3 && c.textContent.trim());
    for (const [v, w] of [[txt ? cs.color : null, 3], [cs.backgroundColor, 1], [e instanceof win.SVGElement ? cs.fill : null, 1], [e instanceof win.SVGElement ? cs.stroke : null, 1]]) { const h = v && kHex(v); if (h) n.set(h, (n.get(h) || 0) + w); }
  }
  const all = [...n].sort((x, y) => y[1] - x[1]).map(x => x[0]), hue = h => { const v = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)); return Math.max(...v) - Math.min(...v) > 40; };
  const list = [...all.filter(hue).slice(0, 4), ...all.filter(h => !hue(h)).slice(0, 4)]; LG.kPal = { doc, list }; return list;      // its colours first (the accent it was designed with), then its whites and blacks
}
function kBrand() {                                                        // the creator's brand kit: accent, paper, ground, grey
  if (LG.kBrand) return LG.kBrand.list || []; LG.kBrand = { list: [] };
  fetch("/api/brand-kits/default", { cache: "no-store" }).then(r => r.ok ? r.json() : null).then(k => { if (!k) return; LG.kBrand.list = [...new Set(["accent", "paper", "bg", "grey"].map(f => String(k[f] || "").toUpperCase()).filter(v => /^#[0-9A-F]{6}$/.test(v)))]; if ($("#dColBox")) paint(); }).catch(() => {});
  return [];
}
// the footage's own colours, by job (the owner 2026-11-16: "they are not using the color randomly, they are pickting everything strategically
// base on the footage"): one source in the shot (a lamp, a lit wall) gives a key-word colour, a shape colour and a tinted light and dark.
// The server reads the project's video once (aura-ui/tools/footage_palette.py, COLOUR-LOGIC.md) and keeps it in footage-palette.json
const K_JOBS = [["vibrant_accent", "Key word"], ["dark_accent", "Shapes"], ["light_ground", "Light"], ["dark_ground", "Dark"]];
const K_SRC = { light: "The light in the room", surface: "A wall or surface", skin: "Skin tone" };
function kFoot() {
  const src = LG.kSrc || "auto", want = S.id + "|" + src;
  if (LG.kFoot && LG.kFoot.key === want) return LG.kFoot;
  LG.kFoot = { key: want, busy: true, data: null };
  fetch(`${liveUrl()}/palette?source=${encodeURIComponent(src)}`, { cache: "no-store" }).then(r => r.ok ? r.json() : null)
    .then(d => { if (!LG.kFoot || LG.kFoot.key !== want) return; LG.kFoot = { key: want, busy: false, data: d }; if ($("#dColBox")) paint(); })
    .catch(() => { if (LG.kFoot && LG.kFoot.key === want) { LG.kFoot.busy = false; if ($("#dColBox")) paint(); } });
  return LG.kFoot;
}
function footRow(w, e, f, cur, tt) {
  const F = kFoot(), r = document.createElement("div"); r.className = "dColRow dFoot"; r.id = "dColFoot"; r.innerHTML = `<span>${esc(T("From the footage"))}</span>`;
  if (!F.data || !F.data.palette) { r.insertAdjacentHTML("beforeend", `<em class="dFootWait">${esc(T(F.busy ? "Reading the colours in your video..." : "Couldn't read the video's colours"))}</em>`); w.append(r); return; }
  const P = F.data.palette, from = F.data.picked && F.data.picked.hex ? `${T("from")} ${F.data.picked.hex}${F.data.why ? ": " + F.data.why : ""}` : "", sw = document.createElement("div"); sw.className = "dSws dFootSws";
  for (const [job, label] of K_JOBS) {
    const x = P[job], c = String(x && (x.hex || x) || "").toUpperCase(); if (!/^#[0-9A-F]{6}$/.test(c)) continue;
    const b = document.createElement("button"); b.type = "button"; b.className = "dFootSw" + ((cur[f] || "").toUpperCase() === c ? " on" : ""); b.dataset.c = c; b.dataset.job = job;
    b.title = `${T(label)} ${c}${x.use ? " · " + x.use : ""}${from ? "\n" + from : ""}`; b.innerHTML = `<i style="background:${c}"></i><small>${esc(T(label))}</small>`; b.onclick = () => kSet(e, f, c, tt); sw.append(b);
  }
  r.append(sw);
  const kinds = [...new Set((F.data.seen || []).map(s => s.kind).filter(k => K_SRC[k]))], now = LG.kSrc || "auto";
  if (kinds.length > 1 || now !== "auto") {
    const ch = document.createElement("div"); ch.className = "dFootSrc";
    for (const k of ["auto", ...kinds]) { const b = document.createElement("button"); b.type = "button"; b.className = "dFootChip" + (now === k ? " on" : ""); b.dataset.src = k; b.textContent = T(k === "auto" ? "Best source" : K_SRC[k]); b.onclick = () => { LG.kSrc = k; paint(); }; ch.append(b); }
    r.append(ch);
  }
  w.append(r);
}
const kSig = K => JSON.stringify(Object.keys(K || {}).sort().map(k => [k, K[k].t || "", K[k].a || "", (K[k].els || []).join(",")]));
const kDiffer = () => kSig(LG.st.k) !== kSig((LG.st.rendered || {})["~k"]);
function lgColApply(doc, memo) {
  if (!window.clypColours) return; const m = memo || LG, key = kSig(LG.st.k) + "|" + (LG.fr ? LG.fr.src : ""); if (m.kKey === key && m.kDoc === doc) return;
  m.kKey = key; m.kDoc = doc; try { window.clypColours(doc, LG.st.k || {}); } catch {}
}
function kTarget(e) {                                                      // a caption alone, or with "Every caption" ticked the whole caption track
  if (e.type === "caption" && D.kAll) return { key: "captions", els: lgCapEls() };
  return { key: lgSafe(e.slot || e.id), els: lgOwn(e) || lgEls(e) || [] };
}
function kSet(e, f, c, tt, draft) {
  const t = video.currentTime; if (t < tt.t0 || t > tt.t1) { video.pause(); seek(Math.min(tt.t1 - 0.05, tt.t0 + Math.min(1.2, (tt.t1 - tt.t0) / 2))); }
  const { key, els } = kTarget(e); if (!els.length) return toast(T("This piece can't take a colour here"), 2500);
  const K = { ...(LG.st.k || {}) }, x = { ...(K[key] || {}), els: [...els], t0: e.t0 }; x[f] = String(c).toUpperCase(); K[key] = x;
  if (draft) { if (!LG.kPre) LG.kPre = snapAll(); LG.st.k = K; lgKick(); return; }
  const before = LG.kPre || snapAll(); LG.kPre = null; LG.st.k = K; kCommit(before);
}
function kCommit(before) {                                                 // one undo step for the colour change, like op()
  if (snapAll() === before) return; D.undo.push(before); if (D.undo.length > 200) D.undo.shift(); D.redo = []; keepStack(); after(before); lgKick();
}
function paintColour(box, e, tt) {
  if (e.type === "camera") return;
  const { key, els } = kTarget(e); if (!els.length) return;
  const cur = (LG.st.k || {})[key] || {}, f = D.kF === "a" ? "a" : "t", w = document.createElement("div"); w.className = "swBox dColBox"; w.id = "dColBox";
  w.insertAdjacentHTML("beforeend", `<div class="swHead"><b>${esc(T("Colour"))}</b></div>`);
  const seg = document.createElement("div"); seg.className = "dColSeg";
  for (const [v, label] of [["t", "Text"], ["a", "Accent"]]) { const b = document.createElement("button"); b.type = "button"; b.id = "dColF-" + v; b.className = "dColF" + (f === v ? " on" : ""); b.innerHTML = `<i style="background:${esc(cur[v] || "transparent")}"></i>${esc(T(label))}`; b.onclick = () => { D.kF = v; paint(); }; seg.append(b); }
  w.append(seg);
  const row = (label, list, id) => { if (!list.length) return; const r = document.createElement("div"); r.className = "dColRow"; r.id = id; r.innerHTML = `<span>${esc(T(label))}</span>`; const sw = document.createElement("div"); sw.className = "dSws";
    for (const c of list) { const b = document.createElement("button"); b.type = "button"; b.className = "dSw" + ((cur[f] || "").toUpperCase() === c ? " on" : ""); b.style.background = c; b.title = c; b.dataset.c = c; b.onclick = () => kSet(e, f, c, tt); sw.append(b); }
    r.append(sw); w.append(r); };
  footRow(w, e, f, cur, tt);
  const brand = kBrand(); row("This edit's colours", kPalette().filter(c => !brand.includes(c)), "dColEdit"); row("Your brand", brand, "dColBrand");
  const r = document.createElement("label"); r.className = "dColAny"; const i = document.createElement("input"); i.type = "color"; i.className = "dSwPick"; i.id = "dColPick"; i.value = (cur[f] || (f === "t" ? "#FFFFFF" : brand[0] || "#FFD400")).toLowerCase();
  i.addEventListener("input", () => kSet(e, f, i.value, tt, true)); i.addEventListener("change", () => kSet(e, f, i.value, tt)); r.append(i, document.createTextNode(" " + T("Other colour"))); w.append(r);
  if (e.type === "caption") {
    const l = document.createElement("label"); l.className = "dColAll"; const cb = document.createElement("input"); cb.type = "checkbox"; cb.id = "dColAll"; cb.checked = !!D.kAll;
    cb.onchange = () => { D.kAll = cb.checked; paint(); }; l.append(cb, document.createTextNode(" " + T("Every caption"))); w.append(l);
  }
  if (cur.t || cur.a) w.append(btn(T("Back to the built colours"), "ghost", () => { const before = snapAll(), K = { ...(LG.st.k || {}) }; delete K[key]; LG.st.k = K; LG.kPre = null; kCommit(before); }));
  box.append(w);
}
const NOSIZE = new Set(["sfx", "music", "cut", "zoom", "mix", "panel"]);
// which pieces of the composition an element of the timeline is (the owner 2026-11-10 on raw yap 2: "not working": its captions, hook
// text and hook pictures have no id of their own there). In order: the event's own id or slot (t5, Depth's g + id: gs1); the pieces
// saved with its place / size; the pieces a click on the video found for it; the piece that starts when it starts (data-start: a
// caption chunk, a library beat). Captions move and size together, as one caption track, under the key "captions"
const lgSafe = v => String(v).replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 60);
// pieces a style draws once and reuses: Tips Breakdown's chapter markers are all #car, a hook headline is #hook. One place / size for all
const lgShared = e => (/^chapter-/.test(e.id || "") || /^chapter marker/i.test(e.text || "")) && (LG.st.els || []).includes("car") ? "car" : null;
const lgKey = e => e.type === "caption" ? "captions" : lgShared(e) ? "chapters" : lgSafe(e.slot || e.id);
const lgEv = k => (S.man && S.man.events || []).find(e => lgKey(e) === k);
function lgIdx() {                                                          // the composition's timed pieces, read once it is loaded
  if (LG.idx) return LG.idx; let doc = null; try { doc = LG.fr && LG.fr.contentDocument; } catch {} if (!doc || doc.readyState === "loading" || !doc.body) return [];
  const full = dur() * 0.9, out = [];
  for (const n of doc.querySelectorAll("[id][data-start],[id][data-in]")) { const st = +(n.dataset.start ?? n.dataset.in), du = n.dataset.duration != null ? +n.dataset.duration : (+n.dataset.out - st) || 0; if (n.tagName === "VIDEO" || n.tagName === "AUDIO" || !isFinite(st) || du >= full) continue;
    out.push({ id: n.id, s: st, d: du, cap: lgCapLike(n) }); }
  return (LG.idx = out);
}
const lgCapOf = e => { const x = lgIdx().filter(p => p.cap && Math.abs(p.s - e.t0) < 0.06).sort((a, b) => Math.abs(a.s - e.t0) - Math.abs(b.s - e.t0))[0]; return x ? x.id : null; };
const lgCapEls = () => { if (LG.capEls) return LG.capEls; let ids = (S.man && S.man.events || []).filter(e => e.type === "caption").map(lgCapOf).filter(Boolean);
  // captions timed by the page's own animation, with no start time on the element (the owner 2026-11-27: "icant move aroudn the caption ... not
  // selecting the right one"): every caption box in the page, the outermost one with an id
  if (!ids.length && LG.idx) { try { const doc = LG.fr.contentDocument; ids = [...doc.querySelectorAll("[id]")].filter(n => lgCapLike(n) && n.textContent.trim() && ![...ancestors(n)].some(lgCapLike)).map(n => n.id); } catch {} }
  if (ids.length && LG.idx) LG.capEls = [...new Set(ids)]; return ids; };
// the footage itself ("on camera"): the outermost box with an id around the full-length video, under the composition's root
function lgCam() {
  if (LG.cam !== undefined) return LG.cam; let doc = null; try { doc = LG.fr && LG.fr.contentDocument; } catch {} if (!doc || doc.readyState === "loading" || !doc.body) return null;
  const ids = new Set(LG.st.els || []), vids = [...doc.querySelectorAll("video")].filter(v => (+v.dataset.duration || 0) >= dur() * 0.9 || v.dataset.start === "0" || !v.dataset.start);
  let best = null; for (const v of vids) { let top = null; for (let n = v; n && n !== doc.body; n = n.parentElement) if (n.id && ids.has(n.id) && !n.hasAttribute("data-composition-id")) top = n; if (top) { best = top.id; break; } }
  return (LG.cam = best);
}
function lgEls(e) {
  if (!e || NOSIZE.has(e.type) || !LG.st.comp) return null; const ids = new Set(LG.st.els || []), k = lgSafe(e.slot || e.id);
  if (e.type === "camera") { const c = lgCam(); return c ? [c] : null; }
  if (e.type === "caption") { const a = lgCapEls(); if (a.length) return a; const sv = ((LG.st.g.captions || {}).els || []).filter(i => ids.has(i)); return sv.length ? sv : null; }
  const tmx = (LG.st.tm || {})[e.id]; if (tmx && tmx.els.some(i => ids.has(i))) return tmx.els.filter(i => ids.has(i));
  if (ids.has(k)) return [k]; if (ids.has("g" + k)) return ["g" + k];
  const sh = lgShared(e); if (sh) return [sh]; if (e.type === "headline" && ids.has("hook")) return ["hook"];
  const sv = (LG.st.g[k] || {}).els; if (sv && sv.some(i => ids.has(i))) return sv.filter(i => ids.has(i));
  if (LG.bind && LG.bind[k]) return LG.bind[k];
  const capIds = new Set(lgCapEls()), t = lgIdx().filter(p => !p.cap && !capIds.has(p.id) && Math.abs(p.s - e.t0) < 0.06)[0];
  return t ? [t.id] : TIMEFIND.test(e.type) ? lgTimeFind(e) : null;
}
// a piece the page shows only through its timeline (no id or start time of its own, e.g. rich v3's coins, faded in and out by GSAP):
// the outermost boxes seen while it is on and not just before or just after it. Without them it can't be picked, moved or hidden
// when removed (the owner 2026-11-27: the removed coins still showed)
const TIMEFIND = /^(graphic|headline|animation|text|bar|insert|definition|logo|card)$/;      // card: a label or counter beside a graphic (Depth UI's "same drill", the owner 2026-12-05)
function lgTimeFind(e) {
  const k = lgSafe(e.slot || e.id), memo = LG.timeMemo || (LG.timeMemo = { fr: null, m: new Map() }); if (memo.fr !== LG.fr) { memo.fr = LG.fr; memo.m = new Map(); }
  if (memo.m.has(k)) return memo.m.get(k); if (!LG.fr || !(e.t1 > e.t0)) return null;
  let doc, win, tl; try { doc = LG.fr.contentDocument; win = doc.defaultView; tl = win.__timelines && win.__timelines.main; } catch { return null; }
  if (!tl || doc.readyState === "loading") return null;                   // not loaded yet: asked again later
  let out = null;
  try {
    if (!doc.getElementById("clyp-live-size")) lgFrameSize(doc);
    const W = LG.st.w || 1920, H = LG.st.h || 1080, capIds = new Set(lgCapEls());
    const seen = n => { for (let y = n; y && y !== doc.body; y = y.parentElement) { const cs = win.getComputedStyle(y); if (cs.display === "none" || cs.visibility === "hidden" || +cs.opacity < 0.05) return false; } return true; };
    const ids = new Set(LG.st.els || []), taken = new Set();                 // pieces another block is by name (Depth UI's ring "s4" is not its label's card)
    for (const y of (S.man && S.man.events) || []) { if (y === e || y.type === "caption") continue; const yk = lgSafe(y.slot || y.id);
      for (const i of [yk, "g" + yk, ...(((LG.st.g || {})[yk] || {}).els || [])]) if (ids.has(i)) taken.add(i); }
    const cand = (LG.st.els || []).map(i => doc.getElementById(i)).filter(n => n && !taken.has(n.id) && !capIds.has(n.id) && !lgCapLike(n) && ![...ancestors(n)].some(lgCapLike) && !n.hasAttribute("data-start") && !/^(VIDEO|AUDIO|SCRIPT|STYLE|LINK|META)$/.test(n.tagName));
    // on screen = something in it draws (an empty frame waiting for its pictures, like the next graphic's box, doesn't count)
    const draws = n => [n, ...n.querySelectorAll("*")].some(x => lgInk(x, win).some(r => r.width >= 2 && r.height >= 2) && seen(x));
    // a full-frame holder of one small piece counts by what it draws (Depth UI puts each label in its own full-frame box, "s6L");
    // a box that holds other pieces (a layer such as "fFront") never does
    const holder = new Set(cand.filter(n => cand.some(m => m !== n && n.contains(m))));
    const inkSmall = n => { let a = [Infinity, Infinity, -Infinity, -Infinity]; for (const x of [n, ...n.querySelectorAll("*")]) for (const r of lgInk(x, win)) if (r.width >= 2 && r.height >= 2 && seen(x)) a = [Math.min(a[0], r.left), Math.min(a[1], r.top), Math.max(a[2], r.right), Math.max(a[3], r.bottom)];
      return isFinite(a[0]) && (a[2] - a[0]) * (a[3] - a[1]) < 0.6 * W * H; };
    const at = t => { tl.seek(t, false); return new Set(cand.filter(n => { const r = n.getBoundingClientRect(); return r.width >= 4 && r.height >= 4 && (r.width * r.height < 0.6 * W * H || (!holder.has(n) && inkSmall(n))) && seen(n) && draws(n); })); };
    const a = at((e.t0 + e.t1) / 2), b = at(Math.max(0, e.t0 - 0.35)), c = at(e.t1 + 0.6), only = [...a].filter(n => !b.has(n) && !c.has(n));
    const top = only.filter(n => !only.some(m => m !== n && m.contains(n))).map(n => n.id);
    out = top.length && top.length <= 12 ? top : null;
  } catch { out = null; }
  try { tl.seek(LG.at || video.currentTime, false); } catch {}
  memo.m.set(k, out); return out;
}
const lgOwn = e => e && (LG.st.tm || {})[e.id] ? LG.st.tm[e.id].els : e && e.type === "caption" ? (lgCapOf(e) ? [lgCapOf(e)] : LG.bind && LG.bind["cap:" + e.id] ? [LG.bind["cap:" + e.id]] : (LG.st.words || {})[e.id] ? [LG.st.words[e.id].el] : lgCapFind(e)) : lgEls(e);      // the piece(s) of this one alone: one caption, not the track
const lgEl = e => { const a = lgEls(e); return a ? a[0] : null; };
const lgMain = () => !VQ || VQ === "?v=main";
const lgFind = e => lgEls(e) || (lgAuto(e) ? lgEls(e) : null);          // its pieces, looked for on screen when nothing names them
const lgCan = e => lgMain() && !!lgFind(e);
async function lgLoad() {
  const id = S.id; LG.ready = false; LG.drag = null; lgDrop();
  let r = null; try { const x = await fetch(lgUrl(), { cache: "no-store" }); r = x.ok ? await x.json() : null; } catch {}
  if (S.id !== id) return; LG.st = { rev: 0, g: {}, rendered: {}, comp: null, els: [], ...(r || {}) }; LG.st.g = LG.st.g || {}; LG.ready = true; if (LG.st.comp) { lgHitLayer(); lgEnsure(); } paintInspect(); lgKick();
}
async function lgSave() {
  const id = S.id, g = LG.st.g; lgKick();
  try { const r = await fetch(lgUrl(), { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ g, cuts: LG.st.cuts || [], z: LG.st.z || {}, w: LG.st.words || {}, tm: LG.st.tm || {}, k: LG.st.k || {}, sp: LG.st.sp || {}, off: LG.st.off || {}, tr: LG.st.tr || {} }) }); if (!r.ok) throw new Error(r.status);
    const j = await r.json(); if (S.id === id) { LG.st.rev = j.rev; LG.st.rendered = j.rendered || LG.st.rendered; } saveState("saved"); } catch { saveState("failed"); }
}
const lgSize = id => { const d = LG.drag; if (d && d.id === id && d.s != null) return d.s; const x = LG.st.g[id]; return x && x.s ? x.s : 1; };
const lgPos = id => { const d = LG.drag; if (d && d.id === id && d.d) return d.d; const x = LG.st.g[id]; return x && x.d ? x.d : [0, 0]; };      // where it was moved to, in the composition's own pixels
const lgCrop = id => { const d = LG.drag; if (d && d.id === id && d.c) return d.c; const x = LG.st.g[id]; return x && x.c ? x.c : null; };   // {piece id: [top, right, bottom, left]}, its own pixels
const lgSame = (x, y) => !(x || {}).f === !(y || {}).f && Math.abs(((x || {}).s || 1) - ((y || {}).s || 1)) <= 0.004 && ((x || {}).d || [0, 0]).every((v, i) => Math.abs(v - ((y || {}).d || [0, 0])[i]) < 0.5) && JSON.stringify((x || {}).c || null) === JSON.stringify((y || {}).c || null);
const lgDiffers = () => { const a = LG.st.g, b = LG.st.rendered || {}; return [...new Set([...Object.keys(a), ...Object.keys(b)])].some(k => k !== "~z" && !lgSame(a[k], b[k])); };
// a graphic moved or trimmed on the timeline, or deleted, is shown that way at once (the owner 2026-11-10: "i cant change place or trim it.
// even when i do the video is still showing the old preview"): the composition plays it at its new times; the edit still goes to Claude
function lgTimed() {
  const m = new Map(); if (!LG.st.comp) return m;
  for (const e of (S.man && S.man.events) || []) { const o = askOf(e); if (!o.remove && !(o.move && o.move.to)) continue; const els = lgOwn(e); if (!els) continue; const k = lgSafe(e.slot || e.id);
    if (o.remove) m.set(k, { e, els, el: els.join(","), gone: true, was: { t0: e.t0, t1: e.t1 } });
    else if (o.move.to.t0 != null) m.set(k, { e, els, el: els.join(","), was: { t0: e.t0, t1: e.t1 }, now: { t0: +o.move.to.t0, t1: +o.move.to.t1 } }); }
  return m;
}
// the moment of the built graphic to show at t when it now runs now.t0..now.t1: it comes in at the new start, holds, and goes out at the new end
function lgLocal(x, t) { const OUT = Math.min(0.35, (x.was.t1 - x.was.t0) / 3); if (t > x.now.t1 - OUT) return x.was.t1 - (x.now.t1 - t); return Math.min(x.was.t0 + (t - x.now.t0), x.was.t1 - OUT); }
const tmDiffer = () => { const a = LG.st.tm || {}, r = (LG.st.rendered || {})["~tm"] || {}; return [...new Set([...Object.keys(a), ...Object.keys(r)])].some(k => !a[k] || !r[k] || Math.abs(a[k].t0 - r[k].t0) > 0.005 || Math.abs(a[k].t1 - r[k].t1) > 0.005); };
const zNorm = z => JSON.stringify(Object.keys(z || {}).sort().map(k => [k, Object.keys(z[k] || {}).sort().filter(q => !/^o(a|b|t0|dur)$/.test(q)).map(q => [q, typeof z[k][q] === "number" ? Math.round(z[k][q] * 1000) / 1000 : z[k][q]])]));
const zSame = (a, b) => zNorm(a) === zNorm(b);
// removed on the timeline (pending or with Claude): hidden at once while it would be on screen (the owner 2026-11-21: "cant edit anything live")
const lgGone = () => (S.man && S.man.events || []).filter(e => e && !isSound(e) && e.type !== "cut" && askOf(e).remove);
const lgWanted = () => LG.ready && !!LG.st.comp && lgMain() && !D.cmp && S.version === "edited" && (lgGone().length > 0 || Object.keys(LG.st.off || {}).length > 0 || !!LG.drag || !!LG.zDrag || !!LG.tlDrag || lgDiffers() || !zSame(LG.st.z, (LG.st.rendered || {})["~z"]) || lgTimed().size > 0 || wordsDiffer() || tmDiffer() || kDiffer() || Object.keys(LG.st.tr || {}).length > 0 || !!(EX.slipWanted && EX.slipWanted()));
// how long a removed piece stays hidden: its own time, and for a picture, B-roll, graphic or layout piece 0.25 s either side too
// (its own entrance or exit can run past its listed times); never into another live piece that uses the same elements; a
// caption keeps to its own time (the next caption shares its elements)
function lgGoneWin(e) {
  if (e.type === "caption" || e.type === "cut") return [e.t0 - 0.02, e.t1 + 0.02];
  const els = lgEls(e) || [], pad = 0.25; let a = e.t0 - pad, b = e.t1 + pad;
  for (const y of (S.man && S.man.events) || []) { if (!y || y === e || askOf(y).remove) continue; const ye = lgEls(y); if (!ye || !ye.some(x => els.includes(x))) continue;
    if (y.t1 <= e.t0 && y.t1 > a) a = y.t1; if (y.t0 >= e.t1 && y.t0 < b) b = y.t0; }
  return [Math.min(a, e.t0 - 0.02), Math.max(b, e.t1 + 0.02)];
}
// the composition's own size (the owner 2026-11-27: "it turns to black when i move it"). The render engine gives the page its frame size;
// a page whose root is "height:100%" of a body with no height collapses to 0 px in the player, and everything on it is clipped
function lgFrameSize(doc) {
  try {
    const r = doc.querySelector("[data-composition-id][data-width]"), W = +(r && r.dataset.width) || LG.st.w || 1920, H = +(r && r.dataset.height) || LG.st.h || 1080;
    const s = doc.createElement("style"); s.id = "clyp-live-size";
    s.textContent = `html,body{width:${W}px;height:${H}px}` + (r && r.id ? `#${CSS.escape(r.id)}{width:${W}px;height:${H}px}` : "");
    (doc.head || doc.documentElement).append(s);
  } catch {}
}
function lgDrop() { if (LG.raf) { cancelAnimationFrame(LG.raf.a); clearTimeout(LG.raf.b); } LG.raf = 0; const ov = $("#lgStage"); if (ov) ov.remove(); LG.fr = null; LG.at = -1; LG.css = ""; }
function lgHide() { const ov = $("#lgStage"); if (!ov) return; ov.classList.remove("on"); try { LG.fr.contentDocument.querySelectorAll("video,audio").forEach(v => v.pause()); } catch {} }
function lgEnsure() {
  const st = $("#stage"); if (!st) return null; let ov = $("#lgStage");
  if (ov && ov.dataset.p === S.id) return ov; if (ov) ov.remove();
  const W = LG.st.w || 1920, H = LG.st.h || 1080;
  ov = document.createElement("div"); ov.id = "lgStage"; ov.dataset.p = S.id;
  const fr = document.createElement("iframe"); fr.tabIndex = -1; fr.title = ""; fr.src = `/aurai/live/${encodeURIComponent(S.id)}/comp/index.html?r=${LG.st.rev}&live=1` + (EX.compBust ? `&b=${EX.compBust}` : "");
  const fit = () => Object.assign(fr.style, { width: W + "px", height: H + "px", transform: `scale(${st.clientWidth / W})` }); fit();
  LG.loadedG = JSON.parse(JSON.stringify(LG.st.g)); LG.loadedZ = JSON.parse(JSON.stringify(LG.st.z || {})); LG.zKey = ""; LG.zH = null; LG.zDoc = null; LG.css = ""; LG.at = -1;
  LG.idx = null; LG.capEls = null; LG.bind = {}; LG.autoTry = null; LG.cam = undefined; LG.tmFr = JSON.parse(JSON.stringify(LG.st.tm || {}));     // the page loads with the saved block times in it
  fr.onload = () => { try { fr.contentDocument.querySelectorAll("video,audio").forEach(v => { v.muted = true; v.preload = "auto"; }); } catch {} LG.at = -1; LG.kKey = ""; LG.idx = null; LG.capEls = null; LG.cam = undefined; paintInspect(); if ((S.man.events || []).some(e => e.type === "layout")) renderTimeline(); lgKick(); };
  ov.append(fr); st.append(ov); LG.fr = fr;
  if (!lgEnsure.ro) { lgEnsure.ro = new ResizeObserver(() => { const f = $("#lgStage iframe"); if (f) f.style.transform = `scale(${st.clientWidth / parseFloat(f.style.width)})`; }); lgEnsure.ro.observe(st); }
  return ov;
}
// the sizes, as one style in the composition page (after its own block, so it wins)
function lgCss(hide) {
  const ids = new Set([...Object.keys(LG.loadedG), ...Object.keys(LG.st.g), ...(LG.drag ? [LG.drag.id] : [])]); let css = "";
  for (const id of ids) { const ev = lgEv(id), x = LG.st.g[id] || {}, dr = LG.drag && LG.drag.id === id ? LG.drag : null;
    const els = (dr && dr.els) || (ev && lgEls(ev)) || (x.els && x.els.length ? x.els : LG.st.els.includes(id) ? [id] : null); if (!els) continue;
    const o = els.length === 1 ? (dr && dr.o) || x.o : null, d = lgPos(id);
    if (lgSize(id) !== 1 || d[0] || d[1]) css += `${els.map(i => "#" + i).join(",")}{scale:${lgSize(id)} !important;translate:${d[0]}px ${d[1]}px !important;${o ? `transform-origin:${o[0]}px ${o[1]}px !important` : ""}}`;
    for (const [i, q] of Object.entries(lgCrop(id) || {})) css += `#${i}{clip-path:inset(${q[0]}px ${q[1]}px ${q[2]}px ${q[3]}px) !important}`; }
  for (const el of hide || []) css += `${String(el).split(",").map(i => "#" + i).join(",")}{opacity:0 !important}`;
  return css;
}
function lgStyle(doc, hide, memo) {
  const css = lgCss(hide), m = memo || LG; if (css === m.css) return; m.css = css; let t = doc.getElementById("clyp-lg-live");
  if (!t) { t = doc.createElement("style"); t.id = "clyp-lg-live"; (doc.body || doc.documentElement).append(t); } t.textContent = css;
}
// ---------- a graphic moved onto the person (the owner 2026-12-05: "i tried moving around the motion but it disappear when i move it"). A template
// can draw a graphic behind its cut-out of the person (Depth UI: fBehind, the .webm cut-out, fFront): dragged onto the body it went
// behind it and only the empty box stayed on the video. While it is dragged it is drawn in front of the cut-out; let go, it stays in
// front (g[id].f = 1) when the person covers a fifth of it or more. tools/live_graphics.py makes the same move for Export (clyp-live-front)
const lgCutVids = doc => [...doc.querySelectorAll("video")].filter(v => /\.webm(\?|#|$)/i.test(v.getAttribute("src") || ""));
const lgZ = n => parseInt(n.ownerDocument.defaultView.getComputedStyle(n).zIndex) || 0;
function lgCutAbove(el, v) {                                               // cut-out v is drawn above el: {a: el's layer, b: the cut-out's, P: their box}
  let a = el; while (a.parentElement && !a.parentElement.contains(v)) a = a.parentElement; const P = a.parentElement; if (!P || a.contains(v)) return null;
  let b = v; while (b.parentElement !== P) b = b.parentElement;
  return lgZ(b) > lgZ(a) || (lgZ(b) === lgZ(a) && (a.compareDocumentPosition(b) & 4)) ? { a, b, P } : null;
}
function lgFrontLayer(el, v) {                                             // the layer drawn above cut-out v with el's layer's box (made when there is none)
  const c = lgCutAbove(el, v); if (!c) return null; const { a, b, P } = c, ra = a.getBoundingClientRect(), zb = lgZ(b);
  const same = r => Math.abs(r.left - ra.left) < 2 && Math.abs(r.top - ra.top) < 2 && Math.abs(r.width - ra.width) < 2 && Math.abs(r.height - ra.height) < 2;
  let L = [...P.children].find(n => n !== a && n !== b && n.tagName !== "VIDEO" && !n.querySelector("video") && lgZ(n) > zb && same(n.getBoundingClientRect()));
  if (!L) { L = a.cloneNode(false); L.id = "clyp-front-" + (a.id || "l"); L.style.zIndex = String(zb + 1); P.append(L); }
  return L;
}
// where cut-out v draws the person now: (x, y) in page pixels -> true where it is solid (one small copy of its frame, read once)
function lgOpaque(v) {
  if (!v || v.readyState < 2 || !v.videoWidth) return null;
  try { const vw = v.videoWidth, vh = v.videoHeight, k = Math.min(1, 180 / vw), c = document.createElement("canvas"); c.width = Math.max(1, Math.round(vw * k)); c.height = Math.max(1, Math.round(vh * k));
    const x = c.getContext("2d", { willReadFrequently: true }); x.drawImage(v, 0, 0, c.width, c.height); const d = x.getImageData(0, 0, c.width, c.height).data;
    const r = v.getBoundingClientRect(), fit = v.ownerDocument.defaultView.getComputedStyle(v).objectFit; let sx = r.width / vw, sy = r.height / vh;
    if (fit === "cover") sx = sy = Math.max(sx, sy); else if (fit === "contain" || fit === "scale-down") sx = sy = Math.min(sx, sy);
    const ox = (r.width - vw * sx) / 2, oy = (r.height - vh * sy) / 2;
    return (px, py) => { const X = Math.floor((px - r.left - ox) / sx * k), Y = Math.floor((py - r.top - oy) / sy * k); return X >= 0 && Y >= 0 && X < c.width && Y < c.height && d[(Y * c.width + X) * 4 + 3] > 128; };
  } catch { return null; }
}
// the cut-out of the person drawn only while it shows the same moment as the camera under it: while either one seeks or they are
// more than a frame and a half apart it is hidden, so the face is never seen twice (the owner 2026-12-05: "double face" on transitions)
function lgCutSync(doc, dr) {
  const cuts = lgCutVids(doc); if (!cuts.length) return;
  const vids = [...doc.querySelectorAll("video")].filter(v => !cuts.includes(v));
  for (const c of cuts) {
    const mates = vids.filter(v => v.dataset.start === c.dataset.start && v.dataset.duration === c.dataset.duration);
    const dc = dr.get(c), off = dc !== undefined && mates.length > 0 && mates.some(m => { const dm = dr.get(m); return dm !== undefined && !(Math.abs(dc - dm) <= (video.paused ? 0.025 : 0.05)); });
    if (off && !c.__clypHid) { c.style.setProperty("visibility", "hidden", "important"); c.__clypHid = 1; }
    else if (!off && c.__clypHid) { c.style.removeProperty("visibility"); c.__clypHid = 0; }
  }
}
const lgGEls = id => { const ev = lgEv(id), x = LG.st.g[id] || {}; return (ev && lgEls(ev)) || (x.els && x.els.length ? x.els : LG.st.els.includes(id) ? [id] : []); };
function lgFrontApply(doc) {                                               // the pieces wanted in front go there; the rest back home
  if (LG.fDoc !== doc) { LG.fDoc = doc; LG.fHome = new Map(); }
  const H = LG.fHome, want = new Set(), cuts = lgCutVids(doc); if (!cuts.length && !H.size) return;
  for (const [id, x] of Object.entries(LG.st.g || {})) if (x && x.f) for (const i of lgGEls(id)) want.add(i);
  if (LG.drag) for (const i of LG.drag.els || []) want.add(i);
  for (const i of want) { if (H.has(i)) continue; const el = doc.getElementById(i); if (!el) continue;
    for (const v of cuts) { const L = lgFrontLayer(el, v); if (L) { H.set(i, { p: el.parentElement, n: el.nextSibling, v }); L.append(el); break; } } }
  for (const [i, h] of [...H]) { if (want.has(i)) continue; H.delete(i); const el = doc.getElementById(i); if (!el) continue;
    if (h.n && h.n.parentNode === h.p) h.p.insertBefore(el, h.n); else h.p.append(el); }
}
function lgCovered(els) {                                                  // how much of these pieces (brought in front) the person would cover, 0..1
  try { const doc = LG.fr.contentDocument, win = doc.defaultView, H = LG.fHome || new Map(); let n = 0, k = 0;
    for (const i of els || []) { const h = H.get(i), el = doc.getElementById(i); if (!h || !el) continue; const op = lgOpaque(h.v); if (!op) continue;
      for (const x of [el, ...el.querySelectorAll("*")]) { const cs = win.getComputedStyle(x); if (+cs.opacity < 0.05 || cs.visibility === "hidden" || cs.display === "none") continue;
        for (const r of lgInk(x, win)) { if (r.width < 2 || r.height < 2) continue;
          for (let gy = 0; gy < 4; gy++) for (let gx = 0; gx < 4; gx++) { n++; if (op(r.left + (gx + 0.5) * r.width / 4, r.top + (gy + 0.5) * r.height / 4)) k++; } } } }
    return n ? k / n : 0; } catch { return 0; }
}
// the renderer shows a timed piece (class "clip") only from its data-start to its end (hyperframes-core: "the runtime already hides
// timed clips"); the player does the same, so a text with no animation of its own (a Montage title) shows and hides on time, moved or trimmed too
function lgClipVis(doc, t) {
  if (LG.clipsDoc !== doc) {
    LG.clipsDoc = doc;
    LG.clips = [...doc.querySelectorAll(".clip[data-start]")].filter(n => { let k = 0; for (let y = n.parentElement; y; y = y.parentElement) if (y.hasAttribute && y.hasAttribute("data-composition-id")) k++; return k === 1 && !n.hasAttribute("data-composition-id"); })
      .map(n => { const a = +n.dataset.start, b = n.dataset.end != null ? +n.dataset.end : n.dataset.duration != null ? a + +n.dataset.duration : NaN; return [n, a, b]; })
      .filter(x => isFinite(x[1]) && isFinite(x[2]) && x[2] > x[1]);
  }
  for (const [n, a, b] of LG.clips) { const v = t >= a - 0.001 && t < b ? "" : "hidden"; if (n.style.visibility !== v) n.style.visibility = v; }
}
function lgTick() {
  LG.raf = 0; const want = lgWanted(), need = want || lgPickable();
  if (!want) lgHide(); if (!need) { lgGhosts(new Map(), 0); return lgBox(); }
  const ov = lgEnsure(); if (!ov) return; const fr = LG.fr;
  try {
    const w = fr.contentWindow, doc = fr.contentDocument, tl = w && w.__timelines && w.__timelines.main, t = video.currentTime;
    if (tl && doc && doc.readyState !== "loading") {
      const timed = lgTimed(), hide = [];
      for (const x of timed.values()) if (t >= x.was.t0 - 0.05 && t <= x.was.t1 + 0.05 && ![...timed.values()].some(y => y !== x && y.el === x.el && y.now && t >= y.now.t0 && t <= y.now.t1)) hide.push(x.el);
      for (const e of lgGone()) { const w = lgGoneWin(e); if (t >= w[0] && t < w[1]) { const els = lgEls(e); if (els) hide.push(...els); } }
      for (const [id, o] of Object.entries(LG.st.off || {})) { const e = evById(id), f = e ? tmFwd(e) : (a => a); if ((o.wins || []).some(w => t >= f(w[0]) && t < f(w[1]))) hide.push(...o.els); }   // pieces deleted live (Split / Delete)
      if (!doc.getElementById("clyp-live-size")) lgFrameSize(doc);
      lgStyle(doc, hide); lgFrontApply(doc); lgZoomApply(tl); lgWordsApply(doc); lgColApply(doc); lgClipVis(doc, t); trApply(w, doc, tl);
      if (Math.abs(t - LG.at) > 0.001 || !video.paused) { tl.seek(t, false); LG.at = t; }
      lgGhosts(timed, t); lgBox();
      let ready = true; if (want && EX.slipFrame) EX.slipFrame(doc);          // B-roll slid on the timeline: its new piece, its new in-point
      const vDr = new Map();                                                  // each page video: how far off the player's clock (Infinity while it seeks)
      if (want || video.paused) for (const v of doc.querySelectorAll("video")) {     // paused: kept on this frame even while hidden, so it shows at once
        const lt = t - (+v.dataset.start || 0) + (+v.dataset.mediaStart || +v.dataset.playbackStart || 0); v.muted = true; if (v.readyState < 2) ready = false;
        if (v.__sk && !v.seeking) { v.__lat = Math.min(1, 0.5 * (v.__lat || 0.15) + 0.5 * (performance.now() - v.__sk) / 1000); v.__sk = 0; }   // how long its seeks take
        if (video.paused) { if (!v.paused) v.pause(); if (Math.abs(v.currentTime - lt) > 0.015 && !v.seeking) v.currentTime = Math.max(0, lt); }   // within half a frame: camera and cut-out on one frame
        // playing: kept on the player's clock by a small change of speed (up to 20 %), a jump only when it is a quarter second out.
        // Each jump lands the camera and the cut-out of the person at different moments (the head showed twice at every cut, the owner 2026-12-05)
        // A jump aims where the player will be once it lands: the cut-out (.webm) takes longer to seek than a quarter second, so a
        // jump to "now" landed late, jumped again, and the face stayed frozen over the camera (the owner 2026-12-05, after a transition's Play it)
        else { if (v.paused) v.play().catch(() => {}); const dr = v.currentTime - lt, base = video.playbackRate;
          if (Math.abs(dr) > 0.25 && !v.seeking) { v.__sk = performance.now(); v.currentTime = Math.max(0, lt + (v.__lat || 0.15) * base); if (v.playbackRate !== base) v.playbackRate = base; }
          else { const r = base > 0 && Math.abs(dr) > 0.01 ? base * (1 - Math.max(-0.2, Math.min(0.2, dr * 2))) : base; if (Math.abs(v.playbackRate - r) > 0.004) v.playbackRate = r; } }
        vDr.set(v, v.seeking ? Infinity : v.currentTime - lt);
      }
      lgCutSync(doc, vDr);
      if (!want) { lgKick(); return; }
      if (ready) ov.classList.add("on");
      // a removed piece is due and the live page isn't showing yet (it reloads after an edit): wait a beat rather than let the
      // finished video show it (the owner 2026-11-26: "glitch picture popping off ... even i remove it")
      if (!ov.classList.contains("on") && !video.paused && lgGone().some(e => { const w = lgGoneWin(e); return t >= w[0] - 0.3 && t < w[1]; })) { LG.stall = performance.now(); video.pause(); }
      else if (LG.stall && ov.classList.contains("on")) { const st = LG.stall; LG.stall = 0; if (performance.now() - st < 4000) video.play().catch(() => {}); }
      if (LG.drag && !LG.drag.o) { const o = lgOrigin(LG.drag.id); if (o) { LG.drag.o = o; LG.css = ""; } }
    }
  } catch {}
  lgKick();
}
// the next frame, or 60 ms when frames are held back (a page in the background still keeps the picture in step)
EX.lgKick = () => lgKick();
EX.lgEls = e => lgEls(e); EX.lgGoneWin = e => lgGoneWin(e);      // for the frame-by-frame check (clyp-livecheck.js)
EX.lgHitAt = (x, y) => lgReady() ? lgHit(x, y) : null; EX.lgBoundsOf = e => lgBounds(e);      // for the click and box checks (stage pixels in, page pixels out)
EX.lgReload = () => { EX.compBust = Date.now(); lgDrop(); lgKick(); };     // the composition's page changed on disk (a B-roll moved, trimmed, swapped or added)
function lgKick() { if (LG.raf) return; const go = () => { if (!LG.raf) return; cancelAnimationFrame(LG.raf.a); clearTimeout(LG.raf.b); LG.raf = 0; lgTick(); }; LG.raf = { a: requestAnimationFrame(go), b: setTimeout(go, 60) }; }
["play", "pause", "seeked", "ratechange"].forEach(k => video.addEventListener(k, lgKick));
// where the graphic grows from: the middle of what is visible of it now, in its own pixels (measured once, then kept)
function lgOrigin(id) {
  const x = LG.st.g[id]; if (x && x.o) return x.o;
  try {
    const ev = lgEv(id), els = ev && lgEls(ev); if (!els || els.length !== 1) return null; const doc = LG.fr.contentDocument, win = doc.defaultView, el = doc.getElementById(els[0]); if (!el) return null;
    if (Math.abs(LG.at - video.currentTime) > 0.05 || doc.readyState === "loading") return null;              // not at this moment yet
    el.style.setProperty("scale", "1", "important"); const W = LG.st.w || 1920, H = LG.st.h || 1080, er = el.getBoundingClientRect();
    const seen = n => { for (let y = n; y && y !== doc.body; y = y.parentElement) { const cs = win.getComputedStyle(y); if (cs.display === "none" || cs.visibility === "hidden" || +cs.opacity < 0.05) return false; } return true; };
    let a = [Infinity, Infinity, -Infinity, -Infinity];
    for (const n of [el, ...el.querySelectorAll("*")]) { const r = n.getBoundingClientRect(); if (r.width < 2 || r.height < 2 || r.width * r.height > 0.6 * W * H || !seen(n)) continue;      // the pieces, not the full-frame boxes they sit in
      const b = [Math.max(0, r.left), Math.max(0, r.top), Math.min(W, r.right), Math.min(H, r.bottom)]; if (b[2] <= b[0] || b[3] <= b[1]) continue;
      a = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]; }
    el.style.removeProperty("scale"); if (!isFinite(a[0])) return null;
    return [Math.round(((a[0] + a[2]) / 2 - er.left) * 10) / 10, Math.round(((a[1] + a[3]) / 2 - er.top) * 10) / 10];
  } catch { try { LG.fr.contentDocument.getElementById(lgEl(lgEv(id))).style.removeProperty("scale"); } catch {} return null; }
}
// ---------- live zooms. A style zooms the camera by setting its scale on the composition's timeline at that moment (a set, or a
// zoom over a few seconds). A zoom changed here goes on that same timeline after the style's own (it wins): seen at once in the live
// layer, saved in live-graphics.json z, written into the composition by tools/live_graphics.py for every render
function zoomFind(e) {
  let w = null, tl = null; try { w = LG.fr.contentWindow; tl = w.__timelines && w.__timelines.main; } catch {} if (!tl || !tl.getChildren) return null;
  const at = k => { let t = k.startTime(), p = k.parent; while (p && p !== tl) { t += p.startTime(); p = p.parent; } return t; }, isMine = k => { for (let p = k; p && p !== tl; p = p.parent) if (p.data === "clypz") return true; return false; };
  let best = null;
  for (const k of tl.getChildren(true, true, false)) {
    if (isMine(k) || !k.vars || k.vars.scale == null || isNaN(+k.vars.scale) || typeof k.targets !== "function") continue;
    const el = k.targets()[0]; if (!el || !el.id || !(el.tagName === "VIDEO" || (el.querySelector && el.querySelector("video")))) continue;   // the camera, not a graphic
    const t = at(k), d = Math.abs(t - e.t0); if (d > 0.15) continue; if (!best || d < best.d) best = { d, k, el, t };
  }
  if (!best) return null; const k = best.k, b = +k.vars.scale, sa = k.vars.startAt && k.vars.startAt.scale; let a = sa != null && !isNaN(+sa) ? +sa : b;
  if (sa == null && k.duration() > 0) try { const was = tl.time(); tl.seek(Math.max(0, best.t - 0.001), false); a = +w.gsap.getProperty(best.el, "scale") || b; tl.seek(was, false); LG.at = -1; } catch {}
  return { sel: "#" + best.el.id, t0: Math.round(best.t * 1000) / 1000, dur: Math.round(k.duration() * 1000) / 1000, a: Math.round(a * 1000) / 1000, b: Math.round(b * 1000) / 1000 };
}
function lgZoomApply(tl) {                                                 // the zooms as they are now, on the live layer's timeline (v2/clyp-zoom.js, as Export)
  const w = LG.fr && LG.fr.contentWindow; if (!w) return;
  const cur = { ...(LG.st.z || {}), ...(LG.zDrag ? { [LG.zDrag.k]: LG.zDrag.z } : {}) }, want = Object.values(cur);
  const key = JSON.stringify(want); if (key === LG.zKey && LG.zDoc === w.document) return;
  if (!zInject(w)) return; if (LG.zH && LG.zDoc === w.document) LG.zH.undo(); LG.zKey = key; LG.zDoc = w.document;
  try { LG.zH = w.clypZooms(w.document, tl, want); } catch (er) { LG.zH = null; console.warn("zooms", er); }
  LG.at = -1;
}
function zInject(w) {                                                       // the live page gets the shared zoom functions once
  try { if (!w.clypZooms) { if (!window.clypZooms) return false; const sc = w.document.createElement("script"); sc.textContent = window.clypZooms.toString() + "\n" + window.clypZoomCam.toString(); (w.document.head || w.document.documentElement).append(sc); } return !!w.clypZooms; } catch { return false; }
}
// a template's own zoom, the way it is now: its saved change, else read from the live page. oa/ob/ot0/odur = as the style built it
function zEntry(e) {
  const k = lgKey(e), sv = (LG.st.z || {})[k];
  if (sv) return { k, z: { ...sv, oa: sv.oa ?? sv.a, ob: sv.ob ?? sv.b, ot0: sv.ot0 ?? sv.t0, odur: sv.odur ?? sv.dur } };
  const o = zoomFind(e); return o ? { k, z: { ...o, oa: o.a, ob: o.b, ot0: o.t0, odur: o.dur } } : null;
}
const zAsBuilt = z => Math.abs(z.a - z.oa) < 0.004 && Math.abs(z.b - z.ob) < 0.004 && Math.abs(z.t0 - z.ot0) < 0.005 && !z.ease && z.ox == null && z.oy == null && !z.del;
const zGone = e => !!((LG.st.z || {})[lgKey(e)] || {}).del;
function zPut(k, z) { op(() => { const o = { ...(LG.st.z || {}) }; if (zAsBuilt(z)) delete o[k]; else o[k] = z; LG.st.z = o; }); lgKick(); }
function zoomMove(e, tt) {                                                  // dragged along: the same zoom, later or earlier. Its length is the template's
  const E = zEntry(e), cur = timesOf(e); if (!E) { if (!LG.fr) lgEnsure(); renderTimeline(); return toast(T("The live page is still loading: try again in a moment"), 2400); }
  if (Math.abs((tt.t1 - tt.t0) - (cur.t1 - cur.t0)) > 0.02) { renderTimeline(); return toast(T("A zoom from the template keeps its length: drag it to move it, or drop your own from the Zooms panel"), 3800); }
  const z = E.z, d = tt.t0 - cur.t0; z.t0 = Math.round((z.t0 + d) * 1000) / 1000; z.t1 = Math.round((e.t1 + z.t0 - z.ot0) * 1000) / 1000; zPut(E.k, z); renderTimeline(); paintInspect();
}
function zoomDel(e) {                                                       // Delete: no zoom there (scale 1). Again: as it was
  const E = zEntry(e); if (!E) { if (!LG.fr) lgEnsure(); return toast(T("The live page is still loading: try again in a moment"), 2400); }
  const z = E.z; if (z.del) { delete z.del; z.a = z.oa; z.b = z.ob; } else { z.del = 1; z.a = 1; z.b = 1; }
  zPut(E.k, z); renderTimeline(); paintInspect(); toast(z.del ? T("Zoom removed. Undo brings it back.") : T("Zoom back"), 2200);
}
// where the zoom holds still (the owner 2026-12-04 Zooms panel: "adjust the intensity"; the focus point): click on the frame
function focusPick(z, onSet) {
  const w = document.createElement("div"); w.className = "dField col zmFocus"; w.innerHTML = `<span>${esc(T("Focus point"))} <small>${esc(z.ox == null && z.oy == null ? T("centre") : Math.round(z.ox ?? 50) + "% · " + Math.round(z.oy ?? 50) + "%")}</small></span>`;
  const c = document.createElement("canvas"), vw = video.videoWidth || 16, vh = video.videoHeight || 9; c.width = 192; c.height = Math.round(192 * vh / vw); c.className = "zmPad"; c.title = T("Click where the zoom should hold still");
  const draw = () => { const g = c.getContext("2d"); try { g.drawImage(video, 0, 0, c.width, c.height); } catch { g.fillStyle = "#222"; g.fillRect(0, 0, c.width, c.height); }
    const x = (z.ox ?? 50) / 100 * c.width, y = (z.oy ?? 50) / 100 * c.height; g.strokeStyle = "#fff"; g.lineWidth = 2; g.beginPath(); g.arc(x, y, 7, 0, 7); g.stroke(); g.strokeStyle = "#f59e0b"; g.beginPath(); g.arc(x, y, 3, 0, 7); g.stroke(); };
  draw(); c.onclick = ev => { const r = c.getBoundingClientRect(); onSet(Math.round(clamp((ev.clientX - r.left) / r.width * 100, 0, 100)), Math.round(clamp((ev.clientY - r.top) / r.height * 100, 0, 100))); };
  w.append(c); if (z.ox != null || z.oy != null) w.append(btn("Centre", "ghost", () => onSet(null, null))); return w;
}
function easePick(cur, onSet, built) {
  const w = document.createElement("div"); w.className = "dField col"; w.innerHTML = `<span>${esc(T("Movement"))}</span>`; const r = document.createElement("div"); r.className = "dLine zmEase";
  for (const [id, nm] of [...(built ? [["", "As built"]] : []), ["smooth", "Smooth"], ["snap", "Snap"]]) r.append(btn(nm, (cur || "") === id ? "on" : "ghost", () => onSet(id || undefined)));
  w.append(r); return w;
}
function paintZoom(box, e) {
  const E = zEntry(e); if (!E) { if (!LG.fr) lgEnsure(); return; }       // the composition loads, then this panel paints again (its onload)
  const k = E.k, z = E.z, saved = (LG.st.z || {})[k];
  // the slider is the zoom at its biggest: a slow zoom (1.05 easing to 1.0) keeps its shape, both ends scaled together
  const peak = Math.max(z.oa, z.ob), base = Math.round(peak * 100), cur = Math.round(Math.max(z.a, z.b) * 100), r3 = x => Math.round(x * 1000) / 1000;
  const mk = v => { const f = peak - 1 > 0.004 ? (v / 100 - 1) / (peak - 1) : null; const n = { ...z, a: r3(f == null ? v / 100 : 1 + (z.oa - 1) * f), b: r3(f == null ? v / 100 : 1 + (z.ob - 1) * f) }; delete n.del; return n; };
  const into = () => { const t = video.currentTime, end = z.t0 + Math.max(z.dur, 1); if (t < z.t0 || t > end) { video.pause(); seek(z.t0 + Math.min(0.6, Math.max(z.dur, 1) / 2)); } };
  const w = document.createElement("div"); w.className = "swBox dSizeBox";
  const row = volRow("Zoom", cur, 100, 200, v => v === base ? T("as built") : v + "%", v => { into(); LG.zDrag = { k, z: mk(v) }; lgKick(); }, v => { LG.zDrag = null; zPut(k, mk(v)); }, "dZoom");
  row.querySelector("input").addEventListener("pointerdown", into); w.append(row);
  if (z.dur > 0) w.append(easePick(z.ease, v => { const n = { ...z }; if (v) n.ease = v; else delete n.ease; zPut(k, n); into(); }, true));
  w.append(focusPick(z, (x, y) => { const n = { ...z }; if (x == null) { delete n.ox; delete n.oy; } else { n.ox = x; n.oy = y; n.t1 = n.t1 ?? Math.round((e.t1 + n.t0 - n.ot0) * 1000) / 1000; } zPut(k, n); into(); }));
  const l = document.createElement("div"); l.className = "dLine";
  if (cur !== 100) l.append(btn("No zoom", "", () => { into(); zPut(k, mk(100)); }));
  if (saved) l.append(btn("Back to how it was built", "", () => { op(() => { const o = { ...(LG.st.z || {}) }; delete o[k]; LG.st.z = o; }); lgKick(); renderTimeline(); }));
  if (l.children.length) w.append(l); box.append(w);
}
// ---------- zooms placed by hand (the owner 2026-12-04 asked for a Zooms panel, then the same day: "remove zoom in/out, we will just let ai
// do insted"): the panel is gone, so no new ones are added; any placed before still show on Cuts & zooms, play, and can be changed or deleted.
// Saved in live-graphics.json z ({u: 1, kind, sel, t0, t1, amt, ease, ox, oy}), played by clyp-zoom.js live and in Export.
// Drag one to move it, its ends to trim it, click it for how far in, how it moves and where it holds still; Delete removes it
const ZMK = [["in", "Zoom in"], ["out", "Zoom out"], ["punch", "Punch-in"], ["push", "Slow push"]];
const zmName = k => T((ZMK.find(x => x[0] === k) || [0, "Zoom"])[1]);
const zmOf = s => typeof s === "string" && s.startsWith("zm:") && ((LG.st.z || {})[s.slice(3)] || {}).u ? s.slice(3) : null;
function zmCam() { let w = null, tl = null; try { w = LG.fr.contentWindow; tl = w.__timelines && w.__timelines.main; } catch {} if (!w || !zInject(w)) return null; try { return w.clypZoomCam(w.document, tl); } catch { return null; } }
function zmSet(k, patch) { op(() => { const o = { ...(LG.st.z || {}) }; if (!o[k]) return; o[k] = { ...o[k], ...patch }; for (const q in o[k]) if (o[k][q] === undefined) delete o[k][q]; LG.st.z = o; }); lgKick(); renderTimeline(); paintInspect(); }
function zmRemove(k) { op(() => { const o = { ...(LG.st.z || {}) }; delete o[k]; LG.st.z = o; }); D.trSel = null; lgKick(); renderTimeline(); paint(); toast(T("Zoom removed. Undo brings it back."), 2200); }
function zmPlay(k) { const z = (LG.st.z || {})[k]; if (!z) return; seek(Math.max(0, z.t0 - 0.5)); const end = z.t1 + 0.4; video.play().catch(() => {}); const w = () => { if (video.paused) return; if (video.currentTime >= end) video.pause(); else requestAnimationFrame(w); }; requestAnimationFrame(w); }
function zmDown(ev, b, k, side) {                                          // side: "l" | "r" from a trim handle (the drag starts where the pointer is)
  if (ev.button) return; ev.preventDefault(); ev.stopPropagation(); const z0 = (LG.st.z || {})[k]; if (!z0) return;
  const r = b.getBoundingClientRect(), x = ev.clientX - r.left, edge = r.width >= 18 ? 6 : 0, mode = D.locked || D.trSel !== "zm:" + k ? "pick" : side || (x < edge ? "l" : x > r.width - edge ? "r" : "move");
  const sx = ev.clientX; let moved = false, t0 = z0.t0, t1 = z0.t1;
  const mv = m => { if (mode === "pick") return; const dx = (m.clientX - sx) / S.pps; if (!moved && Math.abs(m.clientX - sx) < 3) return; moved = true; D.drag = true;
    if (mode === "move") { const L = z0.t1 - z0.t0, h = trSnap(z0.t0 + dx, m.altKey); t0 = clamp(h ? h.t : z0.t0 + dx, 0, dur() - L); t1 = t0 + L; guide({ t0, t1, hit: h }); }
    else if (mode === "l") { t0 = clamp(z0.t0 + dx, 0, z0.t1 - 0.3); guide({ t0, t1 }); } else { t1 = clamp(z0.t1 + dx, z0.t0 + 0.3, dur()); guide({ t0, t1 }); }
    b.style.left = t0 * S.pps + "px"; b.style.width = Math.max(10, (t1 - t0) * S.pps) + "px"; };
  const up = () => { removeEventListener("pointermove", mv); removeEventListener("pointerup", up); D.drag = false; guide(null);
    if (!moved) { trPick("zm:" + k); seek(Math.max(0, z0.t0 - 0.3)); return; } zmSet(k, { t0: r2(t0), t1: r2(t1) }); trPick("zm:" + k); };
  addEventListener("pointermove", mv); addEventListener("pointerup", up);
}
function zmDraw() {
  const l = $('.lane[data-lane="cut"]'); if (!l) return; l.querySelectorAll(".zmx,.dHdl.zH").forEach(n => n.remove());
  if (!lgMain() || !LG.st.comp) return; let n = 0;
  for (const [k, z] of Object.entries(LG.st.z || {})) {
    if (!z.u) continue; n++; const w = Math.max(10, (z.t1 - z.t0) * S.pps), b = document.createElement("div"), sel = D.trSel === "zm:" + k;
    b.className = "trx zmx" + (sel ? " sel" : ""); b.dataset.zm = k; b.style.left = z.t0 * S.pps + "px"; b.style.width = w + "px";
    b.title = zmName(z.kind) + "  " + fmt2(z.t0) + " – " + fmt2(z.t1) + " · " + Math.round(z.amt * 100) + "%\n" + T("Drag to move · drag its ends to trim · Delete removes it");
    b.innerHTML = w > 44 ? `<span>${esc(zmName(z.kind))} ${Math.round(z.amt * 100)}%</span>` : ""; b.onpointerdown = ev => zmDown(ev, b, k); l.append(b);
    if (sel && !D.locked) for (const side of ["l", "r"]) { const h = document.createElement("div"); h.className = "dHdl tH zH " + side; h.style.left = (side === "l" ? z.t0 * S.pps - 9 : z.t0 * S.pps + w) + "px"; h.title = T("Drag to trim");
      h.onpointerdown = ev => zmDown(ev, b, k, side); l.append(h); }
  }
}
function paintUZoom(box, k) {
  const z = LG.st.z[k]; stagePreview(null);
  box.innerHTML = `<div class="dHead"><i class="dot" style="background:#d97706"></i><b>${esc(zmName(z.kind))}</b><button type="button" class="timePill" id="dSeek">${fmt2(z.t0)} – ${fmt2(z.t1)}</button><span class="dPill live">${esc(T("Live"))}</span></div>
    <div class="dHint">${esc(T("You see it at once. Export renders it."))}</div><div class="trKinds zmKinds"></div>`;
  $("#dSeek").onclick = () => seek(Math.max(0, z.t0 - 0.3));
  const kb = box.querySelector(".zmKinds"); for (const [id, nm] of ZMK) { const b = btn(nm, z.kind === id ? "on" : "ghost", () => { zmSet(k, { kind: id }); zmPlay(k); }); b.dataset.kind = id; kb.append(b); }
  const into = () => { const t = video.currentTime; if (t < z.t0 || t > z.t1) { video.pause(); seek(z.t0 + Math.min(0.8, (z.t1 - z.t0) / 2)); } };
  const w = document.createElement("div"); w.className = "swBox dSizeBox";
  const row = volRow("How far in", Math.round(z.amt * 100), 102, 200, v => v + "%", v => { into(); LG.zDrag = { k, z: { ...z, amt: v / 100 } }; lgKick(); }, v => { LG.zDrag = null; zmSet(k, { amt: v / 100 }); }, "dZmAmt");
  row.querySelector("input").addEventListener("pointerdown", into); w.append(row);
  if (z.kind !== "punch") w.append(easePick(z.ease, v => { zmSet(k, { ease: v || "smooth" }); zmPlay(k); }, false));
  w.append(focusPick(z, (x, y) => { zmSet(k, { ox: x == null ? undefined : x, oy: y == null ? undefined : y }); into(); }));
  box.append(w);
  const acts = document.createElement("div"); acts.className = "dLine acts"; acts.append(btn("Play it", "", () => zmPlay(k)), btn("Delete", "dDanger", () => zmRemove(k), "Delete key")); box.append(acts);
}
function paintSize(box, e, tt) {
  const id = lgKey(e), pct = Math.round(lgSize(id) * 100), w = document.createElement("div"); w.className = "swBox dSizeBox"; w.id = "dSizeBox";
  const into = () => { const t = video.currentTime; if (t < tt.t0 || t > tt.t1) { video.pause(); seek(Math.min(tt.t1 - 0.05, tt.t0 + Math.min(1.2, (tt.t1 - tt.t0) / 2))); } };
  const row = volRow("Size", pct, 40, 160, v => v === 100 ? T("as built") : v + "%",
    v => { if (!LG.drag) { into(); LG.drag = { id, s: 1, o: null }; } LG.drag.s = v / 100; lgKick();
      if (!LG.drag.o) { const o = lgOrigin(id); if (o) LG.drag.o = o; } },
    v => { const d = LG.drag; LG.drag = null; op(() => { const g = { ...LG.st.g }, x = { ...(g[id] || {}) }, o = (d && d.o) || x.o; if (v === 100) delete x.s; else x.s = v / 100; if (o) x.o = o; x.t0 = e.t0;
      if (x.s == null && !x.d && !x.c) delete g[id]; else g[id] = x; LG.st.g = g; }); lgKick(); }, "dSize");
  row.querySelector("input").addEventListener("pointerdown", into);
  w.append(row);
  if (e.type !== "caption") w.append(btn(LG.cropMode === id ? "Done" : "Crop", LG.cropMode === id ? "dCropOn" : "", () => { LG.cropMode = LG.cropMode === id ? null : id; into(); paint(); lgBox(); }));
  if (LG.st.g[id]) w.append(btn(LG.st.g[id].d || LG.st.g[id].c ? "Back to how it was built" : "Back to the built size", "", () => op(() => { const g = { ...LG.st.g }; delete g[id]; LG.st.g = g; })));
  box.append(w);
}
// ---------- the video is the canvas (the owner 2026-11-10: "every edit on the video should be clickable ... like the text, the motion graphic,
// adjust place etc, like the way editing software work. rn i cant click anything on that video tab"). A click on the picture picks the
// graphic under it (a box with corners shows it); drag it to move it, drag a corner to make it bigger or smaller. Place and size are
// live like the size slider (live-graphics.json, written into the composition, never sent to Claude). A click on nothing plays / pauses
const lgOn = () => LG.ready && !!LG.st.comp && lgMain() && !D.cmp && S.version === "edited";
const lgSelEv = () => { const e = S.sel != null ? evById(S.sel) : null; return e && lgFind(e) ? e : null; };
const lgPickable = () => lgOn() && !!lgSelEv();
// the built graphic's copy at its new times: one more page of the composition with only that graphic in it, seeked to the moment of
// the built graphic that belongs at t (lgLocal)
const GH = new Map();
function lgGhosts(timed, t) {
  const ov = $("#lgStage"), want = new Map([...timed].filter(([, x]) => x.now));
  for (const [k, g] of GH) if (!want.has(k) || !ov || !ov.contains(g.fr)) { g.fr.remove(); GH.delete(k); }
  if (!ov) return; const W = LG.st.w || 1920, H = LG.st.h || 1080, sc = $("#stage").clientWidth / W;
  for (const [k, x] of want) {
    let g = GH.get(k);
    if (!g) { const fr = document.createElement("iframe"); fr.className = "lgGhost"; fr.tabIndex = -1; fr.title = ""; fr.src = `/aurai/live/${encodeURIComponent(S.id)}/comp/index.html?r=${LG.st.rev}&live=1&ghost=${encodeURIComponent(x.el)}`;
      g = { fr, el: x.el, ready: false, css: "" }; fr.onload = () => { try { lgIsolate(fr.contentDocument, x.els); g.ready = true; } catch {} lgKick(); }; ov.append(fr); GH.set(k, g); }
    Object.assign(g.fr.style, { width: W + "px", height: H + "px", transform: `scale(${sc})` });
    const inside = t >= x.now.t0 && t <= x.now.t1; g.fr.classList.toggle("on", g.ready && inside); if (!g.ready || !inside) continue;
    try { const w = g.fr.contentWindow, doc = g.fr.contentDocument, tl = w.__timelines && w.__timelines.main, lt = lgLocal(x, t); lgStyle(doc, [], g); lgColApply(doc, g);
      if (tl && (Math.abs(lt - (g.at ?? -1)) > 0.001 || !video.paused)) { tl.seek(lt, false); g.at = lt; }
      for (const v of doc.querySelectorAll(x.els.map(i => `#${i} video`).join(","))) { const vt = lt - (+v.dataset.start || 0); v.muted = true; if (Math.abs(v.currentTime - vt) > 0.08 && !v.seeking) v.currentTime = Math.max(0, vt); }
    } catch {}
  }
}
function lgIsolate(doc, ids) {                                             // everything but that graphic's pieces (and the frame's own ground) out of sight
  const els = ids.map(i => doc.getElementById(i)).filter(Boolean); if (!els.length) return; const keep = n => els.some(el => n.contains(el) || el.contains(n));
  doc.querySelectorAll("video,audio").forEach(v => { if (!keep(v)) { v.pause(); v.removeAttribute("src"); v.load(); } });
  for (const el of els) for (let n = el; n && n.parentElement; n = n.parentElement) { n.parentElement.setAttribute("data-clyp-up", ""); for (const sib of n.parentElement.children) if (!keep(sib) && !/^(SCRIPT|STYLE|LINK)$/.test(sib.tagName)) sib.setAttribute("data-clyp-off", ""); }
  const st = doc.createElement("style"); st.textContent = "html,body,[data-clyp-up]{background:transparent !important;box-shadow:none !important}[data-clyp-off]{opacity:0 !important;visibility:hidden !important}"; (doc.head || doc.documentElement).append(st);
}
// what is visible of a graphic now, in the composition's own pixels: the pieces, not the full-frame boxes they sit in
// how much bigger a piece is drawn than its own pixels (a piece with no size of its own, a holder of other pieces: from its transform)
function lgScaleOf(el) {
  const R = el.getBoundingClientRect(); if (el.offsetWidth && el.offsetHeight) return [R.width / el.offsetWidth, R.height / el.offsetHeight];
  const cs = el.ownerDocument.defaultView.getComputedStyle(el); let m = 1; try { const M = new DOMMatrixReadOnly(cs.transform === "none" ? undefined : cs.transform); m = Math.hypot(M.a, M.b) || 1; } catch {}
  const s = cs.scale && cs.scale !== "none" ? parseFloat(cs.scale) || 1 : 1; return [m * s, m * s];
}
// what a piece really draws, in page pixels: its letters (not the wide box they sit in), its pictures, and any box that has a colour,
// a border or a shadow. A caption box can span the whole frame while its word is a third of it (the owner 2026-11-27: the "self-worth"
// box sat on the heart, and a click on the heart picked the caption)
function lgInk(n, win) {
  const out = [], cs = win.getComputedStyle(n), doc = n.ownerDocument;
  if (/^(IMG|CANVAS|VIDEO|svg|SVG|PICTURE)$/.test(n.tagName) || cs.backgroundImage !== "none" || (cs.backgroundColor && !/^(transparent|rgba\(0, 0, 0, 0\))$/.test(cs.backgroundColor))
    || (cs.boxShadow && cs.boxShadow !== "none") || ["Top", "Right", "Bottom", "Left"].some(s => parseFloat(cs["border" + s + "Width"]) > 0 && cs["border" + s + "Style"] !== "none")) out.push(n.getBoundingClientRect());
  for (const x of n.childNodes) if (x.nodeType === 3 && x.textContent.trim()) { const r = doc.createRange(); r.selectNodeContents(x); for (const q of r.getClientRects()) if (q.width > 0 && q.height > 0) out.push(q); }
  return out;
}
function lgBounds(e, noCrop) {
  const tk = lgSafe(e.slot || e.id), k = lgKey(e), g = GH.get(tk), fr = g && g.fr.classList.contains("on") ? g.fr : LG.fr; if (!fr) return null;
  try { const doc = fr.contentDocument, win = doc.defaultView, own = (lgOwn(e) || []).map(i => doc.getElementById(i)).filter(Boolean); if (!own.length) return null;
    if (!doc.getElementById("clyp-live-size")) lgFrameSize(doc);
    if (fr === LG.fr && lgTimed().has(tk)) return null;                   // moved or deleted: only its new copy has a box
    const W = LG.st.w || 1920, H = LG.st.h || 1080, sc = lgSize(k);           // a full-frame box made smaller is still a full-frame box
    const seen = n => { for (let y = n; y && y !== doc.body; y = y.parentElement) { const cs = win.getComputedStyle(y); if (cs.display === "none" || cs.visibility === "hidden" || +cs.opacity < 0.05) return false; } return true; };
    let a = [Infinity, Infinity, -Infinity, -Infinity]; const cr = noCrop ? {} : lgCrop(k) || {};
    for (const el of own) { const q = cr[el.id]; let clip = null;                       // cropped: only what is left of it
      if (q) { const R = el.getBoundingClientRect(), [kx, ky] = lgScaleOf(el); clip = [R.left + q[3] * kx, R.top + q[0] * ky, R.right - q[1] * kx, R.bottom - q[2] * ky]; }
     const words = CAP.has(e.type) ? [...el.querySelectorAll("*")].filter(n => !n.childElementCount && n.textContent.trim()) : null;   // a caption: its words, not its wide box
     const add = (r, n) => { if (r.width < 2 || r.height < 2 || (e.type !== "camera" && r.width * r.height / (sc * sc) > 0.6 * W * H) || !seen(n)) return;
      let b = [Math.max(0, r.left), Math.max(0, r.top), Math.min(W, r.right), Math.min(H, r.bottom)]; if (clip) b = [Math.max(b[0], clip[0]), Math.max(b[1], clip[1]), Math.min(b[2], clip[2]), Math.min(b[3], clip[3])]; if (b[2] <= b[0] || b[3] <= b[1]) return;
      a = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]; };
     const list = e.type === "camera" ? [el] : words && words.length ? words : [el, ...el.querySelectorAll("*")];
     if (e.type === "camera") add(el.getBoundingClientRect(), el);
     else for (const n of list) for (const r of lgInk(n, win)) add(r, n); }
    if (!isFinite(a[0]) && e.type !== "camera") for (const el of own) for (const n of [el, ...el.querySelectorAll("*")]) { const r = n.getBoundingClientRect();     // nothing drawn found (a piece painted another way): its boxes
      if (r.width >= 2 && r.height >= 2 && r.width * r.height / (sc * sc) <= 0.6 * W * H && seen(n)) a = [Math.min(a[0], Math.max(0, r.left)), Math.min(a[1], Math.max(0, r.top)), Math.max(a[2], Math.min(W, r.right)), Math.max(a[3], Math.min(H, r.bottom))]; }
    return isFinite(a[0]) ? a : null;
  } catch { return null; }
}
const lgK = () => $("#stage").clientWidth / (LG.st.w || 1920);
function lgBox() {                                                         // the picked graphic's box on the video, with its four corners
  const st = $("#stage"); if (!st) return; let b = $("#dPick"); const e = lgOn() && !D.locked ? lgSelEv() : null;
  if (!e) { if (b) b.remove(); LG.cropMode = null; return selOutline(); }
  selOutline(true);
  if (LG.cropMode && LG.cropMode !== lgKey(e)) LG.cropMode = null;                  // another one picked: out of cropping
  if (b && !video.paused && !LG.drag && performance.now() - (+b.dataset.at || 0) < 90) return;          // playing: it follows ten times a second
  const r = lgBounds(e); if (!r) { if (b) b.classList.add("hidden"); return; }
  if (!b) { b = document.createElement("div"); b.id = "dPick"; b.innerHTML = `<i data-c="nw"></i><i data-c="ne"></i><i data-c="sw"></i><i data-c="se"></i><i data-c="n"></i><i data-c="e"></i><i data-c="s"></i><i data-c="w"></i>`; st.append(b); }
  const k = lgK(); b.classList.remove("hidden"); b.classList.toggle("crop", LG.cropMode === lgKey(e)); b.dataset.at = performance.now(); b.dataset.box = JSON.stringify(r.map(v => v * k));
  Object.assign(b.style, { left: r[0] * k + "px", top: r[1] * k + "px", width: (r[2] - r[0]) * k + "px", height: (r[3] - r[1]) * k + "px" });
}
// anything else picked on the timeline (a caption, a card, a picture, a table: burnt into the render, so not in the composition) gets an
// outline on the video too (the owner 2026-11-12: "when i click these i still dont know which is this, its not selecting on the video").
// Where it sits comes from the pixels: /aurai/selbox (aura-ui/select-box-api.js) compares the render with the original footage.
const SB = new Map(), NOBOX = new Set(["sfx", "music", "cut", "zoom", "mix", "panel", "section", "voice", "camera"]);
const refsOf = e => { const same = (S.man.events || []).filter(x => x.type === e.type && x.id !== e.id && x.t1 - x.t0 >= 0.3), n = same.length;   // 3 of its kind, spread out
  return [0.2, 0.5, 0.8].map(f => same[Math.floor(f * n)]).filter(Boolean).map(x => `${x.t0}:${x.t1}`).join(","); };
function selOutline(off) {
  const st = $("#stage"); if (!st) return; let o = $("#dSelOut"); const hide = () => { if (o) o.classList.add("hidden"); };
  const e = !off && S.sel != null && S.version === "edited" && !D.cmp ? evById(S.sel) : null;
  if (!e || NOBOX.has(e.type) || !(e.t1 > e.t0)) return hide();
  const t = video.currentTime; if (t < e.t0 - 0.03 || t > e.t1 + 0.03) return hide();
  const k = `${e.id}|${e.t0}|${e.t1}|${S.man.version || ""}`, r = SB.get(k);
  if (r === undefined) { SB.set(k, null); fetch(`/aurai/selbox/${encodeURIComponent(S.id)}?t0=${e.t0}&t1=${e.t1}${CAP.has(e.type) ? "&kind=text&ref=" + refsOf(e) : ""}`, { cache: "no-store" }).then(x => x.json())
      .then(j => { SB.set(k, j && j.box ? j.box : false); selOutline(); }).catch(() => SB.set(k, false)); return hide(); }
  if (!r) return hide();
  if (!o) { o = document.createElement("div"); o.id = "dSelOut"; o.innerHTML = "<b></b>"; st.append(o); }
  const W = st.clientWidth, H = st.clientHeight, p = 4;
  Object.assign(o.style, { left: r[0] * W - p + "px", top: r[1] * H - p + "px", width: r[2] * W + 2 * p + "px", height: r[3] * H + 2 * p + "px" });
  o.querySelector("b").textContent = NAMEt(e.type); o.classList.toggle("low", r[1] < 0.06); o.classList.remove("hidden");
}
video.addEventListener("seeked", () => selOutline()); video.addEventListener("timeupdate", () => selOutline());
// a graphic picked on the timeline whose pieces have no id or timing of their own (raw yap 2's hook pictures): the pieces on screen
// now that nothing else claims, the biggest group of one kind (pictures for a picture graphic, words for a text one)
function lgAuto(e) {
  if (!e || NOSIZE.has(e.type) || e.type === "caption" || e.type === "camera" || !LG.st.comp || !LG.fr) return false; const t = video.currentTime, tt = timesOf(e); if (t < tt.t0 || t > tt.t1) return false;
  const tried = LG.autoTry || {}; if (tried.id === e.id && Math.abs(tried.t - t) < 0.25) return false; LG.autoTry = { id: e.id, t };   // not found here: try again only once the playhead moves
  try {
    const doc = LG.fr.contentDocument, win = doc.defaultView, tl = win.__timelines && win.__timelines.main; if (!tl || doc.readyState === "loading") { LG.autoTry = null; return false; }
    tl.seek(t, false); LG.at = t; const ids = new Set(LG.st.els || []), W = LG.st.w || 1920, H = LG.st.h || 1080, taken = new Set();
    for (const o of (S.man && S.man.events) || []) if (o !== e && !NOSIZE.has(o.type)) (lgOwn(o) || []).forEach(i => taken.add(i));
    const seen = n => { for (let y = n; y && y !== doc.body; y = y.parentElement) { const cs = win.getComputedStyle(y); if (cs.display === "none" || cs.visibility === "hidden" || +cs.opacity < 0.05) return false; } return true; };
    const ok = n => { if (!ids.has(n.id) || taken.has(n.id) || /^(VIDEO|AUDIO)$/.test(n.tagName)) return false; const r = n.getBoundingClientRect(); return r.width >= 8 && r.height >= 8 && r.width * r.height < 0.6 * W * H && seen(n); };
    const textE = /^(headline|text|bar)$/.test(e.type), groups = new Map();
    for (const n of doc.querySelectorAll("[id]")) { if (!ok(n) || [...taken].some(i => { const x = doc.getElementById(i); return x && (x.contains(n) || n.contains(x)); })) continue;
      const media = !!n.querySelector("img,video,canvas,svg") || /url\(/.test(win.getComputedStyle(n).backgroundImage || ""); if (media === textE) continue;
      const k = (n.parentElement ? n.parentElement.id || "" : "") + "|" + ((typeof n.className === "string" && n.className.split(/\s+/)[0]) || n.id); (groups.get(k) || groups.set(k, []).get(k)).push(n); }
    const best = [...groups.values()].map(g => g.filter(n => !g.some(m => m !== n && m.contains(n)))).sort((a, b) => b.length - a.length)[0];
    if (!best || !best.length) return false; (LG.bind = LG.bind || {})[lgSafe(e.slot || e.id)] = best.map(n => n.id); setTimeout(paintInspect, 0); return true;
  } catch { return false; }
}
// what is under a point of the video (stage pixels). First the visible piece there: climb to the nearest piece with an id and find
// what on screen now it belongs to (a caption chunk, the hook text, a library beat); a piece nothing claims yet goes to what is on
// screen with no piece (the hook pictures: the clicked picture and its sisters of the same kind become that graphic's pieces)
function lgHit(x, y) {
  const t = video.currentTime, k = lgK(), px = x / k, py = y / k, W = LG.st.w || 1920, H = LG.st.h || 1080;
  const on = ((S.man && S.man.events) || []).filter(e => { if (NOSIZE.has(e.type) || askOf(e).remove) return false; const tt = timesOf(e); return t >= tt.t0 && t <= tt.t1; });
  let under = () => false;                                                 // hidden at that point by the template's cut-out of the person
  try {
    const doc = LG.fr.contentDocument, win = doc.defaultView, ids = new Set(LG.st.els || []);
    const seen = n => { for (let y = n; y && y !== doc.body; y = y.parentElement) { const cs = win.getComputedStyle(y); if (cs.display === "none" || cs.visibility === "hidden" || +cs.opacity < 0.05) return false; } return true; };
    // a graphic behind the person (Depth UI) can't be seen where the body is, so a click there never picks it (the owner 2026-12-05:
    // "selecting the wrong one")
    const cuts = lgCutVids(doc).filter(v => seen(v) && v.readyState >= 2), ops = new Map(), opq = v => { if (!ops.has(v)) ops.set(v, lgOpaque(v)); return ops.get(v); };
    under = n => cuts.some(v => { if (!lgCutAbove(n, v)) return false; const o = opq(v); return !!o && o(px, py); });
    const big = n => { const r = n.getBoundingClientRect(); return r.width * r.height > 0.6 * W * H; };
    // something that draws at that point: words, a picture, a colour, a playing clip. An empty box left on the page (a B-roll box with
    // its clip hidden, outside its time) draws nothing, so a click goes through it to the words under it
    const paints = n => { if (/^(IMG|CANVAS|svg|SVG)$/.test(n.tagName)) return true; const cs = win.getComputedStyle(n);
      if (cs.backgroundImage !== "none" || (cs.backgroundColor && !/^(transparent|rgba\(0, 0, 0, 0\))$/.test(cs.backgroundColor))) return true;
      if (lgInk(n, win).some(r => px >= r.left - 2 && px <= r.right + 2 && py >= r.top - 2 && py <= r.bottom + 2)) return true;      // its letters, not its box
      return [...n.querySelectorAll("video")].some(v => seen(v) && v.readyState >= 2); };
    const top = doc.elementsFromPoint(px, py).find(n => n !== doc.body && n !== doc.documentElement && n.tagName !== "VIDEO" && !big(n) && seen(n) && paints(n) && !under(n));
    let capBox = null; for (let n = top; n && n !== doc.body; n = n.parentElement) if (lgCapLike(n)) capBox = n;     // words on the video: their caption
    if (!capBox) capBox = [...doc.querySelectorAll("[id]")].filter(n => lgCapLike(n) && ![...ancestors(n)].some(lgCapLike) && n.textContent.trim() && seen(n))   // a caption box that takes no clicks (pointer-events: none)
      .map(n => [n, [n, ...n.querySelectorAll("*")].flatMap(x => lgInk(x, win))]).filter(([, rs]) => rs.some(r => { const g = Math.max(0, (28 / k - r.height) / 2); return px >= r.left - 4 && px <= r.right + 4 && py >= r.top - g && py <= r.bottom + g; }))
      .map(([n, rs]) => [n, rs.reduce((a, r) => ({ width: Math.max(a.width, r.width), height: a.height + r.height }), { width: 0, height: 0 })])   // a thin line: 28 px to click
      .sort((x, y) => x[1].width * x[1].height - y[1].width * y[1].height).map(x => x[0])[0] || null;      // (this was cut off by the comment above: every click found "a caption")
    if (capBox) { const c = on.filter(e => e.type === "caption").sort((a, b) => Math.abs(a.t0 - t) - Math.abs(b.t0 - t))[0]; if (c) { (LG.bind = LG.bind || {})["cap:" + c.id] = capBox.id; return c; } }
    let piece = null;                                                    // climb: the first piece something on screen owns (a caption chunk is a full-frame box)
    for (let n = top; n && n !== doc.body; n = n.parentElement) { if (!n.id || !ids.has(n.id)) continue; const own = on.find(e => (lgOwn(e) || []).includes(n.id)); if (own) return own; if (!piece && !big(n)) piece = n; }
    if (piece) {
      const free = on.filter(e => !lgEls(e) && e.type !== "caption"), media = !!piece.querySelector("img,video,canvas,svg") || /url\(/.test(win.getComputedStyle(piece).backgroundImage || "");
      const pickE = free.sort((a, b) => ((/^(headline|text|bar|caption)$/.test(a.type) ? 1 : 0) === (media ? 0 : 1) ? -1 : 0) - ((/^(headline|text|bar|caption)$/.test(b.type) ? 1 : 0) === (media ? 0 : 1) ? -1 : 0) || (a.t1 - a.t0) - (b.t1 - b.t0))[0];
      if (pickE) { const cls = (piece.className && typeof piece.className === "string" ? piece.className.split(/\s+/)[0] : "") || "", par = piece.parentElement;
        const sis = cls ? [...par.children].filter(n => n.id && ids.has(n.id) && n.classList.contains(cls) && !big(n)) : [piece];
        (LG.bind = LG.bind || {})[lgSafe(pickE.slot || pickE.id)] = sis.map(n => n.id); return pickE; }
    }
  } catch {}
  let best = null;                                                         // a box that holds the point (a piece drawn under another)
  for (const e of on) { if (!lgEls(e)) continue; const r = lgBounds(e); if (!r || px < r[0] || px > r[2] || py < r[1] || py > r[3]) continue;
    try { const doc = LG.fr.contentDocument; if (lgEls(e).every(i => { const n = doc.getElementById(i); return !n || under(n); })) continue; } catch {} const a = (r[2] - r[0]) * (r[3] - r[1]); if (!best || a < best.a) best = { e, a }; }
  return best ? best.e : null;
}
function lgReady() {                                                       // the composition at this moment, so a click can find what is under it
  if (!lgOn()) return false; lgEnsure(); const fr = LG.fr;
  try { const w = fr.contentWindow, tl = w.__timelines && w.__timelines.main; if (!tl || fr.contentDocument.readyState === "loading") return false;
    if (!fr.contentDocument.getElementById("clyp-live-size")) lgFrameSize(fr.contentDocument);      // its real size, or a page whose root is 0 px tall takes no clicks
    const t = video.currentTime; if (Math.abs(LG.at - t) > 0.001) { tl.seek(t, false); LG.at = t; } lgStyle(fr.contentDocument, []); lgFrontApply(fr.contentDocument); lgGhosts(lgTimed(), t); return true; } catch { return false; }
}
// a crop pulled on the video: the box with the dragged side(s) moved (stage pixels), turned into how much of each piece is cut off,
// in that piece's own pixels (a piece drawn bigger or smaller on screen keeps the same crop)
function lgCropTo(e, c, b, dx, dy) {
  const k = lgK(), r = b.slice(), M = 16;
  if (/w/.test(c)) r[0] = Math.min(r[2] - M, r[0] + dx); if (/e/.test(c)) r[2] = Math.max(r[0] + M, r[2] + dx);
  if (/n/.test(c)) r[1] = Math.min(r[3] - M, r[1] + dy); if (/s/.test(c)) r[3] = Math.max(r[1] + M, r[3] + dy);
  const full = lgBounds(e, true); if (!full) return {};                      // never wider than the picture itself; all of it = no crop
  const q = r.map(v => v / k); q[0] = Math.max(q[0], full[0]); q[1] = Math.max(q[1], full[1]); q[2] = Math.min(q[2], full[2]); q[3] = Math.min(q[3], full[3]);
  if (q.every((v, i) => Math.abs(v - full[i]) < 0.5)) return {};
  const out = {}, r1 = v => Math.round(v * 10) / 10;                        // a holder with no size of its own gets negative amounts: its box grown out to the crop
  try { const doc = LG.fr.contentDocument;
    for (const i of lgOwn(e) || []) { const el = doc.getElementById(i); if (!el) continue; const R = el.getBoundingClientRect(), [kx, ky] = lgScaleOf(el);
      out[i] = [r1((q[1] - R.top) / ky), r1((R.right - q[2]) / kx), r1((R.bottom - q[3]) / ky), r1((q[0] - R.left) / kx)]; } } catch {}
  return out;
}
function lgHitLayer() {
  const st = $("#stage"); if (!st || $("#dHit")) return; const hit = document.createElement("div"); hit.id = "dHit"; st.append(hit);
  const local = ev => { const r = st.getBoundingClientRect(); return [ev.clientX - r.left, ev.clientY - r.top]; };
  const corner = (p) => { const b = $("#dPick"); if (!b || b.classList.contains("hidden")) return null; const r = JSON.parse(b.dataset.box || "null"); if (!r) return null; const R = 9;
    for (const [c, cx, cy] of [["nw", r[0], r[1]], ["ne", r[2], r[1]], ["sw", r[0], r[3]], ["se", r[2], r[3]]]) if (Math.abs(p[0] - cx) <= R && Math.abs(p[1] - cy) <= R) return { c, r, crop: b.classList.contains("crop") };
    if (b.classList.contains("crop")) {                                     // cropping: any edge pulls in that side; inside does nothing
      const inX = p[0] >= r[0] - R && p[0] <= r[2] + R, inY = p[1] >= r[1] - R && p[1] <= r[3] + R;
      for (const [c, hit2] of [["n", inX && Math.abs(p[1] - r[1]) <= R], ["s", inX && Math.abs(p[1] - r[3]) <= R], ["w", inY && Math.abs(p[0] - r[0]) <= R], ["e", inY && Math.abs(p[0] - r[2]) <= R]]) if (hit2) return { c, r, crop: true };
      return p[0] >= r[0] && p[0] <= r[2] && p[1] >= r[1] && p[1] <= r[3] ? { c: "stay", r, crop: true } : null; }
    // a thin line of words (Yellow Captions is ~11 px tall on the preview): grab it anywhere within 14 px of its middle (2026-11-16)
    const py = Math.max(0, (28 - (r[3] - r[1])) / 2), px = Math.max(0, (28 - (r[2] - r[0])) / 2);
    return p[0] >= r[0] - px && p[0] <= r[2] + px && p[1] >= r[1] - py && p[1] <= r[3] + py ? { c: "in", r } : null; };
  hit.addEventListener("pointermove", ev => { if (LG.drag) return; const c = lgPickable() && !D.locked ? corner(local(ev)) : null; hit.style.cursor = !c || c.c === "stay" ? "" : c.c === "in" ? "move" : c.c === "n" || c.c === "s" ? "ns-resize" : c.c === "e" || c.c === "w" ? "ew-resize" : c.c === "nw" || c.c === "se" ? "nwse-resize" : "nesw-resize"; });
  hit.addEventListener("pointerdown", ev => {
    if (ev.button) return; ev.preventDefault(); const p0 = local(ev), sel = lgPickable() ? lgSelEv() : null, on = sel && !D.locked ? corner(p0) : null;
    if (!on) {                                                             // pick what is under the click, or play / pause
      const e = lgReady() ? lgHit(p0[0], p0[1]) : null;
      if (!e) { if (S.sel != null) { S.sel = null; D.addSel = null; $$("#lanes .ev").forEach(d => d.classList.remove("sel")); paint(); lgBox(); } else video.paused ? video.play() : video.pause(); return; }
      video.pause(); pick(e, false); tlShow(e); lgKick(); if (!lgEls(e) || D.locked || !lgMain()) return;
      requestAnimationFrame(() => { lgBox(); }); return startDrag(e, { c: "in" }, p0, ev);
    }
    if (on.c === "stay") return; video.pause(); startDrag(sel, on, p0, ev);
  });
  function startDrag(e, on, p0, ev0) {
    const id = lgKey(e), k = lgK(), s0 = lgSize(id), d0 = lgPos(id), sb = $("#dPick"), b = on.r || (sb && sb.dataset.box ? JSON.parse(sb.dataset.box) : null);
    const c = b ? [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2] : p0, r0 = Math.max(8, Math.hypot(p0[0] - c[0], p0[1] - c[1])); let moved = false;
    hit.setPointerCapture(ev0.pointerId);
    const mv = m => { const p = local(m); if (!moved && Math.hypot(p[0] - p0[0], p[1] - p0[1]) < 3) return; moved = true;
      if (!LG.drag) LG.drag = { id, s: s0, d: d0.slice(), o: (LG.st.g[id] || {}).o || null, els: lgEls(e), c: lgCrop(id) };
      if (on.crop && b) LG.drag.c = lgCropTo(e, on.c, b, p[0] - p0[0], p[1] - p0[1]);
      else if (on.c === "in") LG.drag.d = [Math.round((d0[0] + (p[0] - p0[0]) / k) * 10) / 10, Math.round((d0[1] + (p[1] - p0[1]) / k) * 10) / 10];
      else { LG.drag.s = clamp(Math.round(s0 * Math.hypot(p[0] - c[0], p[1] - c[1]) / r0 * 100) / 100, 0.3, 2.5); if (!LG.drag.o) { const o = lgOrigin(id); if (o) LG.drag.o = o; } }
      LG.css = ""; lgKick(); };
    const up = () => { hit.removeEventListener("pointermove", mv); hit.removeEventListener("pointerup", up); hit.removeEventListener("pointercancel", up); const d = LG.drag; if (!moved || !d) { LG.drag = null; return; }
      let cov = 0; try { lgFrontApply(LG.fr.contentDocument); cov = lgCovered(d.els); } catch {}      // still in front of the person: is it on them?
      LG.drag = null; op(() => { const g = { ...LG.st.g }, x = { ...(g[id] || {}) }, s = Math.abs(d.s - 1) < 0.005 ? 1 : d.s, dd = d.d && (Math.abs(d.d[0]) >= 0.5 || Math.abs(d.d[1]) >= 0.5) ? d.d : null;
        if (s !== 1) x.s = s; else delete x.s; if (dd) x.d = dd; else delete x.d; if (cov >= 0.2 && (dd || s !== 1)) x.f = 1; else delete x.f; if (d.o && d.els && d.els.length === 1) x.o = d.o; x.t0 = e.t0;
        if (d.els && !(d.els.length === 1 && (d.els[0] === id || d.els[0] === "g" + id))) x.els = d.els; else delete x.els;
        if (d.c && Object.keys(d.c).length) x.c = d.c; else delete x.c;
        if (x.s == null && !x.d && !x.c) delete g[id]; else g[id] = x; LG.st.g = g; }); lgKick(); };
    hit.addEventListener("pointermove", mv); hit.addEventListener("pointerup", up); hit.addEventListener("pointercancel", up);
  }
}
// ---------- the sound mix: the same four as The look's mixer. 0 (the dip: 6) = as designed. The base is what the render on screen used
// (stems.json applied), else the last mix Claude applied, else The look's. A slider is live sound: heard at once, saved, never sent
const MIXEV = { id: "mix", t0: 0, t1: 0, type: "mix", text: "" }, MIXR = [["voice", "Voice", -6, 6], ["music", "Music", -12, 12], ["sfx", "Sound effects", -12, 12], ["duck", "Music dips under your voice", 0, 18]];
const mixBase = () => { if (LM.meta && LM.meta.applied) return LM.meta.applied; const d = D.items.filter(x => x.kind === "mix" && x.status === "done").pop(); return d ? d.to : D.mix; };
function liveSummary() {
  const L = D.live, b = [], sx = Object.values(L.sfx || {}), off = sx.filter(x => x.off).length, mv = sx.filter(x => x.t != null).length, sw = (L.add || []).filter(x => x.swapOf).length, ad = (L.add || []).length - sw, base = mixBase();
  if (L.song) b.push(`Song: ${L.song.name}`); if (L.musicOff) b.push("Music off"); const mu = L.mute || {}; for (const [k, w] of [["voice", "Voice"], ["music", "Music"], ["sfx", "Sound effects"]]) if (mu[k] && !(k === "music" && L.musicOff)) b.push(`${w} muted`);
  if (sw) b.push(`${sw} sound${sw > 1 ? "s" : ""} swapped`); if (off - sw > 0) b.push(`${off - sw} sound${off - sw > 1 ? "s" : ""} removed`); if (mv) b.push(`${mv} moved`); if (ad > 0) b.push(`${ad} added`);
  const lvN = sx.filter(x => !x.off && typeof x.gain === "number").length + (L.add || []).filter(x => x.gain).length; if (lvN) b.push(`${lvN} sound level${lvN > 1 ? "s" : ""} changed`);
  for (const [k, label] of MIXR) { const v = (L.mix || {})[k]; if (v != null && v !== (base[k] ?? (k === "duck" ? 6 : 0))) b.push(`${label.replace(/^Music dips under your voice$/, "Dip")} ${k === "duck" ? v + " dB" : (v > 0 ? "+" : "") + v + " dB"}`); }
  return b;
}
// volume on the sound you clicked (the owner 2026-11-10: "right now i cant adjust volume as well"): a sound effect gets its own level and
// every sound effect's; the music gets the music level and the dip. The shared ones are the Sound mix sliders (the same values)
function volRow(label, val, min, max, show, onDrag, onSet, id) {
  const w = document.createElement("label"); w.className = "dField col"; w.innerHTML = `<span>${esc(label)} <small data-v>${esc(show(val))}</small></span>`;
  const i = document.createElement("input"); i.type = "range"; i.min = min; i.max = max; i.step = 1; i.value = val; i.disabled = D.locked; if (id) i.id = id;
  i.oninput = () => { w.querySelector("[data-v]").textContent = show(+i.value); onDrag(+i.value); };
  i.onchange = () => { i.blur(); onSet(+i.value); }; w.append(i); return w;
}
function mixRow(k, label) {
  const r = MIXR.find(x => x[0] === k), base = mixBase(), d0 = k === "duck" ? 6 : 0, bk = base[k] ?? d0, v0 = { ...base, ...(D.live.mix || {}) }[k] ?? d0;
  const show = v => v === bk ? "as designed" : k === "duck" ? (v ? v + " dB" : "no dip") : (v > 0 ? "+" : "") + v + " dB";
  const w = volRow(label || r[1], v0, r[2], r[3], show, v => { LM.drag[k] = v; lmSync(true); },
    v => { delete LM.drag[k]; op(() => { D.live.mix = D.live.mix || {}; if (v === bk) delete D.live.mix[k]; else D.live.mix[k] = v; }); });
  w.querySelector("input").dataset.mix = k; return w;
}
function paintVol(box, e, x) {                                              // e: a sound on the timeline; x: a sound added live that no render has yet
  const w = document.createElement("div"); w.className = "swBox dVolBox"; w.id = "dVol"; w.insertAdjacentHTML("beforeend", `<div class="swHead"><b>Volume</b></div>`); const no = D.cant || {};
  if (x || e.type === "sfx") {
    const c = e && cueOf(e), vk = x ? "a:" + x.id : c ? cueKey(c) : null, show = v => v ? (v > 0 ? "+" : "") + v + " dB" : "as built";
    w.append(volRow(x && x.vo ? T("Volume") : "This sound", x ? +x.gain || 0 : gainOf(e), GAIN[0], GAIN[1], show, v => lmCueVol(vk, v),
      v => { if (vk) delete LM.dragCue[vk]; if (x) op(() => { if (v) x.gain = v; else delete x.gain; }); else setGain(e, v); }, "dVolOne"));
    const fs = v => v ? (v / 100).toFixed(2).replace(/0$/, "") + " s" : T("none");      // hundredths of a second on the slider
    for (const [q, label, id] of [["fi", "Fade in", "dFadeIn"], ["fo", "Fade out", "dFadeOut"]])
      w.append(volRow(T(label), Math.round(fadeOf(e, x, q) * 100), 0, FADE_MAX * 100, fs, () => {}, v => setFade(e, x, q, v / 100), id));
    if (!no["mix-sfx"] && !(x && x.vo)) w.append(mixRow("sfx", "All sound effects"));
  } else { if (!no["mix-music"]) w.append(mixRow("music", "Music")); if (!no["mix-duck"] && !D.live.musicOff) w.append(mixRow("duck")); }
  if (w.children.length > 1) box.append(w);
}
function paintMix() {
  const box = $("#dMix"); if (!box) return; const a = document.activeElement; if (a && box.contains(a) && a.type === "range") return; box.innerHTML = ""; const hide = D.locked || !D.sound; box.classList.toggle("hidden", hide); if (hide) return;
  box.insertAdjacentHTML("beforeend", `<div class="dHead"><b>Sound mix</b>${LM.meta ? `<span class="dPill live">Live</span>` : ""}</div>`);
  for (const [k] of MIXR) { if (k === "sfx" && D.sfxOff && !(D.live.add || []).length) continue; if ((D.cant || {})["mix-" + k]) continue;
    if ((k === "music" || k === "duck") && !D.music && !D.live.song) continue; box.append(mixRow(k));
  }
  const sum = liveSummary();
  if (sum.length) { const r = document.createElement("div"); r.className = "dLiveSum"; r.innerHTML = `<span><b>Changed live:</b> ${esc(sum.join(" · "))}</span>`; r.append(btn("Reset the sound", "ghost", () => op(() => setLiveCore({})), "Back to the sound Claude built (⌘Z undoes it)")); box.append(r); }
}
// ---------- the live player. aurai-sound saves the voice, the sound effects and the music apart (review/stems) for the render on screen,
// with each sound effect's own file, time and level and the music's moves (stems.json cues / music; older stems get them from
// /aurai/live/<id>/prep). When the live sound differs from that render, the player plays the parts itself, in sync with the video, and
// mutes the video's own sound: voice, the music (the stem, or a swapped song shaped by the same moves), and the sound effects (the stem,
// or each one on its own when one is removed, moved, swapped or added). When nothing differs, the video's own sound plays, untouched.
// Original, Compare and other speeds always play the video's own sound.
const LM = { meta: null, buf: {}, ctx: null, nodes: [], bus: null, drag: {}, muted: false, t0: 0, c0: 0, sig: "", fx: new Map(), fxWait: new Set(), songs: new Map(), shapes: new Map(), plan: null, dragCue: {}, vol: new Map() };
const dbg = d => Math.pow(10, d / 20);
const audioUrls = f => [`/aurai/live/${encodeURIComponent(S.id)}/audio?p=${encodeURIComponent(f)}`, `/rv/sfx?p=${encodeURIComponent(f)}`];
async function fetchBuf(f) { for (const u of audioUrls(f)) { try { const r = await fetch(u); if (r.ok) return await LM.ctx.decodeAudioData(await r.arrayBuffer()); } catch {} } return null; }
async function lmLoad() {
  const id = S.id; if (!id) return;
  const get = async () => { try { const r = await fetch(`/aurai/stems/${encodeURIComponent(id)}/stems.json`, { cache: "no-store" }); return r.ok ? await r.json() : null; } catch { return null; } };
  let m = await get();
  if (m && m.current && m.files && m.files.voice && !Array.isArray(m.cues)) { try { const r = await fetch(`/aurai/live/${encodeURIComponent(id)}/prep`); if (r.ok) m = (await get()) || m; } catch {} }
  else if (!m || !m.files || !m.files.voice || (m.separated && !m.current)) {        // no stems (the template mixes its own sound): made from the preview, once
    try { const r = await fetch(`/aurai/live/${encodeURIComponent(id)}/prep`); const j = r.ok ? await r.json().catch(() => ({})) : {}; if (j.ok) m = (await get()) || m; } catch {}
  }
  if (S.id !== id) return;
  if (!m || !m.current || !m.files || !m.files.voice) { const was = !!LM.meta; LM.meta = null; LM.buf = {}; LM.sig = ""; lmStop(); if (was) { paint(); renderTimeline(); } return; }
  const sig = id + "|" + m.render + "|" + (m.post || 1) + "|" + (Array.isArray(m.cues) ? m.cues.length : "-") + "|" + (m.liveRev || 0); if (LM.meta && LM.sig === sig) return;
  try {
    LM.ctx = LM.ctx || new (window.AudioContext || window.webkitAudioContext)(); lmBus(); const buf = {};
    await Promise.all(Object.entries(m.files).map(async ([k, f]) => { const a = await (await fetch(`/aurai/stems/${encodeURIComponent(id)}/${f}`)).arrayBuffer(); buf[k] = await LM.ctx.decodeAudioData(a); }));
    if (S.id !== id) return; LM.meta = m; LM.buf = buf; LM.sig = sig; LM.shapes = new Map(); paint(); renderTimeline(); lmApply();
    lmEnsureFx([...new Set([...(m.cues || []).map(c => c.file), ...(m.inMusic || []).map(c => c.file)])]);                 // ready before the first change, so a removal is heard at once
  } catch { LM.meta = null; }
}
function lmBus() { if (LM.bus) return; const c = LM.ctx, mk = () => { const g = c.createGain(); g.connect(c.destination); return g; }; LM.bus = { voice: mk(), music: mk(), sfx: mk() }; }
function lmEnsureFx(files) {
  const want = files.filter(f => f && !LM.fx.has(f) && !LM.fxWait.has(f)); if (!want.length || !LM.ctx) return;
  want.forEach(f => LM.fxWait.add(f));
  Promise.all(want.map(async f => { const b = await fetchBuf(f); LM.fxWait.delete(f); if (b) LM.fx.set(f, b); })).then(() => { if (LM.nodes.length && !video.paused && lmWanted() && LM.plan && LM.plan.cueChange) lmStart(); });
}
async function lmEnsureSong(p) {
  if (!p || LM.songs.has(p) || !LM.ctx) return; LM.songs.set(p, null); const id = S.id;
  try {
    const st = await (await fetch(`/aurai/live/${encodeURIComponent(id)}/song?p=${encodeURIComponent(p)}`)).json().catch(() => ({})), b = await fetchBuf(p); if (!b) { LM.songs.delete(p); return; }
    const m = LM.meta || {}, mu = m.music || {}, dur = m.dur || video.duration || 60, win = mu.win || [Math.min(4, dur / 4), Math.min(40, dur)], start = +st.start || 0, sr = b.sampleRate;
    const i0 = Math.min(b.length, Math.floor((start + win[0]) * sr)), i1 = Math.min(b.length, Math.floor((start + win[1]) * sr)); let ss = 0, n = 0;
    for (let ch = 0; ch < b.numberOfChannels; ch++) { const d = b.getChannelData(ch); for (let i = i0; i < i1; i++) ss += d[i] * d[i]; n += Math.max(0, i1 - i0); }
    const rms = 10 * Math.log10(ss / Math.max(1, n) + 1e-24), base = (m.vmean ?? -20) - (mu.under ?? 15) - rms;  // as sound_pairs.py sets the music bed: 15 dB under the voice
    LM.songs.set(p, { buf: b, start, base }); mwDraw();
    if (S.id === id && LM.plan && LM.plan.song === p && !video.paused) lmStart();
  } catch { LM.songs.delete(p); }
}
// a sound added or swapped in live, cut and levelled as sound_pairs.py does it: its kind's length and level under the voice, a rise ends on its time
function lmShape(x) {
  if (x.vo) { const b = LM.fx.get(x.file), o = Math.max(0, +x.off || 0); return !b ? { file: x.file, wait: true } : { file: x.file, off: o, len: Math.max(0.02, Math.min(x.dur || b.duration, b.duration - o)), gain: 1, t0: Math.max(0, x.t) }; }   // trimmed: off into the file, dur long
  const m = LM.meta, kinds = m.kinds || {}, kn = kinds[x.kind] ? x.kind : ((m.cues || []).find(c => near(c.t0, x.t)) || {}).kind || "pop";
  let K = kinds[kn] || { under: 3, heard: .5, anchor: "start", files: [] };
  const f0 = x.file || (K.files || [])[0]; if (!f0) return null; const fl = (m.fileLevels || {})[f0.split("/").pop()]; if (fl) K = { ...K, ...fl };   // a meme sound: its own level and length (sound_pairs.py filelevels)
  const f = f0, b = LM.fx.get(f); if (!b) return { file: f, wait: true };
  const key = f + "|" + kn; let sh = LM.shapes.get(key);
  if (!sh) {
    const sr = b.sampleRate, n = b.length, chs = [...Array(b.numberOfChannels)].map((_, i) => b.getChannelData(i)); let i0 = 0, i1 = Math.min(n, Math.floor(K.heard * sr));
    if (K.anchor === "peak") { const w = Math.round(sr / 100), a = new Float32Array(n); for (let i = 0; i < n; i++) { let v = 0; for (const c of chs) v += Math.abs(c[i]); a[i] = v / chs.length; }
      let run = 0, best = -1, pk = 0; for (let i = 0; i < n; i++) { run += a[i]; if (i >= w) run -= a[i - w]; if (run > best) { best = run; pk = i - (w >> 1); } }
      i0 = Math.max(0, pk - Math.floor(K.heard * sr)); i1 = Math.min(n, pk + Math.floor(.08 * sr)); }
    const len = Math.max(1, i1 - i0), fd = Math.min(len, Math.floor(.12 * sr)); let peak = 1e-9;
    for (const c of chs) for (let i = i0; i < i1; i++) { const j = i - i0, g = j >= len - fd ? (len - j) / fd : 1, v = Math.abs(c[i] * g); if (v > peak) peak = v; }
    sh = { off: i0 / sr, len: len / sr, gain: dbg((m.vmean ?? -20) - K.under - 20 * Math.log10(peak)), peak: K.anchor === "peak" }; LM.shapes.set(key, sh);
  }
  return { file: f, off: sh.off, len: sh.len, gain: sh.gain, t0: Math.max(0, sh.peak ? x.t - (sh.len - .08) : x.t) };
}
// what the live sound asks of this render: which sound effects play where, a swapped song, music off, other levels
function lmPlan() {
  const m = LM.meta, ap = m.applied || {}, rv = m.liveRev || 0, lv = lmLevels(), cues = []; let cueChange = false;
  for (const c of m.cues || []) {
    let ent = null; for (const [k, v] of Object.entries(D.live.sfx || {})) if (near(+k, c.t0) && (!v.file || v.file === c.file) && (!ent || Math.abs(+k - c.t0) < Math.abs(+ent[0] - c.t0))) ent = [k, v];
    if (ent && ent[1].off) { cueChange = true; continue; }
    // its own volume: a slider being dragged, else the live one; c.lg = what this render already has in it (a sound added live carries its own)
    const vk = cueKey(c), lg = c.lg || 0, ad = c.addId ? (D.live.add || []).find(x => x.id === c.addId) : null;
    const want = LM.dragCue[vk] ?? (c.addId ? (ad ? +ad.gain || 0 : lg) : ent && typeof ent[1].gain === "number" ? ent[1].gain : 0); if (Math.abs(want - lg) > .05) cueChange = true;
    const cc = { ...c, vk, lg, vol: dbg(want - lg) }; if (ent && ent[1].t != null) { cueChange = true; cc.t0 = ent[1].t; }
    const own = c.addId ? (ad || c) : ent ? ent[1] : null;                  // its fades: the live ones, against what this render has (c.fi / c.fo)
    for (const q of ["fi", "fo"]) { cc[q] = own && typeof own[q] === "number" ? own[q] : 0; if (Math.abs(cc[q] - (c[q] || 0)) > .005) cueChange = true; }
    cues.push(cc);
  }
  let adds = (D.live.add || []).filter(x => x.vo || (x.r || 0) > rv);
  const sg = liveSong(), song = sg ? sg.path : null, musicOff = !!D.live.musicOff, levels = MIXR.some(([k]) => (lv[k] ?? 0) !== (ap[k] ?? 0));
  // a track muted from its name: the player plays the other parts itself. The render's own sound may already lack it (a mix read
  // the mute), then the stems still have it, so playing them is what turning it back on sounds like
  const mu = D.live.mute || {}, mute = { voice: !!mu.voice, music: !!mu.music, sfx: !!mu.sfx }, muted = (m.mute && typeof m.mute === "object") ? m.mute : {};
  // sounds too faint to take out of a template's own mix stay inside its music stem (stems.json inMusic): when that stem isn't
  // played (a new song, the music off or muted) they play on by themselves at their usual level, as make_stems.py apply puts them in the Export
  if ((song || musicOff || mute.music) && (m.inMusic || []).length) adds = [...adds, ...m.inMusic.map((x, i) => ({ id: "m" + i, t: x.t, file: x.file, kind: x.kind, gain: 0 }))];
  if (adds.length) cueChange = true;
  const muteAny = ["voice", "music", "sfx"].some(k => mute[k] !== !!muted[k]);
  return { cues, adds, cueChange: cueChange && Array.isArray(m.cues), song, musicOff, levels, mute, any: levels || cueChange || !!song || (musicOff && !!m.files.music) || muteAny };
}
// the level each part plays at: a slider being dragged, else the live sound, else what the render used. 0 (the dip: 6) on a slider = as designed
function lmLevels() {
  const ap = (LM.meta && LM.meta.applied) || {}, L = D.live.mix || {}, out = {};
  for (const [k] of MIXR) { const d0 = k === "duck" ? 6 : 0, x = LM.drag[k] ?? L[k]; out[k] = x == null || x === (ap[k] ?? d0) ? (ap[k] ?? 0) : x; }
  return out;
}
// the music trimmed or slid (musicAt): heard on the stems until a mix has it in the video's own sound (stems.json musicAt = what it applied)
const musicShift = () => (D.live.musicAt && +D.live.musicAt.shift) || 0;
function musicGate(t) {                                                    // 0.25 s in after t0, out by t1; silent in a deleted stretch (musicGap), 0.06 s fades
  const a = D.live.musicAt, f = 0.25; let g = a ? Math.max(0, Math.min(1, (t - a.t0) / f, (a.t1 - t) / f)) : 1;
  for (const w of D.live.musicGap || []) g = Math.min(g, Math.max(0, Math.min(1, Math.max((w[0] - t) / 0.06, (t - w[1]) / 0.06)))); return g;
}
const musicAtChange = () => JSON.stringify(D.live.musicAt || null) !== JSON.stringify((LM.meta && LM.meta.musicAt) || null) || JSON.stringify(D.live.musicGap || null) !== JSON.stringify((LM.meta && LM.meta.musicGap) || null);
function lmWanted() { return !!(LM.meta && LM.ctx && !D.cmp && S.version === "edited" && !D.locked && Math.abs(video.playbackRate - 1) <= .01 && (lmPlan().any || musicAtChange())); }
function lmHalt() { for (const n of LM.nodes) { try { n.stop(); } catch {} } LM.nodes = []; }
function lmStop() { lmHalt(); if (LM.muted) { video.muted = false; LM.muted = false; } }
const lmGain = () => ((LM.meta && LM.meta.post) || 1) * ((LM.meta && LM.meta.k) || 1);
function lmMusicCurve(from) {
  const m = LM.meta, P = LM.plan || lmPlan(), lv = lmLevels(), g = lmGain(), r = m.rate || 50, p = m.pause || [], i0 = Math.max(0, Math.floor(from * r));
  const sg = P.song ? LM.songs.get(P.song) : null, env = (m.music && m.music.env) || [], extra = P.song ? j => (sg ? sg.base : -80) + (env.length ? env[Math.min(env.length - 1, j)] : 0) : () => 0;
  const total = Math.max(p.length, env.length, Math.ceil((m.dur || video.duration || 0) * r)), n = Math.max(2, total - i0), c = new Float32Array(n);
  for (let i = 0; i < n; i++) { const j = i0 + i; c[i] = g * dbg((lv.music || 0) + (lv.duck || 0) * (p[j] || 0) + extra(j)) * musicGate(j / r); }
  return c;
}
function lmLevelsNow(at, hard) {                                            // the three buses: voice and sound effects flat, the music on its curve
  const lv = lmLevels(), g = lmGain(), B = LM.bus, now = at ?? LM.ctx.currentTime;
  for (const k of ["voice", "sfx"]) { const gn = B[k].gain, v = g * dbg(lv[k] || 0); gn.cancelScheduledValues(now); if (hard) gn.setValueAtTime(v, now); else gn.setTargetAtTime(v, now, .03); }
  if (hard) { try { B.music.disconnect(); } catch {} B.music = LM.ctx.createGain(); B.music.connect(LM.ctx.destination); }   // a fresh music bus: no curve left running under the new one
  const c = lmMusicCurve(LM.t0 + (now - LM.c0)), mg = B.music.gain;
  try { if (mg.cancelAndHoldAtTime) mg.cancelAndHoldAtTime(now); else mg.cancelScheduledValues(now); mg.setValueCurveAtTime(c, now, Math.max(.05, c.length / (LM.meta.rate || 50))); }
  catch { try { mg.cancelScheduledValues(0); mg.setValueAtTime(c[0], LM.ctx.currentTime); } catch {} }
}
function lmStart() {
  lmHalt(); LM.vol = new Map(); const ctx = LM.ctx, m = LM.meta, P = lmPlan(), when = ctx.currentTime + .03, t = video.currentTime + .03 + (ctx.outputLatency || ctx.baseLatency || 0);   // where the picture will be when the sound is heard
  LM.plan = P; LM.t0 = t; LM.c0 = when; lmLevelsNow(when, true);
  const play = (b, bus, off, at, len) => { const s = ctx.createBufferSource(); s.buffer = b; s.connect(bus); if (len != null) s.start(at, off, len); else s.start(at, off); LM.nodes.push(s); };
  const mu = P.mute || {};                                                  // a track muted from its name is simply not played
  if (!mu.voice && LM.buf.voice && t < LM.buf.voice.duration) play(LM.buf.voice, LM.bus.voice, t, when);
  if (!P.musicOff && !mu.music) {
    const mt = t - musicShift(), mo = Math.max(0, mt), mw = when + Math.max(0, -mt);                // the music slid along (musicAt.shift): it starts that much later
    if (P.song) { const sg = LM.songs.get(P.song); if (sg) { if (sg.start + mo < sg.buf.duration) play(sg.buf, LM.bus.music, sg.start + mo, mw); } else lmEnsureSong(P.song); }
    else if (LM.buf.music && mo < LM.buf.music.duration) play(LM.buf.music, LM.bus.music, mo, mw);
  }
  const need = [];
  const shape = x => { const s = lmShape(x); if (s && !s.wait) Object.assign(s, { vk: "a:" + x.id, lg: 0, vol: dbg(LM.dragCue["a:" + x.id] ?? (+x.gain || 0)), fi: +x.fi || 0, fo: +x.fo || 0 }); return s; };
  const sched = (c, bus) => {
    if (c.wait) { need.push(c.file); return; } if (c.t0 + c.len <= t) return; const b = LM.fx.get(c.file); if (!b) { need.push(c.file); return; }
    const d = Math.max(0, t - c.t0), at = when + Math.max(0, c.t0 - t), L = c.len - d; if (L <= .005) return;
    // sound_pairs.py's 0.12 s fade at the end, longer when the sound has its own fade out; its own fade in (fi); vn: its own volume
    const gn = ctx.createGain(), vn = ctx.createGain(), fi = Math.min(c.fi || 0, c.len / 2), fd = Math.min(c.len, Math.max(.12, c.fo || 0)), fs = c.len - fd; vn.gain.value = c.vol ?? 1; vn.connect(bus); gn.connect(vn);
    if (c.vk) LM.vol.set(c.vk, { node: vn, lg: c.lg || 0 });
    const env = x => Math.max(0, Math.min(1, fi > 0 ? x / fi : 1, fd > 0 ? (c.len - x) / fd : 1));
    gn.gain.setValueAtTime(c.gain * env(d), at);
    if (d < fi) gn.gain.linearRampToValueAtTime(c.gain * env(fi), at + (fi - d));
    if (d < fs && fs > fi) gn.gain.linearRampToValueAtTime(c.gain * env(fs), at + (fs - d));
    gn.gain.linearRampToValueAtTime(0, at + L);
    const s = ctx.createBufferSource(); s.buffer = b; s.connect(gn); s.start(at, c.off + d, L); LM.nodes.push(s);
  };
  // your own recorded voice (vo): on the voice, full length; it follows the voice row's mute, not the sound effects row's
  if (!mu.voice) for (const x of P.adds) if (x.vo) { const c = shape(x); if (c) sched(c, LM.bus.voice); }
  if (mu.sfx) {}                                                            // the sound effects row is muted: none play
  else if (!P.cueChange) { if (LM.buf.sfx && t < LM.buf.sfx.duration) play(LM.buf.sfx, LM.bus.sfx, t, when); }
  else for (const c of [...P.cues, ...P.adds.filter(x => !x.vo).map(shape).filter(Boolean)]) sched(c, LM.bus.sfx);
  if (need.length) lmEnsureFx([...new Set(need)]);
  video.muted = true; LM.muted = true;
}
function lmSync(fromSlider) {
  const want = lmWanted() && !video.paused && !video.seeking;
  if (!want) { if (LM.nodes.length || LM.muted) lmStop(); return; }
  if (LM.ctx.state === "suspended") LM.ctx.resume();
  if (!LM.nodes.length) return lmStart();
  if (fromSlider) lmLevelsNow(null, false);                                 // a slider move: the level changes now, no restart
}
function lmCueVol(vk, db) {                                                 // one sound's slider being dragged: its level changes now
  if (!vk || !LM.meta || !LM.ctx) return; LM.dragCue[vk] = db; const v = LM.vol.get(vk);
  if (LM.nodes.length && !video.paused) { if (LM.plan && LM.plan.cueChange) { if (v) v.node.gain.setTargetAtTime(dbg(db - v.lg), LM.ctx.currentTime, .03); } else lmStart(); }
  else lmSync();
}
function lmApply() {                                                        // the live sound changed: get what it needs, then play it (a playing video restarts its parts)
  if (!LM.meta || !LM.ctx) return; const P = lmPlan();
  if (P.song) lmEnsureSong(P.song); if (P.adds.length) lmEnsureFx(P.adds.map(x => x.file || ((LM.meta.kinds || {})[x.kind || "pop"] || { files: [] }).files[0]).filter(Boolean));
  if (LM.nodes.length && !video.paused && P.any) lmStart(); else lmSync();
}
["play", "playing", "pause", "seeked", "ratechange", "ended"].forEach(ev => video.addEventListener(ev, () => lmSync()));
["seeking", "waiting"].forEach(ev => video.addEventListener(ev, () => lmHalt()));
video.addEventListener("loadedmetadata", () => { lmStop(); lmLoad(); });
setInterval(() => { if (!LM.nodes.length || video.paused || !LM.ctx) return; const lat = LM.ctx.outputLatency || LM.ctx.baseLatency || 0, exp = LM.t0 - lat + (LM.ctx.currentTime - LM.c0); if (Math.abs(video.currentTime - exp) > .06) lmStart(); }, 1000);
document.addEventListener("pointerdown", () => { if (LM.ctx && LM.ctx.state === "suspended") LM.ctx.resume(); }, true);
EX.live = LM;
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
    case "slot-remove": return `Moment removed` + (f.text ? `: ${q(f.text)}` : ""); case "slot-media": return (Number.isInteger(tt.option) ? `Option ${tt.option + 1} picked: ${q(tt.name || "")}` : `Your own file in this moment`) + (f.text ? `: ${q(f.text)}` : "");
    case "graphic-text": return `Graphic text: ${Object.values(tt).map(q).join(", ")}`;
    case "mix": { const db = Object.entries(tt).filter(([k]) => !["song", "songName"].includes(k)).map(([k, v]) => `${k} ${v} dB`); return (tt.song ? `Music changed to ${q(tt.songName || String(tt.song).split("/").pop())}` : "") + (tt.song && db.length ? "; " : "") + (db.length ? `Sound mix: ${db.join(", ")}` : ""); }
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
  if ((e.metaKey || e.ctrlKey) && !typing && k === "b") { e.preventDefault(); splitHere(); return; }
  if (typing || e.metaKey || e.ctrlKey) return;
  if (k === "s" && !e.altKey) { e.preventDefault(); splitHere(); }
  else if ((e.key === "Delete" || e.key === "Backspace") && D.trSel) { if (D.locked) return; e.preventDefault(); if (zmOf(D.trSel)) zmRemove(zmOf(D.trSel)); else if (tplOf(D.trSel)) tplOff(tplOf(D.trSel)); else trRemove(D.trSel); }
  else if (e.key === "Escape" && (D.trSel || D.vsel)) { D.trSel = null; D.vsel = null; D.stretch = null; drawStretch(); renderTimeline(); paint(); }
  else if (e.key === "Delete" || e.key === "Backspace") { if (D.locked) return; e.preventDefault(); if (!D.addSel && S.sel == null && D.stretch && lgMain()) stretchCut(); else deleteSelected(); }
  else if (e.key === "Escape" && D.stretch) { D.stretch = null; drawStretch(); paintStretch(); }
});
// the Media panel (clyp-media.js, 2026-11-12) adds visuals through the same op() as everything here: undo, Send edits, the edit list
// ---------- the Music row as a sound clip (the owner 2026-11-16: "add the music audio flow like we have on video so that i can adjust it and
// see visualy like we do on davinchi stuido"). The song's waveform fills its block, drawn as you hear it: its level and the dips
// under your voice shape it. A volume line runs across, the way a Resolve clip has one: drag it up or down to set the music level
// (the same value as the Music slider: heard as you drag, saved live, ⌘Z takes it back); double-click it for the level as designed.
const MW = { peaks: new Map(), drag: null, sig: "" };
const MW_TOP = 12, MW_BOT = -30;                                           // the line's scale: +12 dB at the top of the block, -30 at the bottom
function mwSource() {                                                       // what the music plays: a song picked live, else the render's music
  if (D.live.musicOff) return null; if (!LM.meta) return mwAlt(); const sg = liveSong();
  if (sg) { const x = LM.songs.get(sg.path); if (!x) { if (LM.ctx) lmEnsureSong(sg.path); return null; } return { key: "song:" + sg.path, buf: x.buf, off: x.start }; }
  return LM.buf.music ? { key: "stem:" + LM.sig, buf: LM.buf.music, off: 0 } : null;
}
// no live sound for this render (its stems are from an older one): still draw the real song, read from the song file at the place
// the edit starts in it (stems.json music, else a song picked live), at the level as designed
function mwAlt() {
  const id = S.id, sg = D.live.song, want = id + "|" + (sg ? sg.path : "");
  if (MW.alt && MW.alt.want === want) return MW.alt.src; if (MW.alt && MW.alt.busy === want) return null;
  MW.alt = { want, busy: want, src: null };
  (async () => {
    try {
      let path = sg ? sg.path : null, off = 0;
      if (path) { const st = await (await fetch(`/aurai/live/${encodeURIComponent(id)}/song?p=${encodeURIComponent(path)}`)).json().catch(() => ({})); off = +st.start || 0; }
      else { const m = await (await fetch(`/aurai/stems/${encodeURIComponent(id)}/stems.json`, { cache: "no-store" })).json(); path = m.music && m.music.song; off = +(m.music && m.music.start) || 0; }
      if (!path || S.id !== id) return;
      LM.ctx = LM.ctx || new (window.AudioContext || window.webkitAudioContext)();
      const r = await fetch(`/media/${encodeURIComponent(id)}/abs?p=${encodeURIComponent(path)}`); if (!r.ok) return;
      const buf = await LM.ctx.decodeAudioData(await r.arrayBuffer()); if (S.id !== id || !MW.alt || MW.alt.want !== want) return;
      MW.alt.src = { key: "alt:" + path + "|" + off, buf, off }; MW.alt.busy = null; MW.sig = ""; mwDraw();
    } catch { if (MW.alt) MW.alt.busy = null; }
  })();
  return null;
}
function mwPeaks(src, D0) {                                                 // the loudest sample every 1/100 s, from the song's own place on
  let p = MW.peaks.get(src.key); if (p) return p; const b = src.buf, sr = b.sampleRate, R0 = 100, n = Math.ceil(D0 * R0), out = new Float32Array(n), chs = [...Array(Math.min(2, b.numberOfChannels))].map((_, i) => b.getChannelData(i));
  for (let i = 0; i < n; i++) { const a = Math.floor((src.off + i / R0) * sr), z = Math.min(b.length, Math.floor((src.off + (i + 1) / R0) * sr)); let m = 0;
    for (const c of chs) for (let j = a; j < z; j += 4) { const v = Math.abs(c[j]); if (v > m) m = v; } out[i] = m; }
  MW.peaks.set(src.key, out); if (MW.peaks.size > 6) MW.peaks.delete(MW.peaks.keys().next().value); return out;
}
const mwY = (db, H) => Math.max(2, Math.min(H - 2, (MW_TOP - db) / (MW_TOP - MW_BOT) * H));
const mwDb = (y, H) => MW_TOP - y / H * (MW_TOP - MW_BOT);
function mwDraw() {
  const d = $('#lanes .lane[data-lane="music"] .ev[data-id]'); if (!d || !S.man) return; const e = evById(d.dataset.id); if (!e || e.type !== "music") return;
  const src = mwSource(); if (!src) { d.querySelectorAll(".mwave").forEach(n => n.remove()); return; }
  const W = Math.max(4, Math.round(d.offsetWidth)), H = Math.max(14, Math.round(d.offsetHeight)), Dur = ((LM.meta && LM.meta.dur) || dur() || 0), pk = mwPeaks(src, Dur), lv = lmLevels();
  let c = null, g = 1;
  if (LM.meta) { const keep = LM.plan; LM.plan = lmPlan(); c = lmMusicCurve(0); LM.plan = keep;          // the curve for what plays now (a song picked since the last play)
    const sgx = src.key.startsWith("song:") ? LM.songs.get(src.key.slice(5)) : null; g = (lmGain() || 1) * (sgx ? dbg(sgx.base) : 1); }   // a picked song: its own shape, not its trim
  const r = (LM.meta && LM.meta.rate) || 50, k0 = e.t0 || 0, pause = (LM.meta && LM.meta.pause) || [];
  const sig = [src.key, W, H, S.pps, lv.music, lv.duck, c ? c.length : 0, D.locked].join("|"); if (MW.sig === sig && d.querySelector(".mwave")) return; MW.sig = sig;
  let mx = 0; for (const v of pk) if (v > mx) mx = v; mx = mx || 1;
  // the song's real shape (the owner 2026-11-16: "show real flow of the song"): one filled waveform, its loudness per pixel on the song's
  // own scale (quiet parts low, swells high), as tall as the level you hear there allows: the higher the line, the taller the song
  const mid = H / 2, half = H / 2 - 3, env = new Float32Array(W), lvl = new Float32Array(W), line = [];
  for (let x = 0; x < W; x++) {
    const ta = k0 + x / S.pps, tb = k0 + (x + 1) / S.pps, i0 = Math.max(0, Math.floor(ta * 100)), i1 = Math.min(pk.length, Math.max(i0 + 1, Math.ceil(tb * 100)));
    let m = 0; for (let i = i0; i < i1; i++) if (pk[i] > m) m = pk[i]; env[x] = Math.pow(m / mx, 0.85);
    const j = Math.max(0, Math.floor(ta * r)), db = c ? 20 * Math.log10(Math.max(1e-6, (c[Math.min(c.length - 1, j)] || 0) / g)) : (lv.music || 0);
    lvl[x] = Math.max(0.12, Math.min(1, (db - MW_BOT) / (MW_TOP - MW_BOT) * 1.15));
    if (x % 2 === 0) line.push(`${x ? "L" : "M"}${x} ${mwY((lv.music || 0) + (lv.duck || 0) * (pause[j] || 0), H).toFixed(1)}`);
  }
  const top = [], bot = [];
  for (let x = 0; x < W; x++) { const e3 = (env[Math.max(0, x - 1)] + 2 * env[x] + env[Math.min(W - 1, x + 1)]) / 4, a = Math.max(0.6, e3 * lvl[x] * half);
    top.push(`${x ? "L" : "M"}${x} ${(mid - a).toFixed(1)}`); bot.push(`L${W - 1 - x} ${(mid + (Math.max(0.6, ((env[Math.max(0, W - 2 - x)] + 2 * env[W - 1 - x] + env[Math.min(W - 1, W - x)]) / 4) * lvl[W - 1 - x] * half))).toFixed(1)}`); }
  const wave = [top.join("") + bot.join("") + "Z"];
  const base = mixBase(), bk = base.music ?? 0, v = lv.music || 0, lab = v === bk ? "as designed" : (v > 0 ? "+" : "") + v + " dB";
  d.querySelectorAll(".mwave").forEach(n => n.remove());
  d.insertAdjacentHTML("beforeend", `<svg class="mwave" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">
    <path class="mwBars" d="${wave.join("")}"/><path class="mwLine" d="${line.join("")}"/>${D.locked ? "" : `<path class="mwHit" d="${line.join("")}"><title>Music ${esc(lab)}. Drag up or down to change it (Shift: finer), double-click for as designed</title></path>`}</svg>`);
  const hit = d.querySelector(".mwHit"); if (!hit) return;
  hit.addEventListener("pointerdown", ev => {
    if (ev.button) return; ev.preventDefault(); ev.stopPropagation(); const box = d.getBoundingClientRect(), y0 = ev.clientY, v0 = lv.music || 0;
    let tip = document.createElement("span"); tip.className = "mwTip"; d.append(tip); MW.drag = true; d.classList.add("mwDragging");
    const set = val => { tip.textContent = "Music " + (val === bk ? "as designed" : (val > 0 ? "+" : "") + val + " dB"); tip.style.top = Math.max(0, mwY(val, H) - 18) + "px";
      tip.style.left = Math.max(0, Math.min(W - 120, ev.clientX - box.left + 8)) + "px"; };
    let val = v0; set(val);
    const mv = m => { val = Math.round(Math.max(-12, Math.min(12, v0 + (mwDb(m.clientY - box.top, H) - mwDb(y0 - box.top, H)) * (m.shiftKey ? 0.25 : 0.5)))); if (LM.drag.music === val) return;   // Shift: finer
      LM.drag.music = val; lmSync(true); set(val); MW.sig = ""; mwDraw(); const sl = $('#tab-direct input[data-mix="music"]'); if (sl) sl.value = val; };
    const up = () => { removeEventListener("pointermove", mv); removeEventListener("pointerup", up); MW.drag = null; tip.remove(); d.classList.remove("mwDragging");
      delete LM.drag.music; if (val === v0) { MW.sig = ""; mwDraw(); return; }
      op(() => { D.live.mix = D.live.mix || {}; if (val === bk) delete D.live.mix.music; else D.live.mix.music = val; }); toast("Music " + (val === bk ? "as designed" : (val > 0 ? "+" : "") + val + " dB") + ": you hear it now", 2200); };
    addEventListener("pointermove", mv); addEventListener("pointerup", up);
  });
  hit.addEventListener("dblclick", ev => { ev.stopPropagation(); if ((lv.music || 0) === bk) return; op(() => { if (D.live.mix) delete D.live.mix.music; }); toast("Music as designed", 1800); });
}
EX.mwDraw = mwDraw;
// ---------- mute or hide a whole row from its name (the owner 2026-11-21: "make our timeline like if we want to mute the whole section we can
// just by clicking at that first place. the way we do on capcut or davinci ... it mutes the entire video, until export if we toggle it
// off. make all the edit section available"). Click a row's name (or its icon) to switch it; again to bring it back. One undo step each.
//   Sound rows (Video and Voice = the voice, Music, Sound effects): live sound, heard at once, saved in live-sound.json `mute`;
//   aurai-sound's mix leaves a muted part out of every preview and the export, and keeps the stems, so turning it on is heard at once.
//   Picture rows (Text, Graphics, B-roll, Pictures, the zooms on Cuts & zooms): every piece on the row becomes a waiting "remove" edit
//   tagged with the row (`to: {lane}`). They hide live the way a removed piece does, and Export sends them to Claude like any removal.
const LANE_SND = { picture: "voice", voice: "voice", music: "music", sfx: "sfx" }, LANE_VIS = new Set(["text", "graphic", "broll", "image", "cut", "layout"]);
//   Layout (the owner 2026-11-22: "hiding Layout falls back to plain full screen"): every stretch that isn't full screen gets a waiting
//   "layout" edit to full screen, tagged `lane`; shown live as the plain footage there (clyp-livemp4.js). Cuts & zooms: the zooms
//   hide, and every cut is put back (a "remove" on the cut with its `restore` gap), so the clip plays as recorded (clyp-livecut.js).
const layLane = x => x.status === "pending" && x.kind === "layout" && !!x.from && x.from.lane === "layout";      // the row rides in `from` (kept by the Studio)
const LNI = { on: "M11 5L6 9H2v6h4l5 4V5z M15.5 8.5a5 5 0 010 7 M18.5 6a8.5 8.5 0 010 12", off: "M11 5L6 9H2v6h4l5 4V5z M22 9l-6 6 M16 9l6 6",
  eye: "M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z M12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6z",
  eyeOff: "M3 3l18 18 M10.6 5.1A10.9 10.9 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4.2 M6.6 6.6C3.8 8.4 2 12 2 12s3.5 7 10 7c1.9 0 3.5-.6 4.9-1.4 M9.9 9.9a3 3 0 0 0 4.2 4.2" };
const laneMuted = k => { const mu = D.live.mute || {}, key = LANE_SND[k]; return key === "music" ? !!(mu.music || D.live.musicOff) : !!mu[key]; };
const byLane = (x, k) => x.status === "pending" && x.kind === "remove" && !!x.to && typeof x.to === "object" && x.to.lane === k;   // the row rides in `to` (the Studio keeps only its own fields)
const laneHidden = k => D.items.some(x => byLane(x, k) || (k === "layout" && layLane(x)));
const laneOff = k => LANE_SND[k] ? laneMuted(k) : laneHidden(k);
const laneHideable = e => e && !isSound(e) && !/^window:/.test(e.type || "") && !(D.cant || {})["remove-" + e.type] && (e.type !== "cut" || !!(EX.cutGap && EX.cutGap(e)));
const laneCan = k => LANE_SND[k] ? D.sound !== false : LANE_VIS.has(k);
function toggleLane(k, name) {
  if (D.locked) return toast(lockMsg(), 3500);
  const nm = name || NAMEt(k);
  if (LANE_SND[k]) {
    const key = LANE_SND[k], was = laneMuted(k);
    op(() => { const mu = { ...(D.live.mute || {}) }; if (was) { delete mu[key]; if (key === "music") delete D.live.musicOff; } else mu[key] = true; D.live.mute = mu; });
    toast(was ? T("{1} is back on", { 1: nm }) : LM.meta ? T("{1} muted. The export leaves it out until you turn it back on", { 1: nm })
      : key === "voice" ? T("{1} muted. The export leaves it out until you turn it back on", { 1: nm })
      : T("{1} muted for the export. This video's sound is one piece, so the preview can't drop it alone", { 1: nm }), 3200);
    return;
  }
  if (laneHidden(k)) { op(() => { D.items = D.items.filter(x => !byLane(x, k) && !(k === "layout" && layLane(x))); }); return toast(T("{1} is back", { 1: nm })); }
  if (k === "layout") {
    const st = (S.man.sections || []).filter(x => x && !/^full screen\b/i.test(String(x.label || "").trim()) && x.t1 > x.t0);
    if (!st.length) return toast(T("Everything here is already plain full screen"), 3000);
    op(() => { for (const x of st) D.items.push({ id: uid(), kind: "layout", t: r2(x.t0), t1: r2(x.t1), to: "full", from: { lane: "layout" }, status: "pending", at: iso() }); });
    return toast(T("{1} hidden: plain full screen. The export uses it until you bring it back", { 1: nm }), 3200);
  }
  const evs = ((S.man && S.man.events) || []).filter(e => LANE(e.type) === k && laneHideable(e) && !askOf(e).remove);
  if (!evs.length) return toast(T("Nothing on {1} can be hidden here", { 1: nm }), 3000);
  op(() => { for (const e of evs) put("remove", e, e.type === "cut" ? { lane: k, restore: EX.cutGap(e) } : { lane: k }); });
  toast(T("{1} hidden. The export leaves it out until you bring it back", { 1: nm }), 3200);
}
(() => { const st = document.createElement("style"); st.textContent = `
#tlLabels .ln.lnCan{cursor:pointer;padding-right:4px} #tlLabels .ln.lnCan:hover{color:#e6e8eb}
#tlLabels .ln .lnBtn{margin-left:auto;flex:none;width:22px;height:22px;display:grid;place-items:center;border:0;border-radius:6px;background:transparent;color:#8d939c;cursor:pointer;padding:0}
#tlLabels .ln .lnBtn:hover{background:rgba(255,255,255,.08);color:#fff}
#tlLabels .ln.lnOff{color:#6b7079} #tlLabels .ln.lnOff em{text-decoration:line-through} #tlLabels .ln.lnOff .lnBtn{color:#ff6b6b;background:rgba(255,107,107,.12)}
#tl .lane.lnOff{opacity:.38} #tl .lane.lnOff .ev{filter:grayscale(1)}`; document.head.append(st); })();
function paintLaneBtns() {
  for (const n of $$("#tlLabels .ln")) {
    const k = n.dataset.lane; if (!laneCan(k)) { n.classList.remove("lnCan", "lnOff"); n.querySelector(".lnBtn")?.remove(); continue; }
    const off = laneOff(k), snd = !!LANE_SND[k], name = n.title || NAMEt(k);
    let b = n.querySelector(".lnBtn");
    if (!b) {
      b = document.createElement("button"); b.type = "button"; b.className = "lnBtn"; n.insertBefore(b, n.querySelector(".lgrip"));
      n.classList.add("lnCan"); n.addEventListener("click", ev => { if (ev.target.closest(".lgrip")) return; ev.stopPropagation(); toggleLane(k, n.title || NAMEt(k)); });
    }
    const was = b.dataset.state, now = (snd ? "s" : "v") + (off ? 1 : 0); if (was !== now) { b.dataset.state = now;
      b.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${snd ? (off ? LNI.off : LNI.on) : (off ? LNI.eyeOff : LNI.eye)}"/></svg>`; }
    const tip = snd ? (off ? T("Turn {1} back on", { 1: name }) : T("Mute {1} (the export leaves it out)", { 1: name })) : (off ? T("Bring {1} back", { 1: name }) : T("Hide {1} (the export leaves it out)", { 1: name }));
    b.title = tip; b.setAttribute("aria-label", tip); b.setAttribute("aria-pressed", off ? "true" : "false");
    n.classList.toggle("lnOff", off); $(`#lanes .lane[data-lane="${k}"]`)?.classList.toggle("lnOff", off && snd && k !== "picture");   // the Video row keeps its pictures: only its sound is off
  }
}
// a video with no separate sound parts (no stems: a captions-only edit, its sound is the voice): muting the Video row mutes the
// preview itself, at once (the owner 2026-11-22: "it still keep playing and no change at all")
setInterval(() => {
  if (LM.meta || D.cmp) { if (LM.noStem) LM.noStem = false; return; }
  const want = !!(D.live.mute || {}).voice;
  if (want && !video.muted) { video.muted = true; LM.noStem = true; } else if (!want && LM.noStem) { video.muted = false; LM.noStem = false; }
}, 150);
{ const tl0 = EX.timeline; EX.timeline = function () { if (tl0) tl0.apply(this, arguments); paintLaneBtns(); }; }
EX.laneOff = laneOff;

// ---------- CapCut timeline (the owner 2026-12-03: "i still cant selcet, do cut, trim, adjust, and cant edit live ... i want to be able to cut,
// drag and drop the sound, add transition, myself just like we do on capcut"). Approved plan, 6 steps:
//   1. the Video row is clips: split marks and live cut-outs show ON the footage; click a piece to pick it, drag its ends to trim
//      (= cut that much out, or bring a cut part back), Delete cuts it out. Live: the player skips it; Export takes it out (live_cuts.py)
//   2. every picked block gets CapCut handles just outside its ends, so even a 5 px caption can be trimmed; zoom goes to frame level
//   3. a sound dropped from Media plays at once (clyp-media.js -> live-sound.json "add" / "song"), see the Music row
//   4. transitions: a + at every join (jump cuts, B-roll in and out, layout changes, splits) on the Transitions row; Flash, Dip to
//      black, Dip to white, Zoom, Blur, Whip, with a length. Played live on the composition's own timeline (v2/clyp-trans.js) and
//      written into the page Export renders (tools/live_graphics.py "tr")
// Nothing renders until Export; every change is one ⌘Z step.
function vsSet(a) { vSplits(); VS.a = [...new Set(a.map(r2))].sort((x, y) => x - y); try { localStorage.setItem(VS.k, JSON.stringify(VS.a)); } catch {} }
const cutsMinus = (L, a, b) => { const o = []; for (const c of L) { if (c[1] <= a + 0.005 || c[0] >= b - 0.005) { o.push([c[0], c[1]]); continue; } if (c[0] < a - 0.005) o.push([c[0], r2(a)]); if (c[1] > b + 0.005) o.push([r2(b), c[1]]); } return o; };
function vPieces() {
  const D0 = dur(), cuts = LG.st.cuts || [], b = new Set([0, r2(D0)]);
  for (const x of vSplits()) if (x > 0.02 && x < D0 - 0.02) b.add(r2(x));
  for (const c of cuts) { if (c[0] > 0.02) b.add(r2(c[0])); if (c[1] < D0 - 0.02) b.add(r2(c[1])); }
  const L = [...b].sort((x, y) => x - y), P = [];
  for (let i = 0; i < L.length - 1; i++) { const a = L[i], z = L[i + 1]; if (z - a < 0.02) continue; const m = (a + z) / 2; P.push({ t: a, t1: z, cut: cuts.some(c => m >= c[0] && m < c[1]) }); }
  return P;
}
const vSame = (p, q) => !!p && !!q && Math.abs(p.t - q.t) < 0.015 && Math.abs(p.t1 - q.t1) < 0.015;
function vPick(p) {
  S.sel = null; D.addSel = null; D.trSel = null; D.secSel = null; D.lcut = null; D.vsel = { t: p.t, t1: p.t1 }; D.stretch = { t: p.t, t1: p.t1 };
  $$("#lanes .ev").forEach(d => d.classList.remove("sel")); video.pause(); drawStretch(); vDraw(); if (!S.locked) setTab("direct"); paint();
}
// a piece's new ends: what falls outside is cut out, what it reaches into that was cut out comes back (a cut part: the cut itself changes)
function vTrimTo(p, n) {
  const L = LG.st.cuts || [];
  if (p.cut) return cutsMerge([...cutsMinus(L, p.t, p.t1), [r2(n.t), r2(n.t1)]]);
  const o = cutsMinus(L, n.t, n.t1); if (n.t > p.t + 0.005) o.push([r2(p.t), r2(n.t)]); if (n.t1 < p.t1 - 0.005) o.push([r2(n.t1), r2(p.t1)]);
  return cutsMerge(o);
}
function vTrim(ev, p, side, el) {
  if (ev.button) return; ev.preventDefault(); ev.stopPropagation(); if (D.locked || !lgMain()) return;
  const sx = ev.clientX, s0 = side === "l" ? p.t : p.t1; let t = s0, moved = false, hit = null;
  const mv = m => { const dx = m.clientX - sx; if (!moved && Math.abs(dx) < 3) return; moved = true; D.drag = true;
    let x = clamp(s0 + dx / S.pps, 0, dur()); hit = snapAt(x, m.altKey); if (hit) x = hit.t;
    t = side === "l" ? Math.min(x, p.t1 - MIN) : Math.max(x, p.t + MIN);
    const a = side === "l" ? t : p.t, b = side === "l" ? p.t1 : t; if (el) { el.style.left = a * S.pps + "px"; el.style.width = Math.max(3, (b - a) * S.pps) + "px"; el.classList.add("vDrag"); }
    guide({ t0: a, t1: b, hit }); };
  const up = () => { removeEventListener("pointermove", mv); removeEventListener("pointerup", up); D.drag = false; guide(null);
    if (!moved || Math.abs(t - s0) < 0.01) { vPick(p); return; }
    const n = side === "l" ? { t: r2(t), t1: p.t1 } : { t: p.t, t1: r2(t) };
    op(() => { LG.st.cuts = vTrimTo(p, n); }); vPick(n);
    toast(p.cut ? T("Cut changed: you see it now; Export takes it out.") : (side === "l" ? n.t > p.t : n.t1 < p.t1) ? T("Trimmed: that part is cut out. Export takes it out.") : T("Put back: you see it now."), 2600); };
  addEventListener("pointermove", mv); addEventListener("pointerup", up);
}
function vDraw() {
  const l = $('.lane[data-lane="picture"]'); if (!l || !S.man) return; l.querySelectorAll(".vseg,.dHdl.vH").forEach(n => n.remove());
  if (!lgMain() || seqMode0()) return;
  const P = vPieces(); if (D.vsel && !P.some(p => vSame(p, D.vsel))) D.vsel = null;
  for (const p of P) {
    const d = document.createElement("div"), sel = vSame(p, D.vsel); d.className = "vseg" + (p.cut ? " vcut" : "") + (sel ? " sel" : "");
    d.style.left = p.t * S.pps + "px"; d.style.width = Math.max(2, (p.t1 - p.t) * S.pps) + "px";
    d.title = (p.cut ? T("Cut out") + "  " : T("Video clip") + "  ") + fmt2(p.t) + " – " + fmt2(p.t1) + "\n" + T("Click to pick it · drag its ends to trim · Delete cuts it out · S splits at the playhead");
    d.onpointerdown = ev => { if (ev.button) return; ev.preventDefault(); ev.stopPropagation(); const r = d.getBoundingClientRect(), x = ev.clientX - r.left, e2 = r.width >= 18 ? 6 : 0;
      if (sel && x < e2) return vTrim(ev, p, "l", d); if (sel && x > r.width - e2) return vTrim(ev, p, "r", d); vPick(p); seek(Math.min(Math.max(timeAt(ev), p.t), p.t1 - 0.01)); };
    l.append(d);
    if (sel && !D.locked) for (const side of ["l", "r"]) { const h = document.createElement("div"); h.className = "dHdl vH " + side; h.style.left = (side === "l" ? p.t * S.pps - 9 : p.t1 * S.pps) + "px"; h.title = T("Drag to trim");
      h.onpointerdown = ev => vTrim(ev, p, side, d); l.append(h); }
  }
}
const seqMode0 = () => { const ev = (S.man && S.man.events) || [], D0 = dur(); if (!(D0 > 0) || ev.some(e => e && e.type === "caption")) return false; let c = 0; for (const e of ev) if (e && (e.type === "broll" || e.type === "image")) c += Math.max(0, Math.min(D0, e.t1) - Math.max(0, e.t0)); return c >= 0.6 * D0; };
// CapCut handles on the picked block: just outside its ends, so a tiny caption still has two ends to grab
function hDraw() {
  $$("#lanes .dHdl.eH").forEach(n => n.remove()); if (D.locked || S.sel == null) return;
  const d = $(`#lanes .ev.sel[data-id="${CSS.escape(String(S.sel))}"]`), e = evById(S.sel); if (!d || !e || !d.classList.contains("dg") || e.type === "sfx" || e.type === "cut") return;
  for (const side of ["l", "r"]) { const h = document.createElement("div"); h.className = "dHdl eH " + side; h.title = T("Drag to trim");
    h.style.left = (side === "l" ? d.offsetLeft - 9 : d.offsetLeft + d.offsetWidth) + "px"; h.style.top = d.offsetTop + "px"; h.style.height = d.offsetHeight + "px";
    h.onpointerdown = ev => { const r = d.getBoundingClientRect(), x = side === "l" ? r.left - 1 : r.right + 1;      // evDown / clyp-slip read the side from where the pointer is
      ev.preventDefault(); ev.stopPropagation(); evDown(fakeDown(ev, x, d), d, e); };
    d.parentNode.append(h); }
}
const fakeDown = (ev, x, el) => ({ button: 0, clientX: x, clientY: ev.clientY, altKey: ev.altKey, shiftKey: ev.shiftKey, metaKey: ev.metaKey, ctrlKey: ev.ctrlKey, target: el, currentTarget: el, preventDefault() {}, stopPropagation() {} });
// ---------- transitions
const TRK = [["flash", "Flash"], ["black", "Dip to black"], ["white", "Dip to white"], ["zoom", "Zoom in"], ["zoomout", "Zoom out"], ["blur", "Blur"],
  ["whip", "Whip"], ["slide", "Slide"], ["slideup", "Slide up"], ["spin", "Spin"], ["shake", "Shake"], ["glitch", "Glitch"]];
const trName = k => T((TRK.find(x => x[0] === k) || [k, k])[1]);
// the template's own transitions (v2/clyp-trans.js clypTplFind, read from the live page; the owner 2026-12-04: "show the transiton that u
// use ... so if i dont like it or want to make change i can see it on timeline"). D.tpl = [{key, t, d, kind}]; picked as "tpl:<key>".
// Removing one saves {kind: "off"} at its time in LG.st.tr (so undo, saving and Export carry it); swapping = off + a library one there.
const TPLN = { flash: "Flash in", bar: "Light bar", bloom: "White bloom", dipout: "Dip to white, then black", blocks: "Block reveal", defocus: "Defocus", soft: "Blur dissolve", negative: "Negative flash", whip: "Whip" };
const tplName = k => T(TPLN[k] || k);
D.tpl = [];
const isOff = x => x && x.kind === "off";
const tplIsOff = it => Object.values(LG.st.tr || {}).some(x => isOff(x) && Math.abs(x.t - it.t) < 0.12);
const tplLive = () => (D.tpl || []).filter(it => !tplIsOff(it));
const tplOf = sel => typeof sel === "string" && sel.startsWith("tpl:") ? (D.tpl || []).find(it => "tpl:" + it.key === sel) || null : null;
function tplOff(it, put) {                     // switch the template's transition off; put = a library transition in its place
  if (D.locked || !lgMain()) return;
  op(() => { const o = { ...(LG.st.tr || {}) }; o["x" + Math.round(it.t * 1000)] = { t: it.t, kind: "off", d: 0.4 };
    if (put) o["tr" + Math.round(it.t * 1000)] = { t: it.t, kind: put, d: D.trLen || 0.4 }; LG.st.tr = o; });
  if (put) { D.trLast = put; trPick("tr" + Math.round(it.t * 1000)); trPreview("tr" + Math.round(it.t * 1000)); toast(T("Swapped for {name}", { name: trName(put) }), 2000); }
  else { D.trSel = null; renderTimeline(); paint(); toast(T("Removed. Undo brings it back."), 2400); }
}
function trJoins() {
  const L = [], D0 = dur(), add = t => { if (t > 0.15 && t < D0 - 0.15) L.push(r2(t)); };
  for (const e of S.man.events || []) { if (e.type === "cut") add((e.t0 + e.t1) / 2); else if ((e.type === "broll" || e.type === "image") && !askOf(e).remove && !e.slipGone) { const x = timesOf(e); add(x.t0); add(x.t1); } }
  for (const s of S.man.sections || []) add(s.t0);
  for (const x of vSplits()) add(x);
  for (const it of D.tpl || []) add(it.t);
  L.sort((a, b) => a - b); const o = []; for (const t of L) if (!o.length || t - o[o.length - 1] > 0.2) o.push(t); return o;
}
const trSnap = (t, off) => { if (off) return null; let best = null; for (const j of trJoins()) { const dd = Math.abs(j - t); if (dd <= 10 / S.pps && (!best || dd < best.d)) best = { t: j, kind: "Join", d: dd }; } return best || snapAt(t, off); };
function trAdd(t, kind, d) {
  if (D.locked || !lgMain()) return; const k = "tr" + Math.round(t * 1000);
  op(() => { LG.st.tr = { ...(LG.st.tr || {}), [k]: { t: r2(t), kind: kind || D.trLast || "flash", d: d || D.trLen || 0.4 } }; });
  trPick(k); seek(Math.max(0, t - 0.6)); toast(T("Transition added. Press play to see it."), 2400);
}
function trRemove(k) { op(() => { const o = { ...(LG.st.tr || {}) }; delete o[k]; LG.st.tr = o; }); D.trSel = null; renderTimeline(); paint(); }
function trSet(k, ch) { const x = (LG.st.tr || {})[k]; if (!x) return; op(() => { LG.st.tr = { ...LG.st.tr, [k]: { ...x, ...ch } }; }); if (ch.kind) D.trLast = ch.kind; if (ch.d) D.trLen = ch.d; }
function trPick(k) { S.sel = null; D.addSel = null; D.vsel = null; D.secSel = null; D.stretch = null; D.trSel = k; $$("#lanes .ev").forEach(d => d.classList.remove("sel")); drawStretch(); renderTimeline(); if (!S.locked) setTab("direct"); paint(); }
function trDown(ev, b, k) {
  if (ev.button) return; ev.preventDefault(); ev.stopPropagation(); const x0 = (LG.st.tr || {})[k]; if (!x0) return;
  const r = b.getBoundingClientRect(), x = ev.clientX - r.left, edge = r.width >= 18 ? 6 : 0, mode = D.locked || D.trSel !== k ? "pick" : x < edge || x < 0 ? "l" : x > r.width - edge ? "r" : "move";
  const sx = ev.clientX; let moved = false, t = x0.t, d = x0.d;
  const mv = m => { if (mode === "pick") return; const dx = m.clientX - sx; if (!moved && Math.abs(dx) < 3) return; moved = true; D.drag = true;
    if (mode === "move") { const h = trSnap(x0.t + dx / S.pps, m.altKey); t = clamp(h ? h.t : x0.t + dx / S.pps, 0.1, dur() - 0.1); guide({ t0: t - d / 2, t1: t + d / 2, hit: h }); }
    else { d = clamp(x0.d + (mode === "r" ? 2 : -2) * dx / S.pps, 0.15, 2); guide({ t0: t - d / 2, t1: t + d / 2 }); }
    const w = Math.max(14, d * S.pps); b.style.left = t * S.pps - w / 2 + "px"; b.style.width = w + "px"; };
  const up = () => { removeEventListener("pointermove", mv); removeEventListener("pointerup", up); D.drag = false; guide(null);
    if (!moved) { trPick(k); seek(Math.max(0, x0.t - 0.6)); return; } trSet(k, mode === "move" ? { t: r2(t) } : { d: r2(d) }); trPick(k); };
  addEventListener("pointermove", mv); addEventListener("pointerup", up);
}
function trDraw() {
  const l = $('.lane[data-lane="trans"]'); if (!l) return; l.querySelectorAll(".trx,.trPlus,.dHdl.tH").forEach(n => n.remove());
  if (!lgMain() || !LG.st.comp) { if (!l.querySelector(".ev")) l.dataset.empty = T("Transitions play on the live page: open the edited version"); return; }
  // no "+" at the joins any more (the owner 2026-12-03: "a transiton effect libary ... drag and drop my own instead of putting that plus
  // option"): transitions come from the Transitions panel on the left (v2/clyp-trlib.js), dropped on a join
  const TR = LG.st.tr || {};
  if (Object.values(TR).some(x => !isOff(x)) || tplLive().length || l.querySelector(".ev")) delete l.dataset.empty; else l.dataset.empty = T("Drag a transition here from the Transitions panel");
  for (const it of tplLive()) {
    if (Object.values(TR).some(x => !isOff(x) && Math.abs(x.t - it.t) < 0.12)) continue;
    const w = Math.max(14, it.d * S.pps), b = document.createElement("div"), sel = D.trSel === "tpl:" + it.key; b.className = "trx tpl" + (sel ? " sel" : ""); b.dataset.tr = "tpl:" + it.key;
    b.style.left = it.t * S.pps - w / 2 + "px"; b.style.width = w + "px"; b.title = tplName(it.kind) + "  " + fmt2(it.t) + "\n" + T("From the template. Click to swap or remove it · drop one from the Transitions panel on it to swap");
    b.innerHTML = w > 44 ? `<span>${esc(tplName(it.kind))}</span>` : "";
    b.onpointerdown = ev => { if (ev.button) return; ev.preventDefault(); ev.stopPropagation(); trPick("tpl:" + it.key); seek(Math.max(0, it.t - 0.6)); }; l.append(b);
  }
  for (const [k, x] of Object.entries(TR)) {
    if (isOff(x)) continue;
    const w = Math.max(14, x.d * S.pps), b = document.createElement("div"), sel = D.trSel === k; b.className = "trx" + (sel ? " sel" : ""); b.dataset.tr = k;
    b.style.left = x.t * S.pps - w / 2 + "px"; b.style.width = w + "px"; b.title = trName(x.kind) + "  " + fmt2(x.t) + " · " + x.d.toFixed(2) + " s\n" + T("Drag to move · drag its ends for the length · Delete removes it");
    b.innerHTML = w > 44 ? `<span>${esc(trName(x.kind))}</span>` : ""; b.onpointerdown = ev => trDown(ev, b, k); l.append(b);
    if (sel && !D.locked) for (const side of ["l", "r"]) { const h = document.createElement("div"); h.className = "dHdl tH " + side; h.style.left = (side === "l" ? x.t * S.pps - w / 2 - 9 : x.t * S.pps + w / 2) + "px"; h.title = T("Drag for the length");
      h.onpointerdown = ev => { const r = b.getBoundingClientRect(); ev.preventDefault(); ev.stopPropagation(); trDown(fakeDown(ev, side === "l" ? r.left - 1 : r.right + 1, b), b, k); }; l.append(h); }
  }
}
function paintTrans(box, k) {
  const x = LG.st.tr[k]; stagePreview(null);
  box.innerHTML = `<div class="dHead"><i class="dot" style="background:#c2410c"></i><b>${esc(T("Transition"))}</b><button type="button" class="timePill" id="dSeek">${fmt2(x.t)}</button><span class="dPill live">${esc(T("Live"))}</span></div>
    <div class="dHint">${esc(T("You see it at once. Export renders it."))}</div><div class="trKinds"></div>
    <label class="dField trLen"><span>${esc(T("Length"))}</span><input type="range" min="0.15" max="2" step="0.05" value="${x.d}"><b>${x.d.toFixed(2)} s</b></label><div class="dLine acts trActs"></div>`;
  $("#dSeek").onclick = () => seek(Math.max(0, x.t - 0.6));
  const kb = box.querySelector(".trKinds"); for (const [id, nm] of TRK) { const b = btn(nm, x.kind === id ? "on" : "ghost", () => { trSet(k, { kind: id }); paintInspect(); trPreview(k); }); b.dataset.kind = id; kb.append(b); }
  const rg = box.querySelector(".trLen input"), lb = box.querySelector(".trLen b"); rg.oninput = () => { lb.textContent = (+rg.value).toFixed(2) + " s"; }; rg.onchange = () => { trSet(k, { d: r2(+rg.value) }); paintInspect(); };
  const acts = box.querySelector(".acts");
  acts.append(btn("Play it", "", () => trPreview(k)), btn("Use on every join", "ghost", () => { const now = LG.st.tr[k], have = Object.values(LG.st.tr || {}); op(() => { const o = { ...LG.st.tr };
    for (const t of trJoins()) if (!have.some(h => !isOff(h) && Math.abs(h.t - t) < 0.2)) { o["tr" + Math.round(t * 1000)] = { t, kind: now.kind, d: now.d };
      const tp = tplAt(t); if (tp) o["x" + Math.round(tp.t * 1000)] = { t: tp.t, kind: "off", d: 0.4 }; }
    for (const kk in o) if (!isOff(o[kk])) o[kk] = { ...o[kk], kind: now.kind, d: now.d }; LG.st.tr = o; }); toast(T("Every join has it now"), 2200); renderTimeline(); }),
    btn("Delete", "dDanger", () => trRemove(k)));
}
function paintTpl(box, it) {
  stagePreview(null);
  box.innerHTML = `<div class="dHead"><i class="dot" style="background:#64748b"></i><b>${esc(tplName(it.kind))}</b><button type="button" class="timePill" id="dSeek">${fmt2(it.t)}</button><span class="dPill">${esc(T("From the template"))}</span></div>
    <div class="dHint">${esc(T("The template put this transition here. Swap it for one below, or remove it. You see it at once; Export renders it."))}</div><div class="trKinds"></div><div class="dLine acts trActs"></div>`;
  $("#dSeek").onclick = () => seek(Math.max(0, it.t - 0.6));
  const kb = box.querySelector(".trKinds"); for (const [id, nm] of TRK) { const b = btn(nm, "ghost", () => tplOff(it, id)); b.dataset.kind = id; kb.append(b); }
  box.querySelector(".acts").append(btn("Play it", "", () => { seek(Math.max(0, it.t - 0.8)); const end = it.t + it.d + 0.5; video.play().catch(() => {}); const w = () => { if (video.paused) return; if (video.currentTime >= end) video.pause(); else requestAnimationFrame(w); }; requestAnimationFrame(w); }),
    btn("Remove", "dDanger", () => tplOff(it)));
}
function trPreview(k) { const x = (LG.st.tr || {})[k]; if (!x) return; seek(Math.max(0, x.t - 0.8)); const end = x.t + x.d / 2 + 0.5; video.play().catch(() => {}); const w = () => { if (video.paused) return; if (video.currentTime >= end) video.pause(); else requestAnimationFrame(w); }; requestAnimationFrame(w); }
function trApply(w, doc, tl) {
  const L = Object.values(LG.st.tr || {}).map(x => [x.t, x.d, x.kind]).sort((a, b) => a[0] - b[0]), sig = JSON.stringify(L);
  try { if (!w.clypTrans || !w.clypTplFind) { const src = [window.clypTrans, window.clypTplFind].filter(Boolean).map(f => f.toString()).join("\n"); if (!src) return; const sc = doc.createElement("script"); sc.textContent = src; (doc.head || doc.documentElement).append(sc); }
    if (D.tplDoc !== doc) { D.tplDoc = doc; D.tpl = (w.clypTplFind(doc, tl) || []).map(x => ({ key: x.key, t: x.t, d: x.d, kind: x.kind })); setTimeout(() => { renderTimeline(); }, 0); }
  } catch (err) { console.warn("template transitions", err); }
  // a removed template transition brought back (undo): its tweens are gone from this page, so load it again
  if (doc.__clypTplOff && Object.keys(doc.__clypTplOff).some(key => { const it = (D.tpl || []).find(x => x.key === key); return it && !tplIsOff(it); })) { doc.__clypTplOff = null; if (EX.lgReload) EX.lgReload(); return; }
  if (doc.__clypTrSig === sig) return; if (!L.length && !doc.__clypTrSig) return;
  try {
    w.clypTrans(doc, tl, L); doc.__clypTrSig = sig; LG.at = -1; } catch (err) { console.warn("transitions", err); }
}
// the Transitions panel's way in (v2/clyp-trlib.js): where a drop lands, add or replace, change the picked one
const trAt = t => { for (const [k, x] of Object.entries(LG.st.tr || {})) if (!isOff(x) && Math.abs(x.t - t) < Math.max(0.2, x.d / 2)) return k; return null; };
const tplAt = t => tplLive().find(it => Math.abs(it.t - t) < Math.max(0.2, it.d / 2)) || null;
window.__clypTr = {
  kinds: () => TRK.map(([id, nm]) => ({ id, name: trName(id) })),
  ready: () => !D.locked && lgMain() && !!LG.st.comp,
  why: () => D.locked ? T("This version is locked") : T("Transitions play on the live page: open the edited version"),
  pps: () => S.pps, dur: () => dur(), now: () => video.currentTime,
  joins: () => trJoins(),
  // the join (or a transition already there) nearest t, within px pixels on the timeline; null if none is that close
  snap(t, px) { let best = null; const c = [...trJoins(), ...Object.values(LG.st.tr || {}).map(x => x.t)];
    for (const j of c) { const dd = Math.abs(j - t); if (dd * S.pps <= px && (!best || dd < Math.abs(best - t))) best = j; } return best; },
  has: t => !!trAt(t) || !!tplAt(t),
  drop(t, kind) { const tp = !trAt(t) && tplAt(t); if (tp) return tplOff(tp, kind); const k = trAt(t); if (k) { trSet(k, { kind }); trPick(k); trPreview(k); toast(T("Transition replaced: {name}", { name: trName(kind) }), 2000); return; } trAdd(t, kind); },
  // a click on a tile: change the picked transition, else the join nearest the playhead
  use(kind) { if (tplOf(D.trSel)) return tplOff(tplOf(D.trSel), kind);
    if (D.trSel && (LG.st.tr || {})[D.trSel]) { trSet(D.trSel, { kind }); paintInspect(); trPreview(D.trSel); return; }
    const now = video.currentTime, J = trJoins(); if (!J.length) return toast(T("No cuts to put a transition on yet"), 2400);
    const t = J.reduce((a, b) => Math.abs(b - now) < Math.abs(a - now) ? b : a); this.drop(t, kind); },
  sel: () => D.trSel && (LG.st.tr || {})[D.trSel] && !isOff(LG.st.tr[D.trSel]) ? LG.st.tr[D.trSel].kind : null,
};
// the rows: the Transitions row is there whenever the live page is
{ const lanes1 = EX.lanes; EX.lanes = have => { lanes1(have); if (lgMain() && LG.st.comp) have.add("trans"); }; }
{ const tl1 = EX.timeline; EX.timeline = () => { tl1(); vDraw(); trDraw(); zmDraw(); hDraw(); }; }
// a click anywhere else on the timeline lets go of a picked transition or video piece
document.addEventListener("pointerdown", ev => { if ((!D.trSel && !D.vsel) || !ev.target.closest || !ev.target.closest("#lanes") || ev.target.closest(".trx,.vseg,.dHdl,.trPlus")) return; if (D.vsel) D.stretch = null; D.trSel = null; D.vsel = null; setTimeout(() => { renderTimeline(); paint(); }, 0); }, true);
window.__kfEdits = { D, op, KIND, uid, r2, iso };
// the live layer for templates that build a plain video (clyp-livemp4.js, the owner 2026-11-21: "all our clyp system should be fixable live")
EX.lm = { D, LG, askOf, timesOf, wordsOf, pick: e => { video.pause(); pick(e, false); }, lgOn: () => lgOn(), del: () => deleteSelected(), canDrag: e => canDrag(e),
  // a B-roll swapped for another clip (a suggestion from the side panel): slot-media on its Visuals moment, shown live by clyp-livemp4.js
  swapTo: (e, to) => { const sl = (e.slot && D.slots.find(x => x.id === e.slot)) || slotFor(e); op(() => to ? put("slot-media", sl ? slotEv(sl) : e, to) : drop("slot-media", sl ? slotEv(sl) : e)); },
  swapOf: e => { const sl = (e.slot && D.slots.find(x => x.id === e.slot)) || slotFor(e), m = askOf(sl ? slotEv(sl) : e)["slot-media"]; return m ? m.to : null; } };
})();
