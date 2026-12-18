(() => {
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];

// type -> [name, colour, lane]
const TYPES = {
  bar: ["Bar", "#f5b041", "text"], caption: ["Caption", "#f7dc6f", "text"], headline: ["Headline", "#f8c471", "text"],
  cut: ["Cut", "#ec7063", "cut"],
  graphic: ["Motion graphic", "#a98bf5", "graphic"], animation: ["Animation", "#bb8fce", "graphic"], panel: ["Panel", "#c39bd3", "graphic"], zoom: ["Zoom", "#d7a5e8", "graphic"],
  image: ["Image", "#5dade2", "image"], broll: ["B-roll", "#48c9b0", "image"], screenshot: ["Screenshot", "#76d7c4", "image"],
  insert: ["Insert", "#f1948a", "insert"], definition: ["Definition card", "#f9e79f", "insert"], logo: ["Logo", "#f5b7b1", "insert"],
  sfx: ["Sound effect", "#85c1e9", "audio"], music: ["Music", "#7fb3d5", "audio"] };
const LANES = [["layout", "Layout"], ["text", "Text + captions"], ["cut", "Cuts"], ["graphic", "Graphics"], ["image", "Images + B-roll"], ["insert", "Inserts"], ["audio", "Sound"], ["ctx", "Sections"], ["note", "My notes"]];
const tinfo = k => TYPES[k] || [k ? k[0].toUpperCase() + k.slice(1) : "Edit", "#aeb6bf", "insert"];
const NAME = k => tinfo(k)[0], COL = k => tinfo(k)[1], LANE = k => tinfo(k)[2];
const TAGS = ["Wording", "Timing", "Colour", "Remove", "Add", "Image", "Design", "Audio"];
const fps = () => (S.man && +S.man.fps > 0 && +S.man.fps) || 29.97;           // the preview's frame rate (manifest "fps"), for , and .
const STATUS = { preview: "Waiting for your review", changes: "Changes sent to Claude", approved: "Approved - final rendering", final: "Final delivered" };

// Embedded in another app (Clyp's Preview stage): /v2/?embed=1&base=/rv&id=<project>&v=<version>. No header; the host app has the buttons.
const Q = new URLSearchParams(location.search), EMBED = Q.has("embed"), BASE = Q.get("base") || "";
const V = EMBED && Q.get("v") || null, VQ = V ? "?v=" + encodeURIComponent(V) : "";     // one trial version of the edit: its timeline and its notes
if (EMBED) document.body.classList.add("embed");
// Direct editing lives in edits.js, which only the Studio loads (see the end of this file): these are its hooks into the player, and all stay empty in Edit Review
const EX = {};
// the creator's accent colour: embedded, the Studio sets it on this page; on its own (Edit Review) it comes from /api/brand (creator setup),
// set the same way (--accent, --accent2 a touch lighter, --accentBg a 14% wash). None set: v2.css's default stays.
function applyAccent(c) {
  c = typeof c === "string" ? c.trim() : ""; if (!c || !(window.CSS && CSS.supports && CSS.supports("color", c))) return;
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c); let x = m && m[1]; if (x && x.length === 3) x = [...x].map(d => d + d).join("");
  const rgb = x ? [0, 2, 4].map(i => parseInt(x.slice(i, i + 2), 16)) : null, de = document.documentElement.style;
  de.setProperty("--accent", c);
  de.setProperty("--accent2", rgb ? `rgb(${rgb.map(v => Math.round(v + (255 - v) * .14)).join(",")})` : `color-mix(in srgb,${c} 86%,#fff)`);
  de.setProperty("--accentBg", rgb ? `rgba(${rgb.join(",")},.14)` : `color-mix(in srgb,${c} 14%,transparent)`);
}
if (!EMBED) fetch("/api/brand").then(r => r.ok ? r.json() : null).then(b => applyAccent(b && b.accent)).catch(() => {});
// notes: the ones shown here (this version), the other versions' (kept so a whole-list save never drops them), ids deleted here but not yet saved,
// ids changed here and not yet saved (dirty: id -> the rev of its last change), ids the server has (known), a local change counter (rev) and the
// last rev the server has. merge: does the server merge by id ({notes, deleted}) or keep exactly what it gets?
let S = { id: null, man: null, notes: [], other: [], deleted: new Set(), dirty: new Map(), known: new Set(), rev: 0, savedRev: 0, merge: null, list: [], pps: 4, filter: "open", editFilter: "all", version: "edited", sel: null, tag: null, editingId: null, locked: false, evPicked: false, confirmDel: null, pf: "review" };
const video = $("#video");

const fmt = t => { t = Math.max(0, t || 0); const h = Math.floor(t / 3600), m = Math.floor(t % 3600 / 60), s = Math.floor(t % 60); return h ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`; };
const fmt1 = t => { const r = Math.round(Math.max(0, t || 0) * 10) / 10, w = Math.floor(r), f = Math.round((r - w) * 10); return fmt(w) + (f ? "." + f : ""); };   // 1:30 or 1:30.5
// "1:30", "1:30.5", "90", "12.5", "1:02:03" -> seconds; "" -> null; anything else -> NaN
const parseT = v => { v = String(v || "").trim().replace(",", "."); if (!v) return null; if (!/^(\d+:){0,2}\d+(\.\d+)?$/.test(v)) return NaN; return v.split(":").map(Number).reduce((a, x) => a * 60 + x, 0); };
// the end of a note's stretch: after the start, inside the video. "1.30" with no colon is seconds, unless that's before the start and 1 min 30
// is inside the video: then 1 min 30. Anything else before the start is an error, never quietly moved.
function parseEnd(v, t) {
  let x = parseT(v); if (x === null) return { t1: null }; if (isNaN(x)) return { err: "Type the end time like 1:30" };
  const m = String(v).trim().match(/^(\d+)[.,](\d\d)$/), ms = m ? +m[1] * 60 + +m[2] : 0;
  if (m && x <= t + 0.05 && +m[2] < 60 && ms > t + 0.05 && ms <= dur() + 0.5) x = ms;
  if (x <= t + 0.05) return { err: `The end has to be after the start (${fmt1(t)})` };
  return { t1: Math.round(Math.min(x, dur()) * 100) / 100 };
}
const uid = () => "n" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const dur = () => (S.man && S.man.duration) || 1;
const openNotes = () => S.notes.filter(n => n.status !== "done");
const ago = ms => { const s = (Date.now() - ms) / 1000; if (s < 90) return "just now"; if (s < 3600) return Math.round(s / 60) + " min ago"; if (s < 86400) return Math.round(s / 3600) + " h ago"; return Math.round(s / 86400) + " d ago"; };
async function api(p, opt) {
  const r = await fetch(BASE + p, opt); let d = null; try { d = await r.json(); } catch {}
  if (!r.ok) { const e = new Error((d && d.error) || "The app answered " + r.status); e.status = r.status; throw e; }
  return d;
}
function toast(msg, ms) { const t = $("#toast"); t.textContent = msg; t.classList.remove("hidden"); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.add("hidden"), ms || 2200); }

// ---------- video picker ----------
async function refreshList() { try { S.list = ((await api("/api/projects")) || []).sort((a, b) => (b.updated || 0) - (a.updated || 0)); } catch { S.list = S.list || []; } renderPicker(); }
function renderPicker() {
  const q = $("#pickSearch").value.toLowerCase();
  const rows = S.list.filter(p => (S.pf === "all" || p.status === "preview" || p.status === "changes" || p.id === S.id) && (!q || (p.title + " " + p.id).toLowerCase().includes(q)));
  $("#pickList").innerHTML = rows.length ? rows.map(p => `<div class="pItem ${p.id === S.id ? "cur" : ""}" data-id="${p.id}"><span class="sdot ${p.status}"></span>
    <div class="pt"><div>${esc(p.title)}</div><small>${STATUS[p.status] || p.status} · ${fmt(p.duration)}${p.updated ? " · " + ago(p.updated) : ""}</small></div>
    ${p.open ? `<span class="pc">${p.open} open</span>` : ""}</div>`).join("") : `<div class="empty">Nothing waiting for review. <a href="#" id="pfAll" style="color:var(--accent)">Show all videos</a></div>`;
  $$("#pickList .pItem").forEach(el => el.onclick = () => { closePicker(); if (el.dataset.id !== S.id) { location.hash = el.dataset.id; } });
  const a = $("#pfAll"); if (a) a.onclick = e => { e.preventDefault(); setPF("all"); };
}
function setPF(f) { S.pf = f; $$(".pickFilters button").forEach(b => b.classList.toggle("on", b.dataset.pf === f)); renderPicker(); }
$$(".pickFilters button").forEach(b => b.onclick = () => setPF(b.dataset.pf));
function openPicker() {
  refreshList(); const m = $("#pickMenu"); m.classList.remove("hidden"); $("#pickSearch").value = ""; setTimeout(() => $("#pickSearch").focus(), 20);
  m.style.top = NARROW.matches ? Math.round($("#pickBtn").getBoundingClientRect().bottom + 6) + "px" : "";   // narrow: pinned to the frame's sides, just under the button
}
function closePicker() { $("#pickMenu").classList.add("hidden"); }
$("#pickBtn").onclick = e => { e.stopPropagation(); $("#pickMenu").classList.contains("hidden") ? openPicker() : closePicker(); };
$("#pickSearch").oninput = renderPicker;
document.addEventListener("click", e => { if (!e.target.closest(".picker")) closePicker(); });

// ---------- load ----------
async function init() {
  setInterval(pollNotes, 4000);                 // pick up Claude's replies and done marks while the page stays open
  if (EMBED) { await load(Q.get("id")); return; }
  await refreshList();
  const want = location.hash.slice(1) || (S.list.find(p => p.status === "preview" || p.status === "changes") || S.list[0] || {}).id;
  if (want) await load(want); else { $("#pickTitle").textContent = "No videos yet"; }
  window.addEventListener("hashchange", () => { const id = location.hash.slice(1); if (id && id !== S.id) load(id); });
}
async function load(id) {
  await flush(); clearTimeout(saveTimer); saveTimer = null; failed = false;     // finish saving this video's notes before switching (unsent ones stay in this browser)
  let d; try { d = await api("/api/projects/" + id + VQ); } catch (e) { toast(e.status === 404 ? "That video isn't in the app" : "Can't reach the app: is it running?", 4000); return; }
  const man = d.manifest || {}, vv = V && Array.isArray(man.versions) && man.versions.find(x => x && x.id === V);
  S.sig = manSig(man);                                                          // which preview this is (a new one from Claude changes it)
  if (vv) for (const k of ["events", "duration", "sections", "transcript", "fps", "width", "height", "aspect"]) if (vv[k] != null) man[k] = vv[k];   // this trial version's own timeline
  S.id = id; S.man = man; S.man.events = S.man.events || []; S.sel = null; S.approval = d.approval || { status: "preview" }; if (EX.load) EX.load(d);
  S.deleted = new Set(); S.dirty = new Map(); S.rev = S.savedRev = 0; S.confirmDel = null; fromServer(d.notes); setNotes(d.notes || []); restoreStash();
  if (!EMBED && location.hash.slice(1) !== id) history.replaceState(null, "", "#" + id);
  document.title = `${S.man.title || id} · Edit Review`;
  $("#pickTitle").textContent = S.man.title || id; $("#durTime").textContent = fmt(dur()); newBar(false);
  setVersion("edited", true); fitStage();
  buildTags(); buildEditFilters(); buildLanes(); renderStatus(); renderAll(); resetComposer(true); restoreDraft(); fit(); tellHost();
}
// a short fingerprint of the preview: Claude's "rev" (Edit Review), the video, its length and shape, and every edit on it
const hash = s => { let h = 5381; for (let i = 0; i < s.length; i++) h = (h * 33 ^ s.charCodeAt(i)) >>> 0; return h.toString(36); };
const manSig = m => hash(JSON.stringify([m.rev ?? null, (m.video && m.video.edited) || null, m.duration, m.width, m.height, m.fps ?? null, !!(m.media && m.media.edited),
  (m.events || []).map(e => e && [e.id, e.t0, e.t1, e.type, e.text])]));
// the media address for this preview: a new preview gets a new address, so the browser never plays a copy it kept of the old one
const mediaQ = () => "?" + new URLSearchParams(Object.assign(V ? { v: V } : {}, { r: S.sig || "" }));
function setVersion(v, first) {
  const ok = S.man.media || {};
  $$("#versionToggle button").forEach(b => { b.classList.toggle("on", b.dataset.v === v); if (b.dataset.v === "original") { b.disabled = !ok.original; b.title = ok.original ? "Untouched footage" : "No original footage for this video"; } });
  const msg = $("#stageMsg");
  if (!ok[v]) { msg.classList.remove("hidden"); msg.textContent = v === "edited" ? "The preview is still being prepared. Reload in a minute." : "The original footage isn't ready yet."; if (!first) return; }
  else msg.classList.add("hidden");
  const t = video.currentTime || 0, playing = !video.paused;
  S.version = v; video.src = BASE + `/media/${S.id}/${v}` + mediaQ();
  video.onloadedmetadata = () => { video.currentTime = Math.min(t, video.duration || t); if (playing) video.play(); };
}
$$("#versionToggle button").forEach(b => b.onclick = () => setVersion(b.dataset.v));

// fit the video into the free space, whatever its shape
const NARROW = matchMedia("(max-width:860px)");
function fitStage() {
  if (!S.man) return; const m = S.man, ar = m.aspect || (m.width && m.height ? m.width / m.height : 16 / 9);
  const w = $("#stageWrap"), cs = getComputedStyle(w), padV = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom), W = w.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  // one-column layout (narrow frame): the stage is as tall as the video needs, at most ~60% of the frame
  if (NARROW.matches) { const h = Math.max(150, Math.min(Math.round(innerHeight * 0.6), Math.round(W / ar))) + padV + "px"; if (w.style.height !== h) w.style.height = h; } else if (w.style.height) w.style.height = "";
  const H = w.clientHeight - padV, two = !!(EX.two && EX.two());                // two: Compare versions, side by side
  let vw = two ? (W - 12) / 2 : W, vh = vw / ar; if (vh > H) { vh = H; vw = H * ar; }
  Object.assign($("#stage").style, { width: Math.floor(vw) + "px", height: Math.floor(vh) + "px" });
  if (two) EX.fit(Math.floor(vw), Math.floor(vh));
}
const onResize = () => { fitStage(); lastKey = ""; if (S.man) { const fitted = S.pps <= S.fitPps + 0.001; if (fitted) fit(); else { S.fitPps = Math.max(0.01, ($("#tlScroll").clientWidth - 8) / dur()); S.pps = Math.max(S.pps, S.fitPps); renderTimeline(); } } };
const ro = new ResizeObserver(() => onResize()); ro.observe($("#stageWrap")); ro.observe($("#tlScroll"));
// a short notes panel (the Studio's Preview in a low window, a small laptop screen): the composer folds to one line until N or a click,
// so the notes and Claude's replies stay in view
new ResizeObserver(() => document.body.classList.toggle("shortPanel", !NARROW.matches && $("#panel").clientHeight < 460)).observe($("#panel"));
window.addEventListener("resize", () => { if (S.man) sizeTimeline(); });     // the frame got taller or shorter (a banner above it in the Studio): keep every lane in view

// ---------- status + approval ----------
function renderStatus() {
  const st = S.approval.status || "preview", order = ["preview", "changes", "approved", "final"], i = order.indexOf(st);
  $$("#steps li").forEach((li, k) => { li.className = k < i ? "done" : k === i ? "cur" + (k >= 2 ? " ok" : "") : ""; });
  $("#pickDot").className = "sdot " + st;
  const n = openNotes().length;
  $("#changesBtn").textContent = n ? `Send ${n} note${n > 1 ? "s" : ""} to Claude` : "Send notes to Claude";
  $("#changesBtn").disabled = !n || st === "final";
  $("#changesBtn").className = "btn" + (n ? "" : " quiet");
  $("#approveBtn").disabled = st === "final" || st === "approved";
  $("#approveBtn").textContent = st === "final" ? "Final delivered" : st === "approved" ? "Approved" : "Approve & render final";
}
async function setApproval(obj) {
  await flush(); if (S.rev !== S.savedRev) { toast("Your notes aren't saved yet: is the app running?", 4000); return false; }
  try { S.approval = await api(`/api/projects/${S.id}/approval`, { method: "PUT", body: JSON.stringify(obj) }); } catch { toast("Can't reach the app: is it running?", 4000); return false; }
  renderStatus(); refreshList(); return true;
}
$("#approveBtn").onclick = () => {
  const n = openNotes().length; $("#apWarn").classList.toggle("hidden", !n);
  $("#apWarn").textContent = n ? `You still have ${n} open note${n > 1 ? "s" : ""}. Approving renders the final without them. Send them to Claude instead if they should be applied.` : "";
  $("#batchRow").classList.toggle("hidden", !S.man.batch); $("#approveDialog").showModal();
};
$("#apCancel").onclick = () => $("#approveDialog").close();
$("#apConfirm").onclick = async () => { const ok = await setApproval({ status: "approved", applyToBatch: $("#apBatch").checked }); $("#approveDialog").close(); if (ok) toast(S.approval.claude && S.approval.claude.on ? "Approved. Claude is rendering the final now." : "Approved, but Claude isn't listening right now: say \u201crender the final\u201d in Claude Code.", 5000); };
$("#changesBtn").onclick = async () => {
  await flush(); let txt;
  try { const r = await fetch(BASE + `/api/projects/${S.id}/brief` + VQ); if (!r.ok) throw 0; txt = await r.text(); } catch { toast("Can't reach the app: is it running?", 4000); return; }
  $("#briefText").value = txt; try { await navigator.clipboard.writeText(txt); } catch {} $("#sendDialog").showModal();
};
$("#sendCancel").onclick = () => $("#sendDialog").close();
$("#sendConfirm").onclick = async () => { const ok = await setApproval({ status: "changes", openNotes: openNotes().length }); $("#sendDialog").close(); if (ok) toast(S.approval.claude && S.approval.claude.on ? "Sent. Claude is applying your notes now." : "Sent, but Claude isn't listening right now: say \u201capply my review notes\u201d in Claude Code.", 5000); };

// ---------- timeline ----------
function lanesPresent() {
  const have = new Set(S.man.events.map(e => LANE(e.type))); if ((S.man.sections || []).length) have.add("ctx"); have.add("note"); if (EX.lanes) EX.lanes(have);
  return LANES.filter(([k]) => have.has(k));
}
function buildLanes() {
  const L = lanesPresent();
  $("#tlLabels").innerHTML = L.map(([k, n]) => `<div>${n}</div>`).join("");
  $("#lanes").innerHTML = L.map(([k]) => `<div class="lane" data-lane="${k}"></div>`).join("");
  S.laneN = L.length; sizeTimeline();
  $$(".lane").forEach(l => l.addEventListener("mousedown", e => { if (e.target === l && !(EX.laneDown && EX.laneDown(e, l))) { scrubbing = true; seek(timeAt(e)); } }));
  const types = [...new Set(S.man.events.map(e => e.type))];
  $("#legend").innerHTML = types.map(k => `<span><i class="dot" style="background:${COL(k)}"></i>${NAME(k)}</span>`).join("");
}
// timeline height: every lane (My notes is the last) when there's room, at most ~40% of the frame; recomputed when the frame resizes
function sizeTimeline() { const need = 39 + 23 + (S.laneN || 3) * 24 + 14; document.documentElement.style.setProperty("--tlH", Math.min(need, Math.max(150, Math.round(innerHeight * 0.4))) + "px"); }
$("#tlScroll").addEventListener("scroll", () => { $("#tlLabels").scrollTop = $("#tlScroll").scrollTop; });   // lane names follow the lanes
function renderTimeline() {
  const sc = $("#tlScroll"), W = Math.max(sc.clientWidth, Math.ceil(dur() * S.pps)); $("#tlInner").style.width = W + "px";
  const ruler = $("#ruler"); ruler.innerHTML = "";
  const step = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 1800].find(s => s * S.pps >= 64) || 1800;
  for (let t = 0; t <= dur(); t += step) ruler.insertAdjacentHTML("beforeend", `<div class="tick" style="left:${t * S.pps}px">${fmt(t)}</div>`);
  S.notes.filter(n => n.status !== "done").forEach(n => ruler.insertAdjacentHTML("beforeend", `<div class="rpin" style="left:${n.t * S.pps}px"></div>`));
  const lane = k => $(`.lane[data-lane="${k}"]`);
  $$(".lane").forEach(l => l.innerHTML = "");
  const frag = {};
  S.man.events.forEach(e => {
    const w = Math.max(3, (e.t1 - e.t0) * S.pps), k = LANE(e.type);
    (frag[k] = frag[k] || []).push(`<div class="ev ${S.sel === e.id ? "sel" : ""}" data-id="${e.id}" style="left:${e.t0 * S.pps}px;width:${w}px;background:${COL(e.type)}" title="${esc(NAME(e.type))} ${fmt(e.t0)}–${fmt(e.t1)}&#10;${esc(e.text)}">${w > 46 ? esc(e.text) : ""}</div>`);
  });
  (S.man.sections || []).forEach(s => { const w = Math.max(3, (s.t1 - s.t0) * S.pps); (frag.ctx = frag.ctx || []).push(`<div class="ev ctx" style="left:${s.t0 * S.pps}px;width:${w}px" title="${esc(s.label)}">${w > 90 ? esc(s.label) : ""}</div>`); });
  S.notes.forEach(n => { const w = n.t1 ? Math.max(6, (n.t1 - n.t) * S.pps) : 6; (frag.note = frag.note || []).push(`<div class="pin ${n.status === "done" ? "done" : ""}" data-nid="${n.id}" style="left:${n.t * S.pps}px;width:${w}px" title="${fmt(n.t)}: ${esc(n.text)}"></div>`); });
  for (const k in frag) { const l = lane(k); if (l) l.innerHTML = frag[k].join(""); }
  $$("#lanes .ev[data-id]").forEach(d => d.onmousedown = ev => { ev.stopPropagation(); selectEvent(d.dataset.id, true); });
  $$("#lanes .pin").forEach(d => d.onmousedown = ev => { ev.stopPropagation(); const n = S.notes.find(x => x.id === d.dataset.nid); seek(n.t); setTab("notes"); if (n.status === "done" && S.filter === "open") setFilter("all"); flash(n.id); });
  placePlayhead(); if (EX.timeline) EX.timeline();
}
function placePlayhead() { $("#playhead").style.left = video.currentTime * S.pps + "px"; }
function follow() { const sc = $("#tlScroll"), x = video.currentTime * S.pps; if (x < sc.scrollLeft + 30 || x > sc.scrollLeft + sc.clientWidth - 60) sc.scrollLeft = Math.max(0, x - sc.clientWidth * 0.25); }
// zoom between "whole video" and 60 px/s, or 8x the whole video for short reels (so + always enlarges)
function setZoom(pps) { const sc = $("#tlScroll"), anchor = video.currentTime, off = anchor * S.pps - sc.scrollLeft; S.pps = Math.min(Math.max(60, S.fitPps * 8), Math.max(S.fitPps, pps)); renderTimeline(); sc.scrollLeft = anchor * S.pps - off; }
function fit() { const sc = $("#tlScroll"); S.fitPps = Math.max(0.01, (sc.clientWidth - 8) / dur()); S.pps = S.fitPps; renderTimeline(); sc.scrollLeft = 0; }
$("#zoomIn").onclick = () => setZoom(S.pps * 1.6); $("#zoomOut").onclick = () => setZoom(S.pps / 1.6); $("#zoomFit").onclick = fit;
$("#tlScroll").addEventListener("wheel", e => { if (e.ctrlKey || e.metaKey) { e.preventDefault(); setZoom(S.pps * (e.deltaY < 0 ? 1.15 : 1 / 1.15)); } }, { passive: false });
const timeAt = e => { const r = $("#tlInner").getBoundingClientRect(); return Math.max(0, Math.min(dur(), (e.clientX - r.left) / S.pps)); };
let scrubbing = false;
$("#ruler").addEventListener("mousedown", e => { scrubbing = true; seek(timeAt(e)); });
window.addEventListener("mousemove", e => { if (scrubbing) seek(timeAt(e)); });
window.addEventListener("mouseup", () => scrubbing = false);

// ---------- playback ----------
function seek(t) { video.currentTime = Math.max(0, Math.min(dur(), t)); tick(); }
// one frame at the preview's own rate: land in the middle of the next / previous frame so no press is lost or doubled
function stepFrame(d) { video.pause(); const f = fps(), i = Math.floor(video.currentTime * f + 1e-3); seek(Math.max(0, i + d + 0.5) / f); }
const togglePlay = () => video.paused ? video.play() : video.pause();
$("#playBtn").onclick = togglePlay; video.addEventListener("click", togglePlay);
$("#back5").onclick = () => seek(video.currentTime - 5); $("#fwd5").onclick = () => seek(video.currentTime + 5);
$("#rate").onchange = e => video.playbackRate = +e.target.value;
const syncPlay = () => { const p = video.paused; $("#icPlay").classList.toggle("hidden", !p); $("#icPause").classList.toggle("hidden", p); $("#stage").classList.toggle("paused", p); };
video.addEventListener("play", syncPlay); video.addEventListener("pause", syncPlay); syncPlay();
const active = t => S.man.events.filter(e => t >= e.t0 && t < e.t1);
let lastKey = "";
function tick() {
  if (!S.man) return; const t = video.currentTime;
  $("#curTime").textContent = fmt(t); placePlayhead(); if (!video.paused) follow();
  if (!S.locked) $("#cTime").textContent = fmt(t);
  const a = active(t), key = a.map(e => e.id).join(",");
  if (key !== lastKey) { lastKey = key; renderNow(a); highlightEdits(a); if (!S.locked) pickEvent(t); }
  const li = curLine(t); if (li !== S.curLine) { S.curLine = li; highlightLine(); }
}
(function loop() { tick(); requestAnimationFrame(loop); })();
["seeked", "timeupdate", "loadeddata"].forEach(ev => video.addEventListener(ev, tick));
// what's on screen now, as chips: only the chips that fit whole (never one cut mid-word), the rest counted in "+N"
function renderNow(a) {
  const shown = a.filter(e => e.type !== "music"), box = $("#nowTags"); let k = Math.min(4, shown.length);
  const draw = () => box.innerHTML = shown.slice(0, k).map(e => `<span class="ntag" data-id="${esc(e.id)}" title="Write a note about this ${esc(NAME(e.type))}"><i class="dot" style="background:${COL(e.type)}"></i><span>${esc(NAME(e.type))}</span></span>`).join("") + (a.length > k ? `<span class="ntag" data-more>+${a.length - k}</span>` : "");
  draw(); while (k > 0 && box.scrollWidth > box.clientWidth + 1) { k--; draw(); }
  $$("#nowTags .ntag[data-id]").forEach(c => c.onclick = () => { selectEvent(c.dataset.id, false); startNote(c.dataset.id); });
  const m = $("#nowTags [data-more]"); if (m) m.onclick = () => setTab("edits");
}
function selectEvent(id, jump) { S.sel = id; const e = S.man.events.find(x => x.id === id); if (jump && e) seek(e.t0 + 0.03); $$("#lanes .ev").forEach(d => d.classList.toggle("sel", d.dataset.id === id)); if (EX.select) EX.select(id); }

// ---------- composer (always open) ----------
function buildTags() { $("#cTags").innerHTML = TAGS.map(t => `<button type="button" data-t="${t}" class="${t === S.tag ? "on" : ""}">${t}</button>`).join(""); $$("#cTags button").forEach(b => b.onclick = () => { S.tag = S.tag === b.dataset.t ? null : b.dataset.t; buildTags(); saveDraft(); }); }
const onScreen = t => active(t).filter(e => e.type !== "music");
const optRow = e => `<option value="${esc(e.id)}">${fmt(e.t0)} · ${esc(NAME(e.type))}: ${esc((e.text || "").slice(0, 46))}</option>`;
// the "which edit" list: what's on screen at the note's time first, then everything else
function eventOptions(sel, t) {
  const sl = $("#cEvent"); if (document.activeElement === sl) return;          // never rebuild it under the creator's hand
  const a = t == null ? [] : onScreen(t), ids = new Set(a.map(e => e.id)), rest = S.man.events.filter(e => !ids.has(e.id));
  sl.innerHTML = `<option value="">General note (not about one edit)</option>` + (a.length ? `<optgroup label="On screen at ${fmt(t)}">${a.map(optRow).join("")}</optgroup><optgroup label="Everything else">${rest.map(optRow).join("")}</optgroup>` : rest.map(optRow).join(""));
  sl.value = sel || ""; if (sl.value !== (sel || "")) sl.value = "";
}
// a note is only tied to one edit when the creator picks it, or when exactly one edit is on screen; the hint says which
function pickEvent(t) {
  if (S.evPicked) return; const a = onScreen(t);
  eventOptions(a.length === 1 ? a[0].id : "", t);
  $("#cHint").textContent = a.length === 1 ? `About the only edit on screen (${NAME(a[0].type)}). Pick “General note” if it’s about something else.` : a.length > 1 ? `${a.length} edits on screen here: pick one above if your note is about one of them.` : "";
}
function setEvent(id) { S.evPicked = true; eventOptions(id, S.locked ? S.noteT : video.currentTime); $("#cHint").textContent = ""; }
$("#cEvent").onchange = () => { S.evPicked = true; $("#cHint").textContent = ""; saveDraft(); };
function lock() { if (S.locked) return; S.locked = true; S.noteT = video.currentTime; video.pause(); $("#composer").classList.add("active"); $("#cActions").classList.remove("hidden"); }
function resetComposer(keepDraft) {
  S.locked = false; S.editingId = null; S.tag = null; S.evPicked = false; S.noteT = null; buildTags();
  $("#cText").value = ""; $("#cEnd").value = ""; endErr(""); $("#composer").classList.remove("active"); $("#cActions").classList.add("hidden");
  pickEvent(video.currentTime); $("#cTime").textContent = fmt(video.currentTime); autosize(); if (!keepDraft) clearDraft();
}
// the note being written is kept in this browser (per video and version) until it is saved or cancelled, so a reload (the Studio redrawing
// the Preview, a new preview from Claude, the page closed by mistake) brings it back
const draftKey = () => "rv-draft:" + BASE + ":" + S.id + ":" + (V || "");
function saveDraft() {
  if (!S.id) return;
  try { if (!S.locked || composerEmpty()) return clearDraft();
    localStorage.setItem(draftKey(), JSON.stringify({ text: $("#cText").value, t: S.noteT, end: $("#cEnd").value, tag: S.tag, eventId: $("#cEvent").value || null, picked: S.evPicked, editingId: S.editingId, at: Date.now() })); } catch {}
}
function clearDraft() { try { if (S.id) localStorage.removeItem(draftKey()); } catch {} }
function restoreDraft() {
  let d = null; try { d = JSON.parse(localStorage.getItem(draftKey()) || "null"); } catch {}
  if (!d || typeof d !== "object" || (!String(d.text || "").trim() && !String(d.end || "").trim()) || Date.now() - (+d.at || 0) > 7 * 864e5) { if (d) clearDraft(); return; }
  const note = d.editingId && S.notes.find(n => n.id === d.editingId);       // the note being edited (gone since: it comes back as a new note)
  S.locked = false; lock(); S.noteT = Math.max(0, Math.min(dur(), +d.t || 0)); S.editingId = note ? note.id : null;
  $("#cText").value = String(d.text || ""); $("#cEnd").value = String(d.end || ""); S.tag = TAGS.includes(d.tag) ? d.tag : null; buildTags();
  S.evPicked = !!d.picked; eventOptions(d.eventId || "", S.noteT); if (!S.evPicked) pickEvent(S.noteT); else $("#cHint").textContent = "";
  $("#cTime").textContent = fmt(S.noteT); setTab("notes"); autosize(); saveDraft();
  const go = () => { video.currentTime = S.noteT; };                           // back to the frame the note is about
  if (video.readyState >= 1) go(); else video.addEventListener("loadedmetadata", () => setTimeout(go, 0), { once: true });
  toast("Your unfinished note is back", 3000);
}
const composerEmpty = () => !S.editingId && !$("#cText").value.trim() && !$("#cEnd").value.trim() && !S.tag && !S.evPicked;
function startNote(eventId, note) {
  setTab("notes");
  if (note) {
    S.locked = false; lock(); S.editingId = note.id; S.noteT = note.t; $("#cText").value = note.text; $("#cEnd").value = note.t1 ? fmt1(note.t1) : ""; endErr("");
    S.tag = note.tag && TAGS.includes(note.tag) ? note.tag : null; buildTags(); S.evPicked = true; eventOptions(note.eventId || "", note.t); $("#cHint").textContent = "";
  } else {
    // a new note starts where the video is now (unless one is already being written)
    if (!S.editingId && !$("#cText").value.trim()) { S.locked = false; S.evPicked = false; lock(); pickEvent(S.noteT); }
    else lock();
    if (eventId) setEvent(eventId);
  }
  $("#cTime").textContent = fmt(S.noteT); setTimeout(() => { $("#cText").focus(); autosize(); }, 20); saveDraft();
}
const autosize = () => { const t = $("#cText"); t.style.height = "auto"; t.style.height = Math.min(220, t.scrollHeight) + "px"; };
$("#cText").addEventListener("focus", () => video.pause());                     // keep the frame; the time is pinned on the first keystroke
$("#cText").addEventListener("input", () => { autosize(); if (!S.locked && $("#cText").value.trim()) { lock(); $("#cTime").textContent = fmt(S.noteT); } saveDraft(); });
// clicked into the box and away again without writing anything: let the time follow the video again
let cDown = 0; $("#composer").addEventListener("mousedown", () => cDown = Date.now());
$("#composer").addEventListener("focusout", () => setTimeout(() => {
  if ($("#composer").contains(document.activeElement) || Date.now() - cDown < 400) return;
  if (S.locked && composerEmpty()) resetComposer();
}, 0));
$("#cText").addEventListener("keydown", e => {
  if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); $("#composer").requestSubmit(); }
  else if (e.key === "Escape") { e.preventDefault(); resetComposer(); $("#cText").blur(); }
});
$("#cTime").onclick = () => { S.locked = false; lock(); $("#cTime").textContent = fmt(S.noteT); if (!S.evPicked) pickEvent(S.noteT); saveDraft(); };
$("#cCancel").onclick = () => resetComposer();
// end of the stretch: typed (1:30, 90, 1:30.5), or "now" / E at the video's current time
function endErr(m) { $("#cEndErr").textContent = m; $("#cEndErr").classList.toggle("hidden", !m); $("#cEnd").classList.toggle("bad", !!m); }
function endNow() {
  if (!S.locked) { toast("Press N at the start of the stretch first"); return; }
  const x = video.currentTime;                                                  // a time, not typing: never read as minutes.seconds
  if (x < S.noteT + 0.1) { endErr(`The end has to be after the start (${fmt1(S.noteT)}): play on a little, then press now`); return; }
  $("#cEnd").value = fmt1(Math.min(x, dur())); endErr(""); saveDraft();
}
$("#cEndNow").onclick = endNow;
$("#cEnd").addEventListener("change", () => { const r = parseEnd($("#cEnd").value, S.locked && S.noteT != null ? S.noteT : video.currentTime); endErr(r.err || ""); if (!r.err && r.t1 != null) $("#cEnd").value = fmt1(r.t1); saveDraft(); });
$("#cEnd").addEventListener("input", () => saveDraft());
$("#composer").onsubmit = e => {
  e.preventDefault(); const text = $("#cText").value.trim(); if (!text) { $("#cText").focus(); return; }
  const t = S.locked && S.noteT != null ? S.noteT : video.currentTime, end = parseEnd($("#cEnd").value, t);
  if (end.err) { endErr(end.err); $("#cEnd").focus(); return; }
  const ev = $("#cEvent").value || null, tag = S.tag || "Other", now = new Date().toISOString();
  let n = S.editingId && S.notes.find(x => x.id === S.editingId), reopened = false;
  if (n) {
    // a note Claude already finished, now asking for something else: it goes back to Claude as open (its old reply stays, marked as before the change)
    const moved = n.text !== text || Math.abs((+n.t || 0) - t) > 0.001 || (n.t1 || null) !== (end.t1 || null) || (n.tag || "Other") !== tag || (n.eventId || null) !== ev;
    reopened = moved && n.status === "done"; Object.assign(n, { t, t1: end.t1, text, tag, eventId: ev, updatedAt: now }, reopened ? { status: "open" } : {});
  }
  else S.notes.push(n = Object.assign({ id: S.editingId || uid(), t, t1: end.t1, text, tag, eventId: ev, status: "open", created: now, updatedAt: now }, V ? { version: V } : {}));
  const wasEdit = !!S.editingId; resetComposer(); $("#cText").blur(); changed(reopened ? "Note updated: open again for Claude" : wasEdit ? "Note updated" : "Note saved", n.id); renderAll();
};

// ---------- saving notes ----------
// Every change gets updatedAt, bumps S.rev and marks that note dirty. Only dirty notes are sent: a note the creator didn't touch here is never sent
// back, so Claude's replies and done marks on it can't be undone by a save. The server merges by id when it can (PUT {notes, deleted} -> {ok, notes});
// an older one keeps exactly the list it gets, so then the file is read first and only the dirty notes are merged into it. "Saved" only shows once
// the server said ok; dirty notes are kept in this browser and sent again until they land. Polls never replace notes that aren't saved yet.
const ts = s => Date.parse(s || "") || 0, CLIENT = ["text", "t", "t1", "tag", "eventId", "version", "status", "updatedAt"];
const own = n => !V || !n.version || n.version === V;
function setNotes(list) { list = (list || []).filter(n => n && n.id && !S.deleted.has(n.id)); S.notes = list.filter(own); S.other = list.filter(n => !own(n)); }
const allNotes = () => [...S.notes, ...S.other], dirtyNotes = () => allNotes().filter(n => S.dirty.has(n.id));
const fromServer = list => { S.known = new Set((list || []).filter(n => n && n.id).map(n => n.id)); };       // the ids the server has
// the same merge the server does: disk = the server's list, mine = the notes changed here (only those)
function mergeNotes(disk, mine, deleted) {
  const out = [], byId = new Map(mine.map(n => [n.id, n]));
  for (const d of disk || []) {
    if (!d || !d.id || deleted.has(d.id)) continue; const m = byId.get(d.id); byId.delete(d.id);
    if (!m) { out.push(d); continue; }
    const n = Object.assign({}, d); if (ts(m.updatedAt) >= ts(d.updatedAt)) for (const k of CLIENT) if (k in m) n[k] = m[k];
    if (ts(d.repliedAt) > ts(m.updatedAt)) n.status = d.status;                 // Claude marked it after this change
    out.push(n);
  }
  for (const m of byId.values()) if (!deleted.has(m.id)) out.push(m);
  return out;
}
const touch = n => n.updatedAt = new Date().toISOString();
// the browser copy: only the dirty notes (and whether the server already had each one) and the deletions not yet saved
const stashKey = () => "rv-unsaved:" + BASE + ":" + S.id + ":" + (V || "");
function stash() {
  try { const mine = dirtyNotes(); if (!mine.length && !S.deleted.size) return clearStash();
    localStorage.setItem(stashKey(), JSON.stringify({ v: 2, notes: mine, known: mine.filter(n => S.known.has(n.id)).map(n => n.id), deleted: [...S.deleted], at: Date.now() })); } catch {}
}
function clearStash() { try { localStorage.removeItem(stashKey()); } catch {} }
// changes that didn't reach the server last time (app stopped, page closed mid-save): put back only what's still newer than the server's copy
function restoreStash() {
  let st = null; try { st = JSON.parse(localStorage.getItem(stashKey()) || "null"); } catch {}
  if (!st || st.v !== 2 || !Array.isArray(st.notes)) { if (st) clearStash(); return; }
  const disk = new Map(allNotes().map(n => [n.id, n])), known = new Set(st.known || []), at = +st.at || 0, back = [], del = [];
  for (const n of st.notes) {
    if (!n || !n.id) continue; const d = disk.get(n.id);
    if (d ? ts(n.updatedAt) > ts(d.updatedAt) : !known.has(n.id)) back.push(n);   // newer than the server's copy; or made here and never saved (not removed since)
  }
  for (const i of st.deleted || []) { const d = disk.get(i); if (d && ts(d.updatedAt) <= at && ts(d.repliedAt) <= at) del.push(i); }   // still there, untouched since
  if (!back.length && !del.length) { clearStash(); return; }
  del.forEach(i => S.deleted.add(i)); setNotes(mergeNotes(allNotes(), back, S.deleted));
  S.rev++; back.forEach(n => S.dirty.set(n.id, S.rev)); stash(); saveNotes(); toast("Sending notes that hadn't saved yet", 3000);
}
let saveTimer = null, saving = false, retryMs = 0, okMsg = null, failed = false;
function changed(msg, id) { S.rev++; if (id) S.dirty.set(id, S.rev); if (msg) okMsg = msg; stash(); saveNotes(); }
function saveNotes(wait) { syncState("saving"); clearTimeout(saveTimer); saveTimer = setTimeout(doSave, wait ?? 250); }
async function doSave() {
  saveTimer = null; if (saving) { saveNotes(150); return; }
  if (!S.id) return; saving = true;
  const id = S.id, rev = S.rev, del = [...S.deleted], mine = dirtyNotes(), url = `/api/projects/${id}/notes` + VQ, newShape = S.merge === true;
  let again = false;
  try {
    let body;
    if (newShape) body = { notes: mine, deleted: del };
    else {                                                                        // keeps what it gets: the file as it is now, plus the changes made here
      let disk = null; try { disk = (await api("/api/projects/" + id + VQ)).notes; } catch {}
      body = Array.isArray(disk) ? mergeNotes(disk, mine, S.deleted) : allNotes();
    }
    const r = await api(url, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    if (S.id !== id) return;
    for (const [i, k] of [...S.dirty]) if (k <= rev) S.dirty.delete(i);          // the server has these now (later changes stay dirty)
    let list = null;
    if (r && Array.isArray(r.notes)) {                                            // the server merged: its list is the truth
      S.merge = true; list = r.notes; if (newShape) del.forEach(i => S.deleted.delete(i)); else again = del.length > 0;   // a bare list carries no deletions: send them now
    } else {                                                                      // it kept exactly what we sent
      S.merge = false; del.forEach(i => S.deleted.delete(i)); if (Array.isArray(body)) list = body;
    }
    if (list) { fromServer(list); setNotes(mergeNotes(list, dirtyNotes(), S.deleted)); }
    if (S.rev === rev && !again) { S.savedRev = rev; clearStash(); } else stash();
    retryMs = 0; renderNotes(); renderTimeline(); tellHost();
    if (S.rev === rev && !again) { syncState("saved"); if (okMsg || failed) toast(failed ? "Saved: the app is back" : okMsg); okMsg = null; failed = false; }
    else saveNotes(again ? 0 : undefined);
  } catch (e) {
    if (S.id !== id) return;
    if (newShape && (e.status === 400 || e.status === 500)) S.merge = null;      // not a merging server after all: send the plain list next time
    failed = true; okMsg = null; retryMs = Math.min(30000, (retryMs || 1000) * 2); syncState("failed"); clearTimeout(saveTimer); saveTimer = setTimeout(doSave, retryMs);
  } finally { saving = false; }
}
async function flush() {
  if (saveTimer && S.rev !== S.savedRev) { clearTimeout(saveTimer); saveTimer = null; await doSave(); }
  for (let i = 0; saving && i < 100; i++) await new Promise(r => setTimeout(r, 50));
}
// closing the page (or the Studio redrawing the Preview) mid-save: send it anyway, the same dirty-only way; the copy in this browser covers the rest.
// An older server can't be read first here, so it gets the list as last read from it plus the changes made here (the same thing, a moment older).
window.addEventListener("pagehide", () => {
  if (!S.id || S.rev === S.savedRev) return; stash();
  try { fetch(BASE + `/api/projects/${S.id}/notes` + VQ, { method: "PUT", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify(S.merge ? { notes: dirtyNotes(), deleted: [...S.deleted] } : allNotes()) }); } catch {}
});
function syncState(st) {
  $("#saveState").textContent = st === "saving" ? "Saving…" : st === "saved" ? "All changes saved" : "Not saved: is the app running?";
  if (st === "failed") $("#syncBar").innerHTML = `<span>Your notes aren't saved yet: the app isn't answering. They're kept in this browser and sent as soon as it's back.</span><button type="button" class="btn sm" id="syncRetry">Try again</button>`;
  $("#syncBar").classList.toggle("hidden", st !== "failed" && !(st === "saving" && failed));
  const b = $("#syncRetry"); if (b) b.onclick = () => { retryMs = 0; saveNotes(0); };
}
// embedded: tell the host how many notes are open (once they're saved), and pick up Claude's replies / done marks while the page stays open
function tellHost() { if (EMBED && parent !== window) parent.postMessage({ type: "rv-notes", open: openNotes().length, total: S.notes.length }, "*"); }
async function pollNotes() {
  if (!S.id || document.hidden || saveTimer || saving || S.rev !== S.savedRev || S.reloading || (EX.busy && EX.busy())) return;
  const id = S.id, rev = S.rev;
  try { const d = await api("/api/projects/" + id + VQ), fresh = d.notes || [];
    if (S.id !== id || saveTimer || saving || S.rev !== rev || S.reloading) return;   // a change was made while we asked: never overwrite it
    // Claude registered a new preview (re-render after notes): load it here, with its timeline and status. Not while a note is being
    // written: then a bar offers it, and it loads by itself once the note is saved or cancelled.
    if (EX.poll) EX.poll(d);
    if (manSig(d.manifest || {}) !== S.sig) {
      if (S.locked && !composerEmpty()) newBar(true);
      else { S.reloading = true; try { await load(id); } finally { S.reloading = false; } if (S.id === id) toast("Claude made a new preview: it's loaded", 4000); refreshList(); return; }
    }
    if (d.approval && (d.approval.status || "preview") !== ((S.approval || {}).status || "preview")) { S.approval = d.approval; renderStatus(); if (!EMBED) refreshList(); }   // e.g. the final is delivered
    fromServer(fresh);
    const sig = a => JSON.stringify(a.map(n => [n.id, n.status, n.reply || "", n.text, n.t, n.t1, n.tag, n.eventId, n.updatedAt || ""]));
    if (sig(fresh.filter(own)) !== sig(S.notes)) { setNotes(fresh); renderNotes(); renderTimeline(); tellHost(); }
  } catch {}
}
document.addEventListener("visibilitychange", () => { if (!document.hidden) pollNotes(); });   // back from the Claude chat: show Claude's marks straight away
function newBar(on) {
  const b = $("#newBar"); b.classList.toggle("hidden", !on); if (!on || b.dataset.on) { if (!on) delete b.dataset.on; return; }
  b.dataset.on = 1; b.innerHTML = `<span>Claude made a new preview. It loads when you save or cancel this note.</span><button type="button" class="btn sm" id="newLoad">Load it now</button>`;
  $("#newLoad").onclick = async () => { saveDraft(); S.reloading = true; try { await load(S.id); } finally { S.reloading = false; } };   // the note comes back after the load
}
function setFilter(f) { S.filter = f; $$("#noteFilters button").forEach(x => x.classList.toggle("on", x.dataset.f === f)); renderNotes(); }
$$("#noteFilters button").forEach(b => b.onclick = () => setFilter(b.dataset.f));
function renderNotes() {
  const n = openNotes().length; $("#noteCount").textContent = n; $("#noteCount").classList.toggle("hot", n > 0);
  const list = S.notes.filter(x => S.filter === "all" || (S.filter === "open" ? x.status !== "done" : x.status === "done")).sort((a, b) => a.t - b.t);
  $("#noteList").innerHTML = list.length ? list.map(x => {
    const e = x.eventId && S.man.events.find(y => y.id === x.eventId), ask = S.confirmDel === x.id;
    const before = x.status !== "done" && ts(x.repliedAt) && ts(x.repliedAt) < ts(x.updatedAt);   // Claude's reply came before the creator changed the note
    return `<div class="note ${x.status === "done" ? "done" : ""} ${ask ? "asking" : ""}" data-id="${esc(x.id)}">
      <div class="nTop"><button class="timePill" data-seek="${x.t}">${!x.t1 ? fmt(x.t) : fmt(x.t) === fmt(x.t1) ? fmt1(x.t) + "–" + fmt1(x.t1) : fmt(x.t) + "–" + fmt(x.t1)}</button>${x.tag && x.tag !== "Other" ? `<span class="nTag">${esc(x.tag)}</span>` : ""}${x.status === "done" ? `<span class="nTag" style="color:var(--ok)">Done</span>` : ""}</div>
      ${e ? `<div class="nOn"><i class="dot" style="background:${COL(e.type)}"></i>${esc(NAME(e.type))}: ${esc((e.text || "").slice(0, 60))}</div>` : ""}
      <div class="nTxt">${esc(x.text)}</div>${x.reply ? `<div class="reply ${before ? "old" : ""}"><b>${before ? "Claude, before your change:" : "Claude:"}</b> ${esc(x.reply)}</div>` : ""}
      ${ask ? `<div class="nAsk"><span>Delete this note?</span><button data-act="delYes" class="danger">Delete</button><button data-act="delNo">Keep it</button></div>`
        : `<div class="nActs"><button data-act="done">${x.status === "done" ? "Reopen" : "Done"}</button><button data-act="edit">Edit</button><button data-act="del">Delete</button></div>`}</div>`;
  }).join("") : `<div class="empty">${S.filter === "done" ? "No finished notes yet." : S.notes.length && S.filter === "open" ? "No open notes. If it looks right, approve it." : "No notes yet.<br><br>Watch it through and press <kbd>N</kbd> whenever something should change."}</div>`;
  $$("#noteList [data-seek]").forEach(el => el.onclick = () => seek(+el.dataset.seek));
  $$("#noteList .note").forEach(el => el.querySelectorAll("[data-act]").forEach(b => b.onclick = () => {
    const x = S.notes.find(y => y.id === el.dataset.id), a = b.dataset.act; if (!x) return;
    if (a === "edit") return startNote(null, x);
    if (a === "del") {                                                            // asked in the card: window.confirm() doesn't show in every browser pane
      S.confirmDel = x.id; renderNotes(); const q = $(`.note[data-id="${CSS.escape(x.id)}"] .nAsk`);
      if (q) { q.scrollIntoView({ block: "nearest" }); q.querySelector("[data-act=delNo]").focus({ preventScroll: true }); }   // never below the fold
      return;
    }
    if (a === "delNo") { S.confirmDel = null; return renderNotes(); }
    if (a === "done") { x.status = x.status === "done" ? "open" : "done"; touch(x); changed(null, x.id); }
    if (a === "delYes") { S.confirmDel = null; S.notes = S.notes.filter(y => y !== x); S.dirty.delete(x.id); S.deleted.add(x.id); if (S.editingId === x.id) resetComposer(); changed("Note deleted"); }
    renderAll();
  }));
  renderStatus();
}
function flash(id) { const el = $(`.note[data-id="${id}"]`); if (el) { el.scrollIntoView({ block: "center", behavior: "smooth" }); el.classList.add("flash"); setTimeout(() => el.classList.remove("flash"), 1400); } }

// ---------- edits + transcript ----------
function buildEditFilters() {
  const types = ["all", ...new Set(S.man.events.map(e => e.type))]; if (!types.includes(S.editFilter)) S.editFilter = "all";
  $("#editFilters").innerHTML = types.map(t => `<button data-e="${t}" class="${t === S.editFilter ? "on" : ""}">${t === "all" ? "Everything" : NAME(t)}</button>`).join("");
  $$("#editFilters button").forEach(b => b.onclick = () => { S.editFilter = b.dataset.e; buildEditFilters(); renderEdits(); });
}
function renderEdits() {
  $("#editCount").textContent = S.man.events.length;
  const ev = S.man.events.filter(e => S.editFilter === "all" || e.type === S.editFilter);
  $("#editList").innerHTML = ev.length ? ev.map(e => `<div class="erow" data-id="${e.id}"><div class="t">${fmt(e.t0)}</div><i class="dot" style="background:${COL(e.type)}"></i><div class="x"><b>${esc(NAME(e.type))} · ${(e.t1 - e.t0).toFixed(1)} s</b><div>${esc(e.text)}</div></div><button>Note</button></div>`).join("") : `<div class="empty">Claude didn't list the edits for this video.</div>`;
  $$("#editList .erow").forEach(r => { r.onclick = () => selectEvent(r.dataset.id, true); r.querySelector("button").onclick = ev => { ev.stopPropagation(); selectEvent(r.dataset.id, true); startNote(r.dataset.id); }; });
  lastKey = "";
}
function highlightEdits(a) {
  const ids = new Set(a.map(e => e.id)); let first = null;
  $$("#editList .erow").forEach(r => { const on = ids.has(r.dataset.id); r.classList.toggle("active", on); if (on && !first) first = r; });
  if (first && !$("#tab-edits").classList.contains("hidden") && !video.paused) first.scrollIntoView({ block: "nearest" });
}
function renderTranscript() {
  const q = $("#tSearch").value.trim().toLowerCase(), L = S.man.transcript || [];
  if (!L.length) { $("#tList").innerHTML = `<div class="empty">No transcript for this video.</div>`; return; }
  const hl = s => { const e = esc(s); if (!q) return e; const i = e.toLowerCase().indexOf(esc(q)); return i < 0 ? e : e.slice(0, i) + "<mark>" + e.slice(i, i + esc(q).length) + "</mark>" + e.slice(i + esc(q).length); };
  $("#tList").innerHTML = L.map((l, i) => ({ l, i })).filter(({ l }) => !q || l.text.toLowerCase().includes(q)).map(({ l, i }) => `<div class="line ${l.who ? "s1" : ""}" data-i="${i}" data-t="${l.t}"><span class="t">${fmt(l.t)}</span><span>${hl(l.text)}</span></div>`).join("");
  $$("#tList .line").forEach(el => el.onclick = () => seek(+el.dataset.t));
  if (EX.transcript) EX.transcript();
}
function curLine(t) { const L = (S.man && S.man.transcript) || []; let lo = 0, hi = L.length - 1, r = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (L[m].t <= t) { r = m; lo = m + 1; } else hi = m - 1; } return r; }
function highlightLine() { $$("#tList .line").forEach(el => el.classList.toggle("active", +el.dataset.i === S.curLine)); const a = $("#tList .line.active"); if (a && !$("#tab-transcript").classList.contains("hidden") && !$("#tSearch").value) a.scrollIntoView({ block: "center" }); }
$("#tSearch").oninput = renderTranscript;
function setTab(t) { $$("#tabs button").forEach(b => b.classList.toggle("on", b.dataset.tab === t)); $$(".tab").forEach(x => x.classList.toggle("hidden", x.id !== "tab-" + t)); if (t === "transcript") highlightLine(); }
$$("#tabs button").forEach(b => b.onclick = () => setTab(b.dataset.tab));
function renderAll() { renderTimeline(); renderNotes(); renderEdits(); renderTranscript(); }

// ---------- keys ----------
$("#keysBtn").onclick = () => $("#keysDialog").showModal(); $("#keysClose").onclick = () => $("#keysDialog").close();
window.addEventListener("keydown", e => {
  if (document.querySelector("dialog[open]")) return;
  const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName);
  if (typing) { if (e.key === "Escape") document.activeElement.blur(); return; }
  if (e.metaKey || e.ctrlKey) return;
  const step = e.altKey ? 30 : e.shiftKey ? 1 : 5, k = e.key.toLowerCase();
  if (e.code === "Space" || k === "k") { e.preventDefault(); k === "k" ? video.pause() : togglePlay(); }
  else if (k === "l") video.play(); else if (k === "j") seek(video.currentTime - 5);
  else if (e.key === "ArrowLeft") { e.preventDefault(); seek(video.currentTime - step); } else if (e.key === "ArrowRight") { e.preventDefault(); seek(video.currentTime + step); }
  else if (e.key === ",") stepFrame(-1); else if (e.key === ".") stepFrame(1);
  else if (k === "n") { e.preventDefault(); startNote(); }
  else if (k === "e") { e.preventDefault(); endNow(); }
  else if (k === "o") { const ok = S.man.media || {}; const v = S.version === "edited" ? "original" : "edited"; if (ok[v]) setVersion(v); }
  else if (e.key === "[") { const p = [...S.man.events].reverse().find(x => x.t0 < video.currentTime - 0.4); if (p) selectEvent(p.id, true); }
  else if (e.key === "]") { const n = S.man.events.find(x => x.t0 > video.currentTime + 0.1); if (n) selectEvent(n.id, true); }
  else if (e.key === "=" || e.key === "+") setZoom(S.pps * 1.6); else if (e.key === "-") setZoom(S.pps / 1.6); else if (e.key === "0") fit();
  else if (e.key === "?") $("#keysDialog").showModal();
});
// is Claude listening (review_wait.py running)? then Approve / Send reach it straight away
(function claudeLight() {
  if (typeof EMBED !== "undefined" && EMBED) return;
  const el = document.createElement("span"); el.id = "claudeSt"; el.className = "claudeSt"; $("#saveState").before(el);
  const tick = async () => { try { const r = await (await fetch("/api/status")).json(), on = r.claude && r.claude.on;
    el.className = "claudeSt" + (on ? " on" : ""); el.textContent = on ? "Claude is listening" : "Claude isn't listening";
    el.title = on ? "Approve and Send go straight to Claude" : "Claude only sees your approval or notes when you tell it in Claude Code"; } catch {} };
  tick(); setInterval(tick, 5000);
})();
// Inside the Studio only (Edit Review has no /rv): the Edit tab. If edits.js can't load, the player and notes carry on without it.
if (EMBED && BASE === "/rv") {
  window.__rv = { S, EX, video, $, $$, fmt, fmt1, parseT, esc, dur, api, toast, seek, setTab, selectEvent, startNote, renderTimeline, buildLanes, sizeTimeline, setVersion, fitStage, follow: () => follow(), COL, NAME, LANE, timeAt, VQ, BASE, setZoom };
  const css = document.createElement("link"); css.rel = "stylesheet"; css.href = "/v2/edits.css"; document.head.append(css);
  const js = document.createElement("script"); js.src = "/v2/edits.js"; js.onload = js.onerror = init; document.head.append(js);
} else init();
})();
