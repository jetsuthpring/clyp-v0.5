// B-roll as real clips on the Edit timeline (the owner 2026-11-14). Loaded after edits.js (v2.js).
//
//   "every b-roll we can adjust the place by our selves ... without ruining the train and cuts that AI has made"
//   "the b rolls are dead embeded ... all the b roll cut clip should be sepearated and show the trim ... switch my own
//    preference time, or add my own"
//
// Every B-roll piece is its own block on the B-roll row, with a picture of its clip and its two ends:
//   drag it            move it to another time (it keeps its length)
//   drag an end        trim it (the left end starts the clip later or earlier; the right end makes it shorter or longer)
//   Alt-drag, ← →      slide the footage under it (the same block, another part of the clip)
//   Delete             take it out ("Bring it back" undoes it)
//   Swap               "Swap with my own file" (an upload) plays in its place, same time, same look
//   Media panel        a clip dropped on the timeline is the creator's own B-roll, in the style's B-roll look
// Every change is live: slip-api.js -> tools/live_slip.py cuts that one piece and writes it into the composition the player
// plays, so it shows at once, and the Export render (made from that composition) has it. Nothing goes to Claude. Claude's
// cuts stay as Claude made them until the creator changes one, and "Back to Claude's" puts it back.
(() => {
const R = window.__rv; if (!R) return;
const { S, EX, video, $, $$, esc, toast, renderTimeline } = R;
const T = R.T || ((s, v) => s.replace(/\{(\w+)\}/g, (m, k) => v && k in v ? v[k] : m));
const SL = { id: null, clips: [], added: [], canAdd: false, fps: 30, rev: 0, px: {}, bust: {}, drag: null, nudge: null, saving: new Set() };
const KINDS = new Set(["broll", "image", "screenshot"]);
const main = () => !R.VQ || R.VQ === "?v=main";
const url = () => `/aurai/slip/${encodeURIComponent(S.id)}`;
const evOf = id => (S.man && S.man.events || []).find(e => e.id === id);
const f2 = t => { t = Math.max(0, +t || 0); const m = Math.floor(t / 60), s = (t - m * 60).toFixed(2); return `${m}:${s.padStart(5, "0")}`; };
const onFrame = t => Math.round(t * SL.fps) / SL.fps;
const near = (a, b, d) => Math.abs(a - b) < (d || 0.06);
const ADD = "clyp-add-";

// which of Claude's pieces a timeline block is (matched once on its original times), or which of the creator's own clips
const clipOf = e => !e || !main() || e.clypAdd ? null : e.slipEl ? SL.clips.find(c => c.el === e.slipEl) || null : null;
const addOf = e => e && e.clypAdd ? SL.added.find(a => a.id === e.clypAdd) || null : null;
const ours = e => { const c = clipOf(e); return !!(c && c.box) || !!addOf(e); };
const inOf = c => c.edit && c.edit.in != null ? c.edit.in : c.in0 != null ? c.in0 : c.at;
// the piece the player shows for a block: Claude's box, or the copy of it the creator's move made (live_slip.py "cx_<key>_" ids)
EX.brollEls = e => {
  if (!ours(e)) return undefined; if (e.slipGone) return null;
  const c = clipOf(e), a = addOf(e), key = s => String(s).replace(/[^\w-]/g, "");
  if (a) { const like = SL.clips.find(x => x.el === a.like) || SL.clips.find(x => x.box); return like && like.box ? ["cx_" + key(a.id) + "_" + like.box] : null; }
  return c.edit ? ["cx_" + key(c.el) + "_" + c.box] : [c.box];
};
// B-roll on its row never sits on another B-roll: a move or a trim stops at the blocks before and after it (the owner / peer 2026-11-18: "no overlap")
function room(e, s) {
  let lo = 0, hi = Infinity;
  for (const x of S.man.events || []) { if (x === e || !KINDS.has(x.type) || x.slipGone) continue; if (x.t1 <= s.t0 + 0.01) lo = Math.max(lo, x.t1); else if (x.t0 >= s.t1 - 0.01) hi = Math.min(hi, x.t0); }
  return { lo, hi };
}
const lenOf = c => c.len || 0;

// ---------- the timeline's B-roll at the times the creator set (v2.js calls this before it draws)
EX.preTimeline = () => {
  if (!S.man || !Array.isArray(S.man.events)) return;
  const evs = S.man.events;
  for (const e of evs) {
    if (e.clypAdd || !KINDS.has(e.type)) continue;
    if (!e._o) {
      const c = SL.clips.find(c => near(c.start, e.t0) && near(c.start + c.dur, e.t1, 0.12));
      if (!c) continue; e._o = { t0: e.t0, t1: e.t1 }; e.slipEl = c.el;
    }
    const c = SL.clips.find(x => x.el === e.slipEl), ed = c && c.edit;
    const pe = c && c.pend ? c.pend : ed;                                   // a move still saving shows where it was dropped
    const t0 = pe && pe.start != null ? pe.start : e._o.t0, d = pe && pe.dur != null ? pe.dur : e._o.t1 - e._o.t0;
    e.t0 = t0; e.t1 = t0 + d; e.slipGone = !!(ed && ed.gone);
  }
  // a video made only of B-roll: the row is exactly the composition's shots, in order (a timeline left from another template, or
  // shots the timeline never listed, would show blocks that change nothing: the owner 2026-11-22 "removing clip doesnt work")
  if (seq() && SL.clips.length) {
    for (let i = evs.length - 1; i >= 0; i--) { const x = evs[i]; if (KINDS.has(x.type) && !x.clypAdd && !x.slipEl) evs.splice(i, 1); }
    for (const c of SL.clips) {
      if (evs.some(x => x.slipEl === c.el)) continue; const ed = c.edit || {}, t0 = ed.start != null ? ed.start : c.start, d = ed.dur != null ? ed.dur : c.dur;
      evs.push({ id: "shot-" + c.el, type: "broll", slot: c.el, slipEl: c.el, _o: { t0: c.start, t1: c.start + c.dur }, t0, t1: t0 + d, slipGone: !!ed.gone, text: c.clip || c.el, by: "claude" });
    }
    for (let i = evs.length - 1; i >= 0; i--) if (KINDS.has(evs[i].type) && evs[i].slipGone) evs.splice(i, 1);     // a shot taken out leaves the row (the gap closed); undo brings it back
    evs.sort((a, b) => a.t0 - b.t0);
    // a montage's shots overlap the next one by a frame (the template's own join): the block ends where the next shot starts, so the
    // row is one line of shots end to end; the hidden frame (_ov) stays with the shot whenever it changes
    const sh = evs.filter(x => KINDS.has(x.type) && !x.clypAdd);
    sh.forEach((x, i) => { const nx = sh[i + 1]; x._ov = 0; if (nx && nx.t0 > x.t0 + 0.01 && nx.t0 < x.t1 - 0.001) { x._ov = x.t1 - nx.t0; x.t1 = nx.t0; } });
  }
  for (let i = evs.length - 1; i >= 0; i--) if (evs[i].clypAdd && !SL.added.some(a => a.id === evs[i].clypAdd)) evs.splice(i, 1);
  for (const a of SL.added) {
    let e = evs.find(x => x.clypAdd === a.id);
    if (!e) { e = { id: ADD + a.id, type: "broll", clypAdd: a.id }; evs.push(e); }
    e.t0 = a.start; e.t1 = a.start + a.dur; e.text = a.name || T("My clip");
    if (seq() && !a.split) e.layer = "over"; else delete e.layer;          // a split half is a shot of its own, in the line                        // a montage: it plays over the shots under it, on its own line above them
  }
};

async function load() {
  const id = S.id; if (!id) return;
  try { const r = await fetch(url(), { cache: "no-store" }), j = await r.json(); if (S.id !== id) return; adopt(j); } catch {}
}
function adopt(j, reload) {
  if (!j || !Array.isArray(j.clips)) return;
  if (SL.id !== S.id) { SL.px = {}; SL.bust = {}; } SL.id = S.id; SL.clips = j.clips; SL.added = j.added || []; SL.canAdd = !!j.canAdd; SL.fps = +j.fps || 30; SL.rev = j.rev || 0; SL.snap = j.snap || null;
  if (!SL.drag && !SL.nudge) renderTimeline(); if (reload && EX.lgReload) EX.lgReload(); else if (EX.lgKick) EX.lgKick();
  if (EX.paintInspect && S.sel && ours(evOf(S.sel))) EX.paintInspect();
}
// every change is one step of the Edit tab's undo / redo (edits.js), like a caption or a sound (the owner 2026-11-16: "cant click undo")
async function post(body, okMsg, noUndo) {
  const id = S.id, key = body.el || "new", before = !noUndo && EX.snapAll ? EX.snapAll() : null; SL.saving.add(key); renderTimeline();
  try {
    const r = await fetch(url(), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json(); if (!r.ok || !j.clips) throw new Error(j.error || "not saved");
    SL.saving.delete(key); if (S.id !== id) return j; adopt(j, true); if (before && EX.pushUndo) EX.pushUndo(before); if (okMsg) toast(okMsg, 3200); return j;
  } catch (e) { SL.saving.delete(key); for (const c of SL.clips) delete c.pend; renderTimeline(); if (EX.lgReload) EX.lgReload(); toast(T("Couldn't change that B-roll: {e}", { e: e.message }), 4500); return null; }
}
const LIVE = () => T("You see it now; Export renders it.");
EX.brollSnap = () => SL.snap || null;
EX.brollOwns = e => ours(e);
EX.brollClip = e => { const c = clipOf(e); return c ? { src0: c.src0, swap: c.edit && c.edit.swap, in: inOf(c) } : null; };
EX.brollBusy = () => SL.saving.size > 0 || !!SL.drag || !!SL.nudge;
EX.brollPut = st => {                                                       // undo / redo: the B-roll as it was
  const was = Object.fromEntries(SL.clips.map(c => [c.el, c.at]));
  return post({ action: "put", state: st }, null, true).then(j => {
    if (!j) return j; let n = 0; for (const c of SL.clips) if (was[c.el] !== c.at) { SL.bust[c.el] = Date.now(); n++; }   // a slid piece cut again under its own name
    if (n && EX.lgReload) EX.lgReload(); return j; });
};

// ---------- moves and trims (a drag, or typed Starts / Ends in the Edit tab)
function setClip(e, t0, t1, tIn) {
  const c = clipOf(e), a = addOf(e), dur = Math.max(2 / SL.fps, t1 - t0);
  if (a) return post({ action: "add", el: a.id, start: t0, dur, in: tIn != null ? tIn : a.in }, T("Your clip now plays {a} – {b}. ", { a: f2(t0), b: f2(t0 + dur) }) + LIVE());
  if (!c) return;
  c.pend = { start: t0, dur };                                              // the block stays where it was dropped while the cut is made
  return post({ action: "edit", el: c.el, start: t0, dur, in: tIn != null ? tIn : inOf(c) }, T("This B-roll now plays {a} – {b}. ", { a: f2(t0), b: f2(t0 + dur) }) + LIVE());
}
// the part of the clip a new left end starts at: a trim at the left starts the footage later (or earlier) by the same amount
function trimIn(e, cur, t0, t1) { if (!near(t1, cur.t1, 0.005)) return cur.in; return Math.max(0, cur.in + (t0 - cur.t0)); }
EX.brollTimes = (e, tt) => {
  if (!ours(e)) return false; if (e.slipGone) { toast(T("Bring it back first to change it")); return true; }
  const cur = { t0: e.t0, t1: e.t1, in: addOf(e) ? addOf(e).in || 0 : inOf(clipOf(e)) };
  if (near(tt.t0, e.t0, 0.005) && near(tt.t1, e.t1, 0.005)) return true;
  if (seq() && !addOf(e)) { const nd = tt.t1 - tt.t0; if (!near(tt.t0, e.t0, 0.005) && near(nd, e.t1 - e.t0, 0.005)) seqMove(e, tt.t0 + nd / 2);
    else seqTrim(e, "r", e.t0, e.t0 + nd, cur.in); return true; }
  setClip(e, tt.t0, tt.t1, trimIn(e, cur, tt.t0, tt.t1)); return true;
};
// the longest a block can be from its in-point, and the earliest its left end can go (the clip's own start)
function limits(e) {
  const c = clipOf(e), a = addOf(e), still = a && a.kind === "image";
  const tIn = a ? a.in || 0 : inOf(c), L = still ? 3600 : a ? (a.len || 3600) : lenOf(c) || 3600;
  return { tIn, minT0: e.t1 - (tIn + (e.t1 - e.t0)), maxT1: e.t0 + (L - tIn) - 0.03 };
}

// ---------- a video made only of B-roll (a montage, the owner 2026-11-22: "i still cant adjust to the timeline that i want, and also the
// removing clip doesnt work"): the shots ARE the video, end to end, so they ripple like an editor's timeline. Stretching or trimming
// a shot moves every shot after it along; dragging a shot's middle puts it in another place in the order; Delete takes it out and
// closes the gap. One request writes them all into the composition at once (live_slip.py many).
const seq = () => !!(R.seqMode && R.seqMode());
const seqShots = () => (S.man.events || []).filter(x => KINDS.has(x.type) && !x.slipGone && (!x.clypAdd || (addOf(x) || {}).split) && ours(x)).sort((a, b) => a.t0 - b.t0);   // the creator's own clips lie over the shots, not among them
const itemOf = (x, t0, dur, tIn) => { const c = clipOf(x), a = addOf(x), o = { start: onFrame(t0) }; if (dur != null) o.dur = onFrame(dur); if (tIn != null) o.in = Math.max(0, Math.round(tIn * 1000) / 1000);
  return a ? { add: a, ...o } : { el: c.el, ...o }; };
function postMany(items, msg) {
  const own = items.filter(x => x.add), many = items.filter(x => !x.add);
  if (!many.length && !own.length) return renderTimeline();
  const before = EX.snapAll ? EX.snapAll() : null;
  let p = many.length ? post({ action: "many", items: many }, own.length ? null : msg, true) : Promise.resolve({});
  for (const x of own) p = p.then(r => r && post({ action: "add", el: x.add.id, start: x.start, dur: x.dur != null ? x.dur : x.add.dur, in: x.in != null ? x.in : x.add.in }, null, true));
  return p.then(r => { if (r && before && EX.pushUndo) EX.pushUndo(before); if (r && own.length && msg) toast(msg, 3200); return r; });
}
// the shots after a changed one, each moved by dt (only those that really move)
const rippleAfter = (list, i, dt) => Math.abs(dt) < 0.5 / SL.fps ? [] : list.slice(i + 1).map(x => itemOf(x, x.t0 + dt));
function seqTrim(e, mode, t0, t1, tIn) {
  const list = seqShots(), i = list.indexOf(e); if (i < 0) return;
  const d0 = e.t1 - e.t0, dur = Math.max(2 / SL.fps, t1 - t0);
  // either end keeps where the shot starts (the left end changes which part of its clip it opens on); what follows moves by the change
  const items = [itemOf(e, e.t0, dur + (e._ov || 0), tIn), ...rippleAfter(list, i, dur - d0)];
  return postMany(items, T("Shot now {d} s; the shots after it moved along. ", { d: dur.toFixed(2) }) + LIVE());
}
function seqMove(e, mid) {
  const list = seqShots(), i = list.indexOf(e); if (i < 0) return;
  const rest = list.filter(x => x !== e); let j = rest.findIndex(x => (x.t0 + x.t1) / 2 > mid); if (j < 0) j = rest.length;
  if (j === i) return renderTimeline();
  rest.splice(j, 0, e); let t = list[0].t0; const items = [];
  for (const x of rest) { if (Math.abs(x.t0 - t) > 0.5 / SL.fps) items.push(itemOf(x, t)); t += x.t1 - x.t0; }
  return postMany(items, T("Shot moved to place {n}. ", { n: j + 1 }) + LIVE());
}
function seqRemove(e) {
  const list = seqShots(), i = list.indexOf(e); if (i < 0) return false; const c = clipOf(e), a = addOf(e);
  const after = rippleAfter(list, i, -(e.t1 - e.t0));
  if (a) { if (S.sel === e.id) S.sel = null; post({ action: "unadd", el: a.id }, null).then(r => r && postMany(after, T("Shot taken out; the gap closed. ") + LIVE())); return true; }
  return postMany([{ el: c.el, gone: true }, ...after], T("Shot taken out; the gap closed. Press “Bring it back” to undo it. ") + LIVE()), true;
}

// ---------- the drag: body = move, ends = trim (edits.js's snapping), Alt = slide the footage
EX.slipDown = (ev, d, e, pick) => {
  if (!ours(e)) return false;
  const c = clipOf(e), a = addOf(e), key = c ? c.el : a.id;
  if (SL.saving.has(key)) return true;
  if (e.slipGone) { pick(e, true); return true; }
  if (ev.target.closest(".slReset")) { restore(e); return true; }
  const r = d.getBoundingClientRect(), x = ev.clientX - r.left, edge = r.width >= 18 ? 7 : 0;
  if (ev.altKey && c && c.mode && !c.edit) return slipDrag(ev, d, e, c, pick);          // the footage under Claude's block
  if (ev.altKey) return inDrag(ev, d, e, pick);                                          // the footage under a moved / own block
  const sq = seq() && !a, mode = x < edge ? "l" : x > r.width - edge ? "r" : "move", s = { t0: e.t0, t1: e.t1 }, lim = limits(e), sx = ev.clientX, rm = seq() ? { lo: 0, hi: Infinity } : room(e, s);   // a montage: shots ripple, and the creator's own clip lies over them
  const later = sq && mode !== "move" ? seqShots().filter(x => x.t0 >= e.t1 - 0.01).map(x => $(`#lanes .ev[data-id="${CSS.escape(x.id)}"]`)).filter(Boolean) : [];
  let moved = false, res = null;
  const mv = m => { const dx = m.clientX - sx; if (!moved && Math.abs(dx) < 3) return; moved = true;
    res = EX.dragTo(mode, s, dx / S.pps, m.shiftKey);
    if (mode === "l" && res.t0 < lim.minT0) res.t0 = Math.max(0, lim.minT0);         // the clip has nothing earlier to show
    if (mode === "r" && res.t1 > lim.maxT1) res.t1 = lim.maxT1;                       // ... or later
    const len = s.t1 - s.t0;                                                           // not over the B-roll next to it
    if (mode === "move") { if (res.t0 < rm.lo) { res.t0 = rm.lo; res.t1 = rm.lo + len; } if (res.t1 > rm.hi) { res.t1 = rm.hi; res.t0 = Math.max(rm.lo, rm.hi - len); } if (res.t1 - res.t0 < len - 0.001) { res.t0 = s.t0; res.t1 = s.t1; } }
    else if (mode === "l") res.t0 = Math.min(Math.max(res.t0, rm.lo), res.t1 - 2 / SL.fps); else res.t1 = Math.max(Math.min(res.t1, rm.hi), res.t0 + 2 / SL.fps);
    if (sq && mode === "l") { const nd = res.t1 - res.t0; res.t0 = s.t0; res.t1 = s.t0 + nd; }          // a montage shot keeps its start: the left end opens it on another part
    d.style.left = res.t0 * S.pps + "px"; d.style.width = Math.max(3, (res.t1 - res.t0) * S.pps) + "px"; d.classList.add("dDragging"); EX.guide(res);
    for (const b of later) b.style.transform = `translateX(${((res.t1 - res.t0) - (s.t1 - s.t0)) * S.pps}px)`;      // the shots after it follow while dragging
    if (EX.dragLive) EX.dragLive(e, res, mode, s); };
  const stop = () => { removeEventListener("pointermove", mv); removeEventListener("pointerup", up); removeEventListener("keydown", esc2, true); EX.guide(null); d.classList.remove("dDragging"); for (const b of later) b.style.transform = ""; };
  const up = () => { stop(); if (!moved || !res) return pick(e, true);
    if (sq) { if (EX.dragDone) EX.dragDone(e, true); pick(e, false);
      if (mode === "move") return seqMove(e, (res.t0 + res.t1) / 2);
      const nd = res.t1 - res.t0; if (Math.abs(nd - (e.t1 - e.t0)) < 0.5 / SL.fps) return renderTimeline();
      return seqTrim(e, mode, e.t0, e.t0 + nd, mode === "l" ? Math.max(0, lim.tIn - (nd - (e.t1 - e.t0))) : lim.tIn); }
    const t0 = onFrame(res.t0), t1 = onFrame(res.t1); if (near(t0, e.t0, 0.004) && near(t1, e.t1, 0.004)) { if (EX.dragDone) EX.dragDone(e, false); return renderTimeline(); }
    if (EX.dragDone) EX.dragDone(e, true);
    const tIn = mode === "l" ? Math.max(0, lim.tIn + (t0 - e.t0)) : lim.tIn; setClip(e, t0, t1, tIn); pick(e, false); };
  const esc2 = k => { if (k.key === "Escape") { k.stopPropagation(); stop(); if (EX.dragDone) EX.dragDone(e, false); renderTimeline(); } };
  addEventListener("pointermove", mv); addEventListener("pointerup", up); addEventListener("keydown", esc2, true);
  return true;
};
// the footage under a moved block or the creator's own clip: a new in-point, the same place and length
function inDrag(ev, d, e, pick) {
  const c = clipOf(e), a = addOf(e), lim = limits(e), L = a ? (a.kind === "image" ? 0 : a.len || 0) : lenOf(c), span = Math.max(0, L - (e.t1 - e.t0) - 0.05);
  const sx = ev.clientX; let moved = false, t = lim.tIn;
  const tip = document.createElement("span"); tip.className = "slTip";
  const mv = m => { const dx = m.clientX - sx; if (!moved && Math.abs(dx) < 3) return; moved = true; d.classList.add("slipping"); if (!tip.parentNode) d.append(tip);
    t = onFrame(Math.max(0, Math.min(span, lim.tIn + dx / S.pps * (m.shiftKey ? 0.2 : 1)))); tip.textContent = T("In") + " " + f2(t); };
  const up = () => { removeEventListener("pointermove", mv); removeEventListener("pointerup", up); d.classList.remove("slipping"); tip.remove();
    if (!moved) return pick(e, true); if (near(t, lim.tIn, 0.5 / SL.fps)) return renderTimeline(); setClip(e, e.t0, e.t1, t); };
  addEventListener("pointermove", mv); addEventListener("pointerup", up); return true;
}

// ---------- delete, bring back, back to Claude's, swap, the creator's own clip
function restore(e) {
  const c = clipOf(e); if (!c) return;
  post({ action: "restore", el: c.el }, T("Back to Claude's B-roll"));
}
EX.brollRemove = (e, viaKey) => {
  if (!ours(e)) return false;
  const c = clipOf(e), a = addOf(e);
  if (a) { if (S.sel === e.id) S.sel = null; post({ action: "unadd", el: a.id }, T("Your clip is off the timeline")); return true; }
  if (e.slipGone) { if (viaKey) toast(T("Already removed: press “Bring it back” to keep it")); else post({ action: "unremove", el: c.el }, T("This B-roll is back")); return true; }
  if (seq()) return seqRemove(e);
  post({ action: "remove", el: c.el }, T("This B-roll is out. Press “Bring it back” to undo it. ") + LIVE()); return true;
};
// Split at the playhead (the owner 2026-11-27: "Split at the playhead (button + S key)" on every track): the clip ends at the playhead and a
// second clip, the same footage from that frame on, plays from there in the same look. Each half moves, trims and deletes on its own
EX.brollSplit = (e, t) => {
  if (!ours(e)) return false; if (e.slipGone) { toast(T("Bring it back first to split it")); return true; }
  const c = clipOf(e), a = addOf(e), el = a ? a.id : c.el, f = 2 / SL.fps; t = onFrame(t);
  if (t < e.t0 + f || t > e.t1 - f) { toast(T("Put the playhead inside the clip to split it")); return true; }
  post({ action: "split", el, t }, T("Split at {t}: two clips now, each moves, trims and deletes on its own. ", { t: f2(t) }) + LIVE());
  return true;
};
EX.brollSwap = (e, j) => {
  if (!ours(e) || !j || !(j.src || j.lib)) return false;
  const c = clipOf(e), a = addOf(e);
  if (a) { const before = EX.snapAll ? EX.snapAll() : null;                // one undo step for the two
    post({ action: "unadd", el: a.id }, null, true).then(r => r && post({ action: "add", src: j.src, start: e.t0, dur: e.t1 - e.t0, in: 0, name: j.name }, T("Swapped. ") + LIVE(), true))
      .then(r => { if (r && before && EX.pushUndo) EX.pushUndo(before); }); }
  else post(Object.assign({ action: "edit", el: c.el, in: +j.in || 0 }, j.lib ? { lib: j.lib } : { src: j.src }), T("Swapped. ") + LIVE());
  return true;
};
EX.brollAdd = (x, t) => {
  if (!SL.canAdd || !main() || !x || !x.src || (x.kind !== "video" && x.kind !== "image")) return false;
  const D = R.dur(), len = x.kind === "video" ? Math.min(Math.max(x.duration || 3, 0.5), 4) : 2.5;
  t = Math.max(0, Math.min(D - 0.5, t || 0));
  // on the row at once while it is cut (the owner 2026-11-22: "dragging the footage to the timeline still not working and not showing the
  // change on timeline"); the answer replaces it, a failure takes it off again
  const tmp = { id: "a000000", start: onFrame(t), dur: Math.min(len, D - t), in: 0, name: x.name || T("My clip"), kind: x.kind, adding: true };
  SL.added = [...SL.added.filter(a => !a.adding), tmp]; renderTimeline();
  post({ action: "add", src: x.src, start: onFrame(t), dur: Math.min(len, D - t), in: 0, name: x.name }, T("Your clip is on the B-roll row at {t}. ", { t: f2(t) }) + LIVE())
    .then(r => { if (!r) { SL.added = SL.added.filter(a => !a.adding); renderTimeline(); } });
  return true;
};
// the Edit tab for a B-roll: what it is, Live, and its own buttons
EX.brollActs = (box, e, acts) => {
  if (!ours(e)) return;
  const c = clipOf(e), a = addOf(e), mine = !!a || !!(c && c.edit), head = box.querySelector(".dHead");
  if (head && mine && !head.querySelector(".dPill")) head.insertAdjacentHTML("beforeend", `<span class="dPill live">${esc(T("Live"))}</span>`);
  const w = box.querySelector("#dWhenSel"); if (w) w.insertAdjacentHTML("afterend", `<div class="dHint brWhat">${esc(a ? T("Your clip: {n}", { n: a.name || "" }) : c.edit && c.edit.swap ? T("Now: {n}", { n: c.edit.swap }) : (c.clip || ""))}</div>`);
  box.querySelectorAll(".dWhat").forEach(n => n.remove());                // the piece's file name ("b3.mp4") says nothing; its clip's name does
  acts.innerHTML = ""; acts.classList.add("brActs");
  const b = (label, cls, fn, title) => { const x = document.createElement("button"); x.type = "button"; x.className = "btn sm " + (cls || ""); x.textContent = T(label); x.onclick = fn; if (title) x.title = T(title); acts.append(x); };
  if (e.slipGone) b("Bring it back", "", () => EX.brollRemove(e));
  else {
    b("Delete", "dDanger", () => EX.brollRemove(e), "Delete key");
    if (EX.pickFile) b("Swap with my own file", "", () => EX.pickFile(j => EX.brollSwap(e, j)));
  }
  if (c && c.edit) b("Back to Claude's", "ghost", () => restore(e));
  box.querySelectorAll("#dT0,#dT1").forEach(i => { i.disabled = !!e.slipGone; });
};

// ---------- slide the footage under Claude's own block (Alt-drag, ← →): the piece is cut again from a new in-point
const span = c => Math.max(0, c.len - c.dur - 0.05);
function proxyFor(c) {
  if (SL.px[c.el]) return SL.px[c.el];
  SL.px[c.el] = fetch(url(), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "proxy", el: c.el }) })
    .then(r => r.json()).then(j => { if (!j.url) throw new Error(j.error || "no copy"); SL.px[c.el] = j; return j; })
    .catch(() => { delete SL.px[c.el]; return null; });
  return SL.px[c.el];
}
function card(c, d) {
  let k = $("#slipCard");
  if (!k) { k = document.createElement("div"); k.id = "slipCard"; k.innerHTML = `<div class="slF"><video muted playsinline preload="auto"></video><b></b></div><div class="slF"><video muted playsinline preload="auto"></video><b></b></div><p></p>`; document.body.append(k); }
  const r = d.getBoundingClientRect(), W = 300; k.style.left = Math.max(8, Math.min(innerWidth - W - 8, r.left + r.width / 2 - W / 2)) + "px"; k.style.top = Math.max(8, r.top - 128) + "px";
  return k;
}
function show(c, d, t) {
  const k = card(c, d), px = SL.px[c.el], [a, b] = k.querySelectorAll("video"), [la, lb] = k.querySelectorAll(".slF b");
  la.textContent = T("In") + " " + f2(t); lb.textContent = T("Out") + " " + f2(t + c.dur);
  const dv = t - c.ai; k.querySelector("p").innerHTML = `${esc(c.clip || "")} · ${Math.abs(dv) < 0.5 / SL.fps ? esc(T("Claude's part")) : (dv > 0 ? "+" : "−") + Math.abs(dv).toFixed(2) + " s " + esc(T("from Claude's"))}`;
  let bv = d.querySelector("video.slBVid"), tip = d.querySelector(".slTip");
  if (!tip) { tip = document.createElement("span"); tip.className = "slTip"; d.append(tip); } tip.textContent = f2(t);
  if (px && px.url) {
    if (!bv) { bv = document.createElement("video"); bv.className = "slBVid"; bv.muted = true; bv.playsInline = true; bv.preload = "auto"; d.prepend(bv); }
    for (const [v, at] of [[a, t + 0.02], [b, t + c.dur - 0.04], [bv, t + 0.02]]) {
      if (v.dataset.src !== px.url) { v.dataset.src = px.url; v.src = px.url; }
      const lt = Math.max(0, Math.min(px.to - px.from - 0.04, at - px.from)); v.classList.toggle("off", at < px.from || at > px.to);
      try { if (Math.abs(v.currentTime - lt) > 0.5 / SL.fps) v.currentTime = lt; } catch {}
    }
    k.classList.remove("wait");
  } else { k.classList.add("wait"); if (px && px.then) px.then(() => { if ((SL.drag && SL.drag.c === c) || (SL.nudge && SL.nudge.c === c)) show(c, d, (SL.drag || SL.nudge).t); }); }
}
function hide() { const k = $("#slipCard"); if (k) k.remove(); }
async function commitSlip(c, t) {
  t = onFrame(t); if (Math.abs(t - c.at) < 0.5 / SL.fps) { renderTimeline(); return; }
  const id = S.id, el = c.el, was = c.at, before = EX.snapAll ? EX.snapAll() : null; c.at = t; SL.saving.add(el); renderTimeline();
  try {
    const r = await fetch(url(), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: Math.abs(t - c.ai) < 0.5 / SL.fps ? "reset" : "set", el, in: t }) });
    const j = await r.json(); if (!r.ok || !j.clips) throw new Error(j.error || "not saved");
    SL.saving.delete(el); SL.bust[el] = Date.now(); if (S.id !== id) return; adopt(j); if (before && EX.pushUndo) EX.pushUndo(before);
    toast(Math.abs(t - c.ai) < 0.5 / SL.fps ? T("Back to Claude's part of this B-roll") : T("B-roll now plays from {t} of its clip. You see it now; Export renders it.", { t: f2(t) }), 3200);
  } catch (e) { SL.saving.delete(el); c.at = was; renderTimeline(); toast(T("Couldn't slide that B-roll: {e}", { e: e.message }), 4000); }
}
function slipDrag(ev, d, e, c, pick) {
  const s = { c, d, e, x0: ev.clientX, in0: c.at, t: c.at, moved: false }; SL.drag = s; proxyFor(c);
  const mv = m => { const dx = m.clientX - s.x0; if (!s.moved && Math.abs(dx) < 3) return; s.moved = true; d.classList.add("slipping");
    s.t = onFrame(Math.max(0, Math.min(span(c), s.in0 + dx / S.pps * (m.shiftKey ? 0.2 : 1)))); show(c, d, s.t); };
  const stop = () => { removeEventListener("pointermove", mv); removeEventListener("pointerup", up); removeEventListener("keydown", esc2, true); SL.drag = null; hide(); d.classList.remove("slipping"); };
  const up = () => { stop(); if (!s.moved) return pick(e, true); commitSlip(c, s.t); };
  const esc2 = k => { if (k.key === "Escape") { k.stopPropagation(); stop(); renderTimeline(); } };
  addEventListener("pointermove", mv); addEventListener("pointerup", up); addEventListener("keydown", esc2, true);
  return true;
}
addEventListener("keydown", k => {
  if ((k.key !== "ArrowLeft" && k.key !== "ArrowRight") || k.shiftKey || k.metaKey || k.ctrlKey || k.altKey || SL.drag) return;
  const a = document.activeElement; if (a && (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.isContentEditable)) return;
  const e = evOf(S.sel), c = clipOf(e), d = e && $(`#lanes .ev[data-id="${CSS.escape(e.id)}"]`); if (!c || !c.mode || c.edit || !d || SL.saving.has(c.el)) return;
  k.preventDefault(); k.stopImmediatePropagation(); proxyFor(c);
  if (!SL.nudge || SL.nudge.c !== c) SL.nudge = { c, t: c.at };
  const n = SL.nudge; n.t = onFrame(Math.max(0, Math.min(span(c), n.t + (k.key === "ArrowLeft" ? -1 : 1) / SL.fps)));
  d.classList.add("slipping"); show(c, d, n.t);
  clearTimeout(n.timer); n.timer = setTimeout(() => { if (SL.nudge !== n) return; SL.nudge = null; hide(); const d2 = $(`#lanes .ev[data-id="${CSS.escape(e.id)}"]`); if (d2) d2.classList.remove("slipping"); commitSlip(c, n.t); }, 700);
}, true);

// ---------- the blocks: a picture of each clip, its ends, what is the creator's own, what is out
const wrap = (k, f) => { const o = EX[k]; EX[k] = function () { const r = o ? o.apply(this, arguments) : undefined; f.apply(this, arguments); return r; }; };
wrap("timeline", () => {
  if (!S.man) return;
  $$("#lanes .ev[data-id]").forEach(d => {
    const e = evOf(d.dataset.id); d.classList.remove("slOk", "slMine", "slSaving", "brClip", "brGone", "brOwn");
    if (!e || !ours(e)) return;
    const c = clipOf(e), a = addOf(e), key = c ? c.el : a.id, rev = a ? a.t : c.edit ? c.edit.t : 0;
    d.classList.add("brClip"); if (a) d.classList.add("brOwn"); if (c && c.edit && !e.slipGone) d.classList.add("slMine"); if (e.slipGone) d.classList.add("brGone");
    if (SL.saving.has(key)) d.classList.add("slSaving");
    d.style.backgroundImage = `url("${url()}/thumb/${encodeURIComponent(key)}.jpg?v=${rev || 0}")`;
    const L = d.querySelector(".evL"); if (L) L.textContent = e.slipGone ? T("Removed") : a ? a.name || T("My clip") : c.edit && c.edit.swap ? c.edit.swap : c.clip || L.textContent;
    const h = Math.round(d.offsetHeight || 30); d.style.backgroundSize = `auto ${h}px`;
    d.title = `${a ? T("My clip") : T("B-roll")} ${f2(e.t0)} – ${f2(e.t1)}\n${a ? a.name || "" : c.edit && c.edit.swap ? c.edit.swap : c.clip || ""}\n\n` +
      (e.slipGone ? T("Taken out. Pick it and press “Bring it back”.") : T("Drag to move it. Drag an end to trim it. Alt-drag slides the footage. Delete takes it out."));
    if (c && c.edit && S.sel === e.id && !d.querySelector(".slReset")) { const b = document.createElement("span"); b.className = "slReset"; b.title = T("Back to Claude's"); b.textContent = "↺"; d.append(b); }
  });
});
wrap("load", () => { SL.clips = []; SL.added = []; SL.px = {}; SL.id = S.id; load(); });
wrap("select", id => { const c = clipOf(evOf(id)); if (c && c.mode && !c.edit) proxyFor(c); });
const busy0 = EX.busy; EX.busy = () => !!SL.drag || !!SL.nudge || SL.saving.size > 0 || !!(busy0 && busy0());
// the player plays the composition while a B-roll change isn't in the preview on screen yet
EX.slipWanted = () => main() && S.version === "edited" && (SL.clips.some(c => c.live) || SL.added.some(a => a.live));
// The render engine shows a timed piece ([data-start]) only inside its own time and hides it with visibility outside it; the bare
// composition in the player has no engine, so a template that leans on that (Modern Classic: its slides, flashes and B-roll boxes)
// would show every piece at once. While a change is shown live, do what the engine does; put each piece back as it was otherwise.
function engineVis(doc, on) {
  const t = video.currentTime, root = doc.querySelector("[data-composition-id]");
  for (const n of doc.querySelectorAll("[data-start]")) {
    if (n === root || (n.parentElement && n.parentElement.closest("[data-composition-id]") !== root)) continue;   // a nested composition keeps its own clock
    // a copy Clyp wrote (data-clyp-box) is hidden by its own style and shown by the timeline only in its own time, so whatever it
    // was when first seen says nothing: it is visible inside its time, hidden outside (2026-11-23: a copy first seen outside its time stayed hidden for good)
    const cb = n.hasAttribute("data-clyp-box");
    if (!("slVis" in n.dataset)) { if (!on) continue; const v0 = n.style.getPropertyValue("visibility"); n.dataset.slVis = cb ? "visible" : v0 === "hidden" && n.classList.contains("clip") ? "" : v0; }   // a timed clip the player hid because the playhead was outside it is not hidden by design
    if (n.style.getPropertyPriority("visibility") === "important") continue;
    const s = +n.dataset.start || 0, du = n.dataset.duration != null ? +n.dataset.duration : Infinity, inside = t >= s - 1e-3 && t < s + du;
    const want = cb ? (inside ? "visible" : "hidden") : !on || inside ? n.dataset.slVis : "hidden"; if (n.style.getPropertyValue("visibility") !== want) n.style.setProperty("visibility", want);
    if (!on) delete n.dataset.slVis;
  }
}
EX.slipFrame = doc => {
  const on = EX.slipWanted() || !!(EX.dragging && EX.dragging()) || !!(EX.liveTimed && EX.liveTimed()); if (on || SL.vis) { engineVis(doc, on); SL.vis = on; }
  for (const c of SL.clips) {
    const rev = c.t || SL.bust[c.el]; if (!c.mode || !rev) continue; const v = doc.getElementById(c.el); if (!v) continue;
    if (c.mode === "file") { if (v.dataset.mediaStart !== String(c.at)) v.dataset.mediaStart = String(c.at); continue; }
    const want = String(v.getAttribute("src") || "").split("?")[0] + "?slip=" + rev;
    if (v.getAttribute("src") !== want) { v.setAttribute("src", want); try { v.load(); } catch {} }
  }
  for (const v of doc.querySelectorAll('video[data-clyp="copy"]')) {          // a piece cut again under the same name: the new one
    const want = String(v.getAttribute("src") || "").split("?")[0] + "?b=" + SL.rev;
    if (v.getAttribute("src") !== want) { v.setAttribute("src", want); try { v.load(); } catch {} }
  }
};
wrap("poll", () => { const now = Date.now(); if (!SL.drag && !SL.nudge && !SL.saving.size && now - (SL.at || 0) > 8000) { SL.at = now; load(); } });
})();
