(() => {
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];

// type -> [name, colour, lane]
// AURAi timeline look (the owner 2026-11-08: "copy his exact timeline style"): one solid colour per row, as in AURAi's editor
const TYPES = {
  bar: ["Bar", "#d07a2a", "text"], text: ["Text", "#d07a2a", "text"], caption: ["Caption", "#8a4636", "text"], headline: ["Headline", "#d07a2a", "text"],
  cut: ["Cut", "#3b4657", "cut"],
  graphic: ["Motion graphic", "#5b4bb0", "graphic"], animation: ["Animation", "#5b4bb0", "graphic"], panel: ["Panel", "#5b4bb0", "graphic"], zoom: ["Zoom", "#7b8aa0", "cut"],
  image: ["Picture", "#2f7f9e", "image"], broll: ["B-roll", "#2d5a86", "broll"], screenshot: ["Screenshot", "#2f7f9e", "image"],
  insert: ["Insert", "#7a5ad8", "graphic"], definition: ["Definition card", "#7a5ad8", "graphic"], logo: ["Logo", "#7a5ad8", "graphic"],
  sfx: ["Sound effect", "#23707a", "sfx"], sound: ["Sound effect", "#23707a", "sfx"], music: ["Music", "#1e6b50", "music"], voice: ["Voice", "#6b6f3a", "voice"],
  "window:face": ["Camera frame", "#4a5263", "layout"], "window:broll": ["B-roll frame", "#4a5263", "layout"], "window:slide": ["Slide frame", "#4a5263", "layout"] };
// rows in AURAi's order: words on top, then pictures, the camera, the footage itself, cuts, then sound
// the owner 2026-11-10: "make the timeline section simple. dont overwelm with alot of tabs": inserts sit with the graphics, zooms with the cuts,
// the sections are the Layout row's blocks (named, clickable), and My notes shows only once there is a note
// the owner 2026-11-14: "these look so confusing, i dont know what are these, like make it clear like they do on capcut": every row is named
// for what is on it (Text, Graphics, B-roll, Pictures, Layout, Video, Cuts & zooms, Music, Sound effects, Voice); B-roll is its own row
const LANES = [["text", "Text"], ["graphic", "Graphics"], ["broll", "B-roll"], ["image", "Pictures"], ["layout", "Layout"], ["trans", "Transitions"], ["picture", "Video"], ["cut", "Cuts & zooms"], ["music", "Music"], ["sfx", "Sound effects"], ["voice", "Voice"], ["note", "My notes"]];
const LANE_ICON = {   // AURAi's row icons (24 x 24, stroked)
  text: "M3 6h18v12H3z M6.5 14h4 M13.5 14h4 M6.5 10.5h7", graphic: "M12 3v4 M12 17v4 M3 12h4 M17 12h4 M6 6l2.5 2.5 M15.5 15.5L18 18 M6 18l2.5-2.5 M15.5 8.5L18 6",
  image: "M3 5h18v14H3z M3 16l5-5 4 4 3-3 6 6 M14.5 9a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0 -3 0", insert: "M3 5h18v14H3z M7 10h10 M7 14h6",
  layout: "M3 8h4l2-3h6l2 3h4v11H3z M8.5 13a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0 -7 0", picture: "M4 4h16v16H4z M4 9h16 M4 15h16 M9 4v16 M15 4v16",
  cut: "M6 3a3 3 0 1 0 0 6a3 3 0 1 0 0-6z M6 15a3 3 0 1 0 0 6a3 3 0 1 0 0-6z M8.6 7.6L20 19 M8.6 16.4L20 5", music: "M9 18V6l11-2v12 M4 18a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0 -5 0 M15 16a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0 -5 0",
  trans: "M4 5h7v14H4z M13 5h7v14h-7z M9 12h6 M13 9.5L15.5 12L13 14.5", sfx: "M11 5L6 9H2v6h4l5 4V5z M15.5 8.5a5 5 0 010 7", broll: "M3 6h13v12H3z M16 10l5-3v10l-5-3", voice: "M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3z M5 11a7 7 0 0 0 14 0 M12 18v3", zoom: "M11 4a7 7 0 1 0 0 14a7 7 0 1 0 0-14z M20 20l-4-4 M8 11h6 M11 8v6", ctx: "M12 3v18 M7 8l-3 4 3 4 M17 8l3 4-3 4", note: "M5 21V4 M5 4h11l-2 4 2 4H5" };
// rows resize like AURAi's: drag the line under a row's name, double-click it to reset; kept in this browser
let LANE_H = {}; try { LANE_H = JSON.parse(localStorage.getItem("aurai-tl-laneh") || "{}") || {}; } catch {}
const laneH = k => Math.max(k === "picture" ? 30 : 26, LANE_H[k] || (k === "picture" ? 60 : k === "broll" ? 44 : k === "music" ? 60 : 34));   // music: room for its waveform     // never so low that names and words go
const LANE_PX = k => laneH(k) + 10;                  // a row's height with its gap (v2.css: margin 2 + 8)
function applyLaneH() {                               // every row's height, and its clips' height (--ch) for edits.js's stacking
  let px = 0;
  $$("#lanes .lane").forEach(l => { const k = l.dataset.lane, h = laneH(k); l.style.height = h + "px"; l.style.setProperty("--ch", Math.max(14, h - 4) + "px"); l.classList.toggle("low", h < (k === "picture" ? 40 : 28)); px += h + 10; });
  $$("#tlLabels .ln").forEach(n => { const h = laneH(n.dataset.lane); n.style.height = h + "px"; n.classList.toggle("low", h < 28); });
  S.tlPx = px;
}
function laneGrip(g) {
  const k = g.parentNode.dataset.lane;
  g.ondblclick = e => { e.stopPropagation(); delete LANE_H[k]; try { localStorage.setItem("aurai-tl-laneh", JSON.stringify(LANE_H)); } catch {} renderTimeline(); sizeTimeline(); };
  g.onpointerdown = e => {
    e.preventDefault(); e.stopPropagation(); const y0 = e.clientY, h0 = laneH(k); document.body.classList.add("tlResizing");
    const move = m => { LANE_H[k] = Math.round(Math.max(26, Math.min(180, h0 + m.clientY - y0))); renderTimeline(); };
    const up = () => { removeEventListener("pointermove", move); removeEventListener("pointerup", up); document.body.classList.remove("tlResizing"); try { localStorage.setItem("aurai-tl-laneh", JSON.stringify(LANE_H)); } catch {} sizeTimeline(); };
    addEventListener("pointermove", move); addEventListener("pointerup", up);
  };
}
const tinfo = k => k === "transition" ? ["Transition", "#c2410c", "trans"] : TYPES[k] || (/^window:/.test(k || "") ? ["Layout", "#4a5263", "layout"] : /sound|sfx|whoosh|boom/i.test(k || "") ? ["Sound effect", "#23707a", "sfx"] :
  [k ? k[0].toUpperCase() + k.slice(1).replace(/[:_-]+/g, " ") : "Edit", "#5b4bb0", "graphic"]);   // a kind it doesn't know goes with its family, named   // a kind it doesn't know still gets a row: everything on the video is on the timeline (the owner 2026-11-10)
const NAME = k => tinfo(k)[0], COL = k => tinfo(k)[1], LANE = k => tinfo(k)[2];
// the kind name on screen: "Cut" here is the noun (a cut in the video), not the button's verb, so Myanmar gets its own line
const NAMEt = k => { const n = NAME(k); return window.auraiLang && auraiLang() === "my" && n === "Cut" ? T("Cut (a cut in the video)") : T(n); };
// a build's own label on an edit ("cut", "punch-in: why", "slow zoom in 8%"): machine words, so a Myanmar account reads them
// in Myanmar. Only these known shapes; anything else is the creator's words or Claude's note and stays as written.
const EVLAB = [[/^cut$/i, "Cut (a cut in the video)"], [/^punch-in: (.+)$/s, "punch-in: {1}"], [/^held punch-in (\d+)%: (.+)$/s, "held punch-in {1}%: {2}"],
  [/^slow zoom in (\d+)%$/, "slow zoom in {1}%"], [/^punch in$/, "punch in"], [/^back out$/, "back out"], [/^cut to (.+)$/s, "cut to {1}"],
  [/^chart: (.+)$/s, "chart: {1}"], [/^tier table \+ title '(.+)'$/s, "tier table + title '{1}'"], [/^numbered board 1-(\d+) \+ title '(.+)'$/s, "numbered board 1-{1} + title '{2}'"],
  [/^Chapter card: (.+)$/s, "Chapter card: {1}"], [/^Chapter tag: (.+)$/s, "Chapter tag: {1}"]];
const SFXLAB = { section: "section (sound)", reveal: "reveal (sound)", payoff: "payoff (sound)", count: "count (sound)", line: "line (sound)", hook: "Hook" };
const evT = e => { const s = String((e && e.text) || ""); if (!(window.auraiLang && auraiLang() === "my")) return s;
  if (e.type === "sfx" && SFXLAB[s]) return T(SFXLAB[s]);
  for (const [re, k] of EVLAB) { const m = re.exec(s); if (m) return T(k, Object.fromEntries(m.slice(1).map((v, i) => [i + 1, v]))); }
  return s; };
// what a block says on the timeline: its words or its file's name, else what kind it is (a block never shows nothing)
const evLabel = e => { const t = String(evT(e) || "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
  if (e.type === "broll" || e.type === "image" || e.type === "screenshot") { const f = t.match(/([^/\\]+)\.(mp4|mov|m4v|jpe?g|png|webp|heic)\b/i); return f ? f[1] + "." + f[2] : t || NAMEt(e.type); }
  return /^window:/.test(e.type) || !t ? NAMEt(e.type) : t; };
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
// the side chat reads this when the owner sends a message (aura-ui/chief.js playhead(); the owner 2026-12-05 "at 11 seconds, fix that"): the
// timeline's clock, the one the notes and direct edits use; the timeline stays on screen while the live layers play over the video
window.ClypPlayhead = { el: document.getElementById("tlScroll") || video, t: () => video.currentTime, d: () => (S.man && S.man.duration) || video.duration || 0, label: "preview", playing: () => !video.paused && !video.ended };
const openNotes = () => S.notes.filter(n => n.status !== "done");
const T = (s, v) => window.t ? window.t(s, v) : s.replace(/\{(\w+)\}/g, (m, k) => v && k in v ? v[k] : m);      // AURAi: Myanmar or English (i18n.js)
const ago = ms => { const s = (Date.now() - ms) / 1000; if (s < 90) return T("just now"); if (s < 3600) return T("{n} min ago", { n: Math.round(s / 60) }); if (s < 86400) return T("{n} h ago", { n: Math.round(s / 3600) }); return T("{n} d ago", { n: Math.round(s / 86400) }); };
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
  if (!d) { toast("Can't reach the app: is it running?", 4000); return; }      // an answer cut off on the way (a phone on a weak signal)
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
  const have = new Set(S.man.events.map(e => LANE(e.type))); if ((S.man.sections || []).length) have.add("layout"); if (S.notes.length) have.add("note"); have.add("picture"); if (EX.lanes) EX.lanes(have);
  return laneOrder(LANES.filter(([k]) => have.has(k)));
}
// rows in your own order (the owner 2026-12-05: "adjust the layout myself, like move song to the bottom by selecting and draging down and
// switch"): drag a row's name up or down; the order is kept in this browser for every video. Rows you never moved keep their place
const LORD_K = "clyp-lane-order";
const laneOrderSaved = () => { try { const a = JSON.parse(localStorage.getItem(LORD_K) || "[]"); return Array.isArray(a) ? a.filter(k => typeof k === "string") : []; } catch { return []; } };
function laneOrder(L) {
  const sv = laneOrderSaved(); if (!sv.length) return L;
  const known = L.filter(([k]) => sv.includes(k)).sort((a, b) => sv.indexOf(a[0]) - sv.indexOf(b[0])); let i = 0;
  return L.map(x => sv.includes(x[0]) ? known[i++] : x);
}
function laneMove(ln) {
  ln.addEventListener("pointerdown", e => {
    if (e.button || (e.target.closest && e.target.closest("button,.lgrip,input,select,a"))) return;
    const rows = [...$$("#tlLabels .ln")], y0 = e.clientY, key = ln.dataset.lane; let on = false, to = -1;
    const clear = () => rows.forEach(r => r.classList.remove("lnIns", "lnInsEnd"));
    const move = m => {
      if (!on && Math.abs(m.clientY - y0) < 5) return;
      if (!on) { on = true; ln.classList.add("lnDrag"); document.body.classList.add("tlResizing"); }
      to = rows.length; for (let i = 0; i < rows.length; i++) { const r = rows[i].getBoundingClientRect(); if (m.clientY < r.top + r.height / 2) { to = i; break; } }
      clear(); if (to < rows.length) rows[to].classList.add("lnIns"); else rows[rows.length - 1].classList.add("lnInsEnd");
    };
    const up = () => {
      removeEventListener("pointermove", move); removeEventListener("pointerup", up); if (!on) return;
      ln.classList.remove("lnDrag"); document.body.classList.remove("tlResizing"); clear();
      const keys = rows.map(r => r.dataset.lane), from = keys.indexOf(key); if (to < 0 || to === from || to === from + 1) return;
      keys.splice(from, 1); keys.splice(to > from ? to - 1 : to, 0, key);
      try { localStorage.setItem(LORD_K, JSON.stringify([...keys, ...laneOrderSaved().filter(k => !keys.includes(k))])); } catch {}
      buildLanes(); renderTimeline();
    };
    addEventListener("pointermove", move); addEventListener("pointerup", up);
  });
  ln.addEventListener("dblclick", e => { if (e.target.closest && e.target.closest("button,.lgrip")) return; if (!laneOrderSaved().length) return; try { localStorage.removeItem(LORD_K); } catch {} buildLanes(); renderTimeline(); toast(T("Rows back in their usual order")); });
}
function buildLanes() {
  const L = lanesPresent();
  $("#tlLabels").innerHTML = L.map(([k, n]) => (n = T(n), `<div class="ln" data-lane="${k}" title="${esc(n)}"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${LANE_ICON[k] || ""}"/></svg><em>${esc(n)}</em><span class="lgrip" role="separator" aria-orientation="horizontal" title="Drag to resize. Double-click to reset."></span></div>`)).join("");
  $$("#tlLabels .lgrip").forEach(laneGrip);
  $$("#tlLabels .ln").forEach(laneMove);
  $("#lanes").innerHTML = L.map(([k]) => `<div class="lane" data-lane="${k}"></div>`).join("");
  S.laneN = L.length; S.tlPx = L.reduce((a, [k]) => a + LANE_PX(k), 0); sizeTimeline();
  $$(".lane").forEach(l => l.addEventListener("mousedown", e => { if (e.target === l && !(EX.laneDown && EX.laneDown(e, l))) { scrubbing = true; seek(timeAt(e)); } }));
  const types = [...new Set(S.man.events.map(e => e.type))];
  $("#legend").innerHTML = types.map(k => `<span><i class="dot" style="background:${COL(k)}"></i>${esc(NAMEt(k))}</span>`).join("");
}
// timeline height: every lane (My notes is the last) when there's room, at most ~40% of the frame; recomputed when the frame resizes
// AURAi: the bar on the timeline's top edge drags it taller or shorter (the video takes what's left); double-click = back to fitting the rows
let TL_H = 0; try { TL_H = +localStorage.getItem("aurai-tl-h3") || 0; } catch {}
const tlMax = () => Math.max(190, innerHeight - 130);
function sizeTimeline() {
  const need = 41 + 34 + (S.tlPx || (S.laneN || 3) * 44) + 12;
  const h = TL_H ? Math.min(TL_H, tlMax(), need) : Math.min(need, Math.max(240, Math.round(innerHeight * 0.46)));   // the video first (the owner 2026-11-12: "make it big so we can see it clearly"); drag the grip for more rows
  document.documentElement.style.setProperty("--tlH", Math.max(150, h) + "px");
}
(function tlGrip() {
  const g = $("#tlGrip"); if (!g) return;
  g.onpointerdown = e => {
    e.preventDefault(); const y0 = e.clientY, h0 = $("#tl").getBoundingClientRect().height; document.body.classList.add("tlResizing");
    const move = m => { TL_H = Math.round(Math.max(150, Math.min(tlMax(), h0 - (m.clientY - y0)))); document.documentElement.style.setProperty("--tlH", TL_H + "px"); fitStage(); };
    const up = () => { removeEventListener("pointermove", move); removeEventListener("pointerup", up); document.body.classList.remove("tlResizing"); try { localStorage.setItem("aurai-tl-h3", TL_H); } catch {} sizeTimeline(); fitStage(); };
    addEventListener("pointermove", move); addEventListener("pointerup", up);
  };
  g.ondblclick = () => { TL_H = 0; try { localStorage.removeItem("aurai-tl-h3"); } catch {} sizeTimeline(); fitStage(); };
})();
$("#tlScroll").addEventListener("scroll", () => { $("#tlLabels").scrollTop = $("#tlScroll").scrollTop; });   // lane names follow the lanes
$("#tlLabels").addEventListener("wheel", e => { e.preventDefault(); $("#tlScroll").scrollTop += e.deltaY; }, { passive: false });   // and scrolling over the names scrolls the rows
function renderTimeline() {
  if (S.man && EX.preTimeline) EX.preTimeline();                       // clyp-slip.js: B-roll at the times the creator set, and their own clips
  if (S.man && !!S.notes.length !== !!$('.lane[data-lane="note"]')) buildLanes();      // My notes: a row only once there is a note
  const sc = $("#tlScroll"), W = Math.max(sc.clientWidth, Math.ceil(dur() * S.pps)); $("#tlInner").style.width = W + "px";
  const ruler = $("#ruler"); ruler.innerHTML = "";
  const step = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 1800].find(s => s * S.pps >= 64) || 1800;
  const minor = step / (step === 1 || step === 10 || step === 60 ? 5 : step === 15 ? 3 : step === 30 ? 6 : 5), rh = [];   // AURAi ruler: a long tick with its time, short ticks between
  for (let i = 0, t = 0; t <= dur() + 1e-6; i++, t = i * minor) { const major = Math.abs(t / step - Math.round(t / step)) < 1e-6; rh.push(major ? `<div class="mtick major" style="left:${t * S.pps}px"></div><div class="tick" style="left:${t * S.pps}px">${fmt(t)}</div>` : minor * S.pps >= 6 ? `<div class="mtick" style="left:${t * S.pps}px"></div>` : ""); }
  ruler.innerHTML = rh.join("");
  S.notes.filter(n => n.status !== "done").forEach(n => ruler.insertAdjacentHTML("beforeend", `<div class="rpin" style="left:${n.t * S.pps}px"></div>`));
  applyLaneH();
  const lane = k => $(`.lane[data-lane="${k}"]`);
  $$(".lane").forEach(l => l.innerHTML = "");
  const frag = {};
  S.man.events.forEach(e => {
    const w = Math.max(3, (e.t1 - e.t0) * S.pps), k = LANE(e.type);
    (frag[k] = frag[k] || []).push(`<div class="ev ${S.sel === e.id ? "sel" : ""}" data-id="${e.id}" style="left:${e.t0 * S.pps}px;width:${w}px;background:${COL(e.type)}" title="${esc(NAMEt(e.type))} ${fmt(e.t0)}–${fmt(e.t1)}&#10;${esc(evT(e))}">${w > 22 ? `<span class="evL">${esc(evLabel(e))}</span>` : ""}</div>`);
  });
  (S.man.sections || []).forEach(s => { const w = Math.max(3, (s.t1 - s.t0) * S.pps); (frag.ctx = frag.ctx || []).push(`<div class="ev ctx" style="left:${s.t0 * S.pps}px;width:${w}px" title="${esc(s.label)}">${w > 90 ? esc(s.label) : ""}</div>`); });
  S.notes.forEach(n => { const w = n.t1 ? Math.max(6, (n.t1 - n.t) * S.pps) : 6; (frag.note = frag.note || []).push(`<div class="pin ${n.status === "done" ? "done" : ""}" data-nid="${n.id}" style="left:${n.t * S.pps}px;width:${w}px" title="${fmt(n.t)}: ${esc(n.text)}"></div>`); });
  for (const k in frag) { const l = lane(k); if (l) l.innerHTML = frag[k].join(""); }
  $$("#lanes .ev[data-id]").forEach(d => d.onmousedown = ev => { ev.stopPropagation(); selectEvent(d.dataset.id, true); });
  $$("#lanes .pin").forEach(d => d.onmousedown = ev => { ev.stopPropagation(); const n = S.notes.find(x => x.id === d.dataset.nid); seek(n.t); setTab("notes"); if (n.status === "done" && S.filter === "open") setFilter("all"); flash(n.id); });
  pictureFor(); drawPicture(); syncZoom(); $("#tlDur").textContent = fmt(dur());
  placePlayhead(); if (EX.timeline) EX.timeline();
}
// ---------- the Picture row (AURAi): a filmstrip of the edit with its sound's waveform along the bottom, read in this browser from the video ----------
const PIC = { src: "", frames: [], n: 0, peaks: null };
// the Video row is the speaker's own footage (the owner 2026-11-22: "the raw footage should stand on his own section"): the untouched cut
// on the same clock (the "Original" video), never the finished video with its B-roll and graphics baked in. A video made only of
// B-roll (a montage) has no footage of its own: its row stays empty and the B-roll row is the video.
const seqMode = () => { const ev = (S.man && S.man.events) || [], D = dur(); if (!(D > 0) || ev.some(e => e && e.type === "caption")) return false;
  let cov = 0; for (const e of ev) if (e && (e.type === "broll" || e.type === "image")) cov += Math.max(0, Math.min(D, e.t1) - Math.max(0, e.t0)); return cov >= 0.6 * D; };
function pictureFor() {
  if (seqMode()) { if (PIC.src !== "@seq") { PIC.src = "@seq"; PIC.frames = []; PIC.n = 0; PIC.peaks = null; drawPicture(); } return; }
  const own = (S.man && S.man.media || {}).original ? BASE + `/media/${S.id}/original` + mediaQ() : null;
  const src = own || video.currentSrc || video.src; if (!src || !(dur() > 0) || PIC.src === src) return;
  PIC.src = src; PIC.frames = []; PIC.peaks = null; const my = src, D = dur();
  PIC.n = Math.min(120, Math.max(16, Math.ceil(D / 0.6)));
  const v = document.createElement("video"); v.muted = true; v.preload = "auto"; v.playsInline = true;
  v.addEventListener("loadeddata", async () => {
    const c = document.createElement("canvas"), ar = (v.videoWidth / v.videoHeight) || 0.5625; c.height = 96; c.width = Math.max(24, Math.round(96 * ar)); const cx = c.getContext("2d");
    for (let i = 0; i < PIC.n; i++) {
      if (PIC.src !== my) return;
      await new Promise(r => { const t = setTimeout(r, 1500); v.onseeked = () => { clearTimeout(t); r(); }; v.currentTime = Math.min((i + 0.5) * D / PIC.n, (v.duration || D) - 0.05); });
      try { cx.drawImage(v, 0, 0, c.width, c.height); PIC.frames[i] = c.toDataURL("image/jpeg", 0.62); } catch { return; }
      if (i % 10 === 9 || i === PIC.n - 1) drawPicture();
    }
    v.removeAttribute("src"); v.load();
  }, { once: true });
  v.src = src;
  (async () => {                                                            // the waveform: decode the sound once (skipped for very big files)
    try {
      const ab = new AbortController(), r = await fetch(src, { signal: ab.signal }); if (!r.ok) return;
      if (+r.headers.get("content-length") > 180e6) { ab.abort(); return; }
      const buf = await r.arrayBuffer(); if (PIC.src !== my) return;
      const AC = window.OfflineAudioContext || window.webkitOfflineAudioContext, au = await new AC(1, 44100, 44100).decodeAudioData(buf);
      const d = au.getChannelData(0), B = 2400, n = Math.max(1, Math.floor(d.length / B)), P = new Array(B); let mx = 0;
      for (let b = 0; b < B; b++) { let m = 0; for (let j = b * n, e = Math.min(d.length, j + n); j < e; j += 8) { const x = Math.abs(d[j]); if (x > m) m = x; } P[b] = m; if (m > mx) mx = m; }
      if (PIC.src !== my) return; PIC.peaks = P.map(x => x / (mx || 1)); drawPicture();
    } catch {}
  })();
}
function drawPicture() {
  const l = $('.lane[data-lane="picture"]'); if (!l || !S.man) return;
  const W = Math.max(3, Math.round(dur() * S.pps)), FW = 22, imgs = [];
  if (PIC.n) for (let x = 0; x < W; x += FW) { const f = PIC.frames[Math.min(PIC.n - 1, Math.floor((x + FW / 2) / S.pps / dur() * PIC.n))]; if (f) imgs.push(`<img src="${f}" style="left:${x}px" alt="">`); }
  let wave = "";
  if (PIC.peaks) { const P = PIC.peaks, d = []; for (let x = 0; x < W; x += 2) { const p = P[Math.min(P.length - 1, Math.floor(x / W * P.length))], h = Math.max(0.4, p * 5.6); d.push(`M${x} ${(6 - h).toFixed(1)}V${(6 + h).toFixed(1)}`); } wave = `<svg class="pwave" width="${W}" height="12" viewBox="0 0 ${W} 12" preserveAspectRatio="none" aria-hidden="true"><path d="${d.join("")}"/></svg>`; }
  l.innerHTML = `<div class="pclip" style="width:${W}px"><div class="pframes">${imgs.join("")}</div>${wave}</div>`;
}
video.addEventListener("loadeddata", () => { if (S.man) { pictureFor(); drawPicture(); } });
function placePlayhead() { $("#playhead").style.left = video.currentTime * S.pps + "px"; }
function follow() { const sc = $("#tlScroll"), x = video.currentTime * S.pps; if (x < sc.scrollLeft + 30 || x > sc.scrollLeft + sc.clientWidth - 60) sc.scrollLeft = Math.max(0, x - sc.clientWidth * 0.25); }
// zoom between "whole video" and 60 px/s, or 8x the whole video for short reels (so + always enlarges)
function setZoom(pps) { const sc = $("#tlScroll"), anchor = video.currentTime, off = anchor * S.pps - sc.scrollLeft; S.pps = Math.min(zoomMax(), Math.max(S.fitPps, pps)); renderTimeline(); sc.scrollLeft = anchor * S.pps - off; }
function fit() { const sc = $("#tlScroll"); S.fitPps = Math.max(0.01, (sc.clientWidth - 8) / dur()); S.pps = S.fitPps; renderTimeline(); sc.scrollLeft = 0; }
$("#zoomIn").onclick = () => setZoom(S.pps * 1.6); $("#zoomOut").onclick = () => setZoom(S.pps / 1.6); $("#zoomFit").onclick = fit;
// AURAi's zoom slider: 0 = the whole video, the far end = the closest zoom setZoom allows
const zoomMax = () => Math.max(400, S.fitPps * 8);      // 400 px a second = about 13 px a frame: trim to the frame (the owner 2026-12-03, CapCut)
$("#zoomSlider").oninput = e => { const f = S.fitPps || 1; setZoom(f * Math.pow(zoomMax() / f, +e.target.value / 1000)); };
function syncZoom() { const f = S.fitPps || 1, m = zoomMax(), z = $("#zoomSlider"); if (z && m > f) z.value = Math.round(Math.log(Math.max(1, S.pps / f)) / Math.log(m / f) * 1000); }
$("#tlPlay").onclick = () => togglePlay();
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
window.__rvToggle = togglePlay;                                               // the Studio page around the player: Space / Enter while the focus is out there
$("#playBtn").onclick = togglePlay; video.addEventListener("click", togglePlay);
$("#back5").onclick = () => seek(video.currentTime - 5); $("#fwd5").onclick = () => seek(video.currentTime + 5);
$("#rate").onchange = e => video.playbackRate = +e.target.value;
const syncPlay = () => { const p = video.paused; $("#icPlay").classList.toggle("hidden", !p); $("#icPause").classList.toggle("hidden", p); $("#tlIcPlay").classList.toggle("hidden", !p); $("#tlIcPause").classList.toggle("hidden", p); $("#stage").classList.toggle("paused", p); };
video.addEventListener("play", syncPlay); video.addEventListener("pause", syncPlay); syncPlay();
const active = t => S.man.events.filter(e => t >= e.t0 && t < e.t1);
let lastKey = "";
function tick() {
  if (!S.man) return; const t = video.currentTime;
  $("#curTime").textContent = fmt(t); $("#tlNow").textContent = fmt1(t); placePlayhead(); if (!video.paused) follow();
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
  const draw = () => box.innerHTML = shown.slice(0, k).map(e => `<span class="ntag" data-id="${esc(e.id)}" title="Write a note about this ${esc(NAME(e.type))}"><i class="dot" style="background:${COL(e.type)}"></i><span>${esc(NAMEt(e.type))}</span></span>`).join("") + (a.length > k ? `<span class="ntag" data-more>+${a.length - k}</span>` : "");
  draw(); while (k > 0 && box.scrollWidth > box.clientWidth + 1) { k--; draw(); }
  $$("#nowTags .ntag[data-id]").forEach(c => c.onclick = () => { selectEvent(c.dataset.id, false); startNote(c.dataset.id); });
  const m = $("#nowTags [data-more]"); if (m) m.onclick = () => setTab($("#dTabBtn") ? "direct" : "notes");   // the What's in it tab is gone (the owner 2026-12-05)
}
const SHOWN = new Set(["graphic", "animation", "panel", "image", "broll", "screenshot", "insert", "definition", "logo", "headline", "bar", "zoom"]);
const showAt = e => SHOWN.has(e.type) && e.t1 - e.t0 > 0.5 ? e.t0 + Math.min(0.8, (e.t1 - e.t0) * 0.4) : e.t0 + 0.03;   // a graphic: once it has come in
function selectEvent(id, jump) { S.sel = id; const e = S.man.events.find(x => x.id === id); if (jump && e) seek(showAt(EX.timesOf ? { ...e, ...EX.timesOf(e) } : e));   /* moved: where it is now */ $$("#lanes .ev").forEach(d => d.classList.toggle("sel", d.dataset.id === id)); if (EX.select) EX.select(id); }

// ---------- composer (always open) ----------
function buildTags() { $("#cTags").innerHTML = TAGS.map(t => `<button type="button" data-t="${t}" class="${t === S.tag ? "on" : ""}">${t}</button>`).join(""); $$("#cTags button").forEach(b => b.onclick = () => { S.tag = S.tag === b.dataset.t ? null : b.dataset.t; buildTags(); saveDraft(); }); }
const onScreen = t => active(t).filter(e => e.type !== "music");
const optRow = e => `<option value="${esc(e.id)}">${fmt(e.t0)} · ${esc(NAMEt(e.type))}: ${esc(evT(e).slice(0, 46))}</option>`;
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
  $("#cHint").textContent = a.length === 1 ? `About the only edit on screen (${NAMEt(a[0].type)}). Pick “General note” if it’s about something else.` : a.length > 1 ? `${a.length} edits on screen here: pick one above if your note is about one of them.` : "";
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
  try { const d = await api("/api/projects/" + id + VQ); if (!d) return; const fresh = d.notes || [];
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
  const n = openNotes().length; $("#noteCount").textContent = n || ""; $("#noteCount").classList.toggle("hot", n > 0);
  // simple (the owner 2026-11-10: "make it simple"): Open / Done only once something is done
  const anyDone = S.notes.some(x => x.status === "done"); $("#noteFilters").closest(".listHead").classList.toggle("hidden", !anyDone);
  if (!anyDone && S.filter !== "open") { S.filter = "open"; $$("#noteFilters button").forEach(x => x.classList.toggle("on", x.dataset.f === "open")); }
  const list = S.notes.filter(x => S.filter === "all" || (S.filter === "open" ? x.status !== "done" : x.status === "done")).sort((a, b) => a.t - b.t);
  $("#noteList").innerHTML = list.length ? list.map(x => {
    const e = x.eventId && S.man.events.find(y => y.id === x.eventId), ask = S.confirmDel === x.id;
    const before = x.status !== "done" && ts(x.repliedAt) && ts(x.repliedAt) < ts(x.updatedAt);   // Claude's reply came before the creator changed the note
    return `<div class="note ${x.status === "done" ? "done" : ""} ${ask ? "asking" : ""}" data-id="${esc(x.id)}">
      <div class="nTop"><button class="timePill" data-seek="${x.t}">${!x.t1 ? fmt(x.t) : fmt(x.t) === fmt(x.t1) ? fmt1(x.t) + "–" + fmt1(x.t1) : fmt(x.t) + "–" + fmt(x.t1)}</button>${x.tag && x.tag !== "Other" ? `<span class="nTag">${esc(x.tag)}</span>` : ""}${x.status === "done" ? `<span class="nTag" style="color:var(--ok)">Done</span>` : ""}</div>
      ${e ? `<div class="nOn"><i class="dot" style="background:${COL(e.type)}"></i>${esc(NAMEt(e.type))}: ${esc(evT(e).slice(0, 60))}</div>` : ""}
      <div class="nTxt">${esc(x.text)}</div>${x.reply ? `<div class="reply ${before ? "old" : ""}"><b>${before ? "Claude, before your change:" : "Claude:"}</b> ${esc(x.reply)}</div>` : ""}
      ${ask ? `<div class="nAsk"><span>Delete this note?</span><button data-act="delYes" class="danger">Delete</button><button data-act="delNo">Keep it</button></div>`
        : `<div class="nActs"><button data-act="done">${x.status === "done" ? "Reopen" : "Done"}</button><button data-act="edit">Edit</button><button data-act="del">Delete</button></div>`}</div>`;
  }).join("") : `<div class="empty">${S.filter === "done" ? "No finished notes yet." : S.notes.length && S.filter === "open" ? "All done" : "No notes yet"}</div>`;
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
  $("#editFilters").innerHTML = types.map(t => `<button data-e="${t}" class="${t === S.editFilter ? "on" : ""}">${t === "all" ? "Everything" : NAMEt(t)}</button>`).join("");
  $$("#editFilters button").forEach(b => b.onclick = () => { S.editFilter = b.dataset.e; buildEditFilters(); renderEdits(); });
}
function renderEdits() {
  $("#editCount").textContent = S.man.events.length;
  const ev = S.man.events.filter(e => S.editFilter === "all" || e.type === S.editFilter);
  $("#editList").innerHTML = ev.length ? ev.map(e => `<div class="erow" data-id="${e.id}"><div class="t">${fmt(e.t0)}</div><i class="dot" style="background:${COL(e.type)}"></i><div class="x"><b>${esc(NAMEt(e.type))}</b><div class="notr">${esc(evT(e))}</div></div><button>Note</button></div>`).join("") : `<div class="empty">Claude didn't list the edits for this video.</div>`;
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
$("#keysBtn").onclick = () => { let k = null; try { k = EMBED && window.parent !== window && window.parent.__clypKeys; } catch {} k ? k() : $("#keysDialog").showModal(); };   // inside Clyp: the one shortcut list $("#keysClose").onclick = () => $("#keysDialog").close();
// a box you type in keeps its keys; a slider, a menu or a button does not (Space / Enter there used to do nothing, or open the menu)
const typingIn = a => !!a && (a.isContentEditable || a.tagName === "TEXTAREA" || (a.tagName === "INPUT" && !/^(range|checkbox|radio|button|submit|reset|color|file)$/i.test(a.type)));
window.__rvTyping = () => typingIn(document.activeElement);
window.addEventListener("keyup", e => { if (e.code === "Space" && !document.querySelector("dialog[open]") && !typingIn(document.activeElement)) e.preventDefault(); });   // a button presses on Space's keyup: not here
// AURAi's shortcuts (the owner 2026-11-10: "i want to use our old auraai shortcut list to here as well"): Space plays, ← → step one frame,
// ⇧ ← → one second, ⌘ + / ⌘ − zoom, ⌫ deletes, Esc clears, ⌘ Z undoes, ? lists them. Clyp's own (N, E, [ ], J K L, O) stay
window.addEventListener("keydown", e => {
  if (document.querySelector("dialog[open]")) return;
  const a = document.activeElement;
  if (typingIn(a)) { if (e.key === "Escape") a.blur(); return; }
  if ((e.metaKey || e.ctrlKey) && (e.key === "=" || e.key === "+")) { e.preventDefault(); return setZoom(S.pps * 1.25); }
  if ((e.metaKey || e.ctrlKey) && (e.key === "-" || e.key === "_")) { e.preventDefault(); return setZoom(S.pps / 1.25); }
  if (e.metaKey || e.ctrlKey) return;
  const k = e.key.toLowerCase();
  // Space or Enter play / pause from anywhere in the player (the owner 2026-11-10: "when i click enter, or space i want the video to stop").
  // A button you reached with Tab still presses on Enter; one you clicked lets the focus go, so it isn't pressed again
  if (e.key === "Enter" && a && a.matches && a.matches("button:focus-visible, [role=button]:focus-visible")) return;
  if (e.code === "Space" || e.key === "Enter" || k === "k") { e.preventDefault(); if (e.repeat) return; k === "k" ? video.pause() : togglePlay(); if (a && a !== document.body && a.blur) a.blur(); }
  else if (k === "l") video.play(); else if (k === "j") seek(video.currentTime - 5);
  else if (e.key === "ArrowLeft") { e.preventDefault(); e.shiftKey ? seek(video.currentTime - 1) : stepFrame(-1); } else if (e.key === "ArrowRight") { e.preventDefault(); e.shiftKey ? seek(video.currentTime + 1) : stepFrame(1); }
  else if (e.key === ",") stepFrame(-1); else if (e.key === ".") stepFrame(1);
  else if (k === "n") { e.preventDefault(); startNote(); }
  else if (k === "e") { e.preventDefault(); endNow(); }
  else if (k === "o") { const ok = S.man.media || {}; const v = S.version === "edited" ? "original" : "edited"; if (ok[v]) setVersion(v); }
  else if (e.key === "[") { const p = [...S.man.events].reverse().find(x => x.t0 < video.currentTime - 0.4); if (p) selectEvent(p.id, true); }
  else if (e.key === "]") { const n = S.man.events.find(x => x.t0 > video.currentTime + 0.1); if (n) selectEvent(n.id, true); }
  else if (e.key === "=" || e.key === "+") setZoom(S.pps * 1.6); else if (e.key === "-") setZoom(S.pps / 1.6); else if (e.key === "0") fit();
  else if (e.key === "?") $("#keysBtn").click();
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
  window.__rv = { seqMode, S, EX, video, $, $$, fmt, fmt1, parseT, esc, dur, api, toast, seek, setTab, selectEvent, startNote, renderTimeline, buildLanes, sizeTimeline, setVersion, fitStage, follow: () => follow(), COL, NAME, NAMEt, T, evT, evLabel, LANE, timeAt, VQ, BASE, setZoom };
  const css = document.createElement("link"); css.rel = "stylesheet"; css.href = "/v2/edits.css?v=20261205trim"; document.head.append(css);
  const js = document.createElement("script"); js.src = "/v2/edits.js?v=20261205trim"; document.head.append(js);
  // then the slip edits on its timeline (clyp-slip.js, 2026-11-14), which hook into edits.js; the player starts either way
  js.onload = () => { const c2 = document.createElement("link"); c2.rel = "stylesheet"; c2.href = "/v2/clyp-slip.css?v=5"; document.head.append(c2);
    const s2 = document.createElement("script"); s2.src = "/v2/clyp-slip.js?v=15"; s2.onload = s2.onerror = () => {
      // then live editing for templates that build a plain video (clyp-livemp4.js, 2026-11-21); the player starts either way
      const s3 = document.createElement("script"); s3.src = "/v2/clyp-livemp4.js?v=12"; s3.onload = s3.onerror = () => {
        // then cuts put back or widened live, and the one-click delete (clyp-livecut.js, 2026-11-22)
        const s4 = document.createElement("script"); s4.src = "/v2/clyp-livecut.js?v=2"; s4.onload = s4.onerror = () => {
          // then a B-roll's own suggestions in the side panel (clyp-suggest.js, 2026-11-22)
          const s5 = document.createElement("script"); s5.src = "/v2/clyp-suggest.js?v=3"; s5.onload = s5.onerror = () => { const s6 = document.createElement("script"); s6.src = "/v2/clyp-livecheck.js?v=2"; s6.onload = s6.onerror = () => { const s7 = document.createElement("script"); s7.src = "/v2/clyp-visopts.js?v=4"; s7.onload = s7.onerror = init; document.head.append(s7); }; document.head.append(s6); }; document.head.append(s5); }; document.head.append(s4); }; document.head.append(s3); }; document.head.append(s2); };
  js.onerror = init;
} else init();
})();
