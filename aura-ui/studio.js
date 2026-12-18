// Edit Studio front end. Plain JS, no build step. Talks only to the local server (server.js).
// The app collects decisions; Claude does the editing. Every "Next" writes a handoff that wakes Claude.
const $ = (s, el = document) => el.querySelector(s), $$ = (s, el = document) => [...el.querySelectorAll(s)];
{ const ap = Element.prototype.append; Element.prototype.append = function (...a) { return ap.apply(this, a.filter(x => x != null && x !== false)); }; }      // an empty slot (cond ? el : null) must never print "null"
const h = (tag, attrs = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs || {})) { if (v == null || v === false) continue; if (k.startsWith("on")) e.addEventListener(k.slice(2), v); else if (k === "html") e.innerHTML = v; else if (k === "style" && typeof v === "object") for (const [sk, sv] of Object.entries(v)) { if (sk.startsWith("--")) e.style.setProperty(sk, sv); else e.style[sk] = sv; } else { e.setAttribute(k, v === true ? "" : v); if (k === "muted") e.muted = true; } } for (const c of kids.flat()) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(c)); return e; };
const fmt = t => { t = Math.max(0, t || 0); const m = Math.floor(t / 60), s = Math.floor(t % 60); return m + ":" + String(s).padStart(2, "0"); };
const fmt1 = t => { t = Math.max(0, t || 0); return Math.floor(t / 60) + ":" + (t % 60).toFixed(1).padStart(4, "0"); };
const api = async (p, opt = {}) => { const r = await fetch(p, { ...opt, headers: { "Content-Type": "application/json" }, body: opt.body && typeof opt.body !== "string" ? JSON.stringify(opt.body) : opt.body }); if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || r.statusText); return r.headers.get("content-type")?.includes("json") ? r.json() : r.text(); };
const toast = (msg, ms = 2600) => { const t = $("#toast"); t.textContent = msg; t.classList.remove("hidden"); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.add("hidden"), ms); };
// a file inside the project folder: each part of the path encoded, so names with spaces, %, # or ? still load (b-roll "50% off.mp4")
const media = (id, f) => `/media/${id}/` + String(f).split("/").map(encodeURIComponent).join("/"), abs = (id, p) => `/media/${id}/abs?p=${encodeURIComponent(p)}`;
const clone = o => o == null ? o : JSON.parse(JSON.stringify(o));
// a sentence built from pieces, for the screen only (never for what goes to Claude): i18n.js gives the Myanmar line
const tt = (s, v) => window.t ? window.t(s, v) : s.replace(/\{(\w+)\}/g, (m, k) => (v && k in v ? v[k] : m));
const poss = n => /s$/i.test(n) ? n + "'" : n + "'s";            // "Instagram's buttons", "Shorts' buttons"
// what to tell the creator when a request fails: a stopped app reads very differently from a refused request
const errText = e => { const m = String(e && e.message || e || ""); return /failed to fetch|networkerror|load failed|network/i.test(m) ? "Couldn't reach the Studio. In Claude, say “open my edit studio” to restart it." : "That didn't work: " + m; };
// one press at a time: the button stays disabled (showing what it's doing) until its request is back; errors become a toast
async function busy(btn, label, fn, restore) {           // restore: give the button back afterwards even when it worked (nothing redraws it)
  if (btn && btn.disabled) return false; const old = btn && btn.textContent;
  if (btn) { btn.disabled = true; if (label) btn.textContent = label; }
  try { await fn(); if (btn && restore) { btn.disabled = false; btn.textContent = old; } return true; } catch (e) { toast(errText(e), 7000); if (btn) { btn.disabled = false; btn.textContent = old; } return false; }
}
// window.confirm() never shows in Claude's browser pane, so a risky button asks in place: the first press arms it for 4 s, the second does it.
// The second click of a double-click (under half a second) isn't a deliberate second press: the button stays armed and waits.
function pressAgain(btn, ask, explain) {
  if (btn._armed && Date.now() - (btn._armAt || 0) < 500) return false;
  if (btn._armed) { clearTimeout(btn._armT); btn._armed = false; btn.classList.remove("armed"); if (btn._label != null) btn.innerHTML = btn._label; return true; }
  btn._label = btn.innerHTML; btn._armed = true; btn._armAt = Date.now(); btn.classList.add("armed"); btn.textContent = ask; if (explain) toast(explain, 4000);
  btn._armT = setTimeout(() => { btn._armed = false; btn.classList.remove("armed"); btn.innerHTML = btn._label; }, 4000);
  return false;
}

const STAGES = [["style", "Style"], ["cut", "Rough cut"], ["hook", "Hook"], ["look", "The look"], ["visuals", "Visuals"], ["faces", "Faces"], ["preview", "Preview & export"], ["more", "More from this video"]];
const NEXT_NAME = { cut: "rough cut", hook: "hook", look: "the look", visuals: "visuals", faces: "faces" };
const BEFORE_PREVIEW = STAGES.map(s => s[0]).slice(0, STAGES.findIndex(s => s[0] === "preview"));
// where Next on this stage leads: the next stage that isn't done yet (Claude finishes Visuals with nothing to swap, and Faces
// with only you on camera, on its own), or the build when only the preview is left. null = this stage has no Next.
// Short-form styles (catalog kind "reel" or "caption") have no Faces step (Jet 2026-11-13: "remove this face section from shortform"):
// the main face stays in frame, nobody is hidden, and the build never waits on it. Caption templates are short-form too
// (2026-11-16, the six-step flow: Style, Rough cut, Hook, The look, Visuals, Preview & export).
const facesHidden = () => { try { return !!CAT && ["reel", "caption"].includes(styleOf().kind); } catch { return false; } };
const shownStages = () => STAGES.filter(s => s[0] !== "more" && s[0] !== "hook" && !(s[0] === "faces" && facesHidden()));     // Hook is a tab of The look (Jet 2026-12-13), not a step of its own     // Jet 2026-11-13: "More from this video" left the step bar: step 6's buttons and the sidebar pages open it
// the status line under a working stage (clyp-job.js) says which step of the edit it is: "Step 3 of 6 · Hook" on the open video
// (the same numbers as the step bar), the stage's name alone on a card
window.clypStageStep = (id, s) => { const n = (STAGES.find(x => x[0] === s) || [0, ""])[1]; if (!n) return ""; if (!P || P.id !== id) return tt(n);
  const L = shownStages(), i = L.findIndex(x => x[0] === s); return i < 0 ? tt(n) : tt("Step {n} of {m}", { n: i + 1, m: L.length }) + " · " + tt(n); };
const MORE_KINDS = { carousel: "Carousel", story: "Story", trial: "Trial reels", style: "Save as a style" };
const moreOnly = () => { const m = location.hash.match(/[?&]k=([\w-]+)/); return m && MORE_KINDS[m[1]] ? m[1] : null; };
const goMore = k => { location.hash = `#/p/${cur.id}/more?k=${k}`; };
const facesOk = () => facesHidden() || stOf("faces") === "done";
function nextTarget(st) {
  const i = BEFORE_PREVIEW.indexOf(st); if (i < 0) return null;
  return BEFORE_PREVIEW.slice(i + 1).find(s => stOf(s) !== "done" && s !== "hook" && !(s === "faces" && facesHidden())) || "preview";     // the hook is picked on The look's Hook tab
}
const nextLabel = st => { const t = nextTarget(st); return !t ? "" : t === "preview" ? (isSample() ? "Next: preview" : P && P.preview && P.preview.video ? "Build a new preview" : "Build my preview") : "Next: " + NEXT_NAME[t]; };   // the sample's preview is already built
let CAT = null, CFG = {}, LIST = [], P = null, CH = {}, cur = { id: null, stage: null }, sig = "", saveT = null, pendingSave = null, CLAUDE = { on: false, working: false }, claudeSig = "";
let NEXT_BUSY = false, stageAt = 0, homeSig = "", doneStyles = -1;
// small things remembered on this computer (which folds are open): a private window or blocked storage just forgets them
const lsGet = k => { try { return localStorage.getItem(k); } catch { return null; } }, lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
const LOOK_MORE = "editStudio.lookMoreOptions";
// the sample project: a finished edit to click through. The app never hands it to Claude (the server answers {sample: true}).
const SAMPLE_MSG = "This is the sample: on your own videos Claude does this part";
const isSample = () => !!(P && (P.sample || (P.project && P.project.sample)));
const sampleSaid = r => { if (!r || !r.sample) return false; toast(SAMPLE_MSG, 4500); return true; };
// a long recording (20 min or more) waits on the creator's choice before anything heavy runs (gate.json); "long" = edit it here as usual
const gateOpen = (d = P) => !!(d && d.gate && d.gate.kind === "long" && d.gate.choice !== "long");
// time left on a long step: eta_s was measured at "at" (unix seconds, or an ISO time), so it counts down between updates
function etaLeft(g) {
  if (!g || g.eta_s == null || isNaN(+g.eta_s)) return null; let at = g.at != null ? g.at : g.updated;
  if (typeof at === "string") at = Date.parse(at) / 1000; else if (at > 1e12) at /= 1000;
  return Math.max(0, +g.eta_s - (at > 1e9 ? Date.now() / 1000 - at : 0));
}
const leftText = s => s == null ? "" : s < 10 ? "almost done" : "about " + eta(s) + " left";
// "45% · about 2 min left" that keeps counting down on its own (a 1 s ticker repaints every [data-end] element)
function progText(pct, left, pre) {
  const el = h("span", { class: "ptxt" }), head = [pre, pct != null ? Math.round(pct) + "%" : ""].filter(Boolean).join(" · ");
  el.dataset.pre = head; if (left != null) el.dataset.end = String(Date.now() + left * 1000);
  el.textContent = [head, leftText(left)].filter(Boolean).join(" · "); return el;
}
setInterval(() => { for (const el of $$("[data-end]")) { const s = Math.max(0, (+el.dataset.end - Date.now()) / 1000); el.textContent = [el.dataset.pre, leftText(s)].filter(Boolean).join(" · "); } }, 1000);
// copy a line to the clipboard (falls back to selecting it in its box)
async function copyLine(text, box) {
  let ok = false; try { await navigator.clipboard.writeText(text); ok = true; } catch {}
  if (!ok && box) { box.focus(); box.select(); try { ok = document.execCommand("copy"); } catch {} }
  toast(ok ? "Copied. Paste it into a Claude Code chat." : "Select the line and press ⌘C to copy it.", 4500);
}
const typing = () => { const a = document.activeElement; return !!a && (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.isContentEditable); };
const mediaRel = media;                    // (the same thing: every project file URL is built with each path part encoded)
// show a file (or the project folder: path "") in Finder. The app only shows the video's own files, its source and its exports.
const reveal = (id, p, btn) => busy(btn, null, async () => { await api("/api/reveal", { method: "POST", body: { id, path: p || "" } }); toast("Shown in Finder", 2500); }, true);
// a finished edit (its preview is done): Style, Rough cut and The look stay as they were rendered. A new version changes them.
// "Render the final again" puts the preview back to working, but the edit stays finished: state.json "finished" when Claude's
// scripts keep it, else an exports.json with files (only an approved edit has one), else this computer remembers it was finished.
const FIN_KEY = "editStudio.finishedIds";
const finSeen = () => { try { return new Set(JSON.parse(lsGet(FIN_KEY) || "[]")); } catch { return new Set(); } };
function rememberFinished(list) {        // the home list: an edit seen finished stays finished while its final renders again
  const s = finSeen(), before = JSON.stringify([...s]), ids = new Set(list.map(p => p.id));
  for (const p of list) { const st = p.stages || {}; if (st.preview === "done" || p.finished) s.add(p.id); else if (st.preview !== "working") s.delete(p.id); }
  for (const id of [...s]) if (!ids.has(id)) s.delete(id);
  const after = JSON.stringify([...s]); if (after !== before) lsSet(FIN_KEY, after);
}
const isFinishedP = p => { const st = p.stages || {}; return !!p.finished || st.preview === "done" || (st.preview === "working" && finSeen().has(p.id)); };
const finishedOnce = (d = P) => { if (!d || !d.state) return false; const st = d.state.stages || {};
  return st.preview === "done" || (st.preview === "working" && (!!d.state.finished || !!(d.exports && (d.exports.files || []).length) || finSeen().has(d.id))); };
// a new version's title ends "(v2)": that ending always shows, even when a long title is cut short ("05 - This Whole Vid… (v2)")
const splitVer = t => { const m = /^(.*?)\s*(\(v\d+\))$/.exec(String(t || "")); return m && m[1] ? [m[1], m[2]] : [String(t || ""), ""]; };
const titleEl = (tag, cls, t) => { const [a, b] = splitVer(t); return h(tag, { class: cls + " vsplit", title: t }, h("span", { class: "vtm" }, a), b ? h("span", { class: "vts" }, b) : null); };
const verOf = p => { const m = /\(v(\d+)\)$/.exec(p.title || "") || (p.versionOf ? /-v(\d+)$/.exec(p.id || "") : null); return m ? { n: m[1], base: splitVer(p.title)[0] } : null; };
const rerendering = (d = P) => !!(d && d.state && d.state.stages.preview === "working" && finishedOnce(d));      // "Render the final again" is on
const readOnly = (st = cur.stage) => !!(P && finishedOnce() && ["style", "cut", "hook", "look"].includes(st));
const makeVersion = (id, btn) => busy(btn, "Making…", async () => {
  const r = await api(`/api/projects/${id}/version`, { method: "POST" });
  toast("A new version, with the same choices: change anything. The finished one stays as it is.", 5500); location.hash = `#/p/${r.id}`;
});

// ---------------------------------------------------------------- data
async function boot() {
  fixPath();
  try {
    CAT = await api("/api/catalog");
    try { CFG = await api("/api/config"); } catch (e) { CFG = {}; setTimeout(() => toast("Couldn't read your settings (" + (e.message || e) + "). The Studio still works; ask Claude to check your creator setup.", 8000), 600); }
    applyBrand();
    document.addEventListener("click", e => { if (!e.target.closest(".picker")) $("#pickMenu").classList.add("hidden");
      $$("details.expDrop[open]").forEach(d => { if (!d.contains(e.target)) d.open = false; }); if (!e.target.closest(".fpick")) $$(".fpanel").forEach(x => x.remove());
      if (!e.target.closest(".cmenu, .cmBtn")) $$(".cmenu").forEach(x => x.remove()); });
    document.addEventListener("keydown", globalKeys);
    $("#stages").addEventListener("scroll", navFade, { passive: true }); window.addEventListener("resize", navFade);
    $("#pickBtn").onclick = e => { e.stopPropagation(); renderPicker(); $("#pickMenu").classList.toggle("hidden"); };
    $("#nextBtn").onclick = () => next();
    $("#skipBtn").onclick = () => skip();
    window.addEventListener("pagehide", flushSave);
    window.addEventListener("hashchange", syncRoute); window.addEventListener("popstate", syncRoute);
    // a hidden pane's timers sleep and a page brought back from the back/forward cache keeps its old screen: catch up with the address on return
    window.addEventListener("pageshow", syncRoute); window.addEventListener("focus", syncRoute); document.addEventListener("visibilitychange", () => { if (!document.hidden) syncRoute(); });
    route(); poll();
  } catch (e) {                                                                // never a blank page: say what broke and how to get going again
    const v = $("#view"); v.innerHTML = "";
    v.append(h("div", { class: "wrap" }, h("div", { class: "banner bad" }, h("div", { class: "grow" }, h("b", {}, "The Studio couldn't load."),
      h("div", { class: "small" }, String(e && e.message || e)), h("div", { class: "small muted" }, "In Claude, say “open my edit studio” to restart it, then press Try again.")),
      h("button", { class: "btn sm", onclick: () => location.reload() }, "Try again"))));
  }
}
// the creator's accent and fonts from setup (config "brand" when the app gives it, else the plain keys). The accent drives every
// accent-coloured thing (buttons, chips, banners, the review player); its lighter shade, tint, border and the text colour that reads
// on it are worked out from it. The Studio's own default lives in one place: studio.css --accentDefault.
const hexRGB = c => { const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(c || "").trim()); if (!m) return null; let x = m[1]; if (x.length === 3) x = [...x].map(d => d + d).join(""); return [0, 2, 4].map(i => parseInt(x.slice(i, i + 2), 16)); };
// any CSS colour as [r, g, b] (a named one, rgb(), hsl()... are resolved by the browser); null = not a colour
const cssRGB = c => { const x = hexRGB(c); if (x) return x; if (!c || !document.body) return null;
  try { const el = document.createElement("i"); el.style.color = String(c); if (!el.style.color) return null; document.body.append(el); const m = getComputedStyle(el).color.match(/[\d.]+/g); el.remove(); return m && m.length >= 3 ? m.slice(0, 3).map(v => Math.round(+v)) : null; } catch { return null; } };
const cssVar = k => getComputedStyle(document.documentElement).getPropertyValue(k).trim();
const accDefault = () => cssVar("--accentDefault");
const accentHex = () => { const rgb = cssRGB(cssVar("--accent")) || cssRGB(accDefault()); return rgb ? "#" + rgb.map(x => x.toString(16).padStart(2, "0")).join("") : "#ffffff"; };      // for colour pickers
function applyBrand() {
  const B = CFG.brand || {}, root = document.documentElement.style, want = String(B.accent || CFG.accent || "").trim();
  const ok = !!want && (!!hexRGB(want) || !!(window.CSS && CSS.supports && CSS.supports("color", want)));
  if (ok) root.setProperty("--accent", hexRGB(want) && !want.startsWith("#") ? "#" + want : want); else root.removeProperty("--accent");
  const rgb = ok ? cssRGB(want) : cssRGB(accDefault());
  if (rgb) {
    const [r, g, b] = rgb, up = c => Math.round(c + (255 - c) * .14), lin = c => { c /= 255; return c <= .03928 ? c / 12.92 : Math.pow((c + .055) / 1.055, 2.4); };
    const L = .2126 * lin(r) + .7152 * lin(g) + .0722 * lin(b);
    root.setProperty("--accent2", `rgb(${up(r)},${up(g)},${up(b)})`); root.setProperty("--accentBg", `rgba(${r},${g},${b},.14)`); root.setProperty("--accentLine", `rgba(${r},${g},${b},.35)`);
    root.setProperty("--onAccent", (L + .05) / .0556 >= 1.05 / (L + .05) ? "#111" : "#fff");      // dark text on a light accent, white on a dark one
  } else for (const k of ["--accent2", "--accentBg", "--accentLine", "--onAccent"]) root.removeProperty(k);      // (couldn't be read: studio.css works the shades out with color-mix)
  // the font file setup found, else the installed font by name (an Adobe font has no file to serve)
  const f = CFG.fonts || {}, src = (on, url, names) => [on ? `url(${url})` : "", ...(Array.isArray(names) ? names : []).map(n => `local("${String(n).replace(/["\\]/g, "")}")`)].filter(Boolean).join(",");
  const sm = src(f.main, "/brandfont/main", B.font_main_local), sa = src(f.accent, "/brandfont/accent", B.font_accent_local);
  const css = [sm ? `@font-face{font-family:"Brand Main";src:${sm};font-weight:700}` : "", sa ? `@font-face{font-family:"Brand Accent";src:${sa};font-style:italic}` : ""].join("");
  let st = $("#brandFonts"); if (!st) { st = h("style", { id: "brandFonts" }); document.head.append(st); } if (st.textContent !== css) st.textContent = css;
}
// a style saved a minute ago, or fonts set up since the page loaded: fetch the catalog and settings again
async function refreshCat() {
  try { const [c, f] = await Promise.all([api("/api/catalog"), api("/api/config").catch(() => CFG)]); const changed = JSON.stringify(c) !== JSON.stringify(CAT); CAT = c; CFG = f; applyBrand(); return changed; } catch { return false; }
}
async function poll() {
  const gen = routeGen;                                                          // the page this round started on
  let st, list;
  try { [st, list] = await Promise.all([api("/api/status"), api("/api/projects")]); }
  catch (e) { pill({ on: false, err: true }); setTimeout(poll, 2000); return; }   // only the Studio itself not answering is "stopped"
  try {
    LIST = list; rememberFinished(LIST); pill(st.claude); const was = !!(CLAUDE.on || CLAUDE.working); CLAUDE = st.claude; tabTitle();
    if (cur.stage === "settings" && setTab() === "connect" && was !== !!(CLAUDE.on || CLAUDE.working)) renderSettings();      // Connect your apps shows Claude turning green
    const cs = JSON.stringify([CLAUDE.on, CLAUDE.working]), csChanged = cs !== claudeSig; claudeSig = cs;      // the first status after loading counts too (the page drew before it knew)
    if (!inSync()) route();                                                      // the address changed and this page missed it: the address wins
    else if (gen !== routeGen) {}                                                // the page moved on while this was loading: the next round draws it
    else if (cur.id) {
      const id = cur.id; let d;
      try { d = await api(`/api/projects/${id}`); } catch (e) { setTimeout(poll, 2000); return; }      // one video's files failing to read: the Studio is up, its banner says so, try again
      if (id !== cur.id || gen !== routeGen || !inSync()) { setTimeout(poll, 2000); return; }      // switched videos or stages while this was loading
      const s = sigOf(d);
      const ds = ((d.more || {}).items || []).filter(i => i.kind === "style" && i.status === "done").length;    // a style just saved: the gallery needs it
      if (doneStyles >= 0 && ds > doneStyles) refreshCat(); doneStyles = ds;
      const ds0 = d.state || {}, pvKey = pvKeyOf(d), barKey = barKeyOf(d);
      const onPv = cur.stage === "preview" && !!document.querySelector(".rvFrame") && !!P && P.id === d.id;
      const held = onPv && pvKey !== window._pvKey && rvDraft();      // a new preview landed while a note is being written: it waits for "load it"
      if (onPv && (pvKey === window._pvKey || held)) {   // never reload the player under someone watching: only a new preview redraws it
        const fresh = d.notes || [], notes = P.notes, changed = s !== sig, vol = volOf(d) !== volSig; P = d; P.notes = notes; sig = s; volSig = volOf(d); if (changed || vol) chrome();     // (the header's progress lights tick here too)
        window._allNotes = fresh; if (window._pvCounts) window._pvCounts();      // other trial versions' open notes count for Send and Approve
        if (held && window._pvPending !== pvKey) { window._pvPending = pvKey; window._barKey = barKey; if (window._rvBar) window._rvBar(); }
        else if (barKey !== window._barKey) { window._barKey = barKey; if (window._rvBar) window._rvBar(); }   // the buttons above it follow the stage state
        else { const g = ds0.progress, w = $(".rvWork .small"); if (w && g && g.stage === "preview") w.textContent = workLine(ds0.message, g); }
      }
      else if (s !== sig || (onPv && pvKey !== window._pvKey) || ((csChanged || (volOf(d) !== volSig && !liveOnly())) && claudeDep())) { window._pvKey = pvKey; window._barKey = barKey; volSig = volOf(d); const first = !P || P.id !== d.id, notes = P && P._notesDirty ? P.notes : null; P = d; if (first) { CH = d.choices || {}; seedCapFrom(); } if (notes) { P.notes = notes; P._notesDirty = true; } sig = s; render(true); }
      else if (csChanged || volOf(d) !== volSig) { volSig = volOf(d); P = { ...d, choices: P.choices, notes: P.notes, _notesDirty: P._notesDirty }; chrome(); liveProgs(); }    // progress ticks: the header light and the live bars (a redraw would wipe what's on screen)
    } else if (cur.stage === "home") renderHome(true);
  } catch (e) { console.error("Edit Studio:", e); }                               // a page that failed to draw: the Studio is still running, the next round tries again
  setTimeout(poll, 2000);
}
const barKeyOf = d => JSON.stringify([d.exports, d.state && d.state.stages, d.state && d.state.message]), pvKeyOf = d => JSON.stringify([d.preview, d.previewStat || null]);
// while this tab is in the background, its title says when a video is waiting on the creator (not the sample, not a call being clipped in the chat)
// A finished edit whose only open stage is More doesn't count: More is optional, so it would say "your turn" forever.
const optionalOnly = st => { st = st || {}; return st.preview === "done" && st.more === "ready" && !Object.entries(st).some(([k, v]) => k !== "more" && ["ready", "chat", "failed"].includes(v)); };
const yourTurn = p => p.turn === "you" && !p.sample && !(p.gate && p.gate.choice === "chat") && !optionalOnly(p.stages);
function tabTitle() { const t = document.hidden && LIST.some(yourTurn) ? tt("● Your turn · Clyp") : "Clyp"; if (document.title !== t) document.title = t; }
document.addEventListener("visibilitychange", tabTitle);
// a note being written in the review player (its box open, or text in it): reloading the player now would throw it away
function rvDraft() {
  try { const d = $(".rvFrame").contentDocument, t = d && d.querySelector("#cText"), c = d && d.querySelector("#composer");
    return !!((t && t.value.trim()) || (c && c.classList.contains("active"))); } catch { return false; }
}
// after Send / Approve on Preview: fetch the state now and rebuild only the buttons (the player keeps playing)
async function refreshPreview() { try { const d = await api(`/api/projects/${cur.id}`); if (!P || d.id !== P.id || cur.stage !== "preview") return; const notes = P.notes, fresh = d.notes || []; P = d; P.notes = notes; window._allNotes = fresh; sig = sigOf(d); window._barKey = barKeyOf(d); chrome(); if (window._rvBar) window._rvBar(); } catch {} }
// only screens that say whether Claude is connected need redrawing when the light changes (a redraw throws away what's on screen)
const claudeDep = () => !!$("#view .waiting, #view .connect, #view .claudeDep");
// a page that shows progress only in live bars (the Style banner over the gallery) takes new numbers in place, never a redraw
const liveOnly = () => !!$("#view [data-prog]") && !$("#view .waiting, #view .connect");
// what a redraw depends on. Progress numbers (percent, time left) tick every few seconds, so they're kept apart (volOf) and only
// redraw the waiting screens that show them.
const calmJobs = J => Object.fromEntries(Object.entries(J || {}).map(([k, j]) => [k, j && typeof j === "object" ? { ...j, pct: undefined, eta_s: undefined, at: undefined, updated: undefined } : j]));
const volOf = d => JSON.stringify([d.state && d.state.progress, Object.values(d.jobs || {}).map(j => j && [j.pct, j.eta_s, j.at])]);     // "at": when eta_s was measured (a new estimate redraws the countdown)
let volSig = "";
const sigOf = d => JSON.stringify([d.state && { ...d.state, progress: undefined }, d.gate || null, d.suggest, d.cut, d.visuals, d.faces, d.preview, d.exports, d.more, calmJobs(d.jobs), d.media, d.queue, cur.stage === "preview" ? null : (d.notes || []).map(n => [n.status, n.reply])]);   // on Preview the embedded review keeps its own notes up to date
function pill(c) {
  const el = $("#claudePill"); el.className = "pill " + (c.on ? "on" : c.working ? "work" : "");
  el.lastChild.textContent = c.err ? "Studio app stopped" : c.on ? "Claude is connected" : c.working ? "Claude is working" : "Claude isn't connected";
  el.title = c.err ? "The Studio app isn't running. In Claude, say: open my edit studio" : c.on ? "Claude is connected and waiting for your next step" : c.working ? "Claude is working" : "Claude isn't connected. In Claude Code, say: open my edit studio";
}
// choices save 350 ms after the last change, for the video they were made on (switching videos or closing the page sends them at once)
const putChoices = (id, json) => api(`/api/projects/${id}/choices`, { method: "PUT", body: json });
const save = () => {
  if (!cur.id || !P || readOnly()) return; clearTimeout(saveT); pendingSave = { id: cur.id, json: JSON.stringify(CH) };      // a finished edit's style, cut and look are only shown
  saveT = setTimeout(() => { const ps = pendingSave; pendingSave = null; saveT = null; if (ps) putChoices(ps.id, ps.json).then(cuAfterSave).catch(e => toast("Couldn't save: " + errText(e), 6000)); }, 350);
};
function flushSave(e) {
  clearTimeout(saveT); saveT = null; const ps = pendingSave; pendingSave = null; if (!ps) return Promise.resolve();
  if (e && e.type === "pagehide") { try { fetch(`/api/projects/${ps.id}/choices`, { method: "PUT", body: ps.json, keepalive: true, headers: { "Content-Type": "application/json" } }); } catch {} return Promise.resolve(); }
  return putChoices(ps.id, ps.json).catch(err => toast("Couldn't save: " + errText(err), 6000));
}
const dropSave = () => { clearTimeout(saveT); saveT = null; pendingSave = null; };

// ---------------------------------------------------------------- routing + chrome
// The address always wins: what's on screen follows location.hash (#/p/<id>/<stage>, #/settings, else the home list).
// Every route() bumps routeGen, so a poll or a load that started before it never draws the page it started on.
const hashRoute = () => { const x = location.hash, m = x.match(/^#\/p\/([\w-]+)(?:\/(\w+))?/);
  return m ? { id: m[1], stage: STAGES.some(s => s[0] === m[2]) ? m[2] : null } : /^#\/kf\/[\w-]+/.test(x) ? { id: null, stage: "kf" } : /^#\/mt\/[\w-]+/.test(x) ? { id: null, stage: "mt" } : /^#\/ai\/[\w-]+/.test(x) ? { id: null, stage: "ai" } : /^#\/settings/.test(x) ? { id: null, stage: "settings" } : /^#\/(gallery|sort|phone|setup)\b/.test(x) ? { id: null, stage: x.match(/^#\/(gallery|sort|phone|setup)/)[1] } : /^#\/make\/(carousel|story|trial)\b/.test(x) ? { id: null, stage: "make-" + x.match(/^#\/make\/(\w+)/)[1] } : /^#\/templates\b/.test(x) ? { id: null, stage: "templates" } : { id: null, stage: "home" }; };   // gallery / sort: AURAi's own pages (aurai-pages.js)   // an unknown stage = the video's own
const inSync = () => { const r = hashRoute(); return r.id === cur.id && r.stage === cur.stage; };
const syncRoute = () => { if (!inSync()) route(); };       // a hash change, a back/forward, or one this page missed: catch up
let routeGen = 0;
function route() {
  routeGen++; $("#pickMenu").classList.add("hidden");
  const r = hashRoute();
  if (r.id) { const changed = cur.id !== r.id; if (changed) flushSave(); cur = { id: r.id, stage: r.stage }; if (changed) { P = null; sig = ""; CH = {}; doneStyles = -1; mixGone = null; songPick = null; $("#view").innerHTML = ""; $("#view").dataset.k = ""; } else render(); if (changed) loadNow(); }
  else if (r.stage === "settings") { flushSave(); cur = { id: null, stage: "settings" }; P = null; CH = {}; renderSettings(); }
  else if (r.stage === "mt") { flushSave(); cur = { id: null, stage: "mt" }; P = null; CH = {}; chrome(); stopLoops(); if (window.clypMontage) window.clypMontage($("#view")); }   // a video on the Montage template (clyp-montage.js)
  else if (r.stage === "ai") { flushSave(); cur = { id: null, stage: "ai" }; P = null; CH = {}; chrome(); stopLoops(); if (window.clypAnim) window.clypAnim($("#view")); }   // a video on Wanted Reel or Motion Studio (clyp-anim.js)
  else if (r.stage === "kf") { flushSave(); cur = { id: null, stage: "kf" }; P = null; CH = {}; chrome(); stopLoops(); if (window.clypKeyframes) window.clypKeyframes($("#view")); }   // a video made with a Keyframes template (clyp-keyframes.js)
  else if (r.stage === "templates") { flushSave(); cur = { id: null, stage: "templates" }; P = null; CH = {}; chrome(); stopLoops(); if (window.clypTemplatesPage) window.clypTemplatesPage($("#view")); }     // pick a template before the video (clyp-tpl-first.js)
  else if (/^make-/.test(r.stage)) { flushSave(); cur = { id: null, stage: r.stage }; P = null; CH = {}; chrome(); stopLoops(); if (window.clypMakePage) window.clypMakePage(r.stage.slice(5), $("#view")); }     // the sidebar's Carousel / Story / Trial reels (clyp-make.js)
  else if (r.stage === "gallery" || r.stage === "sort" || r.stage === "phone" || r.stage === "setup") { flushSave(); cur = { id: null, stage: r.stage }; P = null; CH = {}; chrome(); stopLoops(); if (window.auraiPage) window.auraiPage(r.stage, $("#view")); }
  else { flushSave(); cur = { id: null, stage: "home" }; P = null; CH = {}; renderHome(); }
}
// an address like /p/<id> or /p/<id>/<stage> opens that video: the app's own addresses are /#/p/... (a hash already there wins)
function fixPath() {
  const m = location.pathname.match(/^\/p\/([\w-]+)(?:\/(\w+))?\/?$/); if (!/^\/p\//.test(location.pathname)) return;
  const keep = location.hash && location.hash !== "#";
  try { history.replaceState(null, "", "/" + (keep ? location.hash : m ? `#/p/${m[1]}${m[2] ? "/" + m[2] : ""}` : "#/")); } catch {}
}
async function loadNow() {
  const id = cur.id;
  try { const d = await api(`/api/projects/${id}`); if (id !== cur.id || hashRoute().id !== id) return; P = d; CH = P.choices || {}; seedCapFrom(); sig = sigOf(P); render(); }
  catch (e) {
    if (id !== cur.id || hashRoute().id !== id) return;
    if (/no such project/i.test(e.message || "")) { toast("That video isn't in the Studio any more.", 5000); location.hash = "#/"; return; }
    toast(errText(e), 7000); if (P) return;                    // the address stays: the next poll opens it as soon as the Studio answers
    const v = $("#view"); v.dataset.k = ""; v.innerHTML = "";
    v.append(h("div", { class: "wrap" }, h("div", { class: "banner bad" }, h("div", { class: "grow" }, h("b", {}, "This video couldn't be opened yet."), h("div", { class: "small" }, String(e && e.message || e)),
      h("div", { class: "small muted" }, "It opens by itself when the Studio answers again.")), h("button", { class: "btn sm", onclick: () => loadNow() }, "Try again"))));
  }
}
const stOf = s => (P && P.state && P.state.stages[s]) || "waiting";
// the stage a video is waiting on (it opens there, and its card's "Your turn" names it): a stage that broke or has a question
// first (nothing moves until it's sorted), then a ready preview or More, then the first ready stage after the last one the
// creator finished (faces can be finished by Claude alone, so it doesn't count), then any ready stage, then whatever Claude is on
function waitingStage(stages) { const s = waitingStage0(stages); return s === "hook" ? "look" : s; }     // the hook is a tab of The look (2026-12-13)
function waitingStage0(stages) {
  const st = stages || {}, ids = STAGES.map(s => s[0]), is = (s, v) => (st[s] || "waiting") === v;
  const bad = ids.find(s => is(s, "failed")) || ids.find(s => is(s, "chat")); if (bad) return bad;
  if (is("preview", "ready")) return "preview"; if (is("more", "ready")) return "more";
  let last = -1; ["style", "cut", "hook", "look", "visuals"].forEach((s, i) => { if (is(s, "done")) last = i; });
  return ids.slice(last + 1, BEFORE_PREVIEW.length).find(s => is(s, "ready")) || ids.find(s => is(s, "ready")) || ids.find(s => is(s, "working")) || ids.find(s => !is(s, "done")) || "more";
}
function defaultStage() { const s = isSample() ? "style" : waitingStage(P && P.state && P.state.stages); return (s === "faces" && facesHidden()) || s === "more" ? "preview" : s; }     // the sample is clicked through from the start
function go(stage) { location.hash = `#/p/${cur.id}/${stage}`; }
// a video opened without a stage lands on its own one: the address is replaced, so Back doesn't bounce off it
function goDefault() { const s = defaultStage(); try { history.replaceState(null, "", `#/p/${cur.id}/${s}`); } catch { return go(s); } route(); }
// Build was already pressed: every stage before the preview is done and the preview isn't made yet (a second build must never go out)
// a build press sets the preview working on the server, so a preview still waiting means nothing was sent (Claude marked Visuals done after the creator had moved on): Next stays "Build my preview"
const buildSent = () => !isSample() && ["style", "cut", "look", "visuals"].every(x => stOf(x) === "done") && facesOk() && stOf("preview") === "working";
// why Next can't be pressed yet on this stage ("" = it can). "Build my preview" (skipBtn) stays the deliberate way past.
function nextBlock(st) {
  const s = stOf(st);
  if (gateOpen()) return "Choose what to do with this long recording first";
  if (s === "chat") return "Claude has a question for you in the Claude chat. Answer it there first.";
  if (s === "failed") return "Something went wrong on this stage: see the message on the page.";
  if (s === "working") return "Claude is still working on this stage…";
  if (nextTarget(st) === "preview" && buildSent()) return rerendering() ? "Claude is rendering the final" : "Claude is building your preview already";
  const bs = styleBlock(); if (bs) return bs;
  if (st === "style" && !(CH.style || rec())) return "Pick a style first (Claude's recommendation appears here soon)";
  if (st === "cut" && !P.cut) return "The rough cut isn't ready yet";
  if (st === "cut" && !P.cut.claudeReviewed && !["ready", "done"].includes(s)) return "Claude is still checking for retakes and mistakes…";
  if (st === "look" && stOf("hook") === "working" && hookTabOn()) return "Claude is still writing your hooks…";
  if (st === "look" && stOf("hook") === "failed" && hookTabOn()) return "Something went wrong on this stage: see the message on the page.";
  if (st === "faces" && !P.faces && !(P.jobs && P.jobs.prep && P.jobs.prep.status === "failed")) return "Claude is still finding the faces in your video…";
  return "";
}

// a header pill: light, label, a small bar and "45% · about 2 min left" (narrow panes keep the light and the bar)
function setPill(el, cls, label, pct, left, title) {
  el.className = "pill" + (cls ? " " + cls : ""); el.innerHTML = "<i></i>"; el.title = title || label;
  el.append(h("span", { class: "pl" }, label));
  if (pct != null) el.append(h("b", { class: "pbar mini" }, h("i", { style: { width: Math.max(3, Math.min(100, pct)) + "%" } })), h("span", { class: "pp" }, Math.round(pct) + "%"));
  if (left != null) el.append(progText(null, left, ""));
}
function chrome() {
  const nav = $("#stages"), inProj = !!P, gate = inProj && gateOpen();
  nav.classList.toggle("hidden", !inProj || gate); $("#nextBtn").classList.toggle("hidden", !inProj || gate); $("#skipBtn").classList.toggle("hidden", !inProj || gate);
  const pt = $("#pickTitle"), ptxt = inProj ? P.project.title : cur.stage === "settings" ? "Settings" : cur.stage === "gallery" ? "Gallery" : cur.stage === "sort" ? "Sort footage" : cur.stage === "setup" ? "Setup" : "All videos";
  if (pt.dataset.t !== ptxt) { pt.dataset.t = ptxt; const [a, b] = splitVer(ptxt); pt.innerHTML = ""; pt.append(h("span", { class: "vtm" }, a), b ? h("span", { class: "vts" }, b) : null); pt.title = ptxt; pt.classList.add("vsplit"); }
  $("#pickDot").className = "sdot " + (inProj && !isSample() ? (optionalOnly(P.state.stages) ? "done" : P.state.turn === "you" && !(gate && P.gate.choice === "chat") ? "you" : "claude") : "");
  // Claude's progress on a stage (state.json "progress", only while that stage is working)
  const g = inProj && P.state.progress, gOn = !!(g && g.stage && stOf(g.stage) === "working" && (g.pct != null || g.eta_s != null));
  let pp = $("#progPill"); if (!pp) { pp = h("span", { id: "progPill", class: "pill hidden" }); $("#claudePill").after(pp); }
  pp.classList.toggle("hidden", !gOn);
  if (inProj && stOf("preview") === "working") { bpWatch(); if (!gOn) bpPill(); }
  if (gOn) { const name = (STAGES.find(x => x[0] === g.stage) || [0, "Working"])[1]; const bpc = g.stage === "preview" && BP.calc && BP.calc.id === cur.id ? BP.calc : null; setPill(pp, "work", name, bpc ? bpc.pct : g.pct, bpc ? null : etaLeft(g), (g.label ? tt(g.label) : window.auraiLang && auraiLang() === "my" ? tt("Claude is working on {1}", { 1: tt(name) }) : "Claude is working on " + name.toLowerCase()) + (g.pct != null ? ` (${Math.round(g.pct)}%)` : "")); if (g.stage === "preview") bpPill(); }
  // background jobs: preparing the video (prep) and the heavy footage for the build (media)
  const J = inProj && P.jobs || {}, failedJob = [J.media, J.prep].find(j => j && j.status === "failed");
  const okJob = j => !!j && j.status !== "failed" && (j.status === "done" || j.step === "Footage ready for the build");
  const media = J.media && !(okJob(J.media) && ["ready", "done", "working"].includes(stOf("preview"))) ? J.media : null;     // once the build has started, "Footage ready" has nothing left to say
  const fj = inProj && (failedJob || media || (J.prep && J.prep.step !== "Ready" && J.prep.status !== "done" ? J.prep : null)), fjBusy = !!fj && !gate && !okJob(fj);
  let fp = $("#footPill"); if (!fp) { fp = h("span", { id: "footPill", class: "pill" }); pp.after(fp); }
  fp.classList.toggle("hidden", !fj || gate);
  if (fj) {
    const bad = fj.status === "failed", ok = okJob(fj), run = !bad && !ok;
    const txt = bad ? (fj === J.prep ? "Preparing your video failed" : "Footage job failed") : ok ? "Footage ready" : (fj.step || "Preparing footage") + "…";
    const left = run ? etaLeft(fj) : null;
    setPill(fp, bad ? "bad" : ok ? "on" : "work", txt, run && fj.pct != null ? fj.pct : null, left,
      bad ? [fj.error, fj.fix].filter(Boolean).join(" · ") || "Ask Claude what went wrong" : (window.auraiLang && auraiLang() === "my" ? tt(txt) + (run && fj.pct != null ? ` ${Math.round(fj.pct)}%` : "") + (left != null ? ` (${tt(leftText(left))})` : "") + "။ " + tt("Heavy footage work Claude runs in the background, so Build is quicker") : txt + (run && fj.pct != null ? ` ${Math.round(fj.pct)}%` : "") + (left != null ? ` (${leftText(left)})` : "") + ". Heavy footage work Claude runs in the background, so Build is quicker"));
  }
  $("#top").classList.toggle("busy", gOn || fjBusy); $("#top").classList.toggle("both", gOn && !!fj && !gate);     // busy (narrow panes fold the Claude label) only for a job still running or one that broke
  if (!inProj) return;
  const mark = s => ({ done: "✓", failed: "!", chat: "?" })[stOf(s)];
  nav.innerHTML = ""; shownStages().forEach(([s, label], i) => nav.append(h("a", { href: `#/p/${cur.id}/${s}`, title: stOf(s) === "chat" ? "Claude has a question for you in the Claude chat" : stOf(s) === "failed" ? "Something went wrong here" : null, class: ["s-" + stOf(s), s === cur.stage ? "cur" : ""].join(" ") }, h("b", {}, mark(s) && (s !== cur.stage || stOf(s) !== "done") ? mark(s) : String(i + 1)), label)));
  const ca = $("a.cur", nav), here = cur.id + "/" + cur.stage;           // a narrow pane: the stage you're on scrolls into the strip (only when it changes)
  if (ca && nav.dataset.at !== here) { nav.dataset.at = here; const l = ca.offsetLeft, r = l + ca.offsetWidth;
    if (l < nav.scrollLeft + 8) nav.scrollLeft = Math.max(0, l - 24); else if (r > nav.scrollLeft + nav.clientWidth - 8) nav.scrollLeft = r - nav.clientWidth + 24; }
  navFade();
  if (gate) return;
  const nb = $("#nextBtn"), st = cur.stage;
  if (nextTarget(st) && !readOnly(st)) { nb.textContent = NEXT_BUSY ? "Sending…" : nextTarget(st) === "preview" && buildSent() ? (rerendering() ? "Rendering the final…" : "Building your preview…") : nextLabel(st) + " →"; nb.classList.remove("hidden"); }      // a finished edit's locked stages have no Next
  else nb.classList.add("hidden");
  const why = NEXT_BUSY ? "" : nextBlock(st); nb.disabled = NEXT_BUSY || !!why; nb.title = why || "Shortcut: ⌘↩";
  // "Build my preview" beside Next (Jet 2026-11-21: "either i go step by step or just click directly build my preview cuz sometime
  // i want speed"): on every stage before the preview, only before anything is built (never while a preview or the final renders,
  // or once it's made), and not where Next already builds (only the preview is left) or on a finished edit's locked stages
  const sb = $("#skipBtn"), sWhy = NEXT_BUSY ? "" : skipBlock();
  sb.classList.toggle("hidden", !BEFORE_PREVIEW.includes(st) || readOnly(st) || nextTarget(st) === "preview" || ["ready", "done", "working"].includes(stOf("preview")) || buildSent() || finishedOnce());
  sb.disabled = NEXT_BUSY || !!sWhy; sb.title = sWhy || "Claude uses its own choice for every stage that is left and builds the preview";
}
// why "Build my preview" can't be pressed yet ("" = it can): it needs a style (the one picked, else Claude's recommendation)
function skipBlock() {
  if (gateOpen()) return "Choose what to do with this long recording first";
  if (BEFORE_PREVIEW.some(s => stOf(s) === "chat")) return "Claude has a question for you in the Claude chat. Answer it there first.";
  if (BEFORE_PREVIEW.some(s => stOf(s) === "failed")) return "Something went wrong on this stage: see the message on the page.";
  const bs = styleBlock(); if (bs) return bs;
  if (!(CH.style || rec())) return "Pick a style first (Claude's recommendation appears here soon)";
  return "";
}
// the stage strip fades at an edge that has more stages past it
function navFade() { const nav = $("#stages"); if (!nav) return; const r = nav.scrollWidth - nav.clientWidth - nav.scrollLeft; nav.classList.toggle("fadeR", r > 2); nav.classList.toggle("fadeL", nav.scrollLeft > 2); }
const eta = s => s >= 90 ? Math.round(s / 60) + " min" : Math.max(1, Math.round(s)) + " s";
function renderPicker() {
  const menu = $("#pickMenu"); menu.innerHTML = "";
  const goTo = hash => { menu.classList.add("hidden"); location.hash = hash; };
  menu.append(h("div", { class: "pItem" + (cur.stage === "home" ? " cur" : ""), onclick: () => goTo("#/") }, h("div", { class: "pt" }, h("div", {}, "All videos"), h("small", {}, "Add videos, try the sample"))),
    h("div", { class: "pItem" + (cur.stage === "settings" ? " cur" : ""), onclick: () => goTo("#/settings") }, h("span", { class: "pIcon", "aria-hidden": "true" }, "⚙"), h("div", { class: "pt" }, h("div", {}, "Settings"), h("small", {}, "Connections, plan, workspace and editing"))),
    h("div", { class: "pItem", onclick: () => { menu.classList.add("hidden"); showKeys(); } }, h("span", { class: "pIcon", "aria-hidden": "true" }, "?"), h("div", { class: "pt" }, h("div", {}, "Keyboard shortcuts"), h("small", {}, "Press ? anywhere to see them"))));
  const item = p => h("div", { class: "pItem" + (p.id === cur.id ? " cur" : ""), onclick: () => goTo(`#/p/${p.id}`) },
    p.thumb ? h("img", { src: p.thumb }) : h("span", { class: "sdot" }), h("div", { class: "pt" }, titleEl("div", "pTi", p.title), h("small", {}, turnText(p) + (p.progress && p.progress.pct != null ? ` · ${Math.round(p.progress.pct)}%` : ""))), h("span", { class: "sdot " + (p.sample ? "" : yourTurn(p) ? "you" : isFinishedP(p) ? "done" : "claude") }));
  const fin = LIST.filter(p => isFinishedP(p) && !p.sample), groups = {};       // finished edits last, in a group of their own
  for (const p of LIST) if (!fin.includes(p)) (groups[p.batch || "_"] = groups[p.batch || "_"] || []).push(p);
  for (const [g, ps] of Object.entries(groups)) {
    if (g !== "_") menu.append(h("div", { class: "pGroup" }, `Batch · ${ps.length} videos`));
    for (const p of ps) menu.append(item(p));
  }
  if (fin.length) { menu.append(h("div", { class: "pGroup" }, "Finished")); fin.forEach(p => menu.append(item(p))); }
}
// a background job that broke (preparing the video, the footage for the build): it stops everything after it, like a failed stage
const failedJob = p => { const J = p.jobs || {}; return [J.prep, J.media].find(j => j && j.status === "failed") || null; };
const retrying = p => /^Claude is (trying again|transcribing)/.test(p.message || "");      // "Ask Claude to try again" was pressed
// a card's problem, if it has one: {text, fix} (a stage that failed, a job that failed). Says it before anything else.
function cardProblem(p) {
  if (p.sample || gateOpen(p)) return null;
  const st = p.stages || {}, s = waitingStage(st), name = x => (STAGES.find(y => y[0] === x) || [x, x])[1];
  if (st[s] === "failed") return retrying(p) ? null : { text: "Needs a look: " + (p.message || name(s) + " hit a problem"), fix: p.fix };
  const j = failedJob(p); if (j && !retrying(p)) return { text: "Needs a look: " + (j.error || (j === (p.jobs || {}).prep ? "preparing the video stopped" : "the footage job stopped")), fix: j.fix };
  return null;
}
function turnText(p) {
  const st = p.stages || {}, name = s => (STAGES.find(x => x[0] === s) || [s, s])[1];
  if (p.sample) return "The sample: click through every stage";
  if (gateOpen(p)) return p.gate.choice === "chat" ? "Being clipped in the Claude chat" : "Long recording: choose what to do";
  const s = waitingStage(st), v = st[s] || "waiting";            // the same stage the video opens on
  const bad = cardProblem(p); if (bad) return bad.text;                   // a problem or a question first: being in the queue can't fix either
  if (v === "chat") return "Claude has a question for you in the Claude chat";
  if (p.queue && p.queue.behind) return tt("Queued behind {1}", { 1: p.queue.behind.title });
  if (optionalOnly(st)) return "Finished · more from it whenever you like";
  if (v === "failed") return /^Claude\b/.test(p.message || "") ? p.message : "Claude is trying again…";      // (retrying: cardProblem stays quiet)
  if (s === "more" && st.preview === "working") return /^Claude\b/.test(p.message || "") ? p.message : "Claude is rendering the final…";      // "Render the final again": More can wait
  if (v === "ready") return tt("Your turn: {1}", { 1: tt(name(s)) });
  if (v === "working") return /^Claude\b/.test(p.message || "") ? p.message : tt("Claude: {1}", { 1: p.message ? tt(p.message) : tt(name(s)) });
  if (Object.values(st).every(x => x === "done") || (isFinishedP(p) && v === "waiting")) return "Finished";      // the final is out: More is optional
  return p.message || "Waiting for Claude";
}
// choosing a saved style fills every stage from its settings (the hook text and face-based placement stay this video's own)
function useMyStyle(s) {
  const st = s.settings || {}, L = CH.look || {};
  CH.look = { ...(clone(st.look) || {}), hookText: L.hookText, hookBracket: L.hookBracket, autoPos: L.autoPos, note: L.note, clone: L.clone }; CH.sound = clone(st.sound) || {};      // copies: editing this video never changes the saved style
  if (CH.look.layoutsOn) CH.look.layoutsFor = s.id;                      // the switches were saved with the style: they belong to it now (not to the template it came from)
  if (CH.look.hookOpts) delete CH.look.hookOpts.fit;                     // the shrink-to-fit belonged to the other video's hook text
  CH.cut = { ...(CH.cut || {}), speed: (st.cut || {}).speed || "fast", fillers: (st.cut || {}).fillers !== false };
  CH.trialReels = !!st.trialReels; CH.export = st.export || CH.export; CH.mix = JSON.parse(JSON.stringify(st.mix || []));
  toast(`${s.name} filled in every stage. Change anything you like.`, 3500);
}
const rec = () => P && P.suggest && P.suggest.recommended && P.suggest.recommended[0] && P.suggest.recommended[0].style;
// this video's style. One the catalog doesn't know (a style from another computer, or one removed since) is shown as itself,
// not installed, never silently swapped for another style.
const styleOf = () => { const id = CH.style || rec(), s0 = CAT.styles[0] || {};
  if (!id) return s0;
  return CAT.styles.find(s => s.id === id) || { id, name: String(id).replace(/-/g, " ").replace(/^./, c => c.toUpperCase()), installed: false, missing: true, kind: "reel", blurb: "", layouts: ["full"], caption: s0.caption, hook: s0.hook, lends: {} }; };
// why this video's style can't be edited here ("" = it can). The sample is only clicked through, so it never blocks.
function styleBlock() {
  const S = styleOf(); if (!S || isSample() || !(CH.style || rec())) return "";
  if (S.chatOnly) return `${S.name} is edited from the chat: pick another style on Style`;
  if (!S.installed) return `This video's style (${S.name}) isn't installed here: pick another on Style`;
  return "";
}
// long-form styles (16:9 YouTube edits) have no text hook, no phone buttons and no trial reels. A saved style follows the style it was made from.
const isLong = (s = styleOf()) => { const b = (s && s.mine && CAT.styles.find(x => x.id === s.base)) || s || {}; return b.kind === "long" || b.aspect === "16:9" || (s || {}).aspect === "16:9"; };
// AURAi (Jet 2026-11-08): the edit's FRAME, the same rule as scripts/edit_frame.py. A long-form style is 16:9; so is horizontal footage on a
// short-form template that edits wide (catalog "wideFootage"): that edit keeps its hook, layouts and captions, on a 16:9 canvas, nothing on black bars
const isWideReel = (s = styleOf()) => { const b = (s && s.mine && CAT.styles.find(x => x.id === s.base)) || s || {}; return !isLong(s) && !!b.wideFootage && (b.kind === "reel" || b.kind === "caption" || !b.kind) && !!(P && P.media && P.media.aspect === "16:9"); };
// AURAi (Jet 2026-11-08: "for those horizontal video, text should be a bit more smaller"): a wide reel's text is 0.7 of the 9:16 size, as the engine renders it
const WTXT = () => isWideReel() ? 0.7 : 1;
// a long-form style with a 9:16 build (catalog "tallFootage") keeps vertical footage vertical (Jet 2026-11-27: "if its vertical, keep it vertical")
const isTallLong = (s = styleOf()) => { const b = (s && s.mine && CAT.styles.find(x => x.id === s.base)) || s || {}; return isLong(s) && !!b.tallFootage && !!(P && P.media && P.media.aspect === "9:16"); };
const isWide = (s = styleOf()) => (isLong(s) && !isTallLong(s)) || isWideReel(s);

// ---------------------------------------------------------------- mixing: one main style (the engine) + parts borrowed from up to two others
const MAXMIX = 2, sty = id => CAT.styles.find(s => s.id === id) || { id, name: id, lends: {}, layouts: ["full"] };
const mixOf = () => (CH.mix || []).filter(m => CAT.styles.some(s => s.id === m.style) && m.style !== styleOf().id);
// a 16:9 long-form main style can't use a reel's 9:16 layout (full screen / split / animation) or its text hook
const NOT_LONG = ["layout", "hook"], partOK = (p, main = styleOf()) => !(NOT_LONG.includes(p) && isLong(main));
const okParts = (s, main) => Object.keys((s && s.lends) || {}).filter(p => partOK(p, main));
function effective() {                       // who provides each part, and the layouts the edit will use
  const main = styleOf(), from = {};
  for (const m of mixOf()) if (sty(m.style).installed) for (const p of m.parts || []) if (!from[p] && partOK(p, main)) from[p] = m.style;      // (a style that isn't installed lends nothing)
  const base = from.layout ? sty(from.layout).layouts : main.layouts;
  return { main, from, layouts: layoutsOn(base, main), baseLayouts: base, caption: from.captions ? sty(from.captions).caption : main.caption, hook: from.hook ? sty(from.hook).hook : main.hook };
}
// the layout switches on The look (look.layoutsOn {full, split, anim}): the template decides which layouts start on; the creator can
// switch any off, or on (with a warning when the template doesn't use it). They belong to the template they were set on
// (look.layoutsFor), so picking another template starts from its own layouts. Caption templates keep theirs. At least one stays on.
const LAYS = ["full", "split", "anim"];
// a template's own word for a layout (catalog style layoutNames). Panel Talk and Glass call `split` Panel: the same saved key, drawn from style bottomPanel on The look
const layName = (l, s) => ((s && s.layoutNames) || {})[l] || CAT.layoutNames[l];
const layOwner = E => cuBase(E.from.layout ? sty(E.from.layout) : E.main);
function layoutsOn(base, main = styleOf()) {
  const L = CH.look || {}, LO = L.layoutsOn;
  if (!LO || L.layoutsFor !== main.id || main.kind === "caption" || main.screenInput || main.clone) return base;
  const on = LAYS.filter(l => LO[l] !== undefined ? !!LO[l] : base.includes(l));
  return on.length ? on : base;
}
// the main style changed (or a mix did): parts the main style can't use are let go, and a style left lending nothing goes too
// Returns what was let go, as "UI Talking Head's layout" lines, so the Mix card can say why it's gone.
function pruneMix() {
  if (!Array.isArray(CH.mix) || !CH.mix.length) return [];
  const main = styleOf(), gone = [];
  CH.mix = CH.mix.flatMap(m => { const parts = (m.parts || []).filter(p => partOK(p, main)), no = (m.parts || []).filter(p => !parts.includes(p));
    if (no.length) gone.push(`${sty(m.style).name}'s ${no.map(p => (CAT.mixParts[p] || p).toLowerCase()).join(" and ")}`);
    return parts.length || !(m.parts || []).length ? [{ ...m, parts }] : []; });
  if (gone.length) mixGone = { main: main.id, text: `${gone.join(" and ")} ${gone.length > 1 || / and /.test(gone[0]) ? "are" : "is"} for 9:16 reels, so ${gone.length > 1 ? "they were" : "it was"} taken out of the mix: ${main.name} is 16:9.` };
  return gone;
}
let mixGone = null;                                  // the last thing pruneMix let go (shown once on the Mix card, for that main style)
function mixWarnings() {
  const main = styleOf(), mix = mixOf(), ids = [main.id, ...mix.map(m => m.style)], out = [], seen = {};
  for (const m of mix) if (!sty(m.style).installed) out.push(`${sty(m.style).name} isn't installed here, so nothing can be borrowed from it. Pick another style to borrow from, or remove it.`);
  for (const m of mix) { const no = (m.parts || []).filter(p => !partOK(p, main)); if (no.length) out.push(`${sty(m.style).name}'s ${no.map(p => CAT.mixParts[p].toLowerCase()).join(" and ")} ${no.length > 1 ? "are" : "is"} for 9:16 reels; ${main.name} is 16:9, so ${no.length > 1 ? "they aren't" : "it isn't"} used.`); }
  for (const m of mix) for (const p of (m.parts || []).filter(p => partOK(p, main))) { if (seen[p]) out.push(`${CAT.mixParts[p]} can only come from one style: ${sty(seen[p]).name} and ${sty(m.style).name} both give it.`); else seen[p] = m.style; }
  for (const r of CAT.mixConflicts || []) {
    if (!r.styles.every(id => ids.includes(id))) continue;
    if (r.parts && !mix.some(m => r.styles.includes(m.style) && (m.parts || []).some(p => r.parts.includes(p)))) continue;
    out.push(r.why);
  }
  if (mix.some(m => !(m.parts || []).length)) out.push("Tick at least one part to borrow from each style you mix in.");
  return out;
}
// who can lend parts: installed styles that work on one video here (not chat-only ones, not the caption templates, whose captions
// are chips on The look anyway: "Fit-to-frame", "Wide-Line"). A mix already set keeps its style in the list.
const lenders = (keep) => CAT.styles.filter(s => (s.installed || s.id === keep) && !s.mine && ((s.kind !== "caption" && !s.chatOnly) || s.id === keep) && s.id !== styleOf().id && (okParts(s).length || s.id === keep) && (!mixOf().some(m => m.style === s.id) || s.id === keep));
// which style the per-layout caption picks were made for, as the choices came in (older choices.json files don't say)
function seedCapFrom() { try { const L = CH.look; if (!L || L.capFrom !== undefined || !CAT) return; const e = effective(); L.capFrom = e.from.captions || e.main.id; } catch {} }
// the main style or a mix changed: the look follows the style that now gives the captions and the hook. Caption choices made per
// layout belonged to the old captions (and to layouts this edit may no longer have), so they go; the drags on layouts it keeps stay.
function syncLookToMix() {
  pruneMix();
  const e = effective(), L = CH.look = CH.look || {}, src = e.from.captions || e.main.id;
  if (L.capFrom !== undefined && L.capFrom !== src) delete L.capByLayout;
  L.capFrom = src; L.caption = e.caption; L.hook = e.hook; if (L.hookOpts) delete L.hookOpts.fit;
  for (const k of ["capByLayout", "capType", "pos"]) if (L[k] && typeof L[k] === "object") for (const l of Object.keys(L[k])) if (l !== "hook" && !e.layouts.includes(l) && !e.baseLayouts.includes(l)) delete L[k][l];
}
// the Mix card shows when Claude suggests a mix or one is set; otherwise a small link adds one
const mixShown = () => { const rm = P.suggest && P.suggest.recommendedMix; return !!(rm && rm.mix && rm.mix.length) || mixOf().length > 0 || !!(mixGone && mixGone.main === styleOf().id); };
function addMix() { const c = lenders()[0]; if (!c) return toast("No other installed style has parts to lend" + (isLong() ? " to a 16:9 style" : "")); CH.mix = [...mixOf(), { style: c.id, parts: okParts(c).slice(0, 1) }]; syncLookToMix(); save(); render(); }
function mixCard() {
  const main = styleOf(); if (pruneMix().length) { syncLookToMix(); save(); }      // a mix saved before the main style became 16:9: its 9:16 parts go now
  CH.mix = mixOf(); const mix = CH.mix, card = h("div", { class: "card mixCard" });
  const change = () => { syncLookToMix(); save(); render(); };
  card.append(h("div", { class: "row" }, h("h2", { style: { margin: 0 } }, "Mix in another style"),
    h("span", { class: "small muted" }, `${main.name} is the main style: it makes the cut, the layout and the render. Borrow parts from up to two others.`)));
  const rm = P.suggest && P.suggest.recommendedMix;
  if (rm && rm.mix && rm.mix.length && !mix.length) card.append(h("div", { class: "banner", style: { margin: "12px 0 0" } }, h("div", { class: "grow small" }, h("b", {}, "Claude suggests: "),
    rm.mix.map(m => `${(m.parts || []).map(p => CAT.mixParts[p]).join(" + ")} from ${sty(m.style).name}`).join("; "), rm.why ? ". " + rm.why : ""),
    h("button", { class: "btn sm", onclick: () => { CH.mix = rm.mix.map(m => ({ style: m.style, parts: [...(m.parts || [])] })); change(); } }, "Use it")));
  mix.forEach((m, i) => {
    const S = sty(m.style);
    const sel = h("select", { onchange: e => { m.style = e.target.value; m.parts = okParts(sty(m.style)).slice(0, 1); change(); } }, ...lenders(m.style).map(x => h("option", { value: x.id, selected: x.id === m.style }, x.name + (x.installed ? "" : " (not installed)"))));
    card.append(h("div", { class: "mixRow" },
      h("div", { class: "row" }, h("span", { class: "small muted" }, "Borrow from"), sel, h("div", { class: "spacer" }), h("button", { class: "btn sm quiet", onclick: () => { mix.splice(i, 1); change(); } }, "Remove")),
      h("div", { class: "chips", style: { marginTop: "10px" } }, ...Object.entries(S.lends || {}).map(([p, note]) => { const ok = partOK(p, main);      // a 9:16 part a 16:9 main style can't use: shown, not offered
        return h("button", { class: "chip" + ((m.parts || []).includes(p) && ok ? " on" : "") + (ok ? "" : " off"), disabled: !ok, title: ok ? note : `For 9:16 reels only: ${main.name} is 16:9`,
          onclick: () => { if (!ok) return; m.parts = (m.parts || []).includes(p) ? m.parts.filter(x => x !== p) : [...(m.parts || []), p]; change(); } }, CAT.mixParts[p]); })),
      h("div", { class: "hint" }, (m.parts || []).filter(p => partOK(p, main)).map(p => `${CAT.mixParts[p]}: ${(S.lends || {})[p]}`).join(" · "))));
  });
  if (mix.length < MAXMIX) card.append(h("button", { class: "btn sm", style: { marginTop: "12px" }, onclick: () => { const c = lenders()[0]; if (!c) return toast("No other installed style has parts to lend" + (isLong() ? " to a 16:9 style" : "")); mix.push({ style: c.id, parts: okParts(c).slice(0, 1) }); change(); } }, mix.length ? "+ Mix in one more" : "+ Mix in a style"));
  const warns = mixWarnings(); if (mixGone && mixGone.main === main.id) warns.unshift(mixGone.text);
  if (warns.length) card.append(h("div", { class: "mixWarn" }, ...warns.map(x => h("div", {}, x))));
  if (P.suggest && P.suggest.mixNote) card.append(h("div", { class: "hint" }, "Claude: " + P.suggest.mixNote));
  return card;
}

// ---------------------------------------------------------------- actions
// The rough cut changed after it was locked (words, pauses or timeline cuts, Jet 2026-12-16: "make sure all the changes I make on
// the transcript and also on the timeline ... get picked up if I click Next, for all templates"): the next press of any stage
// carries recut: true and the skill locks the cut again first (studio_cut.py --final, footage, cut-clock timings). Taken once.
const takeRecut = st => { if (!CH.cutDirty) return {}; delete CH.cutDirty; return st === "cut" ? {} : { recut: true }; };
async function next() {
  const st = cur.stage, nb = $("#nextBtn"), id = cur.id, to = nextTarget(st); if (!to || NEXT_BUSY || nb.disabled) return;
  if (Date.now() - stageAt < 700) return;                                 // the second click of a double-click: never let it press the next stage's Next too
  NEXT_BUSY = true; nb.disabled = true; nb.textContent = "Sending…";
  try {
    if (st === "style" && !CH.style && rec()) { CH.style = rec(); syncLookToMix(); }     // accepting Claude's pick: the look follows that style
    const rc = takeRecut(st); dropSave(); await putChoices(id, JSON.stringify(CH));
    const build = to === "preview";                                       // every stage after this one is done: this press builds the preview
    const msgs = { style: "Claude is setting up " + styleOf().name + "…", cut: "Claude is locking the cut…", hook: "Claude is setting your hook…", look: "Claude is planning the B-roll and graphics…", visuals: "Claude is noting your swaps…", faces: "Claude is building your preview…" };
    const r = await api(`/api/projects/${id}/next`, { method: "POST", body: { stage: st, message: build ? "Claude is building your preview…" : msgs[st], extra: build || rc.recut ? { ...(build ? { build: true } : {}), ...rc } : undefined } });
    NEXT_BUSY = false; if (cur.id !== id) return;
    sampleSaid(r); go(to); loadNow();                                     // the sample: nothing goes to Claude, the app just moves on
  } catch (e) { NEXT_BUSY = false; toast(errText(e), 7000); if (P) chrome(); }
}
async function skip() {
  const sb = $("#skipBtn"), id = cur.id; if (sb.disabled || NEXT_BUSY) return;
  const why = skipBlock(); if (why) return toast(why, 5000);           // one press, no "press again": Jet uses it for speed
  if (Date.now() - stageAt < 700) return;                                 // the second click of a double-click that pressed something else
  NEXT_BUSY = true; sb.disabled = true; chrome();
  try {
    dropSave(); if (!CH.style && rec()) { CH.style = rec(); syncLookToMix(); }
    const rc = takeRecut("all"); await putChoices(id, JSON.stringify(CH));
    const r = await api(`/api/projects/${id}/next`, { method: "POST", body: { stage: "all", action: "skip", message: "Claude is building your preview…", ...(rc.recut ? { extra: rc } : {}) } });
    NEXT_BUSY = false; sb.disabled = false; if (cur.id === id) { sampleSaid(r); go("preview"); loadNow(); }
  } catch (e) { NEXT_BUSY = false; sb.disabled = false; toast(errText(e), 7000); if (P) chrome(); }
}
async function applyToBatch(btn) {
  const id = cur.id, label = btn.textContent;
  await busy(btn, "Copying…", async () => {
    dropSave(); await putChoices(id, JSON.stringify(CH));
    const r = await api(`/api/projects/${id}/apply-to-batch`, { method: "POST" }), sk = (r.skipped || []).length;
    toast(`Used these choices for ${r.applied.length} more video${r.applied.length === 1 ? "" : "s"}` + (sk ? `. ${sk} finished video${sk === 1 ? " was" : "s were"} left as ${sk === 1 ? "it is" : "they are"} (make a new version to change ${sk === 1 ? "it" : "them"})` : ""), sk ? 6000 : 3000);
  });
  btn.disabled = false; btn.textContent = label;
}
// ---- keyboard: ⌘↩ = Next (Send notes on Preview), ? = every shortcut, Esc closes. The cut player and the review player add their own.
function cmdEnter() {
  closeKeys(); if (!P || !cur.id || $(".askBg")) return;                   // a question or the old-preview player is open: not now
  if (cur.stage === "preview") { if (window._sendNotes) window._sendNotes(); return; }
  const nb = $("#nextBtn");
  if (nb.classList.contains("hidden")) return toast(gateOpen() ? "Choose what to do with this long recording first." : readOnly() ? "This edit is finished. Make a new version to change it." : cur.stage === "more" ? "Nothing to send from here: pick what to make and press its button." : "This stage has no Next.", 4000);
  if (nb.disabled) return toast(nb.title || "Next isn't ready yet", 4000);
  next();
}
// Preview & export: a button just clicked up here (Export, What changed…) keeps the focus, and a button presses on Space's keyup.
// window._keys (rPreview) sends Space and Enter to the player instead, so this only stops that press (Jet 2026-11-10: "when i click enter, or space i want the video to stop")
document.addEventListener("keyup", e => { const f = document.querySelector(".rvFrame"); if (e.code === "Space" && f && f.offsetParent && !typing() && !document.querySelector(".askBg, dialog[open]")) e.preventDefault(); });
function globalKeys(e) {
  if ((e.metaKey || e.ctrlKey) && e.key === "Enter") { e.preventDefault(); if (!e.repeat) cmdEnter(); return; }
  if (e.key === "Escape" && (closeKeys() || closeOld() || closeMenus())) { e.preventDefault(); return; }
  if (e.key === "?" && !e.metaKey && !e.ctrlKey && !e.altKey && !typing()) { e.preventDefault(); if (!closeKeys()) showKeys(); }
}
const KEY_LIST = [
  ["Anywhere", [["⌘ ↩", "Next stage (Build my preview on the last one). On Preview & export: send your notes to Claude"], ["?", "Show these shortcuts"], ["Esc", "Close this list, a menu or an earlier preview"]]],
  ["Rough cut", [["Space / K", "Play / pause"], ["← / J", "Back 5 seconds"], ["→ / L", "Forward 5 seconds"], ["Home", "Back to the start"], ["⌘ Z", "Undo your last change to the cut"], ["⇧ ⌘ Z", "Redo"], ["Double-click a word", "Cut it or put it back"], ["⌘ B / S", "Split at the playhead"], ["Drag a clip's edge", "Cut more or put it back"], ["⌫", "Cut this part"], ["⌘ + / ⌘ −", "Zoom in / out"]]],
  // the review player keeps AURAi's shortcuts (Jet 2026-11-10: "i want to use our old auraai shortcut list to here as well")
  ["Playback", [["Space / ↩", "Play or pause"], ["←", "Back 1 frame"], ["→", "Forward 1 frame"], ["⇧ ←", "Back 1 second"], ["⇧ →", "Forward 1 second"], ["J / K / L", "Back 5 s / pause / play"], ["O", "Switch between your edit and the original"]]],
  ["On the video", [["Click", "Pick a graphic"], ["Drag", "Move it"], ["Drag a corner", "Make it bigger or smaller"]]],
  ["Timeline", [["⌫", "Delete the selection"], ["Esc", "Clear the selection"], ["⌘ + / ⌘ −", "Zoom in / out"], ["[ / ]", "Previous / next edit"], ["⌥ + drag", "Move without snapping to cuts and words"], ["⇧ + drag", "Select a stretch on any row of the timeline"], ["⌘ B / S", "Split at the playhead"]]],
  ["Edits", [["⌘ Z", "Undo"], ["⇧ ⌘ Z", "Redo"], ["N", "Write a note at this moment"], ["E", "End the note's stretch here (after N)"], ["?", "Show these shortcuts"]]]];
window.__clypKeys = () => { if (!closeKeys()) showKeys(); };      // the review player's Shortcuts button opens this same list
function showKeys() {
  closeKeys();
  const keys = spec => spec.split(" / ").flatMap((alt, i) => [i ? h("span", { class: "dim" }, " or ") : null, ...(/^[A-Z][a-z]+ [a-z]/.test(alt) ? [alt] : alt.split(" ")).map(k => h("kbd", {}, k))]);      // "Drag a corner" is one action, not three keys      // "⇧ ⌘ Z" = pressed together, " / " = either
  const box = h("div", { class: "ask keySheet", role: "dialog", "aria-modal": "true", "aria-label": "Keyboard shortcuts" },
    h("div", { class: "row" }, h("h2", { style: { margin: 0 } }, "Keyboard shortcuts"), h("div", { class: "spacer" }), h("button", { class: "btn sm", onclick: () => closeKeys() }, "Done")),
    ...KEY_LIST.map(([title, rows]) => h("div", { class: "kSec" }, h("h3", {}, title), h("dl", { class: "keys" }, ...rows.flatMap(([k, d]) => [h("dt", {}, ...keys(k)), h("dd", {}, d)])))));
  const bg = h("div", { id: "keySheet", class: "askBg", onclick: e => { if (e.target === bg) closeKeys(); } }, box);
  document.body.append(bg); $(".btn", box).focus();
}
// Esc: the video picker, a card's ⋯ menu, a font list or an open drop-down (Export, Your files...). true = something was open.
function closeMenus() {
  let n = 0; const pm = $("#pickMenu"); if (pm && !pm.classList.contains("hidden")) { pm.classList.add("hidden"); n++; $("#pickBtn").focus(); }
  for (const x of $$(".cmenu, .fpanel")) { x.remove(); n++; }
  for (const d of $$("details.expDrop[open]")) { d.open = false; n++; }
  return n > 0;
}
function closeKeys() { const k = $("#keySheet"); if (k) k.remove(); return !!k; }
const batchBtn = () => P.project.batch ? h("button", { class: "btn sm", onclick: e => applyToBatch(e.currentTarget) }, "Use for every video in this batch") : null;
const noClaude = () => !CLAUDE.on && !CLAUDE.working;
const connectHint = () => h("div", { class: "banner connect", style: { maxWidth: "620px", textAlign: "left" } }, h("div", { class: "grow" }, h("b", {}, "Claude isn't connected yet, so nothing is happening."), h("div", { class: "small muted" }, "Your video is safely queued. Open a new Claude Code chat and say “open my edit studio”. Claude picks it up straight away and the light at the top turns green.")));
// a progress bar for long steps (state.json "progress" for this stage, or a job file's pct / eta_s)
// (left: seconds left now, from etaLeft; the text counts down on its own)
// (live: {src, k} marks a bar liveProgs() repaints in place when only the numbers move; it keeps an empty slot to fill later)
function progBar(pct, left, label, live) {
  const a = live ? { "data-prog": live.src, "data-lbl": label || "", "data-k": live.k } : {};
  if (pct == null && left == null) return live ? h("div", { class: "prog hidden", ...a }) : null;
  return h("div", { class: "prog", ...a }, pct != null ? h("div", { class: "pbar" }, h("i", { style: { width: Math.max(2, Math.min(100, pct)) + "%" } })) : null,
    h("div", { class: "small dim" }, progText(pct, left, label)));
}
// preparing the video (jobs/prep.json). An older prep file can say "running" with step "Ready": that one has finished.
const jobOn = j => !!j && j.status === "running" && j.step !== "Ready";
// what preparing the video is on now ("" = nothing to say). After "Edit it here" on a long recording, its "Waiting for your choice" is over.
const prepStep = () => { const pj = (P.jobs || {}).prep || {}; if (P.gate && P.gate.choice && /waiting for your choice/i.test(pj.step || "")) return "Claude is getting your long recording ready"; return pj.step && pj.step !== "Ready" ? pj.step : ""; };
const prepProg = (label = "") => { const pj = (P.jobs || {}).prep || {}, on = jobOn(pj); return progBar(on ? pj.pct : null, on ? etaLeft(pj) : null, label, { src: "prep", k: JSON.stringify([on, pj.pct, pj.eta_s, pj.at || pj.updated]) }); };
// only the numbers moved: repaint the live bars and leave everything else on the page alone. false = this page has none.
function liveProgs() {
  const els = $$("#view [data-prog]"); for (const el of els) { const n = prepProg(el.dataset.lbl); if (n.dataset.k !== el.dataset.k) el.replaceWith(n); }
  return els.length > 0;
}
const stageProg = s => { const g = P.state && P.state.progress; return g && g.stage === s && stOf(s) === "working" ? progBar(g.pct, etaLeft(g), g.label !== P.state.message ? g.label : "") : null; };      // the waiting screen shows the message already
// the Preview's "Claude is working" line: its message, percent and time left
const workLine = (msg, g) => [msg || "Claude is working on your notes…", g && g.stage === "preview" && g.pct != null ? Math.round(g.pct) + "%" : "", g && g.stage === "preview" ? leftText(etaLeft(g)) : ""].filter(Boolean).join(" · ");
// jobLine: the shared status line under a bar (clyp-job.js): working / waiting / stuck / stopped + retry, and the time left
const jobLine = id => window.clypJob && id ? window.clypJob.el(id) : null;
function waiting(title, sub, prog) { if (noClaude() && P.state.turn !== "you") return h("div", { class: "waiting" }, connectHint()); return h("div", { class: "waiting" }, h("div", { class: "spin" }), h("b", {}, title), sub ? h("div", {}, sub) : null, stageProg(cur.stage) || prog, h("div", { class: "small dim" }, (P.state.message || "")), jobLine(cur.id)); }
// a stage that failed or is waiting on a question in the chat, and background jobs that broke: say so, with what to do
const ELKEY = t => /elevenlabs/i.test(t || "") && /key|credit|quota|401|unauthori[sz]ed|payment|limit/i.test(t || "");
// "Transcribe on this computer instead" only helps when ElevenLabs was the problem: not when on-device transcription is what broke
const LOCALFAIL = t => /on-device transcription (didn't work|did not work|failed|needs|isn't|is not|couldn't|could not)/i.test(t || "");
const canLocal = t => ELKEY(t) && !LOCALFAIL(t) && CFG.transcriber !== "local";
const RESENT = {};                                      // project -> the failure it was re-sent for (so the button isn't offered twice)
function problemBanners() {
  const out = [], st = cur.stage, s = stOf(st), J = P.jobs || {}, id = cur.id;
  const resend = (stage, extra, msg) => async () => {           // "videos added" again = Claude prepares the video from the start
    await api(`/api/projects/${id}/next`, { method: "POST", body: stage === "videos" ? { stage, action: "added", extra: { retry: true, ...(extra || {}) }, message: msg } : { stage, action: "retry", message: msg } });
    RESENT[id] = JSON.stringify([J.prep, J.media]); loadNow();
  };
  const useLocal = () => h("button", { class: "btn sm", onclick: e => busy(e.currentTarget, "Switching…", async () => {
    await api("/api/config", { method: "PUT", body: { transcriber: "local" } }); CFG.transcriber = "local";
    await resend("videos", { transcriber: "local" }, "Claude is transcribing on this computer…")(); toast("Switched to on-device transcription. Claude is starting this video again.", 5000); }) }, "Transcribe on this computer instead");
  const retry = stage => h("button", { class: "btn sm", onclick: e => busy(e.currentTarget, "Asking…", async () => { await resend(stage, null, "Claude is trying again…")(); toast("Asked Claude to try again"); }) }, "Ask Claude to try again");
  const bad = (title, msg, fix, btns) => h("div", { class: "banner bad stageMsg" }, h("div", { class: "grow" }, h("b", {}, title), msg ? h("div", { class: "small" }, msg) : null, fix ? h("div", { class: "small fixLine" }, "What to do: " + fix) : null), ...btns);
  const jobFailed = [J.prep, J.media].some(j => j && j.status === "failed");
  const resent = RESENT[id] && RESENT[id] === JSON.stringify([J.prep, J.media]) && jobFailed;       // until Claude touches the jobs again
  if (resent || (s === "failed" && /^Claude is (trying again|transcribing)/.test(P.state.message || ""))) out.push(h("div", { class: "banner blue stageMsg" }, h("div", { class: "spin" }), h("div", { class: "grow small" }, h("b", {}, "Claude is on it. "), "This updates when it has tried again.")));
  else {
    let local = false;                                     // offer "on this computer" once, even when the stage and the job both say it
    if (s === "failed") { const m = P.state.message || "", f = P.state.fix || ""; local = canLocal(m + " " + f); out.push(bad("Something went wrong on this stage.", m, f, [local ? useLocal() : null, retry(st)])); }
    for (const [k, j] of [["prep", J.prep], ["media", J.media]]) {
      if (!j || j.status !== "failed" || (s === "failed" && (P.state.message || "") === (j.error || ""))) continue;
      const t = [j.error, j.fix, j.step].join(" ");
      out.push(bad(k === "prep" ? "Preparing your video stopped" + (j.step ? " (" + j.step + ")" : "") : "The footage job stopped" + (j.step ? " (" + j.step + ")" : ""), j.error, j.fix,
        [canLocal(t) && !local ? (local = true, useLocal()) : null, k === "prep" ? retry("videos") : null]));      // trying again is always on offer (a key just set up, a drive plugged back in)
    }
  }
  // a question in the Claude chat (the message is often that same sentence, so it isn't repeated)
  const name = x => (STAGES.find(y => y[0] === x) || [x, x])[1], msg = P.state.message || "", ownMsg = msg && !/^Claude has a question for you/i.test(msg) ? msg : "";
  // Jet 2026-11-12: the question is answered right here (keyframes-api.js /aurai/kf/answer), not only in the Claude chat
  const chatBanner = on => {
    const stage = on || st, k = id + "/" + stage, D = (window.QA_DRAFT = window.QA_DRAFT || {}), SENT = (window.QA_SENT = window.QA_SENT || {});
    // Jet 2026-11-13: "its not disappearing even when i answer": an answered question goes away (remembered on this computer)
    // until Claude asks something new; the step's "?" stays until Claude has read the answer.
    const hk = "clyp.qaHide." + k + "." + (ownMsg || "").length + "." + (ownMsg || "").slice(0, 40), sk = hk + ".sent";
    if (lsGet(sk) === "1") return null;
    const ta = h("textarea", { class: "qaIn", rows: 2, placeholder: "Type your answer for Claude…", disabled: !!SENT[k], oninput: e => { D[k] = e.target.value; } }, D[k] || "");    // the draft survives the page redrawing itself
    const sendB = h("button", { class: "btn sm primary", onclick: async () => {
      const text = ta.value.trim(); if (!text) { ta.focus(); return toast("Type your answer first"); }
      sendB.disabled = true;
      try { const r = await fetch(`/aurai/kf/answer/${encodeURIComponent(id)}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ stage, text }) }); if (!r.ok) throw new Error((await r.json()).error || "Couldn't send it");
        D[k] = ""; SENT[k] = 1; lsSet(sk, "1"); toast("Sent to Claude. It carries on from here.", 4500); sig = ""; try { render(); } catch { location.reload(); }
      } catch (e) { sendB.disabled = false; toast(String(e.message || e), 6000); } }, disabled: !!SENT[k] }, SENT[k] ? "Sent" : "Send to Claude");
    // Jet 2026-11-13: "i cant click cross to remove the question": the X folds it to one slim line (remembered per question, so
    // the video gets the room back); the line opens it again. A new question from Claude shows in full.
    const folded = lsGet(hk) === "1";
    const redraw = () => { sig = ""; try { render(); } catch { location.reload(); } };
    if (folded) return h("div", { class: "banner blue stageMsg qaBox qaFold", role: "button", tabindex: 0, title: "Show Claude's question", onclick: () => { lsSet(hk, "0"); redraw(); } },
      h("div", { class: "qmark" }, "?"), h("div", { class: "grow small" }, h("b", {}, "Claude has a question"), on ? ` about ${name(on)}` : "", SENT[k] ? " · answered" : ""), h("span", { class: "qaOpen" }, SENT[k] ? "Show" : "Answer"));
    const closeB = h("button", { class: "qaX", "aria-label": "Hide the question", title: "Hide it (it stays one line, click it to answer later)", onclick: () => { lsSet(hk, "1"); redraw(); } }, "×");
    return h("div", { class: "banner blue stageMsg qaBox" }, closeB, h("div", { class: "qmark" }, "?"), h("div", { class: "grow" }, h("b", {}, "Claude has a question for you."),
      h("div", { class: "small muted" }, (ownMsg || (on ? `It's about ${name(on)}.` : "")).replace(/:?\s*answer (it )?in the Claude chat\.?$/i, ".")),
      h("div", { class: "qaRow" }, ta, sendB)));
  };
  if (s === "chat") { const qb = chatBanner(null); if (qb) out.push(qb); }
  // another stage has a question or broke: say so on every stage, not only on that one
  const others = STAGES.map(x => x[0]).filter(x => x !== st), oc = others.find(x => stOf(x) === "chat"), of = others.find(x => stOf(x) === "failed");
  if (oc && s !== "chat") { const qb = chatBanner(oc); if (qb) out.push(qb); }
  if (of && s !== "failed" && !(jobFailed && [J.prep, J.media].some(j => j && j.status === "failed" && (j.error || "") === msg)))      // a failed job already says it (with its own buttons)
    out.push(bad(`Something went wrong on ${name(of)}.`, ownMsg || msg, P.state.fix, [h("a", { class: "btn sm", href: `#/p/${id}/${of}` }, "Go to it")]));
  const note = J.prep && J.prep.note; if (note && ["style", "cut"].includes(st)) out.push(h("div", { class: "hint", style: { margin: "0 0 12px" } }, note));
  return out.length ? h("div", { class: "stageMsgs" }, ...out) : null;
}
// a landscape video in the Rough cut and Faces grids: the player takes the video's own shape and the wider column, so no black shows above or below it
function shapeGrid(el, w, h) { const g = el && el.closest(".cutGrid,.faceGrid"); if (!g || !w || !h) return; g.classList.toggle("landscape", w > h); g.style.setProperty("--arn", (w / h).toFixed(4)); g.style.setProperty("--ar", `${w} / ${h}`); }
// a player waiting for the 720p playback copy: say so, and try again until it's there
function videoWait(vid, holder) {
  const msg = h("div", { class: "vwait hidden" }, h("div", { class: "spin" }), h("div", {}, h("b", {}, "Making a playback copy of your video…"), h("div", { class: "small muted" }, (P && prepStep()) || "It appears here as soon as it's ready.")));
  holder.append(msg); let tries = 0; const src0 = vid.getAttribute("src") || "";
  // a narrow pane stacks the player: its box takes the video's own shape there (studio.css .vbox.sized), so a wide video isn't a black box
  if (holder.classList.contains("vbox")) vid.addEventListener("loadedmetadata", () => { if (vid.videoWidth && vid.videoHeight) { holder.style.setProperty("--ar", vid.videoWidth + " / " + vid.videoHeight); holder.classList.add("sized"); shapeGrid(holder, vid.videoWidth, vid.videoHeight); } });
  vid.addEventListener("error", () => { msg.classList.remove("hidden");
    if (P && P.media && !jobOn((P.jobs || {}).prep)) { msg.replaceChildren(h("div", {}, h("b", {}, "The playback copy of this video isn't here"), h("div", { class: "small muted" }, "Nothing is wrong with your edit. It may have been cleared to save space. Say “make the playback copy again” in the Claude chat."))); }   // an older project: nothing is making it, so don't spin for ever
    if (tries++ > 120) return; setTimeout(() => { if (!vid.isConnected) return; const [u, hsh] = src0.split("#"); vid.src = u + (u.includes("?") ? "&" : "?") + "r=" + Date.now() + (hsh ? "#" + hsh : ""); }, 5000); });
  vid.addEventListener("loadeddata", () => msg.classList.add("hidden"));
  return vid;
}

// ---------------------------------------------------------------- render
function render(fromPoll) {
  if (!P || !inSync()) return;                             // never draw a page the address has already left
  if (!cur.stage) { goDefault(); return; }
  chrome();
  const v = $("#view"), a = document.activeElement;
  if (fromPoll && v.dataset.k === cur.id + "/" + cur.stage && a && /^(TEXTAREA|INPUT|SELECT)$/.test(a.tagName) && v.contains(a)) return;   // don't wipe a field being typed in
  if (fromPoll && v.dataset.k === cur.id + "/" + cur.stage && $("video", v) && !$("video", v).paused && cur.stage !== "preview") return;   // or a video that is playing
  const k = cur.id + "/" + cur.stage, same = v.dataset.k === k;
  if (!same && window._mAudio) window._mAudio.pause(); if (!same && window._mPrev) window._mPrev.pause();      // the song stops when you leave the stage, not when the page redraws
  const keep = same && window._keepView ? window._keepView() : null;      // a redraw of the same stage keeps the playhead and scroll
  if (!same) { stageAt = Date.now(); sig = sigOf(P); if (cur.stage === "style") refreshCat().then(ch => { if (ch && cur.stage === "style" && P) render(); }); }      // (the redraw key depends on the stage)
  window._keepView = null; window._rvBar = null; window._sendNotes = null; window._pvPending = null;
  const top = same ? v.scrollTop : 0;                       // another stage opens at its top; a redraw of this one stays where it was
  v.dataset.k = k; stopLoops(); v.innerHTML = ""; v.scrollTop = 0;
  try { drawStage(v, keep); } finally { if (top) v.scrollTop = top; }
}
function drawStage(v, keep) {
  const qb = gateOpen() && P.gate.choice === "chat" ? null : queueBanner(P.queue); if (qb) v.append(qb);     // clips are found in the chat: nothing to wait for here
  if (isSample()) v.append(h("div", { class: "banner sample", style: { margin: "10px 24px 0" } }, h("span", { class: "badge inl" }, "Sample"), h("div", { class: "grow small" }, h("b", {}, "This is the sample video. "),
    "Every stage is already filled in: click through, try the controls and press Next. Nothing here is sent to Claude. On your own videos Claude does this part.")));
  if (gateOpen()) { const pb = problemBanners(); if (pb) v.append(pb); rGate(v); return; }     // a long recording: the creator chooses before anything else
  const st0 = styleOf(), sb0 = styleBlock() && cur.stage !== "more" && !finishedOnce();      // (a finished edit was made with it: nothing to pick again)
  if (sb0 && st0.chatOnly) v.append(h("div", { class: "banner", style: { margin: "10px 24px 0" } }, h("div", { class: "grow small" }, h("b", {}, `${st0.name} can't be edited in the Studio. `), st0.chatOnly + " ",
    cur.stage === "style" ? null : h("a", { href: `#/p/${cur.id}/style` }, "Pick another style"))));
  else if (sb0) v.append(h("div", { class: "banner bad", style: { margin: "10px 24px 0" } }, h("div", { class: "grow small" }, h("b", {}, `This video's style (${st0.name}) isn't installed here. `),
    "Pick another style" + (cur.stage === "style" ? " below" : "") + " before going on: Claude can only edit with a style that's installed. ",
    cur.stage === "style" ? null : h("a", { href: `#/p/${cur.id}/style` }, "Pick another style"))));
  const pb = problemBanners(); if (pb) v.append(pb);
  const ro = readOnly(), host = ro ? h("div", { class: "roWrap" }) : v; if (ro) v.append(roBanner(), host);      // a locked stage draws into its own box (the guard goes with it)
  if (cur.stage === "faces" && facesHidden()) { go("preview"); return; }     // short-form: no Faces step
  if (cur.stage === "hook") { lookTab[cur.id] = "hook"; go("look"); return; }    // Hook is a tab of The look now: an old link or a video parked on Hook opens that tab
  try { ({ style: rStyle, cut: rCut, look: rLookTabs, visuals: rVisuals, faces: rFaces, preview: rPreview, more: rMore })[cur.stage](host, keep); if (ro) lockView(host); }
  catch (e) { console.error(e); v.append(h("div", { class: "wrap" }, h("div", { class: "banner bad" }, h("div", { class: "grow" }, h("b", {}, "This stage couldn't be shown."), h("div", { class: "small" }, String(e && e.message || e)), h("div", { class: "small muted" }, "Tell Claude in the chat what you see here; your choices are saved.")), h("button", { class: "btn sm", onclick: () => render() }, "Try again")))); }
}
// a finished edit: Style, Rough cut and The look can be looked at (players play, layouts switch, folds open) but not changed
function roBanner() {
  return h("div", { class: "banner roBan", style: { margin: "10px 24px 0" } }, h("div", { class: "grow small" }, h("b", {}, "This edit is finished, so its style, rough cut and look are locked. "),
    "To change them, make a new version: it starts from these choices, and this one stays as it is."), h("button", { class: "btn primary sm", onclick: e => makeVersion(cur.id, e.currentTarget) }, "Make a new version"));
}
const RO_OK = ".cplayer, .ts, .ltab, .stab, .moreOpts > summary, .roBan, .stageMsgs, .banner a[href^='#/']";      // what still works on a locked stage
const RO_HIT = "button, a, input, label, select, textarea, summary, .w, .gap, .mtag, .scard, .chip, .drag, .ftile, .song, canvas, .fbtn, .opt";
function lockView(root) {
  const stop = e => { const t = e.target.closest && e.target.closest(RO_HIT); if (!t || !root.contains(t) || t.closest(RO_OK)) return;
    e.preventDefault(); e.stopPropagation(); if (e.type === "click") toast("This edit is finished. Make a new version to change it.", 3500); };
  for (const ev of ["click", "pointerdown", "dblclick"]) root.addEventListener(ev, stop, true);
  $$("input, select, textarea", root).forEach(x => { if (!x.closest(RO_OK)) x.disabled = true; });
}
// Claude does one video at a time: when it's busy on another one, say so (instead of this one looking stuck)
function queueBanner(q) {
  if (!q) return null;
  const txt = q.behind ? [h("b", {}, "Queued: "), `Claude is on “${q.behind.title}”${q.behind.message ? " (" + q.behind.message.replace(/…$/, "") + ")" : ""}. It picks this video up straight after.`]
    : q.listening ? [h("b", {}, "Claude has this. "), "It's reading what you sent now."] : [h("b", {}, "Waiting for Claude. "), "Your choices are saved; Claude picks them up when it's listening again (say “open my edit studio” in Claude Code)."];
  return h("div", { class: "banner queue", style: { margin: "10px 24px 0" } }, h("div", { class: "spin" }), h("div", { class: "grow small" }, ...txt),
    q.behind ? h("a", { class: "small", href: `#/p/${q.behind.id}` }, "Go to it") : null);
}
// ---------- a long recording (20 min or more): clip it in the chat, edit it here as one video, or remove it. Nothing heavy has run yet.
function rGate(v) {
  const g = P.gate, id = cur.id, title = P.project.title || id, dur = +g.duration || (P.media && P.media.duration) || 0, chose = g.choice;
  const hrs = Math.floor(dur / 3600), mins = Math.round((dur - hrs * 3600) / 60), long = hrs ? `${hrs} h ${mins} min` : `${Math.max(1, mins)} minutes`;
  const has = sid => (CAT.styles.find(s => s.id === sid) || {}).installed;
  const skill = has("coaching-call-clips") || !has("youtube-clips") ? "coaching call clips" : "YouTube clips";
  const line = `Find the best clips in "${title}" with the ${skill} skill`;
  const send = async choice => { const r = await api(`/api/projects/${id}/gate`, { method: "POST", body: { choice } }); sampleSaid(r); return r; };
  const w = h("div", { class: "wrap gate" });
  w.append(h("h1", { html: "A <em>long</em> recording" }), h("p", { class: "sub" }, `“${title}” runs ${long}. Calls, podcasts and long talks usually work best as a few short clips. Nothing has been transcribed yet: choose what to do with it.`));
  const ta = h("textarea", { rows: 2, readonly: true, onfocus: e => e.target.select() }); ta.value = line;
  const chat = h("div", { class: "card gchoice" + (chose === "chat" ? " on" : "") }, h("h2", {}, "Find the clips in the chat"),
    h("p", { class: "small muted" }, "Claude reads the whole recording in a Claude Code chat, finds the best moments and edits each one as a short clip. You review them in Edit Review."),
    chose === "chat" ? h("div", {}, h("div", { class: "small", style: { margin: "4px 0 6px" } }, h("b", {}, "Paste this into a Claude Code chat:")), ta,
        h("div", { class: "row", style: { marginTop: "10px" } }, h("button", { class: "btn primary sm", onclick: () => copyLine(line, ta) }, "Copy"), h("span", { class: "small dim" }, "This video waits here in case you change your mind.")),
        has(skill === "YouTube clips" ? "youtube-clips" : "coaching-call-clips") ? null : h("div", { class: "hint" }, "That clips skill isn't installed yet: Claude tells you how to add it."))
      : h("button", { class: "btn primary", onclick: e => busy(e.currentTarget, "One moment…", async () => { await send("chat"); await loadNow();
          const box = $(".gate textarea"); if (box) copyLine(line, box); }) }, "Find the clips in the chat"));      // copied once the line's box is on the page (Claude's pane refuses the clipboard: the box is the fallback)
  const here = h("div", { class: "card gchoice" }, h("h2", {}, "Edit it as one long video here"),
    h("p", { class: "small muted" }, "Step through every stage here, like any other video. A long recording takes a while to transcribe and to check for faces."),
    h("button", { class: "btn", onclick: e => busy(e.currentTarget, "Starting…", async () => { await send("long"); toast("Claude is getting your long recording ready. This takes a while.", 5000); await loadNow(); }) }, chose === "chat" ? "Edit it here instead" : "Edit it here"));
  const rm = h("button", { class: "btn quiet", onclick: () => { if (!pressAgain(rm, "Press again to remove", "It goes to the Trash. Your original video file isn't touched.")) return;
    busy(rm, "Removing…", async () => { await send("remove"); toast("Removed: it's in the Trash. Your original video wasn't touched.", 5000); location.hash = "#/"; }); } }, "Remove");
  const gone = h("div", { class: "card gchoice" }, h("h2", {}, "Remove"), h("p", { class: "small muted" }, "Take it out of the Studio. Your original video file stays where it is."), rm);
  w.append(h("div", { class: "gateGrid" }, chat, here, gone));
  v.append(w);
}
let loops = []; const stopLoops =() => { clearInterval(window._capLoop); loops.forEach(cancelAnimationFrame); loops = []; $$("video,audio").forEach(x => x.pause()); if (window._keys) { document.removeEventListener("keydown", window._keys); window._keys = null; } };

// ---------- home
function renderHome(soft) {
  if (hashRoute().stage !== "home" || cur.stage !== "home") return syncRoute();      // the address names a video or Settings: never the list over it
  chrome();
  const v = $("#view");
  if (soft && v.dataset.k === "home") { const g = $("#vcards"), hs = listSig(LIST); if (g && hs !== homeSig && !$(".rnIn, .cmenu", g)) { homeSig = hs; fillCards(g); } else if (g) cardProgs(g); return; }   // redraw the cards only when something changed (progress ticks repaint in place), never under an open menu or a rename
  const top = v.dataset.k === "home" ? v.scrollTop : 0;         // coming from a video or Settings: the list opens at its top (drop zone first)
  if (window._mAudio) window._mAudio.pause(); if (window._mPrev) window._mPrev.pause(); stopLoops(); v.dataset.k = "home"; v.innerHTML = ""; v.scrollTop = 0; homeSig = listSig(LIST);      // a stage's player loops stop with it
  refreshHomeCfg();
  const w = h("div", { class: "wrap" });
  w.append(h("h1", { html: "Your <em>videos</em>" }), h("p", { class: "sub" }, "Drop in your videos, pick a style, and check every stage before anything renders. Claude does the editing; this is where you steer it."));
  const fileIn = h("input", { type: "file", accept: "video/*,audio/*", multiple: true, class: "hidden", onchange: e => upload([...e.target.files]) });
  const pick = async () => { if (pick.on) return; pick.on = true; toast("Choose your videos in the window that opens…", 4000);
    try {
      const r = await api("/api/choose", { method: "POST", body: { add: false } });       // add:false = just tell me what was picked
      let ids = r.ids || [];
      if (Array.isArray(r.paths)) {                                                      // (an older app adds them straight away and sends ids)
        if (!r.paths.length) return;
        if (r.paths.length > 1 && await askMany(r.paths.map(x => ({ name: String(x).split("/").pop(), path: x }))) !== "here") return;
        ids = (await api("/api/projects", { method: "POST", body: { paths: r.paths, shape: pickShape() } })).ids || [];
      }
      if (ids.length) { toast(`Added ${ids.length} video${ids.length > 1 ? "s" : ""}, used where ${ids.length > 1 ? "they are" : "it is"} (nothing copied).`); location.hash = `#/p/${ids[0]}`; }
    } catch (e) { toast(errText(e), 7000); } finally { pick.on = false; } };
  const drop = h("div", { class: "drop", onclick: pick }, h("b", {}, "Drop videos here"), "or click to choose them. Your files are used where they are: nothing is copied. Drop or paste several and you choose: step through each one here, or edit them together from the chat.");
  drop.ondragover = e => { e.preventDefault(); drop.classList.add("over"); }; drop.ondragleave = () => drop.classList.remove("over");
  drop.ondrop = e => { e.preventDefault(); drop.classList.remove("over"); upload([...e.dataTransfer.files]); };
  const pathIn = h("input", { placeholder: "…or paste file paths (one per line or comma separated)" });
  // one path per line, or commas before a new path ("/a.mp4, ~/b.mp4"): a comma inside a name ("Reel 3, final.mp4") stays part of it
  const add = h("button", { class: "btn", onclick: async e => { const paths = pathIn.value.split(/\n+|,\s*(?=[~\/'"])/).map(s => s.trim()).filter(Boolean), b = e.currentTarget; if (!paths.length) return;
    if (paths.length > 1 && await askMany(paths.map(x => ({ name: x.replace(/^['"]|['"]$/g, "").split("/").pop(), path: x.replace(/^['"]|['"]$/g, "") }))) !== "here") return;
    busy(b, "Adding…", async () => { const r = await api("/api/projects", { method: "POST", body: { paths, shape: pickShape() } }); pathIn.value = ""; toast(`Added ${r.ids.length} video${r.ids.length > 1 ? "s" : ""}. Claude will pick ${r.ids.length > 1 ? "them" : "it"} up.`); location.hash = `#/p/${r.ids[0]}`; }, true); } }, "Add");
  const upIn = h("input", { value: CFG.uploads_dir || "", placeholder: CFG.uploads || "~/edit-studio/uploads", style: { flex: 1 } });
  const upRow = h("div", { class: "hint", style: { marginTop: "10px" } },
    CFG.uploadsError ? h("span", { style: { color: "var(--warn)" } }, CFG.uploadsError) : ["Dropped videos are used where they are on your computer. Only if the original can't be found is it copied to ", h("b", {}, CFG.uploads || "~/edit-studio/uploads"), ". "],
    h("a", { href: "#", onclick: e => { e.preventDefault(); upEdit.classList.toggle("hidden"); } }, "Change"));
  const upEdit = h("div", { class: "paths hidden" }, upIn, h("button", { class: "btn", onclick: e => busy(e.currentTarget, "Saving…", async () => { await api("/api/config", { method: "PUT", body: { uploads_dir: upIn.value.trim() } }); CFG = await api("/api/config"); toast(CFG.uploadsError || "Dropped videos now go to " + CFG.uploads); renderHome(); }) }, "Save"));
  const left = h("div", {}, drop, fileIn, upRow, upEdit, h("div", { class: "paths" }, pathIn, add), h("div", { class: "vcards vhome", id: "vcards" }));
  const tr = CFG.transcriber || "elevenlabs";
  const right = h("div", {},
    h("div", { class: "card" }, h("h2", {}, "Two ways to edit"),
      h("div", { class: "route" },
        h("div", { class: "card" }, h("b", {}, "From the chat"), h("p", {}, "Type it in Claude Code (\"edit these 5 videos with the business reel style\"). Best for batches. You review each one in Edit Review.")),
        h("div", { class: "card" }, h("b", {}, "In the Studio"), h("p", {}, "Add videos here. Claude fills in every stage; you check and change anything before it renders.")))),
    h("div", { class: "card", style: { marginTop: "16px" } }, h("h2", {}, "Transcription"),
      h("div", { class: "seg", id: "trSeg" }, ...[["elevenlabs", "ElevenLabs"], ["local", "On this computer (free)"]].map(([k, n]) => h("button", { class: tr === k ? "on" : "", onclick: async () => { try { await api("/api/config", { method: "PUT", body: { transcriber: k } }); CFG.transcriber = k; renderHome(); } catch (e) { toast(errText(e), 7000); } } }, n))),
      h("div", { class: "hint" }, trHint(tr)),
      h("div", { class: "row", style: { marginTop: "10px" } }, h("a", { href: "#/settings", class: "small" }, "All settings: language, folders, notifications →"))),
    h("div", { class: "card", style: { marginTop: "16px" } }, h("h2", {}, "Is Claude connected?"),
      h("p", { class: "muted small", style: { margin: 0 } }, "Claude does the editing. Keep a Claude Code chat open and say ", h("b", {}, "\"open my edit studio\""), ". The dot at the top turns green while it is waiting for you.")));
  w.append(h("div", { class: "homeGrid" }, left, right)); v.append(w); fillCards($("#vcards")); if (top) v.scrollTop = top;
}
// settings can change outside this page (Settings in another tab, Claude in the chat): the home Transcription card reads them fresh
let homeCfgAt = 0;
function refreshHomeCfg() {
  const at = ++homeCfgAt, keyOf = c => JSON.stringify([c.transcriber, c.elevenlabsKey, c.uploads, c.uploadsError, c.uploads_dir]);
  api("/api/config").then(c => { if (at !== homeCfgAt) return; const changed = keyOf(c) !== keyOf(CFG); CFG = c; applyBrand();
    if (changed && cur.stage === "home" && $("#view").dataset.k === "home" && !$("#view input:focus, #view .rnIn, #view .cmenu")) renderHome(); }).catch(() => {});
}
const trHint = tr => tr === "elevenlabs" ? (CFG.elevenlabsKey ? "Most accurate word timing (the cut depends on it). About $0.22 per hour of audio. API key found ✓" : h("span", {}, tt("Most accurate word timing. Not connected yet: "), h("a", { href: "#/settings/connect" }, tt("connect ElevenLabs")), tt(" (one click). Until then Clyp transcribes on this computer."))) : "Free and private, runs on this Mac. Word edges are a little looser, so Claude checks the cut more closely.";
// the home list's redraw key: everything but the progress numbers, which tick (cardProgs repaints those in place)
const listSig = L => JSON.stringify((L || []).map(p => ({ ...p, progress: p.progress ? { stage: p.progress.stage, label: p.progress.label } : null, jobs: calmJobs(p.jobs) })));
// what a card's bar shows: Claude's progress on a stage, else a background job that's running with a percentage
function cardProg(p) {
  const g = p.progress, J = p.jobs || {};
  if (g && (g.pct != null || g.eta_s != null)) return { pct: g.pct, left: etaLeft(g), label: (STAGES.find(x => x[0] === g.stage) || [0, ""])[1], k: [g.pct, g.eta_s, g.at] };
  const j = [J.prep, J.media].find(x => jobOn(x) && (x.pct != null || x.eta_s != null));      // (an old prep file stuck on "running · Ready" has finished)
  return j ? { pct: j.pct, left: etaLeft(j), label: j === J.prep ? (j.step || "Preparing") : "Footage", k: [j.step, j.pct, j.eta_s, j.at] } : null;
}
const cardProgEl = p => { const c = cardProg(p), k = JSON.stringify(c ? [c.label, c.k] : null);
  return c ? h("div", { class: "cprog", "data-k": k }, c.pct != null ? h("div", { class: "pbar" }, h("i", { style: { width: Math.max(2, Math.min(100, c.pct)) + "%" } })) : null, h("div", { class: "small dim" }, progText(c.pct, c.left, c.label))) : h("div", { class: "cprog hidden", "data-k": k }); };
// only a card whose numbers changed is repainted, so the time left keeps counting down smoothly in between
function cardProgs(g) { for (const p of LIST) { const el = $(`.vcard[data-id="${p.id}"] .cprog`, g), c = cardProg(p); if (el && el.dataset.k !== JSON.stringify(c ? [c.label, c.k] : null)) el.replaceWith(cardProgEl(p)); } }
function fillCards(g) {
  g.innerHTML = "";
  if (!LIST.length) {                                                       // nothing yet: the sample is the quickest way to see how it works
    // the sample video was the pack's own footage and was removed (Jet 2026-12-07), so there is no sample button
    g.append(h("div", { class: "card emptyHome" }, h("b", {}, "No videos yet.")));   // the drop zone sits right above
    return;
  }
  // Jet 2026-11-09: "these unfinished video should go to the gallery section as well, i want to make that video tab clean":
  // every video, in progress or finished, is a card in the Gallery (#/gallery, aurai-pages.js, its own sections); this
  // tab keeps only the way in (drop, paths, Sort my footage) and one line to the Gallery.
  const fin = LIST.filter(p => isFinishedP(p) && !p.sample), act = LIST.filter(p => !fin.includes(p));
  const go = (sec, txt) => h("a", { class: "vgal", href: "#/gallery/" + sec }, txt);
  g.append(h("div", { class: "vgalRow" }, act.length ? go("progress", `${act.length} in progress →`) : null, fin.length ? go("ready", `${fin.length} finished videos →`) : null));
}
// Jet 2026-12-04: "if its stop, it stop, if its progressing, show looping". A card's stage bars loop only while work on that video
// is really moving, never just because its state.json still says "working" (a stale stage pulsed forever before):
//  - files moved in the last 2 min (a render writing its progress, a job ticking): live, whoever runs it;
//  - otherwise a stage is working, it's Claude's turn, Claude is connected and the video changed in the last 15 min: live;
//  - anything else (your turn, Claude off, no change for 15 min): the bars stand still.
// The loop's phase comes from the clock (--ph), so a card redrawn every poll carries on mid-lap instead of jumping back to the start.
const lastMove = p => Math.max(p.touched || 0, ((p.progress || {}).at || 0) * 1000, ...Object.values(p.jobs || {}).map(j => ((j && j.status !== "done" && j.status !== "failed" && j.at) || 0) * 1000));
const cardLive = p => { if (!p || p.sample) return false; const quiet = Date.now() - lastMove(p), runs = Object.values(p.stages || {}).includes("working");
  if (quiet < 120e3 && (runs || Object.values(p.jobs || {}).some(j => j && j.status !== "done" && j.status !== "failed"))) return true;
  return runs && p.turn !== "you" && !noClaude() && quiet < 15 * 60e3; };
const dotPhase = () => -(Date.now() % 2700) + "ms";
const stageDots = (p, keys = STAGES.map(([s]) => s).filter(s => s !== "hook")) => { const st = p.stages || {}, live = cardLive(p);
  return h("div", { class: "dots" + (live ? " live" : ""), "data-pid": p.id, style: live ? { "--ph": dotPhase() } : null }, ...keys.map(s => h("i", { class: "s-" + (st[s] || "waiting") }))); };
// a card can stop (or start) moving between redraws: check every bar row on screen every 5 s
setInterval(() => { for (const d of document.querySelectorAll(".dots[data-pid]")) { const on = cardLive(LIST.find(x => x.id === d.dataset.pid));
  if (on !== d.classList.contains("live")) { d.classList.toggle("live", on); if (on) d.style.setProperty("--ph", dotPhase()); } } }, 5000);
window.auraiStageDots = (p, keys) => stageDots(p, keys);
const homeCard = p => {
    const st = p.stages || {}, prob = cardProblem(p), bad = !!prob, ask = !bad && Object.values(st).includes("chat") && !p.sample, ver = verOf(p);
    const c = h("div", { class: "vcard" + (bad ? " bad" : ask ? " asking" : ""), "data-id": p.id, onclick: () => location.hash = `#/p/${p.id}` },
      h("div", { class: "th", style: { backgroundImage: p.thumb ? `url(${p.thumb})` : "" } }, p.sample ? h("span", { class: "badge" }, "Sample") : gateOpen(p) ? h("span", { class: "badge grey" }, "Long recording") : null,
        ver ? h("span", { class: "badge ver", title: "A new version of “" + ver.base + "”" }, "v" + ver.n) : null),
      h("div", { class: "vb" }, titleEl("div", "vt", p.title), stageDots(p),
        h("div", { class: "turn " + (bad ? "bad" : ask ? "asking" : yourTurn(p) ? "you" : "") }, turnText(p)), bad && prob.fix ? h("div", { class: "small fixLine" }, "What to do: " + prob.fix) : null,
        cardProgEl(p), p.sample ? null : jobLine(p.id), p.openNotes ? h("div", { class: "small dim" }, `${p.openNotes} open note${p.openNotes > 1 ? "s" : ""}`) : null));
    const mb = h("button", { class: "cmBtn", title: "Rename, make a new version, open its folder, remove", "aria-label": "More for this video", onclick: e => { e.stopPropagation(); cardMenu(c, p); } }, "⋯");
    $(".th", c).append(mb); return c;
};
// a card's ⋯ menu: Rename, Make a new version, Open project folder, Remove (asks in place: confirm() never shows in Claude's pane)
function cardMenu(c, p) {
  const open = $(".cmenu", c); $$(".cmenu").forEach(x => x.remove()); if (open) return;
  const st = p.stages || {}, canVersion = !p.sample && !gateOpen(p) && ["ready", "done"].includes(st.cut);      // a version starts from this video's cut and choices (the sample is only clicked through: a copy of it could never get a preview)
  const item = (label, fn, cls, title) => h("button", { class: "cmi" + (cls ? " " + cls : ""), title, onclick: e => { e.stopPropagation(); fn(e.currentTarget); } }, label);
  const m = h("div", { class: "cmenu", role: "menu", onclick: e => e.stopPropagation() },
    item("Rename", () => { m.remove(); renameCard(c, p); }),
    canVersion ? item("Make a new version", b => makeVersion(p.id, b), null, "A copy with the same choices to change: a different style, cut or look. This one stays as it is.") : null,
    item("Open project folder", async b => { await reveal(p.id, "", b); m.remove(); }, null, "Show this video's Studio folder in Finder"),
    item("Remove", b => removeCard(p, b), "danger", "Put this video's Studio folder in the Trash. Your original video file isn't touched."));
  c.append(m);
}
function renameCard(c, p) {
  const vt = $(".vt", c); if (!vt) return;
  const inp = h("input", { class: "rnIn", value: p.title, maxlength: 200, "aria-label": "Video name", onclick: e => e.stopPropagation() });
  vt.replaceWith(inp); inp.focus(); inp.select();
  let done = false;
  const finish = async keep => {
    if (done) return; done = true; const t = inp.value.replace(/\s+/g, " ").trim();
    if (keep && t && t !== p.title) { try { const r = await api(`/api/projects/${p.id}`, { method: "PATCH", body: { title: t } }); p.title = r.title || t; toast("Renamed"); } catch (e) { toast(errText(e), 7000); } }
    else if (keep && !t) toast("A video needs a name: kept the old one");
    inp.replaceWith(titleEl("div", "vt", p.title)); refreshList();
  };
  inp.onkeydown = e => { e.stopPropagation(); if (e.key === "Enter") { e.preventDefault(); finish(true); } else if (e.key === "Escape") { e.preventDefault(); finish(false); } };
  inp.onblur = () => finish(true);
}
function removeCard(p, b) {
  const working = Object.values(p.stages || {}).includes("working");
  if (!pressAgain(b, "Press again to remove", (working ? "Claude is working on this video right now. " : "") + "Removing puts its Studio folder in the Trash. Your original video file stays where it is.")) return;
  busy(b, "Removing…", async () => { await api(`/api/projects/${p.id}`, { method: "DELETE" }); toast("Removed: its Studio folder is in the Trash. Your original video wasn't touched.", 5000); $$(".cmenu").forEach(x => x.remove()); await refreshList(); });
}
window.auraiCardMenu = (c, p) => cardMenu(c, p);
window.auraiRename = (c, p) => renameCard(c, p);      // the Gallery card: double-click its name, or its pencil
window.auraiHomeCard = p => homeCard(p);
window.auraiProblem = p => cardProblem(p);                   // the Gallery's error cards: {text, fix} or null
// the Gallery's ↻ on an error card: run the step that stopped again, the same as "Ask Claude to try again" on the video's page
window.auraiRerun = async p => {
  const J = p.jobs || {}, prep = J.prep && J.prep.status === "failed", stage = prep ? "videos" : waitingStage(p.stages || {});
  await api(`/api/projects/${p.id}/next`, { method: "POST", body: stage === "videos" ? { stage, action: "added", extra: { retry: true }, message: "Claude is trying again…" } : { stage, action: "retry", message: "Claude is trying again…" } });
};
window.auraiFinished = p => isFinishedP(p);                  // the Gallery's "In progress" cards: the Studio's own card (stage dots, whose turn, ⋯)       // the Gallery's cards use the same menu (Rename, new version, folder, remove)
window.auraiRefresh = () => refreshList();
async function refreshList() { try { LIST = await api("/api/projects"); rememberFinished(LIST); } catch {} window.dispatchEvent(new Event("aurai-list")); if (cur.stage === "home" && $("#vcards")) { homeSig = listSig(LIST); fillCards($("#vcards")); } }
// Two or more videos at once: step through each one here (a project each), or edit them together from the chat: a line to
// copy that names the files and the style. The chat way adds nothing to the Studio. Resolves "here", "chat" or null (cancelled).
function askMany(items) {
  return new Promise(done => {
    const bg = h("div", { class: "askBg" }), box = h("div", { class: "ask", role: "dialog", "aria-modal": "true" }); bg.append(box); document.body.append(bg);
    const esc = e => { if (e.key === "Escape") close(null); };
    const close = r => { bg.remove(); document.removeEventListener("keydown", esc); done(r); };
    document.addEventListener("keydown", esc); bg.onclick = e => { if (e.target === bg) close(null); };
    const choose = () => {
      box.innerHTML = "";
      const shown = x => items.filter(y => y.name === x.name).length > 1 && x.path ? x.path.split("/").slice(-2).join("/") : x.name;      // two files with one name: say which folder
      box.append(h("h2", {}, `${items.length} videos`), h("div", { class: "files" }, ...items.map(x => h("div", { title: x.path || null }, shown(x)))),
        h("button", { class: "btn primary choice", onclick: () => close("here") }, "Step through each one here", h("span", {}, "Each video gets its own stages in the Studio, and you check every one before it renders.")),
        h("button", { class: "btn choice", onclick: chat }, "Edit them together from the chat", h("span", {}, "You get one line to paste into Claude Code. Claude edits them all and you review each one in Edit Review. Nothing is added here.")),
        h("div", { class: "row", style: { marginTop: "14px" } }, h("div", { class: "spacer" }), h("button", { class: "btn quiet sm", onclick: () => close(null) }, "Cancel")));
      $(".choice", box).focus();
    };
    const chat = () => {
      const styles = CAT.styles.filter(x => x.installed && x.kind !== "caption");
      const line = () => { const S = styles.find(x => x.id === sel.value); return `Edit these ${items.length} videos ${S ? "with the " + S.name + " style" : "with the style that suits each one"}: ${items.map(x => '"' + (x.path || x.name) + '"').join(", ")}`; };
      const sel = h("select", { onchange: () => { ta.value = line(); } }, h("option", { value: "" }, "Claude picks the best style for each"), ...styles.map(x => h("option", { value: x.id }, x.name)));
      const ta = h("textarea", { rows: 4, readonly: true, onfocus: e => e.target.select() });
      ta.value = line();
      const copy = h("button", { class: "btn primary sm", onclick: () => copyLine(ta.value, ta) }, "Copy");
      box.innerHTML = "";
      box.append(h("h2", {}, "Edit them from the chat"), h("p", { class: "small muted", style: { margin: "0 0 10px" } }, "Choose a style (or let Claude choose), copy this line and paste it into a Claude Code chat."),
        h("div", { class: "row" }, h("span", { class: "small muted" }, "Style"), sel), ta,
        items.some(x => !x.path) ? h("div", { class: "hint" }, "Some files couldn't be found on this computer, so they're named without a folder: Claude looks for them, or asks.") : null,
        h("div", { class: "row", style: { marginTop: "12px" } }, copy, h("div", { class: "spacer" }), h("button", { class: "btn quiet sm", onclick: choose }, "Back"), h("button", { class: "btn sm", onclick: () => close("chat") }, "Done")));
    };
    choose();
  });
}
// a voiceover with no picture (Jet 2026-12-15) is taken wherever a video is: the Studio makes it a video and tells Claude it's voice only
const VOICE_FILE = /\.(m4a|mp3|wav|aac|aif|aiff|flac|ogg|oga|opus|caf)$/i;
// the template picked on the Templates page (clyp-tpl-first.js): a 16:9 one makes a voiceover's video wide
const pickShape = () => { try { const p = JSON.parse(localStorage.getItem("clyp.tplFirst") || "null"); return p && p.aspect === "16:9" ? "16:9" : undefined; } catch { return undefined; } };
async function upload(files) {
  files = files.filter(f => f.type.startsWith("video/") || f.type.startsWith("audio/") || /\.(mp4|mov|m4v|mkv|webm)$/i.test(f.name) || VOICE_FILE.test(f.name)); if (!files.length) return;
  // first: find each dropped file on the Mac and use it in place (a browser can't see paths, so match name + size + date)
  let found = []; try { found = (await api("/api/locate", { method: "POST", body: { files: files.map(f => ({ name: f.name, size: f.size, mtime: f.lastModified })) } })).found || []; } catch {}
  if (files.length > 1 && await askMany(files.map((f, i) => ({ name: f.name, path: found[i] || null }))) !== "here") return;      // the chat way adds nothing here
  const batch = files.length > 1 ? "batch-" + Date.now().toString(36) : "";
  const inPlace = files.map((f, i) => found[i]).filter(Boolean);
  let firstId = null;
  if (inPlace.length) { try { const r = await api("/api/projects", { method: "POST", body: { paths: inPlace, batch: batch || undefined, shape: pickShape() } }); firstId = r.ids[0]; } catch (e) { toast(errText(e), 7000); return; } }
  files = files.filter((f, i) => !found[i]);
  if (!files.length) { toast(`Added ${inPlace.length} video${inPlace.length > 1 ? "s" : ""}, used where ${inPlace.length > 1 ? "they are" : "it is"} (nothing copied).`); location.hash = `#/p/${firstId}`; return; }
  if (inPlace.length) toast(`${inPlace.length} used in place; copying ${files.length} I couldn't find…`, 6000);
  let done = 0, first = firstId;
  toast(`Copying ${files.length} video${files.length > 1 ? "s" : ""} into the Studio…`, 60000);
  // one line for the whole drop: the percent of all the bytes, how much of how much, and the time left at this pace
  const sent = files.map(() => 0), all = files.reduce((a, f) => a + f.size, 0) || 1, t0 = Date.now(), mb = b => b >= 1e9 ? (b / 1e9).toFixed(1) + " GB" : Math.round(b / 1e6) + " MB";
  const upToast = () => { const got = sent.reduce((a, b) => a + b, 0), el = (Date.now() - t0) / 1000, left = el > 3 && got > 0 ? (all - got) / (got / el) : null;
    toast([`Copying ${files.length > 1 ? `${files.length} videos` : files[0].name}`, Math.floor(100 * got / all) + "%", `${mb(got)} of ${mb(all)}`, left == null ? "" : left < 60 ? "under a minute left" : `about ${Math.round(left / 60)} min left`].filter(Boolean).join(" · "), 60000); };
  files.forEach((f, fi) => {
    const x = new XMLHttpRequest(); x.open("POST", `/api/upload?name=${encodeURIComponent(f.name)}&batch=${batch}${pickShape() ? "&shape=16:9" : ""}`);
    x.upload.onprogress = e => { if (e.lengthComputable) { sent[fi] = e.loaded / e.total * f.size; upToast(); } };
    x.onload = () => { done++; try { first = first || JSON.parse(x.responseText).id; } catch {} if (done === files.length) { toast("Added. Claude will pick them up."); if (first) location.hash = `#/p/${first}`; } };
    x.onload = (orig => function () { if (x.status >= 400) { let m = "Upload failed"; try { m = JSON.parse(x.responseText).error; } catch {} toast(m, 8000); return; } orig.call(this); })(x.onload);
    x.onerror = () => toast("Upload failed for " + f.name, 5000); x.send(f);
  });
}

// ---------- settings (#/settings): the app's own config.json. Each change saves at once. The brand kit at the top is brandkit.js: it writes the creator profile, not config.json.
const LANGS = [["en", "English"], ["my", "Burmese (မြန်မာ)"], ["auto", "Detect it from the video"], ["es", "Spanish"], ["fr", "French"], ["de", "German"], ["it", "Italian"], ["pt", "Portuguese"], ["nl", "Dutch"],
  ["sv", "Swedish"], ["no", "Norwegian"], ["da", "Danish"], ["fi", "Finnish"], ["pl", "Polish"], ["cs", "Czech"], ["ro", "Romanian"], ["hu", "Hungarian"], ["el", "Greek"], ["tr", "Turkish"],
  ["ru", "Russian"], ["uk", "Ukrainian"], ["ar", "Arabic"], ["he", "Hebrew"], ["hi", "Hindi"], ["bn", "Bengali"], ["ur", "Urdu"], ["ta", "Tamil"], ["id", "Indonesian"], ["ms", "Malay"],
  ["tl", "Tagalog"], ["vi", "Vietnamese"], ["th", "Thai"], ["ja", "Japanese"], ["ko", "Korean"], ["zh", "Chinese"], ["sw", "Swahili"], ["af", "Afrikaans"]];
const FROM_SETUP = new Set();                       // Settings folders seen coming from creator setup (Clear left them as they were)
const ZONE_NAMES = [["instagram", "Instagram Reels"], ["tiktok", "TikTok"], ["shorts", "YouTube Shorts"]];
const MISSING_DIR = "That folder isn't there: check the path for a typo, or plug in the drive it's on.";
async function setCfg(patch, ok) {      // PUT /api/config answers with every setting: keep it
  try { const r = await api("/api/config", { method: "PUT", body: patch }); CFG = { ...CFG, ...r }; applyBrand();
    // a folder saved that points at nothing (/api/config "missing"): saved, but say so instead of a success toast
    const gone = Object.keys(patch).filter(k => patch[k] && (r.missing || []).includes(k));
    if (gone.length) toast("Saved, but " + MISSING_DIR.charAt(0).toLowerCase() + MISSING_DIR.slice(1), 7000); else toast(ok || "Saved", 2600); return true; }
  catch (e) { toast(errText(e), 7000); return false; }
}
// Settings (Jet 2026-11-09, after AURAi's own Settings): a small menu on the left, one part at a time on the right, every
// setting one row (what it is on the left, the control on the right). "Connect your apps" comes first: a new creator opens
// Settings once and connects everything there, each button opening that app's own connect page.
// An edition may name the only parts it shows (Clyp v0.5: AI and model, Brand kits); groups left empty go.
const ED_SET = window.CLYP_EDITION && Array.isArray(window.CLYP_EDITION.settings) ? window.CLYP_EDITION.settings : null;
const SET_MENU = [["Get started", [["ai", "AI and model"], ["connect", "Connect your apps"], ["setup", "Clients and setup"]]],
  ["Account", [["plan", "Plan and usage"], ["workspace", "Workspace and members"]]],
  ["Edit settings", [["alerts", "Speed and alerts"], ["language", "Language and transcription"], ["brand", "Brand kits"], ["folders", "Folders"], ["zones", "Safe zones"], ["templates", "Templates"]]]]
  .map(([g, items]) => [g, ED_SET ? items.filter(x => ED_SET.includes(x[0])) : items]).filter(g => g[1].length);
const SET_TABS = SET_MENU.flatMap(g => g[1].map(x => x[0]));
const setTab = () => { const m = /^#\/settings\/(\w+)/.exec(location.hash); return m && SET_TABS.includes(m[1]) ? m[1] : SET_TABS.includes("connect") ? "connect" : SET_TABS[0]; };
let ACC = null, USE = null, WS = null, setOpen = null, setPlans = false;        // setOpen: the connector whose steps show
const gbs = b => b >= 1e9 ? (b / 1e9).toFixed(1).replace(/\.0$/, "") + " GB" : Math.round(b / 1e6) + " MB";
const ksOf = n => Number(n || 0).toLocaleString("en-US");
const fdate = (ms, o) => (ms = Math.round(ms / 6e4) * 6e4, window.auraiDate) ? window.auraiDate(new Date(ms), o) : new Date(ms).toLocaleString("en-GB", o);
const RESET_FMT = { weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }, DAY_FMT = { day: "numeric", month: "short", year: "numeric" };
async function setPrefs(patch, ok) {
  try { ACC = await api("/aurai/prefs", { method: "PUT", body: patch }); dispatchEvent(new CustomEvent("aurai-account", { detail: ACC })); if (ok) toast(ok, 2600); return true; }
  catch (e) { toast(errText(e), 7000); return false; }
}
const stSw = (on, label, change) => h("button", { type: "button", role: "switch", "aria-checked": String(!!on), "aria-label": label, class: "sxSw" + (on ? " on" : ""), onclick: change }, h("i"));
const stRow = (title, sub, ...ctl) => h("div", { class: "sxRow" }, h("div", { class: "sxL" }, h("b", {}, title), sub ? h("small", {}, sub) : null), ctl.length ? h("div", { class: "sxC" }, ...ctl) : null);
const stCard = (...kids) => h("div", { class: "sxCard" }, ...kids);
// a bar's colour: plenty left = green, getting low = amber, nearly out = red
addEventListener("hashchange", () => { if (cur.stage === "settings" && /^#\/settings/.test(location.hash) && $("#view").dataset.k !== "settings:" + setTab()) renderSettings(); });   // one Settings part to another
const leftTone = left => left <= 15 ? "bad" : left <= 40 ? "warn" : "ok";

async function renderSettings() {
  chrome(); const v = $("#view"); if (window._mAudio) window._mAudio.pause(); if (window._mPrev) window._mPrev.pause(); stopLoops();
  const tab = setTab(), same = v.dataset.k === "settings:" + tab, top = same ? v.scrollTop : 0;       // a change redraws Settings where it was
  if (!same && !$(".sxPage", v)) { v.innerHTML = ""; v.scrollTop = 0; v.append(h("div", { class: "wrap" }, h("p", { class: "muted" }, "Loading your settings…"))); }
  const need = [api("/api/config").then(c => { CFG = c; applyBrand(); }).catch(e => toast("Couldn't read your settings: " + errText(e), 7000)), api("/aurai/account").then(a => { ACC = a; }).catch(() => {})];
  if (tab === "plan") need.push(api("/aurai/usage").then(u => { USE = u; }).catch(() => {}));
  if (tab === "workspace") need.push(api("/aurai/workspace").then(w => { WS = w; }).catch(() => {}));
  await Promise.all(need);
  if (cur.stage !== "settings" || setTab() !== tab) return;
  const again = () => { if (cur.stage === "settings") renderSettings(); };
  const name = SET_MENU.flatMap(g => g[1]).find(x => x[0] === tab)[1];
  const menu = h("nav", { class: "sxMenu", "aria-label": "Settings" }, h("h1", {}, "Settings"),
    ...SET_MENU.map(([g, items]) => h("div", { class: "sxGrp" }, h("span", {}, g), ...items.map(([k, n]) => h("a", { href: "#/settings/" + k, "aria-current": tab === k ? "page" : null }, n)))),
    ACC && ACC.version ? h("p", { class: "sxVer" }, "Clyp " + ACC.version) : null);
  const body = h("div", { class: "sxBody" }, h("h2", { class: "sxH" }, name));
  const page = h("div", { class: "wrap settings sxPage" }, menu, body);
  ({ ai: setAI, connect: setConnect, plan: setPlan, workspace: setWorkspace, alerts: setAlerts, language: setLanguage, brand: b => b.append(kitCard()), folders: setFolders, zones: setZones,
    templates: b => b.append(tplCard(), cuRulesCard()),
    setup: b => window.clypSetupIn ? window.clypSetupIn(b) : b.append(h("p", { class: "muted" }, "Setup isn't loaded.")) })[tab](body, again);   // clyp-setup.js

  v.dataset.k = "settings:" + tab; v.innerHTML = ""; v.append(page); v.scrollTop = top;
}

// ---------- Connect your apps: everything a creator connects, in one place. Each button opens that app's own page and
// shows the steps under it. What AURAi can see for itself (Claude listening, the ElevenLabs key, the folders) is checked;
// the two it can't see from here (Chrome, Pinterest) the creator marks done.
function setConnect(b, again) {
  const mk = (ACC && ACC.prefs.marked) || {};
  connectWatch();
  const home = String(CFG.home || "").replace(/\/\.studio-data\/?$/, "");
  const mark = k => h("button", { class: "btn sm quiet", onclick: async () => { if (await setPrefs({ marked: { [k]: !mk[k] } }, mk[k] ? null : "Marked as connected")) again(); } }, mk[k] ? "Not yet" : "I've done this");
  const C = [
    { id: "claude", name: "Claude Code", need: true, on: connectOn("claude"), notYet: "Open Claude Code in your Clyp folder and say “open my edit studio”.", about: "The editor. Claude does every edit; Clyp is where you steer it.", url: "https://claude.com/download", btn: "Get Claude",
      steps: ["Install the Claude app and sign in with your Claude plan.", h("span", {}, tt("Open Claude Code in your Clyp folder:"), " ", h("code", { class: "notr" }, home || "AI-Editor-Package")), "Say “open my edit studio”. The light at the top of Clyp turns green."] },
    { id: "elevenlabs", name: "ElevenLabs", on: connectOn("elevenlabs"), notYet: "Press Connect, copy your key on the ElevenLabs page, then come back here.", about: "The most accurate transcript, so the cut lands on every word. Without it, Clyp transcribes on this Mac for free.", url: EL_KEYS, btn: "Connect",
      steps: ["ElevenLabs opens in a small window. Sign in (or make a free account).", "Press “Create API Key”, keep Speech to Text on, then press Copy.", "Come back here: Clyp picks up the key by itself and checks it. Or paste it in the box below."] },
    { id: "chrome", name: "Claude in Chrome", on: !!mk.chrome, about: "Lets Claude open pages in your Chrome, so it can collect Pinterest pictures for your edits.", url: "https://chromewebstore.google.com/detail/claude/fcoeoabgfenejglbffodgkkbkcdhcgfn", btn: "Add to Chrome",
      steps: ["Add Claude to Chrome and sign in with the same Claude account.", "Come back here and press “I've done this”."], manual: true },
    { id: "pinterest", name: "Pinterest", on: !!mk.pinterest, about: "Aesthetic pictures for your edits, collected through Claude in Chrome. Without it, Claude uses free photo libraries.", url: "https://www.pinterest.com/login/", btn: "Sign in",
      steps: ["Sign in to Pinterest in the Chrome that has Claude in it.", "Come back here and press “I've done this”."], manual: true },
    { id: "music", name: "Your music", on: connectOn("music"), notYet: "Choose your music folder first.", about: "Songs Claude picks from for your edits.", go: "#/settings/folders", btn: "Choose a folder" },
    { id: "sfx", name: "Your sound effects", on: connectOn("sfx"), notYet: "Choose your sound effects folder first.", about: "Whooshes, pops and clicks Claude adds on the cuts.", go: "#/settings/folders", btn: "Choose a folder" },
  ].filter(c => !(window.CLYP_EDITION && Array.isArray(window.CLYP_EDITION.connect)) || window.CLYP_EDITION.connect.includes(c.id));   // an edition may show only some (Clyp v0.5: Claude + ElevenLabs)
  const n = C.filter(c => c.on).length;
  b.append(h("p", { class: "sxIntro" }, tt("Connect these once when you start. Each button opens that app's own page. {n} of {m} connected.", { n, m: C.length })));
  const icon = c => h("span", { class: "cnIco", "data-c": c.id, "aria-hidden": "true" }, { claude: "✳", elevenlabs: "II", chrome: "◉", pinterest: "P", music: "♪", sfx: "✦" }[c.id]);
  b.append(stCard(...C.map(c => {
    const open = setOpen === c.id;
    const act = c.on ? [h("span", { class: "sxTag ok" }, "Connected"), c.steps ? h("button", { class: "btn sm quiet", "aria-expanded": String(open), onclick: () => { setOpen = open ? null : c.id; again(); } }, open ? "Hide steps" : "Steps") : h("a", { class: "btn sm quiet", href: c.go }, "Change")]
      // Claude Code (Jet 2026-11-12 "should be directing me to connecting"): Connect copies “open my edit studio”, opens the
      // Claude app and shows the steps; the light flips to Connected by itself once Claude answers. Get Claude stays as the
      // quiet second button for someone who hasn't installed it yet.
      : c.id === "claude" ? [h("button", { class: "btn sm primary", onclick: e => connectClaude(e.currentTarget, () => { if (!open) { setOpen = c.id; setTimeout(again, 50); } }) }, "Connect"),
          h("a", { class: "btn sm quiet", href: c.url, target: "_blank", rel: "noopener" }, c.btn)]
      : c.id === "elevenlabs" ? [h("button", { class: "btn sm primary", onclick: () => { connectEleven(); if (!open) { setOpen = c.id; setTimeout(again, 50); } } }, "Connect")]
      : [c.url ? h("a", { class: "btn sm primary", href: c.url, target: "_blank", rel: "noopener", onclick: () => { if (!open) { setOpen = c.id; setTimeout(again, 50); } } }, c.btn) : h("a", { class: "btn sm primary", href: c.go }, c.btn)];
    if (c.manual && (c.on || open)) act.push(mark(c.id));
    if (!c.manual && !c.on) act.push(h("button", { class: "btn sm quiet", title: tt("Look again now"), onclick: e => checkConnect(c, e.currentTarget) }, "↻ " + tt("Check")));
    return h("div", { class: "cnItem" + (open ? " open" : "") },
      h("div", { class: "sxRow" }, h("div", { class: "sxL cnL" }, icon(c), h("div", {}, h("b", {}, c.name, c.need ? h("span", { class: "sxTag acc" }, "Needed") : null), h("small", {}, c.about))), h("div", { class: "sxC" }, ...act)),
      open && c.steps ? h("ol", { class: "cnSteps" }, ...c.steps.map(s => h("li", {}, s))) : null,
      open && c.id === "elevenlabs" && !c.on ? elPasteRow() : null);
  })));
  b.append(h("p", { class: "small dim sxNote" }, "Clyp checks Claude Code, the ElevenLabs key and your folders by itself, every few seconds while this page is open (or press Check). Chrome and Pinterest can't be seen from here, so you mark them."));
}

// What Connect your apps can see for itself, from the engine's settings (CFG) and the Claude light (CLAUDE).
const connectOn = id => ({ claude: !!(CLAUDE.on || CLAUDE.working), elevenlabs: !!CFG.elevenlabsKey,
  music: !!CFG.music_dir && !(CFG.missing || []).includes("music_dir"), sfx: !!CFG.sfx_dir && !(CFG.missing || []).includes("sfx_dir") })[id];
const CONNECT_NAMES = { claude: "Claude Code", elevenlabs: "ElevenLabs", music: "Your music", sfx: "Your sound effects" };

// Check (Jet 2026-12-13: "put check icon on those connect so claude check the update then confirm. cuz rn i need to come back
// to claude chat for the confirmation or refresh"): looks again right now and says what it found.
async function checkConnect(c, btn) {
  const label = btn.textContent; btn.disabled = true; btn.textContent = tt("Checking…");
  try {
    const [cfg, st] = await Promise.all([api("/api/config"), api("/api/status").catch(() => null)]);
    CFG = cfg; applyBrand(); if (st && st.claude) { CLAUDE = st.claude; pill(CLAUDE); }
    toast(connectOn(c.id) ? tt("{name} is connected ✓", { name: c.name }) : tt("{name} isn't connected yet. {hint}", { name: c.name, hint: tt(c.notYet || "") }), 7000);
  } catch (e) { toast(errText(e), 7000); }
  btn.disabled = false; btn.textContent = label;
  if (cur.stage === "settings" && setTab() === "connect") renderSettings();
}

// The page also looks again by itself: every 4 s while it's open and in front, and straight away when Clyp comes back to the
// front (the creator was in Claude or Terminal saving a key). Anything that turned on redraws the page and says so.
let cnWatchT = null, cnWatchOn = false;
function connectWatch() {
  clearTimeout(cnWatchT);
  const ids = ["elevenlabs", "music", "sfx"];
  const tick = async () => {
    cnWatchT = null;
    if (cur.stage !== "settings" || setTab() !== "connect") return;
    if (!document.hidden) {
      try {
        const before = ids.map(connectOn), cfg = await api("/api/config");
        if (cur.stage !== "settings" || setTab() !== "connect") return;
        CFG = cfg; const turned = ids.filter((k, i) => !before[i] && connectOn(k));
        if (ids.some((k, i) => before[i] !== connectOn(k))) {
          applyBrand(); turned.forEach(k => toast(tt("{name} is connected ✓", { name: CONNECT_NAMES[k] }), 6000));
          renderSettings(); return;            // the redraw calls setConnect, which starts the next round
        }
      } catch {}
    }
    cnWatchT = setTimeout(tick, 4000);
  };
  if (!cnWatchOn) {
    cnWatchOn = true;
    const now = () => { if (!document.hidden && cur.stage === "settings" && setTab() === "connect") { clearTimeout(cnWatchT); tick(); } };
    window.addEventListener("focus", now); document.addEventListener("visibilitychange", now);
  }
  cnWatchT = setTimeout(tick, 4000);
}

// Connect (Jet 2026-11-14 "its not driving me the connect page"): the Clyp server opens Claude Code in a Terminal window in the
// Clyp folder and starts it with “open my edit studio”. No Claude Code command → the Claude app opens and the line is copied;
// no Claude at all → the download page.
// ElevenLabs in one go (Jet 2026-12-18: "go to connect, eleven lab pop up, authorize done"). ElevenLabs has no sign-in that
// hands a key to another app, so: Connect opens its API key page in a small window, the creator presses Copy there, and when
// they come back to Clyp the key is read from the clipboard (Chrome asks once to allow it) or pasted, then saved and checked
// by Clyp's own server (connect-elevenlabs.js). The key never shows on the page and never goes through the chat.
const EL_KEYS = "https://elevenlabs.io/app/developers/api-keys";
const EL_KEY_RE = /^sk_[A-Za-z0-9]{20,}$/;
let elWin = null, elArmed = false, elBusy = false;
function connectEleven() {
  elWin = window.open(EL_KEYS, "clypEleven", "popup=yes,width=1100,height=820");
  if (!elWin) window.open(EL_KEYS, "_blank", "noopener");
  if (!elArmed) { elArmed = true; window.addEventListener("focus", elFromClipboard); }
  const t = setInterval(() => { if (!elWin || elWin.closed) { clearInterval(t); elFromClipboard(); } }, 800);
}
async function elFromClipboard() {
  if (elBusy || connectOn("elevenlabs") || !navigator.clipboard || !navigator.clipboard.readText) return;
  let txt = ""; try { txt = (await navigator.clipboard.readText() || "").trim(); } catch { return; }   // not allowed: the paste box is there
  if (EL_KEY_RE.test(txt)) saveEleven(txt);
}
async function saveEleven(key, input) {
  key = String(key || "").trim(); if (!key || elBusy) return;
  elBusy = true; if (input) input.disabled = true;
  try {
    const r = await fetch("/aurai/connect/elevenlabs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key }) }).then(x => x.json());
    if (r.ok) {
      toast(tt(r.msg), 5000);
      window.removeEventListener("focus", elFromClipboard); elArmed = false;
      try { if (elWin && !elWin.closed) elWin.close(); } catch {}
      CFG = await api("/api/config"); if (cur.stage === "settings") renderSettings(); else if (cur.stage === "home") renderHome();
    } else toast(tt(r.msg), 7000);
  } catch (e) { toast(tt("Couldn't save the key: ") + (e.message || e), 6000); }
  finally { elBusy = false; if (input) { input.disabled = false; input.value = ""; } }
}
const elPasteRow = () => {
  const inp = h("input", { type: "password", class: "cnPaste", style: { flex: "1", minWidth: "260px" }, placeholder: tt("…or paste your ElevenLabs key here"), autocomplete: "off", spellcheck: "false",
    onpaste: e => { const t = (e.clipboardData && e.clipboardData.getData("text")) || ""; if (t.trim()) { e.preventDefault(); saveEleven(t, inp); } },
    onkeydown: e => { if (e.key === "Enter") saveEleven(inp.value, inp); } });
  return h("div", { class: "row cnPasteRow", style: { gap: "8px", margin: "4px 0 12px 44px" } }, inp, h("button", { class: "btn sm", onclick: () => saveEleven(inp.value, inp) }, tt("Save")));
};
async function connectClaude(btn, showSteps) {
  showSteps();
  let r = null; try { r = await api("/aurai/connect/claude", { method: "POST" }); } catch {}
  if (r && r.mode === "terminal") toast("Opening Claude Code in Terminal. Keep that window open; the light at the top turns green by itself.", 6000);
  else if (r && r.mode === "app") { copyLine("open my edit studio"); toast("Claude is opening. Start Claude Code in your Clyp folder and paste the line.", 6000); }
  else window.open("https://claude.com/download", "_blank", "noopener");
}

// ---------- Plan and usage: the creator's own Claude plan (Claude's last snapshot), edits and storage
function setPlan(b, again) {
  const cu = (USE && USE.claude) || { source: "none" }, card = h("div", { class: "sxCard sxUse" });
  const wName = w => w.kind === "week" ? tt("This week") : w.kind === "session" ? tt("This session") : w.kind === "week_model" ? tt("This week · {model}", { model: w.model }) : w.label;
  if (!USE) card.append(h("p", { class: "muted small" }, "Adding it up…"));
  else if (cu.source === "plan") {
    const w = cu.windows.find(x => x.key === cu.tight) || cu.windows[0], tone = leftTone(w.left);
    card.append(h("div", { class: "useBig" }, h("b", {}, w.left + "%"), h("span", {}, w.kind === "session" ? "left this session" : "left this week")),
      h("div", { class: "sxTrack big " + tone }, h("i", { style: { width: w.left + "%" } })),
      h("div", { class: "useLine" }, h("span", {}, tt("Your own Claude plan, as of {date}", { date: fdate(cu.seenAt, { weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }) }) + (cu.plan ? " · " + cu.plan : "")),
        w.resetsAt ? h("small", {}, tt("Resets {date}", { date: fdate(w.resetsAt, RESET_FMT) })) : null));
    if (w.left <= 0) card.append(h("div", { class: "useWarn bad" }, tt("You've reached this limit. Claude starts editing again when it resets, {date}.", { date: fdate(w.resetsAt, RESET_FMT) })));
    else if (w.left <= 20) card.append(h("div", { class: "useWarn" }, tt("You're close to this limit. When it runs out, Claude stops editing until it resets, {date}.", { date: fdate(w.resetsAt, RESET_FMT) })));
    if (cu.windows.length > 1) card.append(h("div", { class: "useWins" }, ...cu.windows.map(x => h("div", { class: "useWin" },
      h("div", { class: "useWl" }, h("span", {}, wName(x)), h("b", {}, tt("{n}% left", { n: x.left }))),
      h("div", { class: "sxTrack " + leftTone(x.left) }, h("i", { style: { width: x.left + "%" } })),
      x.resetsAt ? h("small", {}, tt("Resets {date}", { date: fdate(x.resetsAt, RESET_FMT) })) : null))));
    if (cu.extra && cu.extra.enabled) card.append(h("div", { class: "useLine" }, h("span", {}, tt("Extra usage: {spent} of {limit} {currency} this month", { spent: cu.extra.spent, limit: cu.extra.limit, currency: cu.extra.currency || "" }))));
  } else card.append(h("div", { class: "useBig" }, h("b", {}, "—"), h("span", {}, "Claude plan")), h("div", { class: "useLine" }, h("span", {},
    cu.source === "api" ? "Your edits run on a Claude API key. Its usage is in the Claude Console." : cu.source === "stale" ? "Your plan has reset since Claude last checked. The new numbers show after Claude's next edit." : "Every edit runs on your own Claude plan. Its usage shows here after Claude's next edit.")));
  b.append(card);
  setPlanRest(b);
}
function setPlanRest(b) {
  // no Clyp plans any more (Jet 2026-12-13: "remove this since im not seling software anymore, just show their connect account plan and usge"):
  // the connected AI account's plan (above), then this Mac's edits and storage, with no plan limit
  const st = USE && USE.storage, use = h("div", { class: "sxCard sxUse" }, h("div", { class: "useWl" }, h("span", {}, "Edits this month"), h("b", {}, USE ? String(USE.edits) : "…")));
  if (st) { use.append(h("div", {}, h("div", { class: "useWl" }, h("span", {}, "Storage used"), h("b", {}, gbs(st.total)))),
    h("div", { class: "useSplit" }, ...[["Edits", st.edits], ["Music", st.music], ["Templates", st.templates]].map(([n, x]) => h("span", {}, h("span", {}, n), " ", h("b", {}, gbs(x)))))); }
  else if (USE) use.append(h("p", { class: "small muted" }, "Measuring your storage…"));
  b.append(use);
}

// ---------- Workspace and members (AURAi's Workspace: your plan includes your own seat; each person invited adds a paid
// seat, and their invite link only works once that seat is paid. Payments aren't live: a typed transaction number opens it)
function setWorkspace(b, again) {
  if (!WS) return b.append(h("p", { class: "muted" }, "Loading…"));
  const w = WS, total = w.seats.included + w.seats.paid;
  const run = async (p, body, ok) => { try { WS = await api("/aurai/workspace" + p, { method: "POST", body: body || {} }); if (ok) toast(ok); again(); return WS; } catch (e) { toast(errText(e), 6000); return null; } };
  const nm = h("input", { value: w.name, "aria-label": "Workspace name", maxlength: 80, onkeydown: e => { if (e.key === "Enter") e.target.blur(); }, onblur: e => { const n = e.target.value.trim(); if (n && n !== w.name) run("", { name: n }, "Saved"); } });
  nm.setAttribute("data-notr", "");
  b.append(stCard(stRow("Workspace name", null, nm),
    stRow("Seats", w.seats.waiting ? tt("{included} in your plan · {paid} paid · {waiting} waiting for payment", { included: w.seats.included, paid: w.seats.paid, waiting: w.seats.waiting }) : tt("{included} in your plan · {paid} paid", { included: w.seats.included, paid: w.seats.paid }),
      h("div", { class: "wsSeats" }, h("b", {}, String(total)), h("span", {}, total === 1 ? "seat" : "seats"))),
    stRow("Extra each month", tt("{price} Ks for each person you invite", { price: ksOf(w.seat_price) }), h("b", { class: "wsMoney" }, tt("+{price} Ks", { price: ksOf(w.seats.extra) })))));
  b.append(h("div", { class: "wsHead" }, h("h3", {}, "Members"), h("button", { class: "btn sm primary", onclick: () => invitePop() }, "+ Invite members")));
  const link = m => location.origin + "/#join/" + m.token;
  const copy = s => navigator.clipboard ? navigator.clipboard.writeText(s).then(() => toast("Invite link copied"), () => toast("Couldn't copy")) : toast("Couldn't copy");
  const list = stCard(stRow(h("span", { class: "wsWho" }, h("span", { class: "wsAv" }, "You"), h("span", {}, h("b", {}, "You"), h("small", {}, "Owner · included in your plan"))), null, h("span", { class: "sxTag ok" }, "Owner")));
  for (const m of w.members) {
    const role = h("select", { "aria-label": tt("Role for {email}", { email: m.email }), onchange: e => run("/role/" + m.id, { role: e.target.value }, "Role changed") }, h("option", { value: "editor", selected: m.role === "editor" }, "Can edit"), h("option", { value: "viewer", selected: m.role === "viewer" }, "Can view"));
    const sub = m.status === "awaiting_payment" ? tt("{price} Ks a month to add", { price: ksOf(w.seat_price) }) : m.pay_ref ? tt("Seat paid · {method} {ref}", { method: m.pay_method, ref: m.pay_ref }) : "Seat paid";
    list.append(h("div", { class: "sxRow" }, h("span", { class: "wsWho" }, h("span", { class: "wsAv notr" }, (m.name || m.email)[0].toUpperCase()), h("span", {}, h("b", { class: "notr" }, m.name || m.email), h("small", {}, sub))),
      h("div", { class: "sxC wsActs" }, role,
        m.status === "awaiting_payment" ? h("button", { class: "btn sm primary", onclick: () => payPop(m) }, tt("Pay {price} Ks", { price: ksOf(w.seat_price) })) : h("span", { class: "sxTag" + (m.status === "active" ? " ok" : "") }, m.status === "active" ? "Joined" : "Invite sent"),
        m.status === "invited" ? h("button", { class: "btn sm quiet", title: "Copy the invite link", onclick: () => copy(link(m)) }, "Copy link") : null,
        h("button", { class: "btn sm quiet", title: "Remove (frees the seat)", "aria-label": tt("Remove {email}", { email: m.email }), onclick: e => { const r = e.currentTarget.closest(".sxRow");
          r.replaceWith(h("div", { class: "sxRow sxAsk" }, h("div", { class: "sxL" }, h("b", {}, tt("Remove {email}? Their seat stops from next month.", { email: m.email }))), h("div", { class: "sxC" }, h("button", { class: "btn sm quiet", onclick: again }, "Keep"), h("button", { class: "btn sm danger", onclick: () => run("/remove/" + m.id, null, "Removed") }, "Remove")))); } }, "✕"))));
  }
  if (!w.members.length) list.append(h("div", { class: "sxRow" }, h("span", { class: "muted small" }, "Just you so far. Invite an editor or a client to work on your edits with you.")));
  b.append(list, h("p", { class: "small dim sxNote" }, "Payments aren't live in the app yet. A seat opens when you type the transaction number of the payment, and only then does the invite link work. Invited people can open it once Clyp is online (right now it runs on this Mac)."));
  // the two small windows (in the page, no browser pop-ups)
  const pop = (title, ...kids) => { const back = h("div", { class: "sxPopBack", onclick: e => { if (e.target === back) close(); } }), close = () => { back.remove(); removeEventListener("keydown", esc); }, esc = e => { if (e.key === "Escape") close(); };
    addEventListener("keydown", esc); back.append(h("div", { class: "sxPop", role: "dialog", "aria-label": title }, h("div", { class: "row" }, h("b", {}, title), h("span", { class: "spacer" }), h("button", { class: "btn sm quiet", "aria-label": "Close", onclick: () => close() }, "✕")), ...kids)); document.body.append(back); return close; };
  function invitePop() {
    const em = h("input", { type: "email", placeholder: "name@example.com", "data-notr": "" }), rl = h("select", {}, h("option", { value: "editor" }, "Can edit · open, fix and export your edits"), h("option", { value: "viewer" }, "Can view · watch and comment only"));
    const go = async () => { if (!em.value.trim()) return em.focus(); const x = await run("/invite", { email: em.value, role: rl.value }); if (x) { close(); const m = x.members.find(y => y.email === em.value.trim().toLowerCase()); if (m) setTimeout(() => payPop(m), 60); } };
    em.onkeydown = e => { if (e.key === "Enter") go(); };
    const close = pop("Invite members", h("label", { class: "sxLab" }, "Their email"), em, h("label", { class: "sxLab" }, "What they can do"), rl,
      h("div", { class: "wsBill" }, h("span", {}, "Adds 1 seat"), h("b", {}, tt("+{price} Ks / month", { price: ksOf(w.seat_price) }))),
      h("p", { class: "small muted" }, tt("Your extra each month goes from {from} Ks to {to} Ks. You pay for the seat next, then the invite link works.", { from: ksOf(w.seats.extra), to: ksOf(w.seats.extra + w.seat_price) })),
      h("div", { class: "row end" }, h("button", { class: "btn primary", onclick: go }, "Continue to payment")));
    setTimeout(() => em.focus(), 30);
  }
  function payPop(m) {
    let method = "KBZPay"; const ref = h("input", { placeholder: "e.g. 0123456789", "data-notr": "" }), say = h("p", { class: "small muted" });
    const seg = h("div", { class: "seg" }), paint = () => { seg.replaceChildren(...["KBZPay", "WavePay", "AYA Pay"].map(x => h("button", { class: method === x ? "on" : "", onclick: () => { method = x; paint(); } }, x))); say.textContent = tt("Send {price} Ks with {method}, then type the transaction number from the receipt.", { price: ksOf(w.seat_price), method }); };
    paint();
    const go = async () => { if (ref.value.trim().length < 4) return ref.focus(); const x = await run("/pay/" + m.id, { ref: ref.value, method }, "Seat paid. The invite link works now"); if (x) close(); };
    ref.onkeydown = e => { if (e.key === "Enter") go(); };
    const close = pop(tt("Pay for {email}'s seat", { email: m.email }), h("div", { class: "wsBill big" }, h("span", {}, "1 seat, monthly"), h("b", {}, tt("{price} Ks", { price: ksOf(w.seat_price) }))), seg, say,
      h("label", { class: "sxLab" }, "Transaction number"), ref, h("div", { class: "row end" }, h("button", { class: "btn primary", onclick: go }, "Open the seat")));
    setTimeout(() => ref.focus(), 30);
  }
}

// ---------- Speed and alerts
// ---------- AI and model (Jet 2026-12-13): which AI edits, its model and the effort. "they can set model so that if they want
// better quality they gonna swtih to better, if they want lower model they will"; "just do aniti gravity for now. sicne im using
// that free usage to edit free"; "model selection and effot mode swtich ... make sure it use the one we chose". Saved in the
// account prefs; both workers read them when each run starts. Picking an AI that isn't ready opens its connect steps.
let AIST = null, AIBUSY = false, AITEST = null;
async function aiLoad(again, fresh) {
  if (AIBUSY) return; AIBUSY = true;
  try { AIST = await api("/aurai/ai" + (fresh ? "?fresh=1" : "")); } catch (e) { AIST = { error: errText(e) }; }
  AIBUSY = false; if (setTab() === "ai") again();
}
const EFFORT = [["", "Auto"], ["low", "Low"], ["medium", "Medium"], ["high", "High"], ["xhigh", "Extra high"], ["max", "Max"]];
function setAI(b, again) {
  // Claude only (Jet 2026-12-13: "just put claude connect then"; Antigravity's free week ran out on the first step of a test edit)
  const pr = (ACC && ACC.prefs) || {}, c = AIST && AIST.claude;
  if (!AIST && !AIBUSY) aiLoad(again);
  // 1. connect Claude
  const conn = h("div", { class: "sxCard" });
  conn.append(stRow(tt("Claude Code"), !AIST ? tt("Checking…") : c && c.installed ? tt("Installed on this Mac. Edits use the Claude account it's signed in to.") : tt("Install Claude Code and sign in, then press Check again."),
    !AIST ? h("span", { class: "sxTag" }, tt("Checking…")) : c && c.installed ? h("span", { class: "sxTag ok" }, tt("Connected")) : h("a", { class: "btn sm", href: "https://claude.com/download", target: "_blank", rel: "noopener" }, tt("Get Claude"))));
  conn.append(stRow(tt("Test the connection"), AITEST ? (AITEST.busy ? tt("Asking it to say ok…") : AITEST.ok ? tt("Working. It answered in {n} s.", { n: AITEST.secs }) : tt("Didn't work: {why}", { why: AITEST.said })) : tt("A tiny test run, a few seconds."),
    h("button", { class: "btn sm quiet", onclick: () => aiLoad(again, true) }, tt("Check again")),
    h("button", { class: "btn sm", disabled: !!(AITEST && AITEST.busy), onclick: async () => { AITEST = { busy: true }; again(); try { AITEST = await api("/aurai/ai/test", { method: "POST", body: { ai: "claude" } }); } catch (e) { AITEST = { ok: false, said: errText(e) }; } if (setTab() === "ai") again(); } }, tt("Test"))));
  b.append(conn);
  // 2. model and effort
  // named and ordered as the Claude app shows them, read from Claude Code (aurai-api.js claudeModels), so a new version shows by itself
  const models = ((c && c.models && c.models.length) ? c.models : [{ id: "opus", name: "Opus" }, { id: "fable", name: "Fable" }, { id: "sonnet", name: "Sonnet" }, { id: "haiku", name: "Haiku" }]).map(m => [m.id, m.name]), cur = pr.model || "opus";
  const hint = { opus: tt("Opus: the smartest edits. Uses the most of your Claude plan and takes the longest."), fable: tt("Fable: one of Claude's models, the same one you can pick in the Claude app."), sonnet: tt("Sonnet: good edits, quicker, and lighter on your Claude plan."), haiku: tt("Haiku: the quickest and lightest on your plan. Simpler edits: best for drafts and small changes.") }[cur] || "";
  const ef = pr.effort || "";
  b.append(stCard(
    h("div", { class: "sxRow col" }, h("div", { class: "sxL" }, h("b", {}, tt("Model")), h("small", {}, tt("The same models as in the Claude app. A new version shows here by itself."))),
      h("div", { class: "sxC" }, h("div", { class: "seg" }, ...models.map(([k, n]) => h("button", { class: cur === k ? "on" : "", "aria-pressed": String(cur === k),
        onclick: async () => { if (k !== cur && await setPrefs({ model: k }, tt("Edits now use {n}", { n }))) again(); } }, n))),
      hint ? h("div", { class: "hint aiHint" }, hint) : null)),
    h("div", { class: "sxRow col" }, h("div", { class: "sxL" }, h("b", {}, tt("Effort")), h("small", {}, tt("How hard it thinks on each step. Higher is more careful but slower and uses more of your plan."))),
      h("div", { class: "sxC" }, h("div", { class: "seg" }, ...EFFORT.map(([k, n]) => h("button", { class: ef === k ? "on" : "", "aria-pressed": String(ef === k),
        onclick: async () => { if (k !== ef && await setPrefs({ effort: k }, k ? tt("Effort: {n}", { n: tt(n) }) : tt("Effort: Auto"))) again(); } }, tt(n)))),
      h("div", { class: "hint aiHint" }, ef ? tt("Every step uses {n} effort.", { n: tt(EFFORT.find(x => x[0] === ef)[1]).toLowerCase() }) : tt("Auto: the AI picks its own effort for each step."))))));
}

function setAlerts(b, again) {
  const pr = (ACC && ACC.prefs) || { parallel: 1, sound: false };
  b.append(stCard(
    stRow("Edits at once", "1 keeps the Mac quiet. Claude builds this many videos at the same time.", h("div", { class: "sxPills" }, ...[1, 2, 3].map(n => h("button", { "aria-pressed": String(pr.parallel === n), onclick: async () => { if (await setPrefs({ parallel: n }, tt("{n} at once", { n }))) again(); } }, String(n))))),
    stRow("Alert when an edit is ready", "A Mac notification when a stage is ready for you, when Claude has a question, or when something goes wrong.",
      stSw(CFG.notify !== false, "Alert when an edit is ready", async () => { const on = CFG.notify === false; if (await setCfg({ notify: on }, on ? "You'll get an alert when an edit is ready" : "Alerts off")) again(); })),
    stRow("Play a sound", "A soft chime in Clyp when a video is waiting on you.",
      stSw(!!pr.sound, "Play a sound when an edit is ready", async () => { const on = !pr.sound; if (await setPrefs({ sound: on }, on ? "Sound on" : "Sound off")) { if (on && window.auraiChime) window.auraiChime(); again(); } }))));
}

// ---------- Language and transcription
function setLanguage(b, again) {
  const appLang = window.auraiLang ? window.auraiLang() : "en", tr = CFG.transcriber || "elevenlabs";
  const lang = CFG.language || "en", known = LANGS.some(l => l[0] === lang);
  const code = h("input", { class: "langCode", maxlength: 2, placeholder: "e.g. ga", value: known ? "" : lang, spellcheck: "false" });
  const other = h("div", { class: "row" + (known ? " hidden" : ""), style: { marginTop: "8px" } }, h("span", { class: "small muted" }, "Two-letter language code"), code,
    h("button", { class: "btn sm", onclick: async () => { const c = code.value.trim().toLowerCase(); if (!/^[a-z]{2}$/.test(c)) { code.focus(); return toast("Type the two-letter code (ISO 639-1), like ga for Irish"); } if (await setCfg({ language: c }, "Language saved")) again(); } }, "Save"));
  const sel = h("select", { onchange: async e => { if (e.target.value === "_other") { other.classList.remove("hidden"); code.focus(); return; } other.classList.add("hidden"); if (await setCfg({ language: e.target.value }, "Language saved")) again(); } },
    ...LANGS.map(([k, n]) => h("option", { value: k, selected: k === lang }, k === "en" ? "English (the default)" : n)), h("option", { value: "_other", selected: !known }, known ? "Another language…" : `Another language (${lang})`));
  b.append(stCard(
    // one language per account (Jet 2026-11-09): Myanmar turns the app's words and the videos Burmese
    stRow("App language", "The language of Clyp and of your videos. Myanmar shows the app in Myanmar, and Claude transcribes, captions and writes your hook and on-screen words in Burmese.",
      h("div", { class: "seg langSeg" }, ...[["en", "English"], ["my", "မြန်မာ"]].map(([k, n]) => h("button", { class: appLang === k ? "on" : "", lang: k, "data-notr": "", onclick: () => { if (k !== appLang && window.setAuraiLang) window.setAuraiLang(k); } }, n)))),
    h("div", { class: "sxRow col" }, h("div", { class: "sxL" }, h("b", {}, "Language you speak"), h("small", {}, "Telling the transcriber gets the words right. “Detect it” works for most videos, but pick the language if a transcript comes back in the wrong one.")), h("div", { class: "sxC" }, sel), other),
    h("div", { class: "sxRow col" }, h("div", { class: "sxL" }, h("b", {}, "Transcription"), h("small", {}, "Claude cuts on the words, so the transcript decides how clean the cut is.")),
      h("div", { class: "sxC" }, h("div", { class: "seg" }, ...[["elevenlabs", "ElevenLabs"], ["local", "On this computer (free)"]].map(([k, n]) => h("button", { class: tr === k ? "on" : "", onclick: async () => { if (k !== tr && await setCfg({ transcriber: k }, k === "local" ? "Transcribing on this computer from now on" : "Transcribing with ElevenLabs from now on")) again(); } }, n)))),
      h("div", { class: "hint" }, trHint(tr)))));
}

// ---------- Folders (paste a path; the Mac's folder picker for music)
function setFolders(b, again) {
  const folder = (key, title, sub, shown, opts = {}) => {
    const cur0 = CFG[key] || "", inp = h("input", { value: cur0, placeholder: "Paste a folder path, e.g. " + (opts.eg || "~/Music/Edit Studio"), spellcheck: "false" });
    const save = async () => { const val = inp.value.trim(); if (val === cur0) return toast("No change to save"); if (await setCfg({ [key]: val || null }, val ? title + " saved" : title + ": back to the default")) { if (val) FROM_SETUP.delete(key); again(); } };
    const setupOwned = !!cur0 && FROM_SETUP.has(key);           // Clear can't forget a folder creator setup saved: say where it comes from instead
    const warn = opts.warn || ((CFG.missing || []).includes(key) ? MISSING_DIR : null);       // a folder that isn't there (a typo, a drive not plugged in)
    inp.onkeydown = e => { if (e.key === "Enter") save(); };
    return h("div", { class: "sxRow col fold" }, h("div", { class: "row", style: { gap: "8px", width: "100%" } }, h("b", {}, title), h("span", { class: "spacer" }), shown ? h("span", { class: "small dim fpath", title: shown }, "‎" + shown) : h("span", { class: "small dim" }, opts.none || "Not set")),
      h("small", { class: "muted" }, sub), warn ? h("div", { class: "small fwarn", style: { color: "var(--warn)" } }, "⚠ " + warn) : null,
      h("div", { class: "paths", style: { marginTop: 0, width: "100%" } }, inp, opts.pick || null, h("button", { class: "btn", onclick: e => busy(e.currentTarget, "Saving…", save, true) }, "Save"),
        cur0 && !setupOwned ? h("button", { class: "btn quiet", title: "Forget this folder here (a folder from your creator setup, if any, is used instead)", onclick: async () => {
          if (!await setCfg({ [key]: null }, title + ": back to the default")) return; if (CFG[key]) { FROM_SETUP.add(key); toast(`${title}: using the folder from your creator setup (${CFG[key]})` + ((CFG.missing || []).includes(key) ? ". " + MISSING_DIR : ""), 7000); } again(); } }, "Clear") : null),
      setupOwned ? h("div", { class: "small dim" }, "From your creator setup. To use another folder, paste it here and press Save.") : null);
  };
  const musicPick = h("button", { class: "btn", onclick: e => busy(e.currentTarget, "Choose in the window…", async () => { const r = await api("/api/music/folder", { method: "POST" }); if (r.dir) { CFG.music_dir = r.dir; toast("Music folder set"); again(); } }, true) }, "Choose…");
  b.append(h("p", { class: "sxIntro" }, "Paste a folder's path (in Finder: right-click it, hold Option, Copy “…” as Pathname)."), stCard(
    folder("music_dir", "Music", "Songs Claude picks from for your edits, and the ones you choose from on The look.", CFG.music_dir, { pick: musicPick, none: "No music folder yet: edits have no music" }),
    folder("sfx_dir", "Sound effects", "Your sound-effects pack (whooshes, pops, clicks). If you change it, tell Claude in the chat so it learns which sound is which.", CFG.sfx_dir, { none: "No sound effects folder yet", eg: "~/Music/Sound effects" }),
    folder("uploads_dir", "Uploads", "Videos are used where they are on your computer. Only one that can't be found is copied here.", CFG.uploads || CFG.uploads_dir, { warn: CFG.uploadsError, none: "The Studio's own folder", eg: "~/Movies/Edit Studio uploads" }),
    folder("media_dir", "Media drive", "Where Claude keeps the heavy working footage for each video (the cut footage and camera layers for the build). A drive with plenty of space is best. Empty = inside each video's own Studio folder. The small playback copy always stays in the video's folder.", CFG.media_dir, { none: "Inside each video's folder", eg: "/Volumes/Your Drive/Edit Studio media" })));
}

// ---------- Safe zones
function setZones(b) {
  const zones = new Set(CFG.safe_zones || ["instagram"]);
  b.append(h("p", { class: "sxIntro" }, "The Look stage can show these apps' buttons and captions over your video, so your hook and captions stay clear of them."),
    stCard(...ZONE_NAMES.map(([k, n]) => stRow(n, null, stSw(zones.has(k), n, async e => {
      const btn = e.currentTarget, on = !zones.has(k), next = ZONE_NAMES.map(z => z[0]).filter(z => z === k ? on : zones.has(z));
      if (await setCfg({ safe_zones: next }, "Safe zones saved")) { zones.clear(); next.forEach(z => zones.add(z)); btn.classList.toggle("on", on); btn.setAttribute("aria-checked", String(on)); } })))));
}

// ---------- 1. style
let galleryTab = null, galleryFor = null;            // "short" | "long" | "caption" on Style; null = the tab that holds this video's style
// which Style tab a template sits in. Clips from a long video aren't in the gallery: clipping happens in the chat.
// A saved style ("mine") goes with the template it was saved from.
// AI animation (Jet 2026-12-03: "a specific place for ai animation for both lf and sf"): these Clyp styles live on their own
// tab with Full Visual (clyp-keyframes.js) and the Wanted Reel / Motion Studio cards (clyp-anim.js)
const ANIM_STYLES = new Set(["explainer-studio"]);
const GAL_TABS = [["short", "Short-form templates", "Vertical reels, Shorts and TikToks"], ["long", "Long-form templates", "Horizontal YouTube videos"], ["anim", "AI animation", "Animated videos, short-form and long-form"], ["caption", "Caption templates", "Captions only, on your footage as it is"]];
// on the AI animation tab: short-form (vertical) and long-form (horizontal) sections
const animLong = s => { const b = s.mine ? CAT.styles.find(x => x.id === s.base) || s : s; return b.kind === "long" || b.aspect === "16:9"; };
function tabOf(s) {
  if (!s) return null;
  const b = s.mine ? CAT.styles.find(x => x.id === s.base) || {} : s;
  if (b.kind === "caption") return "caption";
  if (b.kind === "clips") return null;
  if (ANIM_STYLES.has(b.id)) return "anim";      // the AI animation tab (clyp-anim.js, 2026-12-03)
  return b.kind === "long" || (b.aspect === "16:9" && b.kind !== "caption") ? "long" : "short";
}
// a style with no picture: its initials, without the little words ("Clips from a Call" = CC, not "Cf")
const glyphOf = n => String(n || "").split(/\s+/).filter(w => w && !/^(a|an|the|of|from|and|or|to|in|on|for|with|by|vs|my|your)$/i.test(w)).map(w => w[0].toUpperCase()).join("").slice(0, 2) || "?";
// a template's sample plays on its card while the pointer is on it: one at a time, over the still, which shows until it is really playing
let clip = null, clipAgain = null;                 // clipAgain: the card just clicked (the gallery redraws under the pointer, so its clip carries on)
const stopClip = () => { if (clip) { clearTimeout(clip.t); clip.v.pause(); clip.v.remove(); clip = null; } };
function playClip(card, src) {
  if (clip && clip.card === card) return;
  stopClip(); if (!src || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const v = h("video", { src, loop: true, playsinline: true, preload: "auto", "aria-hidden": "true", onplaying: () => v.classList.add("on") }); v.muted = true;
  // over the whole card on a tall card, so the whole frame shows: the card's picture is a crop of it. A wide card's picture already has the clip's shape
  clip = { card, v, t: setTimeout(() => { (card.classList.contains("wideCard") ? $(".art", card) : card).append(v); v.play().catch(() => {}); }, 120) };      // a pointer only passing over starts nothing
}
function rStyle(v) {
  const w = h("div", { class: "wrap" }), r = rec(), sug = P.suggest || {};
  if (galleryFor !== cur.id) { galleryTab = null; galleryFor = cur.id; }
  const isCapT = s => s.kind === "caption", curS = CAT.styles.find(s => s.id === (CH.style || r)), tab = galleryTab || tabOf(curS) || "short";
  w.append(h("h1", { html: "Pick a <em>style</em>" }), h("p", { class: "sub" }, "Short-form and long-form templates are full edits: layout, captions, graphics and sound. A caption template adds captions only, to your footage as it is. Hover one to see it move. Claude recommends one for this video; you can choose any."));
  // three tabs: Short-form templates (vertical reels), Long-form templates (horizontal YouTube edits) and Caption templates (captions
  // only on the creator's own footage; their captions are also chips on The look, so any template can use them)
  const nOf = k => CAT.styles.filter(s => tabOf(s) === k).length + (k === "anim" ? window.clypAnimExtra || 0 : 0);
  w.append(h("div", { class: "galTabs", role: "tablist" }, ...GAL_TABS.filter(([k]) => !(window.clypOff && window.clypOff("tab:" + k))).map(([k, n, t]) =>
    h("button", { class: "galTab" + (tab === k ? " on" : ""), role: "tab", "aria-selected": String(tab === k), onclick: () => { galleryTab = k; render(); } }, h("b", {}, n), h("small", {}, `${nOf(k)} · ${tt(t)}`)))));
  const pj = P.jobs.prep || {};
  if (!P.suggest && noClaude()) w.append(connectHint());
  else if (!P.suggest && pj.status !== "failed") w.append(h("div", { class: "banner blue claudeDep" }, h("div", { class: "spin" }), h("div", { class: "grow" }, h("b", {}, "Claude is watching your video"), h("div", { class: "small muted" }, prepStep() ? prepStep() + "…" : "Its recommendation appears here. You can pick a style now."),
    prepProg(""))));
  else if (r) { const S = CAT.styles.find(s => s.id === r) || { name: r }; w.append(h("div", { class: "banner recPick", role: "button", tabindex: "0", title: "Use this style and show it below",
      // Jet 2026-11-12 "i cant click the claude recommend": the banner picks Claude's style (the same as clicking its card), switching to its tab and scrolling to it
      onclick: e => { if (e.target.closest("button, a")) return; const k = tabOf(S); const find = () => $(`.scard[data-sid="${r}"]`), flash = () => { const c = find(); if (!c) return; c.scrollIntoView({ block: "center", behavior: "smooth" }); c.classList.remove("recFlash"); void c.offsetWidth; c.classList.add("recFlash"); };
        const show = () => { const c = find(); if (!c) return; if (CH.style !== r) { c.click(); setTimeout(flash, 80); } else flash(); };
        if (k && k !== tab) { galleryTab = k; render(); setTimeout(show, 60); } else show(); },
      onkeydown: e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.currentTarget.click(); } } }, h("div", { class: "grow" }, h("b", {}, `Claude recommends ${S.name}`), h("div", { class: "small muted" }, (sug.recommended[0].why || "") + (sug.detected ? " · " + tt("Heard: {1}", { 1: sug.detected }) : "")),
      S.needsSetup && S.installed ? h("div", { class: "small", style: { marginTop: "4px" } }, "First time with this style: Claude asks a few questions in the Claude chat before it edits.") : null), CH.style && CH.style !== r ? h("button", { class: "btn sm", onclick: () => { CH.style = r; CH.mix = (CH.mix || []).filter(m => m.style !== r); syncLookToMix(); save(); render(); } }, "Use it") : null)); }
  if ((CH.style || rec()) && !isCapT(styleOf()) && !styleOf().clone && tab !== "caption" && tabOf(styleOf()) === tab) w.append(mixShown() ? mixCard() : h("div", { style: { margin: "0 0 6px" } }, h("a", { href: "#", class: "small", onclick: e => { e.preventDefault(); addMix(); } }, "+ Mix in parts of another style")));
  w.append(kitStageRow());      // which brand kit this video uses (shown once there's more than one)
  // trial reels (right under Claude's recommendation, not below the whole gallery): only when Claude heard two or more hooks (or they're already on, so they can be turned off), never for long-form
  const hooks = sug.hooks || [], t = h("div", { class: "card trial" });
  const allHooks = () => hooks.map(x => x.id), hookOn = id => !CH.hooks || !CH.hooks.length || CH.hooks.includes(id);     // no list (or an empty one) = every hook
  const sw = h("input", { type: "checkbox", checked: !!CH.trialReels, onchange: e => { CH.trialReels = e.target.checked; if (CH.trialReels && !(CH.hooks && CH.hooks.length) && hooks.length) CH.hooks = allHooks(); save(); render(); } });
  t.append(h("div", { class: "row" }, h("label", { class: "switch" }, sw, h("i"), "Trial reels"), h("span", { class: "muted small" }, "One version per hook: same body, slightly different graphics. Post them as Instagram trial reels and keep the winner.")));
  if (P.suggest) {
    if (hooks.length > 1) {
      t.append(h("div", { class: "hint", style: { margin: "10px 0 4px" } }, `Claude heard ${hooks.length} hooks in this take${sug.trialSuggested ? " and suggests trial reels" : ""}. Untick any you don't want.`));
      for (const hk of hooks) t.append(h("label", { class: "hook" }, h("input", { type: "checkbox", disabled: !CH.trialReels, checked: hookOn(hk.id), onchange: e => { const s = new Set(CH.hooks && CH.hooks.length ? CH.hooks : allHooks()); e.target.checked ? s.add(hk.id) : s.delete(hk.id);
          if (!s.size) { e.target.checked = true; return toast("Keep at least one hook, or turn Trial reels off"); } CH.hooks = allHooks().filter(x => s.has(x)); save(); } }),
        h("div", {}, h("div", {}, `“${hk.text}”`), h("div", { class: "small dim" }, `${fmt(hk.t0)}${hk.note ? " · " + hk.note : ""}${hk.rank ? " · Claude's #" + hk.rank : ""}`))));
    } else t.append(h("div", { class: "hint" }, "Claude heard one hook in this take. To use trial reels, record two or three different opening lines at the start."));
  }
  if ((hooks.length > 1 || CH.trialReels) && !isLong() && !isCapT(styleOf())) w.append(t);
  if (tab === "caption") w.append(h("p", { class: "small muted", style: { margin: "4px 0 2px" } }, "Just want captions? Pick one: Claude transcribes, tightens the cut if you want, and adds the captions. No B-roll, graphics, hook or music; your footage isn't graded, cropped or zoomed."));
  const shapeNo = s => { const a = P.media && P.media.aspect, b = s.mine ? CAT.styles.find(x => x.id === s.base) || s : s, sa = s.aspect || b.aspect;     // a saved style has its template's shape
    if (sa === "16:9" && a && a !== "16:9") return `${s.name} needs a horizontal video, with room either side of your head. This one is ${a === "9:16" ? "vertical" : "square"}.`;
    if (sa === "9:16" && a && a !== "9:16") return `${s.name} needs a vertical video${b.clone ? " filmed on a locked tripod" : ""}. This one is ${a === "16:9" ? "horizontal" : "square"}.`;
    return ""; };
  const nowStyle = CH.style || r, chatStart = s => s.startInChat && nowStyle !== s.id ? s.startInChat : "";     // a vlog made from the chat opens here with its style already set
  const groups = tab === "caption" ? [["caption", "Caption templates"]] : tab === "anim" ? [["mine", "Your styles"], ["anim-sf", "Short-form AI animation"], ["anim-lf", "Long-form AI animation"]]
    : [["mine", "Your styles"], [tab === "long" ? "long" : "reel", tab === "long" ? "Long-form templates" : "Short-form templates"]];
  for (const [k, label] of groups) {
    const ss = CAT.styles.filter(s => tabOf(s) === tab && (k === "anim-sf" ? !s.mine && !animLong(s) : k === "anim-lf" ? !s.mine && animLong(s) : s.kind === k));
    if (!ss.length && !/^anim-/.test(k)) continue;     // the two AI animation sections always show: clyp-keyframes.js / clyp-anim.js add their cards there
    if (groups.length > 1) w.append(h("h3", /^anim-/.test(k) ? { "data-anim": k.slice(5) } : {}, label));
    const g = h("div", { class: "styleGrid" + (ss.length && ss.every(s => s.thumbWide) ? " wide" : ""), ...(/^anim-/.test(k) ? { "data-anim": k.slice(5) } : {}) });      // 16:9 templates get wide cards
    for (const s of ss) {
      const on = (CH.style || r) === s.id, isRec = s.id === r;
      const setup = s.needsSetup && s.installed && !s.chatOnly;      // its setup has never run: the first edit starts with a few questions in the chat
      const noShape = shapeNo(s), inChat = s.chatOnly || chatStart(s);
      const card = h("div", { "data-sid": s.id, class: ["scard", s.thumbWide ? "wideCard" : "", on ? "on" : "", s.installed && !inChat && !noShape ? "" : "off"].join(" "), title: inChat || noShape || (s.installed ? (setup ? "First time with this style: Claude asks a few questions in the chat (your fonts, colours, sounds) before it edits" : "") : "This style's skill isn't installed"),
        onmouseenter: e => playClip(e.currentTarget, s.video), onmouseleave: stopClip,
        onclick: () => { if (inChat) return toast(inChat, 7000); if (!s.installed) return toast(`Install the ${s.id} skill to use this style`); if (noShape) return toast(noShape, 7000); CH.style = s.id; CH.mix = (CH.mix || []).filter(m => m.style !== s.id); if (s.mine) useMyStyle(s); else syncLookToMix(); save(); clipAgain = s.id; render();
          if (setup) toast(`First time with ${s.name}: Claude asks a few questions in the Claude chat before it edits.`, 5000); } },
        s.thumb ? h("div", { class: "art" + (s.thumbWide ? " wide" : ""), style: { backgroundImage: `url(${s.thumbWide || s.thumb})` } }, setup ? h("span", { class: "setupTag" }, "First time: a few questions in the chat") : null)
          : h("div", { class: "art glyph" }, h("span", {}, glyphOf(s.name)), setup ? h("span", { class: "setupTag" }, "First time: a few questions in the chat") : null),
        inChat ? h("span", { class: "badge grey" }, s.chatLabel || "Chat only") : noShape ? h("span", { class: "badge grey" }, /needs a vertical/.test(noShape) ? "Vertical videos" : "Horizontal videos") : isRec ? h("span", { class: "badge" }, "Recommended") : (!s.installed ? h("span", { class: "badge grey" }, "Not installed") : (s.mine ? h("span", { class: "badge mine" }, "Yours") : null)),
        h("div", { class: "sb" }, h("div", { class: "sn" }, s.name), h("div", { class: "sd" }, s.blurb), h("div", { class: "lays" }, ...(isCapT(s) ? [h("i", {}, s.aspect === "16:9" ? "16:9" : "9:16"), h("i", {}, "Captions only")] : s.layouts.map(l => h("i", {}, layName(l, cuBase(s)))))), cuRoomTag(s)));
      g.append(card);
      if (clipAgain === s.id) { clipAgain = null; clip = null; playClip(card, s.video); }
    }
    w.append(g);
  }
  // clipping a long video isn't a template: it happens in the chat (Claude finds the moments, every clip comes back as one batch)
  if (tab !== "caption") w.append(h("div", { class: "hint clipsHint" }, h("b", {}, "Turning a long video into clips? "), "That happens in the Claude chat, not here: attach the video (or paste its YouTube link) and say “clip this video”. Claude finds the best moments, you pick, and every clip comes back in Edit Review as one batch."));
  if (P.project.batch) w.append(h("div", { class: "row", style: { marginTop: "16px" } }, batchBtn()));
  v.append(w);
}

// ---------- 2. rough cut
const UNDO = {};                                   // project -> {past, fut}: snapshots of the cut choices, for ⌘Z / ⇧⌘Z
function mergeK(K, join = 0) { K = K.filter(k => k[1] - k[0] > 0.0005).map(k => [...k]).sort((a, b) => a[0] - b[0]); const M = []; for (const [a, b] of K) { if (M.length && a <= M[M.length - 1][1] + join) M[M.length - 1][1] = Math.max(M[M.length - 1][1], b); else M.push([a, b]); } return M; }
function finalKeeps() {
  const c = CH.cut || {}, sp = c.speed || "fast", fl = c.fillers === undefined ? true : c.fillers, D = P.cut.duration;
  let K = mergeK([...(P.cut.variants[`${sp}|${fl ? 1 : 0}`] || P.cut.variants["fast|1"]).keeps, ...(c.restore || []).map(([s, e]) => [Math.max(0, s - .04), Math.min(D, e + .04)])]);
  for (const [s, e] of c.remove || []) K = K.flatMap(([a, b]) => e <= a || s >= b ? [[a, b]] : [...(s > a ? [[a, s]] : []), ...(e < b ? [[e, b]] : [])]);
  return K.filter(k => k[1] - k[0] >= 0.06);
}
const inK = (K, t) => { let lo = 0, hi = K.length - 1; while (lo <= hi) { const m = (lo + hi) >> 1; if (t < K[m][0]) hi = m - 1; else if (t >= K[m][1]) lo = m + 1; else return m; } return -1; };
const toCut = (K, t) => { let acc = 0; for (const [a, b] of K) { if (t < a) return acc; if (t < b) return acc + t - a; acc += b - a; } return acc; };
// A player for a cut that plays it seamlessly: two copies of the video take turns, the idle one already waiting at the next
// keep's in-point, so a cut is a swap instead of a seek. Scrub bar with the cuts marked, restart, -5 s / +5 s, keyboard.
function cutPlayer(src, getK, D, onTick, start) {
  const mk = () => h("video", { src, preload: "auto", playsinline: true, class: "pv" });
  start = start || {};
  let act = mk(), idle = mk(), mode = start.mode === "orig" ? "orig" : "cut", playing = false, idleFor = null; act.classList.add("on");
  const total = () => mode === "cut" ? getK().reduce((a, k) => a + k[1] - k[0], 0) : D;
  const toSrc = x => { if (mode !== "cut") return x; const K = getK(); let acc = 0; for (const [a, b] of K) { if (x < acc + (b - a)) return a + (x - acc); acc += b - a; } return K.length ? K[K.length - 1][1] - 0.05 : 0; };
  const pos = () => mode === "cut" ? toCut(getK(), act.currentTime) : act.currentTime;
  const cue = i => { const K = getK(); if (i < K.length) { if (idleFor !== i) { idle.currentTime = K[i][0]; idleFor = i; } } else idleFor = null; };
  function seekSrc(t) {
    const K = getK(); t = Math.max(0, Math.min(D - 0.05, t));
    if (mode === "cut" && K.length) { let i = inK(K, t); if (i < 0) { i = K.findIndex(k => k[0] > t); if (i < 0) { i = K.length - 1; t = K[i][1] - 0.05; } else t = K[i][0]; } act.currentTime = t; idleFor = null; cue(i + 1); }
    else act.currentTime = t;
  }
  const playB = h("button", { class: "play", title: "Play / pause (space)" }, "▶");
  function play() { if (mode === "cut") { const K = getK(); if (!K.length) return; if (pos() >= total() - 0.06) seekSrc(K[0][0]); else if (inK(K, act.currentTime) < 0) seekSrc(act.currentTime); } act.play(); playing = true; playB.textContent = "❚❚"; }
  function pause() { act.pause(); idle.pause(); playing = false; playB.textContent = "▶"; }
  playB.onclick = () => playing ? pause() : play();
  function swapTo(i) { const old = act; act = idle; idle = old; act.play(); old.pause(); act.classList.add("on"); old.classList.remove("on"); idleFor = null; cue(i + 1); }
  function tick() {
    const K = getK();
    if (playing && mode === "cut" && K.length) {
      const t = act.currentTime, i = inK(K, t);
      if (i < 0) { const n = K.findIndex(k => k[0] > t); if (n < 0) pause(); else if (idleFor === n && idle.readyState >= 2 && !idle.seeking) swapTo(n); else { act.currentTime = K[n][0]; idleFor = null; cue(n + 1); } }
      else if (t >= K[i][1] - 0.03) { if (i + 1 >= K.length) pause(); else if (idleFor === i + 1 && idle.readyState >= 2 && !idle.seeking) swapTo(i + 1); else { act.currentTime = K[i + 1][0]; idleFor = null; cue(i + 2); } }
      else if (idleFor !== i + 1) cue(i + 1);
    }
    if (playing && act.ended) pause();
    const p = pos(), T = total() || 1, f = Math.min(100, p / T * 100); tEl.textContent = `${fmt(p)} / ${fmt(T)}`; fillEl.style.width = f + "%"; head.style.left = f + "%";
    onTick && onTick(act.currentTime, playing);
  }
  const bar = h("div", { class: "scrub", title: "Drag to scrub" }), track = h("div", { class: "strack" }), fillEl = h("div", { class: "sfill" }), marks = h("div", { class: "smarks" }), head = h("div", { class: "shead" });
  track.append(fillEl, marks); bar.append(track, head);
  const scrubTo = e => { const r = bar.getBoundingClientRect(), x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)); seekSrc(toSrc(x * total())); tick(); };
  bar.onpointerdown = e => { const was = playing; pause(); bar.setPointerCapture(e.pointerId); scrubTo(e); bar.onpointermove = scrubTo; bar.onpointerup = () => { bar.onpointermove = null; if (was) play(); }; };
  function redraw() {
    marks.innerHTML = ""; idleFor = null; const K = getK(), T = total() || 1;
    if (mode === "cut") { let acc = 0; K.slice(0, -1).forEach(([a, b]) => { acc += b - a; marks.append(h("i", { class: "cutmark", style: { left: acc / T * 100 + "%" } })); }); }
    else { let prev = 0; for (const [a, b] of [...K, [D, D]]) { if (a > prev) marks.append(h("b", { class: "cutzone", style: { left: prev / T * 100 + "%", width: (a - prev) / T * 100 + "%" } })); prev = b; } }
  }
  const tEl = h("span", { class: "t" });
  const btn = (txt, title, fn) => h("button", { class: "tbtn", title, onclick: fn }, txt);
  const modeSeg = h("div", { class: "seg" }, ...[["cut", "The cut"], ["orig", "Original"]].map(([k, n]) => h("button", { class: k === mode ? "on" : "", onclick: e => { const t = act.currentTime, was = playing; pause(); mode = k; $$("button", modeSeg).forEach(b => b.classList.toggle("on", b === e.target)); seekSrc(t); redraw(); if (was) play(); } }, n)));
  const back = () => seekSrc(toSrc(Math.max(0, pos() - 5))), fwd = () => seekSrc(toSrc(Math.min(total() - 0.1, pos() + 5)));
  const vbox = h("div", { class: "vbox" }, act, idle); videoWait(act, vbox);
  const el = h("div", { class: "cplayer" }, vbox, bar,
    h("div", { class: "transport" }, btn("⏮", "Back to the start (Home)", () => seekSrc(mode === "cut" ? (getK()[0] || [0])[0] : 0)), btn("↺ 5", "Back 5 seconds (←)", back), playB, btn("5 ↻", "Forward 5 seconds (→)", fwd), modeSeg, h("div", { class: "spacer" }), tEl));
  // the chief reads this when Jet sends a message (chief.js playhead(), Jet 2026-12-05 "at 11 seconds, fix that"): the time on
  // this player's own clock (the cut's, not the recording's), so "at 0:11" means what he saw at 0:11
  window.ClypPlayhead = { el, t: () => pos(), d: () => total(), label: () => mode === "cut" ? "rough cut" : "original recording", playing: () => playing };
  window._keys = e => {                                   // space play/pause, arrows and J/L skip, Home restart
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName) || e.metaKey || e.ctrlKey || e.altKey || $(".askBg")) return;
    if (e.key === " " || e.key === "k" || e.key === "K") { e.preventDefault(); playing ? pause() : play(); }
    else if (e.key === "ArrowLeft" || e.key === "j" || e.key === "J") { e.preventDefault(); back(); }
    else if (e.key === "ArrowRight" || e.key === "l" || e.key === "L") { e.preventDefault(); fwd(); }
    else if (e.key === "Home") { e.preventDefault(); seekSrc(mode === "cut" ? (getK()[0] || [0])[0] : 0); }
  };
  document.addEventListener("keydown", window._keys);
  act.addEventListener("loadedmetadata", () => { seekSrc(start.t != null ? start.t : mode === "cut" && getK()[0] ? getK()[0][0] : 0); redraw(); }, { once: true });
  return { el, seekSrc, tick, redraw, pause, now: () => act.currentTime, mode: () => mode, playing: () => playing };
}
// The fine cut (Jet 2026-11-10: "the little timeline section just for cut ... cut mili sec that might not be seen on text"; then
// "just make it like drag in out, just the way we do in our timeline ... click the cut button or use short cut and drag with my
// own hand to drag back or add"; "make original work on timeline as well"). A close-up timeline under the player, drawn like
// the Preview timeline: a ruler, the words, and each kept part as a clip with its sound inside. It follows the player's switch:
//   The cut   the edit as it plays: only the clips, end to end, on the cut's own clock. Drag an edge in to cut more, out to bring
//             back what was cut there (the clips after it move along, like a ripple trim)
//   Original  the whole recording: the clips where they are and the cut parts as empty dashed slots you can click and put back
// Split a clip at the playhead (⌘B / S / Split). Pick a clip (or a cut part) and cut it (⌫) or put it back. Zoom − slider + Fit
// (⌘+ ⌘−, pinch). Every change is a normal cut choice (C.remove / C.restore, undo-able); cutOut / putBack land it to the frame.
const WAVE = {};                                   // project -> {pk: Float32Array peaks per 10 ms} (decoded once from proxy.mp4)
function fineCut(o) {                              // o: {id, src, D, fps, words, getK, seek, now, playing, mode, ro, cutOut, putBack, undo, redo}
  const D = o.D, GRAB = 7, RUL = 18, WRD = 15, LANE_PAD = 6, G = 0.06;
  const SK = "clyp.splits." + o.id; let splits = []; try { splits = JSON.parse(localStorage.getItem(SK) || "[]").filter(x => typeof x === "number"); } catch {}
  const keepSplits = () => { try { localStorage.setItem(SK, JSON.stringify(splits)); } catch {} };
  let a = 0, w = Math.min(8, D), sel = null, drag = null, lastT = -1, lastMode = null, dirty = true;
  const r3 = t => Math.round(t * 1000) / 1000, FPS = o.fps > 0 ? o.fps : 0, sn = t => r3(FPS ? Math.round(t * FPS) / FPS : t);   // the build cuts on whole frames (studio_cut.py): so does this
  const cv = h("canvas", { class: "fcCv" }), lab = h("span", { class: "fcLen notr" });
  const icon = (d, s = 15) => `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const uB = h("button", { class: "fcIco", type: "button", title: "Undo (⌘Z)", "aria-label": "Undo", onclick: () => o.undo(), html: icon('<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>', 16) });
  const rB = h("button", { class: "fcIco", type: "button", title: "Redo (⇧⌘Z)", "aria-label": "Redo", onclick: () => o.redo(), html: icon('<path d="m15 14 5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/>', 16) });
  const splitB = h("button", { class: "fcTool", type: "button", title: "Split at the playhead (⌘B)", onclick: () => split() }, h("span", { html: icon('<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M20 4 8.12 15.88M14.47 14.48 20 20M8.12 8.12 12 12"/>') }), "Split");
  const cutB = h("button", { class: "fcTool fcCut", type: "button", onclick: () => cutSel() }, "Cut this part");
  const backB = h("button", { class: "fcTool", type: "button", onclick: () => backSel() }, "Put it back");
  const zs = h("input", { type: "range", min: 0, max: 1000, value: 0, "aria-label": "Zoom", class: "fcZs" });
  const zOut = h("button", { class: "fcIco", type: "button", title: "Zoom out (−)", "aria-label": "Zoom out", onclick: () => zoomBy(1 / 1.6), html: icon('<path d="M5 12h14"/>', 13) });
  const zIn = h("button", { class: "fcIco", type: "button", title: "Zoom in (+)", "aria-label": "Zoom in", onclick: () => zoomBy(1.6), html: icon('<path d="M12 5v14M5 12h14"/>', 13) });
  const fitB = h("button", { class: "fcIco fcFit", type: "button", title: "Show the whole video", onclick: () => { a = 0; w = U(); clampView(); } }, "Fit");
  const el = h("div", { class: "fine" + (o.ro ? " ro" : "") }, h("div", { class: "fcBox" }, cv),
    h("div", { class: "fcBar" }, o.ro ? null : h("span", { class: "fcUndo" }, uB, rB), o.ro ? null : splitB, h("span", { class: "fcPick" }, lab, backB, cutB), h("span", { class: "spacer" }), h("span", { class: "fcZoom" }, zOut, zs, zIn), fitB));
  // ---- the parts (all in the recording's own seconds): clips = kept parts cut at the split points; gaps = what is cut out
  const K0 = () => o.getK();
  const clipsOf = K => { const out = []; for (const [s, e] of K) { let p = s; for (const x of splits.filter(x => x > s + 0.03 && x < e - 0.03).sort((m, n) => m - n)) { out.push([p, x]); p = x; } out.push([p, e]); } return out; };
  const gapsOf = K => { const out = []; let p = 0; for (const [x, y] of [...K, [D, D]]) { if (x > p + 0.0005) out.push([p, x]); p = Math.max(p, y); } return out; };
  const kSub = (K, s, e) => K.flatMap(([x, y]) => e <= x || s >= y ? [[x, y]] : [...(s > x ? [[x, s]] : []), ...(e < y ? [[e, y]] : [])]).filter(k => k[1] - k[0] > 0.0005);
  const kAdd = (K, s, e) => mergeK([...K, [s, e]]);
  // ---- the view: The cut shows the cut's own clock (u), Original the recording's (u = seconds)
  const cutView = () => o.mode() !== "orig";
  const uOf = (K, t) => cutView() ? toCut(K, t) : t;                                       // recording seconds -> view
  const sOf = (K, u) => { if (!cutView()) return u; let acc = 0; for (const [x, y] of K) { if (u <= acc + (y - x) + 1e-9) return x + Math.max(0, u - acc); acc += y - x; } return K.length ? K[K.length - 1][1] : 0; };
  const U = () => cutView() ? Math.max(0.5, K0().reduce((n, k) => n + k[1] - k[0], 0)) : D;
  const Wd = () => cv.clientWidth, vOf = x => a + x / Wd() * w, xOf = u => (u - a) / w * Wd();
  const MINW = () => Math.min(0.4, U()), zv = () => Math.round(Math.log(U() / w) / Math.log(U() / MINW()) * 1000) || 0;   // slider: 0 = everything, 1000 = closest
  function clampView() { w = Math.max(MINW(), Math.min(U(), w)); a = Math.max(0, Math.min(U() - w, a)); zs.value = zv(); dirty = true; }
  function zoomAt(nw, at) { const r = (at - a) / w; w = nw; a = at - r * w; clampView(); }
  const center = () => { const u = uOf(K0(), o.now()); return u >= a && u <= a + w ? u : a + w / 2; };
  const zoomBy = f => zoomAt(w / f, center());
  zs.addEventListener("input", () => zoomAt(U() / Math.pow(U() / MINW(), zs.value / 1000), center()));
  zs.addEventListener("change", () => zs.blur()); zs.addEventListener("pointerup", () => setTimeout(() => zs.blur(), 0));
  el.addEventListener("mousedown", e => { if (e.target.closest("button")) e.preventDefault(); });   // the keys stay with the editor, not the button
  function bar() {                                 // the picked part's length and what can be done with it
    const on = !!sel && !o.ro; el.classList.toggle("picked", on); dirty = true; if (!on) return;
    const ov = R => R.some(c => c[0] < sel[1] - 0.0005 && c[1] > sel[0] + 0.0005);
    lab.textContent = `${fmt(sel[0])}.${String(Math.round(sel[0] * 1000) % 1000).padStart(3, "0")} · ${(sel[1] - sel[0]).toFixed(3)} s`;
    cutB.hidden = !ov(K0()); backB.hidden = cutView() || !ov(gapsOf(K0()));     /* The cut hides the cut parts: bring them back by dragging an edge out */
  }
  const cutSel = () => { if (sel && !o.ro) { o.cutOut(sel[0], sel[1]); sel = null; bar(); } };
  const backSel = () => { if (sel && !o.ro) { o.putBack(sel[0], sel[1]); sel = null; bar(); } };
  function split() {                               // a cut point at the playhead, inside a clip: two clips you can trim on their own
    if (o.ro) return; const t = sn(o.now()), c = clipsOf(K0()).find(c => t > c[0] + G && t < c[1] - G);
    if (!c) return toast("Move the playhead onto a kept part first", 2200);
    splits.push(t); splits = [...new Set(splits.map(r3))]; keepSplits(); sel = null; bar();
  }
  // the clip edge under x. Where two clips meet, the side of the line you grab says which one: left of it = the left clip's end
  function edgeAt(x, y) {
    if (o.ro || y < RUL + WRD - 2) return null; const K = K0(), C = clipsOf(K); let best = null;
    C.forEach(([s, e], i) => { for (const [side, t] of [[0, s], [1, e]]) { const ex = xOf(uOf(K, t)), d = Math.abs(ex - x); if (d > GRAB) continue;
      const pref = (x < ex) === (side === 1);                                         // on its own side of the line
      if (!best || d < best.d - 0.5 || (Math.abs(d - best.d) <= 0.5 && pref && !best.pref)) best = { i, side, t, d, pref, s, e }; } });
    if (!best) return null; const p = C[best.i - 1], n = C[best.i + 1];
    best.nextJoin = !!(n && Math.abs(n[0] - best.e) < 0.0005); best.prevJoin = !!(p && Math.abs(p[1] - best.s) < 0.0005);     // the same recording runs on (a split)
    best.lo = best.side === 0 ? (best.prevJoin ? p[0] + G : (p ? p[1] + 0.01 : 0)) : best.s + G;
    best.hi = best.side === 0 ? best.e - G : (best.nextJoin ? n[1] - G : (n ? n[0] - 0.01 : D));
    return best;
  }
  // what an edge moved to n does to the kept parts (the same for the preview while dragging and for the change itself)
  function edgeOp(ed, n) {
    if (Math.abs(n - ed.t) < 0.004) return null;
    if (ed.side === 1) return n < ed.t ? ["cut", n, ed.t] : [ed.nextJoin ? "cut" : "back", ed.t, n];
    return n > ed.t ? ["cut", ed.t, n] : [ed.prevJoin ? "cut" : "back", n, ed.t];
  }
  const KD = () => { if (!drag || !drag.edge || drag.n == null) return K0(); const op = edgeOp(drag.edge, drag.n); if (!op) return K0(); return op[0] === "cut" ? kSub(K0(), op[1], op[2]) : kAdd(K0(), op[1], op[2]); };
  const at = ev => { const r = cv.getBoundingClientRect(); return [ev.clientX - r.left, ev.clientY - r.top]; };
  cv.addEventListener("pointerdown", ev => {
    const [x, y] = at(ev), K = K0(), u = Math.max(0, Math.min(U(), vOf(x))), edge = edgeAt(x, y); try { cv.setPointerCapture(ev.pointerId); } catch {}
    if (y < RUL) { drag = { scrub: true }; o.seek(sOf(K, u)); return; }                     // the ruler: scrub
    drag = edge ? { edge, x0: x, n: null } : { x0: x, u0: u, moved: false };
  });
  cv.addEventListener("pointermove", ev => {
    const [x, y] = at(ev);
    if (!drag) { cv.style.cursor = y < RUL ? "pointer" : edgeAt(x, y) ? "ew-resize" : "default"; return; }
    if (drag.scrub) { o.seek(sOf(K0(), Math.max(0, Math.min(U(), vOf(x))))); return; }
    if (drag.edge) { const e = drag.edge; drag.n = sn(Math.max(e.lo, Math.min(e.hi, e.t + (x - drag.x0) / Wd() * w))); dirty = true; return; }
    if (Math.abs(x - drag.x0) > 3) drag.moved = true;
    if (drag.moved) { const K = K0(), u = Math.max(0, Math.min(U(), vOf(x))), p = [sOf(K, Math.min(drag.u0, u)), sOf(K, Math.max(drag.u0, u))]; sel = [sn(p[0]), sn(p[1])]; bar(); }
  });
  cv.addEventListener("pointerup", () => {
    const d = drag; drag = null; dirty = true; if (!d || d.scrub) return;
    if (d.edge) { const op = d.n == null ? null : edgeOp(d.edge, d.n); if (op) (op[0] === "cut" ? o.cutOut : o.putBack)(op[1], op[2]); return; }
    if (d.moved) return;
    const K = K0(), t = sOf(K, d.u0), g = !cutView() && gapsOf(K).find(z => t >= z[0] && t < z[1]), c = clipsOf(K).find(z => t >= z[0] && t < z[1]);
    sel = g ? [r3(g[0]), r3(g[1])] : c ? [r3(c[0]), r3(c[1])] : null; bar();               // a click picks the clip (or cut part) under it
    o.seek(t);                                                                          // and the playhead goes there (into a cut part too, on Original)
  });
  cv.addEventListener("wheel", ev => {                                                  // pinch / ⌘-scroll zooms, scroll moves along
    ev.preventDefault(); const [x] = at(ev);
    if (ev.ctrlKey || ev.metaKey) zoomAt(w * Math.exp(ev.deltaY * 0.01), vOf(x));
    else { a += (Math.abs(ev.deltaX) > Math.abs(ev.deltaY) ? ev.deltaX : ev.deltaY) / Wd() * w; clampView(); }
  }, { passive: false });
  // the waveform: the proxy's sound, decoded once per video at 8 kHz, kept as the loudest sample in each 10 ms
  if (!WAVE[o.id]) { WAVE[o.id] = { pk: null }; (async () => { try {
    const buf = await (await fetch(o.src)).arrayBuffer(), ac = new OfflineAudioContext(1, 8000, 8000), au = await ac.decodeAudioData(buf), ch = au.getChannelData(0), n = Math.ceil(au.duration * 100), pk = new Float32Array(n), per = au.sampleRate / 100;
    let mx = 0; for (let i = 0; i < n; i++) { let m = 0; const e = Math.min(ch.length, (i + 1) * per); for (let j = i * per | 0; j < e; j++) { const v = Math.abs(ch[j]); if (v > m) m = v; } pk[i] = m; if (m > mx) mx = m; }
    if (mx > 0) for (let i = 0; i < n; i++) pk[i] = Math.sqrt(pk[i] / mx);              // square root: quiet breaths still show
    WAVE[o.id].pk = pk; dirty = true; } catch (e) { WAVE[o.id].pk = new Float32Array(0); } })(); }
  const css = n => getComputedStyle(el).getPropertyValue(n).trim();
  const rr = (g, x, y, ww, hh, r) => { g.beginPath(); if (g.roundRect) g.roundRect(x, y, ww, hh, Math.max(0, Math.min(r, ww / 2))); else g.rect(x, y, ww, hh); };
  function draw(t) {
    const W = Wd(), H = cv.clientHeight, dpr = devicePixelRatio || 1; if (!W) return;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    const g = cv.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
    const ink = css("--fcInk") || "#1f6f92", dim = css("--fcDim") || "#b4bfc9", txt = css("--text") || "#1d2939", line = css("--line") || "#e4e7ec", font = css("--fcFont") || "system-ui";
    const top = RUL + WRD, lh = H - top - LANE_PAD, mid = top + lh / 2, K = KD(), C = clipsOf(K), cutV = cutView();
    const X = s => xOf(uOf(K, s));                                                       // recording seconds -> x
    // ruler (the view's clock: the cut's on The cut, the recording's on Original)
    g.fillStyle = css("--raised") || "#f5f7f9"; g.fillRect(0, 0, W, RUL); g.fillStyle = line; g.fillRect(0, RUL - 1, W, 1);
    const step = [0.1, 0.25, 0.5, 1, 2, 5, 10, 15, 30, 60, 120].find(s => W / (w / s) >= 64) || 120, minor = step / 5;
    g.fillStyle = dim; for (let s = Math.ceil(a / minor) * minor; s <= a + w; s += minor) g.fillRect(xOf(s), RUL - 4, 1, 3);
    g.font = "500 10px " + font; g.textBaseline = "middle";
    for (let s = Math.ceil(a / step - 1e-9) * step; s <= a + w; s += step) { const x = xOf(s); g.fillStyle = dim; g.fillRect(x, RUL - 7, 1, 6);
      g.fillStyle = css("--muted") || "#667085"; g.fillText(step < 1 ? `${fmt(s)}.${String(Math.round((s % 1) * 100)).padStart(2, "0")}` : fmt(s), x + 3, RUL / 2 - 1); }
    // words (on The cut only the ones that are kept)
    g.font = "500 10.5px " + font; g.textBaseline = "middle"; let lastX = -99;
    for (const wd of o.words) { const kept = inK(K, (wd.s + wd.e) / 2) >= 0; if (cutV && !kept) continue; const x = X(Math.max(wd.s, kept ? (K[inK(K, (wd.s + wd.e) / 2)] || [wd.s])[0] : wd.s));
      if (x > W) break; if (x < -60 || x < lastX + 4) continue; g.fillStyle = kept ? txt : dim; g.fillText(wd.w, Math.max(0, x), RUL + WRD / 2); lastX = Math.max(0, x) + g.measureText(wd.w).width; }
    const pk = (WAVE[o.id] || {}).pk;
    const wave = (s0, e0, col, al) => { if (!pk || !pk.length) return; const x0 = X(s0), x1 = X(e0); g.fillStyle = col; g.globalAlpha = al;          // the sound of recording s0..e0, drawn where it sits
      for (let x = Math.max(0, Math.floor(x0) + 2); x < Math.min(W, x1 - 2); x += 2) { const t0 = s0 + (x - x0) / Wd() * w, i0 = Math.floor(t0 * 100), i1 = Math.max(i0 + 1, Math.floor((t0 + 2 / Wd() * w) * 100)); let m = 0;
        for (let i = Math.max(0, i0); i < i1 && i < pk.length; i++) if (pk[i] > m) m = pk[i]; const hh = Math.max(0.5, m * (lh / 2 - 5)); g.fillRect(x, mid - hh, 1.3, hh * 2); } g.globalAlpha = 1; };
    if (!cutV) for (const [s, e] of gapsOf(K)) { const x0 = X(s), x1 = X(e); if (x1 < 0 || x0 > W) continue;     // Original: cut parts as empty dashed slots
      g.setLineDash([3, 3]); g.strokeStyle = dim; g.lineWidth = 1; rr(g, x0 + 1.5, top + 0.5, Math.max(0, x1 - x0 - 3), lh - 1, 5); g.stroke(); g.setLineDash([]); wave(s, e, dim, .55); }
    C.forEach(([s, e], i) => {                                                           // the clips
      const x0 = X(s), x1 = cutV ? X(s) + (e - s) / w * W : X(e); if (x1 < 0 || x0 > W) return;
      const on = sel && Math.abs(sel[0] - s) < 0.002 && Math.abs(sel[1] - e) < 0.002;
      g.fillStyle = css("--fcClip") || "#e3f2f9"; rr(g, x0 + 1, top, Math.max(1, x1 - x0 - 2), lh, 6); g.fill();
      g.save(); rr(g, x0 + 1, top, Math.max(1, x1 - x0 - 2), lh, 6); g.clip(); wave(s, e, ink, .8); g.restore();
      g.lineWidth = on ? 2 : 1.25; g.strokeStyle = on ? txt : ink; rr(g, x0 + 1, top, Math.max(1, x1 - x0 - 2), lh, 6); g.stroke();
      if (!o.ro && x1 - x0 > 14) { g.fillStyle = on ? txt : ink; g.globalAlpha = on ? .9 : .5; g.fillRect(x0 + 3.5, top + lh / 2 - 9, 2.5, 18); g.fillRect(x1 - 6, top + lh / 2 - 9, 2.5, 18); g.globalAlpha = 1; }   // grips
    });
    if (drag && drag.edge && drag.n != null) { const e = drag.edge, x = X(drag.n), dt = drag.n - e.t; g.fillStyle = txt; g.fillRect(x - 1, top - 3, 2, lh + 6);   // the edge being dragged, with how far
      const s = (dt > 0 ? "+" : "−") + Math.abs(dt).toFixed(3) + " s"; g.font = "600 11px " + font; const tw = g.measureText(s).width + 12, bx = Math.min(W - tw, Math.max(0, x - tw / 2));
      g.fillStyle = txt; rr(g, bx, top + 4, tw, 20, 6); g.fill(); g.fillStyle = "#fff"; g.textBaseline = "middle"; g.fillText(s, bx + 6, top + 14); }
    if (sel && !C.some(c => Math.abs(sel[0] - c[0]) < 0.002 && Math.abs(sel[1] - c[1]) < 0.002)) {   // a picked range / cut part
      const x0 = X(sel[0]), x1 = Math.max(x0 + 2, X(sel[1])); g.fillStyle = "rgba(130,200,229,.30)"; g.fillRect(x0, top, x1 - x0, lh); g.setLineDash([4, 3]); g.strokeStyle = ink; g.lineWidth = 1.5; g.strokeRect(x0 + .75, top + .75, x1 - x0 - 1.5, lh - 1.5); g.setLineDash([]); }
    for (const sp of splits) if (inK(K, sp - 0.01) >= 0 && inK(K, sp + 0.01) >= 0) { const x = X(sp); if (x >= 0 && x <= W) { g.fillStyle = "#fff"; g.fillRect(x - 1, top + 1, 2, lh - 2); } }
    const px = X(t); if (px >= 0 && px <= W) { g.fillStyle = txt; g.fillRect(px - 0.75, 0, 1.5, H); g.beginPath(); g.moveTo(px - 5, 0); g.lineTo(px + 5, 0); g.lineTo(px, 6); g.fill(); }   // where the video is
  }
  function tick(t) {                               // every frame: follow the video (only when it moved), redraw when something changed
    const m = o.mode(); if (m !== lastMode) { lastMode = m; const u = uOf(K0(), t); w = Math.min(w, U()); a = u - w / 2; clampView(); if (sel) bar(); }   // switched The cut / Original: same zoom, around the playhead
    const u = uOf(K0(), t);
    if (!drag && Math.abs(t - lastT) > 0.0005 && (u < a || u > a + w)) { a = o.playing() ? u - w * 0.08 : u - w / 2; clampView(); }
    if (dirty || Math.abs(t - lastT) > 0.0005) { dirty = false; lastT = t; draw(t); }
  }
  new ResizeObserver(() => { dirty = true; }).observe(cv); zs.value = zv();
  const keys = e => {
    if (typing()) return false;
    if ((e.metaKey || e.ctrlKey) && (e.key === "=" || e.key === "+")) { e.preventDefault(); zoomBy(1.6); return true; }
    if ((e.metaKey || e.ctrlKey) && (e.key === "-" || e.key === "_")) { e.preventDefault(); zoomBy(1 / 1.6); return true; }
    if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && (e.key === "b" || e.key === "B")) { e.preventDefault(); if (!o.ro) split(); return true; }   // ⌘B: the editors' cut
    if (e.metaKey || e.ctrlKey || e.altKey || o.ro) return false;
    if (e.key === "s" || e.key === "S") { e.preventDefault(); split(); return true; }
    if (!sel) return false;
    if (e.key === "Escape") { sel = null; bar(); return true; }
    if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); (cutB.hidden ? backSel : cutSel)(); return true; }
    return false;
  };
  const setUndo = (u, r) => { uB.disabled = !u; rB.disabled = !r; };
  return { el, tick, redraw: () => { dirty = true; if (sel) bar(); }, keys, setUndo };
}
function rCut(v, keep) {
  const pj = P.jobs.prep || {};
  if (!P.cut && pj.status === "failed") { v.append(h("div", { class: "waiting" }, h("b", {}, "The rough cut is on hold"), h("div", {}, "Preparing your video stopped (see above). The cut appears here once that's sorted."))); return; }
  if (!P.cut) { v.append(waiting(prepStep() ? prepStep() + "…" : "Claude is preparing the rough cut", "Transcript first, then silences and fillers, then Claude checks for retakes and mistakes.", jobOn(pj) ? progBar(pj.pct, etaLeft(pj), "") : null)); return; }
  CH.cut = CH.cut || {}; const C = CH.cut; if (C.speed === undefined) C.speed = "fast"; if (C.fillers === undefined) C.fillers = true;
  const words = P.cut.words, mist = P.cut.mistakes || [], D = P.cut.duration;
  const grid = h("div", { class: "cutGrid", style: { padding: "20px 24px 0" } });
  const stats = h("div", { class: "stats" });
  let lastNow = null;
  const pl = cutPlayer(media(cur.id, "proxy.mp4"), () => K, D, (t, playing) => {          // highlight the word being spoken
    // the word that started last at or before t (a frame of slack for the seek), while it's still being said. Not the first word
    // whose end + slack covers t: Burmese syllables are often shorter than that slack, so a click lit a syllable two back
    // (Jet 2026-12-15: "its not selecting the right words")
    let sp = null; for (const x of spans) { if (!x._w) continue; if (x._w.s > t + 0.02) break; sp = x; }
    if (sp && t >= sp._w.e + 0.25) sp = null;
    if (sp !== lastNow) { lastNow && lastNow.classList.remove("now"); if (sp) { sp.classList.add("now"); if (playing) follow(sp); } lastNow = sp; }
  }, keep);
  // keep the spoken word in view by scrolling the transcript box only (scrollIntoView would also scroll the page and push the video away)
  const follow = sp => { const r = sp.getBoundingClientRect(), b = tx.getBoundingClientRect(); if (tx.scrollHeight <= tx.clientHeight + 2) return; if (r.top < b.top + 8 || r.bottom > b.bottom - 8) tx.scrollTop += r.top - b.top - b.height / 3; };
  let fine = null;                                                       // the fine cut strip (built after the cut choices below)
  const fineHold = h("div", { class: "fineHold" });
  grid.append(h("div", { class: "player" }, pl.el, fineHold, stats)); shapeGrid(pl.el.parentNode, (P.media || {}).width, (P.media || {}).height);
  // right: controls + transcript
  const tx = h("div", { class: "tx" });
  // undo / redo (⌘Z, ⇧⌘Z): every change to the cut (a word or pause clicked, the speed, fillers, "Back to Claude's cut") is a step.
  // The steps belong to this video and outlive redraws; each is a snapshot of the cut choices from before it.
  const U = UNDO[cur.id] = UNDO[cur.id] || { past: [], fut: [] };
  const snap = () => JSON.stringify({ restore: C.restore || [], remove: C.remove || [], speed: C.speed, fillers: C.fillers });
  const dirty = () => { if (stOf("cut") === "done") CH.cutDirty = true; };     // changed after the cut was locked: the next press re-locks it
  const change = fn => { const before = snap(); fn(); if (snap() === before) return false; dirty(); U.past.push(before); if (U.past.length > 200) U.past.shift(); U.fut = []; save(); paint(); syncCtl(); return true; };
  const apply = x => { const o = JSON.parse(x); C.restore = o.restore; C.remove = o.remove; C.speed = o.speed; C.fillers = o.fillers; dirty(); save(); paint(); syncCtl(); };
  const undo = () => { if (!U.past.length) return toast("Nothing to undo", 1500); U.fut.push(snap()); apply(U.past.pop()); };
  const redo = () => { if (!U.fut.length) return toast("Nothing to redo", 1500); U.past.push(snap()); apply(U.fut.pop()); };
  const speedSeg = h("div", { class: "seg" }, ...CAT.speeds.map(s => h("button", { class: C.speed === s.id ? "on" : "", title: s.hint, onclick: () => change(() => { C.speed = s.id; }) }, s.name)));
  const speedHint = h("span", { class: "small dim" }, (CAT.speeds.find(s => s.id === C.speed) || {}).hint);
  const fillIn = h("input", { type: "checkbox", checked: C.fillers, onchange: e => change(() => { C.fillers = e.target.checked; }) });
  const fill = h("label", { class: "switch" }, fillIn, h("i"), "Remove filler words");
  const resetB = h("button", { class: "btn sm quiet", title: "Undo it with ⌘Z", onclick: () => { if (!change(() => { C.restore = []; C.remove = []; })) toast("This is Claude's cut already", 2000); } }, "Back to Claude's cut");
  const icon = d => `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const undoB = h("button", { class: "ib", type: "button", title: "Undo (⌘Z)", "aria-label": "Undo", onclick: undo, html: icon('<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>') }),
    redoB = h("button", { class: "ib", type: "button", title: "Redo (⇧⌘Z)", "aria-label": "Redo", onclick: redo, html: icon('<path d="m15 14 5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/>') });
  function syncCtl() {
    $$("button", speedSeg).forEach((b, i) => b.classList.toggle("on", CAT.speeds[i].id === C.speed)); speedHint.textContent = (CAT.speeds.find(s => s.id === C.speed) || {}).hint || "";
    fillIn.checked = !!C.fillers; undoB.disabled = !U.past.length; redoB.disabled = !U.fut.length; if (fine) fine.setUndo(U.past.length, U.fut.length);
  }
  const ro = readOnly();
  const panel = h("div", { class: "txPanel" },
    h("div", { class: "txHead tidy" }, h("div", { class: "thTop" }, h("div", { class: "thLab" }, "Silence removal"), h("span", { class: "spacer" }), ro ? null : h("div", { class: "undoRow" }, undoB, redoB, resetB)),
      speedSeg, h("div", { class: "speedHint" }, speedHint), fill),
    h("div", { class: "legend" }, h("span", {}, h("i", { style: { background: "var(--dim)" } }), "cut (silence)"), h("span", {}, h("i", { style: { background: "var(--warn)" } }), "filler"), h("span", {}, h("i", { style: { background: "var(--bad)" } }), "retake / mistake"), h("span", {}, h("i", { style: { background: "var(--ok)" } }), "you put back"), h("span", {}, h("i", { style: { background: "var(--blue)" } }), "you took out"), h("span", { class: "dim" }, ro ? "Locked: this edit is finished." : "Click any word or pause to put it back or take it out. ⌘Z undoes it.")),
    !P.cut.claudeReviewed && !["ready", "done"].includes(stOf("cut")) ? h("div", { class: "banner blue", style: { margin: "10px 16px 0" } }, h("div", { class: "spin" }), h("div", { class: "grow small" }, "Silences and fillers are done. Claude is still checking for retakes and mistakes.", jobLine(cur.id))) : null, tx);
  grid.append(panel); v.append(grid);
  // transcript DOM (built once, classes repainted)
  const mIdx = w => mist.findIndex(m => (w.s + w.e) / 2 >= m.s && (w.s + w.e) / 2 < m.e);
  const spans = []; let line = null, lineWords = 0, curBlock = -1, blockEl = null;
  const CV = styleOf().clone && P.clone && typeof P.clone === "object" ? P.clone : null, swT = CV && +CV.switch > 0 ? +CV.switch : 0;
  if (swT) tx.append(h("div", { class: "takeSep" }, "Left take · you on the left"));
  const newLine = w => { line = h("div", { class: "ws" }); tx.append(h("div", { class: "line" }, h("span", { class: "ts", onclick: () => pl.seekSrc(w.s) }, fmt(w.s)), line)); lineWords = 0; };
  words.forEach((w, i) => {
    const prev = words[i - 1], mi = mIdx(w);
    if (swT && prev && prev.s < swT && w.s >= swT) { tx.append(h("div", { class: "takeSep" }, `Right take · you on the right, from ${fmt(swT)}`)); line = null; curBlock = -1; blockEl = null; }
    if (!line || (mi !== curBlock && mi >= 0 && lineWords > 0) || (mi < 0 && prev && (/[.?!]$/.test(prev.w) && lineWords > 6 || w.s - prev.e > 1.4 || lineWords > 22))) newLine(w);
    if (mi !== curBlock) {
      curBlock = mi; blockEl = null;
      if (mi >= 0) { const m = mist[mi]; blockEl = h("span", { class: "mblock" }, h("span", { class: "mtag", title: (m.note || "") + " · double-click to put this back", onclick: () => pl.seekSrc(m.s), ondblclick: () => toggleRange(m.s, m.e) }, m.reason || "retake")); blockEl._mi = mi; line.append(blockEl); }
    }
    const tgt = blockEl || line;
    if (prev && w.s - prev.e >= 0.3) { const g = h("span", { class: "gap", title: "pause: double-click to keep or cut it", onclick: () => pl.seekSrc(prev.e), ondblclick: () => toggleRange(prev.e, w.s) }, `⋯${(w.s - prev.e).toFixed(1)}s`); g._r = [prev.e, w.s]; spans.push(g); tgt.append(" ", g); }
    const sp = h("span", { class: "w", onclick: () => pl.seekSrc(w.s), ondblclick: e => { e.preventDefault(); window.getSelection && window.getSelection().removeAllRanges(); toggleRange(w.s, w.e); } }, w.w);   /* click: the video goes to the word; double-click: cut it / put it back (Jet 2026-11-10) */ sp._w = w; sp._m = mi; spans.push(sp); tgt.append(w.g ? "" : " ", sp); lineWords++;   /* g: a Burmese syllable of the phrase before it, drawn joined */
    if (mi >= 0 && mIdx(words[i + 1] || {}) !== mi) { blockEl = null; curBlock = -2; }
  });
  // [s, e] taken out of a list of the creator's own edits: an edit that overlaps it is trimmed or split, never dropped whole
  // (Jet 2026-12-15: double-clicking one word brought back a whole stretch he had cut, because the edit touching it was deleted)
  const minus = (L, s, e) => (L || []).flatMap(([a, b]) => b <= s || a >= e ? [[a, b]] : [...(a < s - 0.02 ? [[a, +s.toFixed(3)]] : []), ...(b > e + 0.02 ? [[+e.toFixed(3), b]] : [])]);
  function toggleRange(s, e) {
    change(() => {
      const K = finalKeeps(), mid = (s + e) / 2, kept = inK(K, mid) >= 0;
      C.restore = minus(C.restore, s, e); C.remove = minus(C.remove, s, e);
      const K2 = finalKeeps(), kept2 = inK(K2, mid) >= 0;              // after dropping my own edits, is it kept by Claude's cut?
      if (kept2 === kept) (kept ? C.remove : C.restore).push([+s.toFixed(3), +e.toFixed(3)]);
    });
  }
  let K = [], paintPairs = null;
  // Clone: Claude's pairing (clone.json), in play order: each left line, then the right line answering it, then the closing.
  // A line can be taken out (or put back) here as in the transcript; anything else about the pairs goes in the note (cut.pairsNote).
  if (styleOf().clone) {
    const card = h("div", { class: "card pairs" }), box = h("div");
    const keptIn = (a, b) => finalKeeps().some(k => k[0] < b && k[1] > a);
    const takeOut = (a, b) => change(() => { C.restore = (C.restore || []).filter(r => !(r[0] < b && r[1] > a)); (C.remove = C.remove || []).push([+(+a).toFixed(3), +(+b).toFixed(3)]); });
    const putBack = (a, b) => change(() => { C.remove = (C.remove || []).filter(r => !(r[0] < b && r[1] > a)); if (!keptIn(a, b)) (C.restore = C.restore || []).push([+(+a).toFixed(3), +(+b).toFixed(3)]); });
    const acc = (CV && CV.accent) || ((CH.look || {}).clone || {}).accent || ((P.suggest || {}).clone || {}).accent || "right";
    const sideName = sd => /^l/i.test(sd) ? "left" : "right";
    const lineEl = (sd, ln) => { if (!ln || !(+ln.e > +ln.s)) return h("div", { class: "pl out" }, h("div", { class: "ps" }, h("b", {}, sideName(sd) === "left" ? "Left" : "Right")), h("div", { class: "pt small dim" }, "No line"));
      const a = +ln.s, b = +ln.e, kept = keptIn(a, b), side = sideName(sd);
      return h("div", { class: "pl" + (kept ? "" : " out") + (side === acc ? " acc" : ""), title: "Click to hear it", onclick: () => pl.seekSrc(a) },
        h("div", { class: "ps" }, h("b", {}, side === "left" ? "Left" : "Right"), h("span", {}, fmt(a)), ro ? null : h("a", { href: "#", class: "small", onclick: e => { e.preventDefault(); e.stopPropagation(); (kept ? takeOut : putBack)(a, b); } }, kept ? "Take out" : "Put back")),
        h("div", { class: "pt" }, ln.text || "")); };
    paintPairs = () => {
      box.innerHTML = "";
      if (!CV || !Array.isArray(CV.pairs) || !CV.pairs.length) { box.append(h("div", { class: "hint" }, ["ready", "done"].includes(stOf("cut")) ? "Claude hasn't written the pairs for this video yet." : "Claude is pairing your left and right lines. They appear here with the cut.")); return; }
      CV.pairs.forEach((p0, i) => box.append(h("div", { class: "prow" }, h("div", { class: "pn" }, `Pair ${i + 1}`), lineEl("L", p0.L || p0.left), lineEl("R", p0.R || p0.right))));
      for (const c of Array.isArray(CV.closing) ? CV.closing : []) box.append(h("div", { class: "prow close" }, h("div", { class: "pn" }, "Closing"), lineEl(c.side || "R", c)));
    };
    card.append(h("h2", {}, "The pairs"), h("p", { class: "muted small", style: { marginTop: 0 } }, "How Claude matched your lines: each left line plays, then the right line answering it, in this order. Click a line to hear it. Take a line out here or in the transcript."
      + (CV && CV.note ? " " + CV.note : "")), box,
      h("h3", {}, "Anything wrong with the pairs?"), h("textarea", { rows: 2, disabled: ro, placeholder: "e.g. pair 2 and 3 the other way round · my third left line goes with the fourth right line · end on the left side", style: { width: "100%" },
        oninput: e => { C.pairsNote = e.target.value.trim() ? e.target.value : undefined; save(); } }, C.pairsNote || ""),
      h("div", { class: "hint" }, "Claude reads this when you press Next and re-pairs the lines before it builds."));
    v.append(card);
  }
  function paint() {
    K = finalKeeps(); const cutDur = K.reduce((a, k) => a + k[1] - k[0], 0);
    const rs = C.restore || [], rm = C.remove || [], ov = (R, a, b) => R.some(r => r[0] < b && r[1] > a);
    for (const sp of spans) {
      if (sp._r) { const kept = inK(K, (sp._r[0] + sp._r[1]) / 2) >= 0; sp.className = "gap " + (kept ? "kept" : "cut"); continue; }
      const w = sp._w, kept = inK(K, (w.s + w.e) / 2) >= 0, cls = ["w"];
      if (!kept) { cls.push("cut"); if (ov(rm, w.s, w.e)) cls.push("removed"); else if (sp._m >= 0) cls.push("mistake"); else if (w.f && C.fillers) cls.push("filler"); }
      else if (ov(rs, w.s, w.e)) cls.push("restored");
      sp.className = cls.join(" ");
    }
    $$(".mblock", tx).forEach(b => { const m = mist[b._mi]; b.classList.toggle("back", !!m && inK(K, (m.s + m.e) / 2) >= 0); });
    if (paintPairs) paintPairs();
    pl.redraw(); if (fine) fine.redraw();
    stats.innerHTML = ""; const nCuts = String(Math.max(0, K.length - 1)), nFill = String(words.filter(w => w.f).length);
    if (window.auraiLang && auraiLang() === "my") stats.append(h("span", { class: "notr" }, tt("Raw") + " ", h("b", {}, fmt(D))), h("span", { class: "notr" }, tt("Cut length") + " ", h("b", {}, fmt(cutDur))), h("span", { class: "notr" }, tt("cuts") + " ", h("b", {}, nCuts)), h("span", { class: "notr" }, tt("fillers") + " ", h("b", {}, nFill)));      // Myanmar: the label goes first
    else stats.append(h("span", {}, "Raw ", h("b", {}, fmt(D))), h("span", {}, "Cut ", h("b", {}, fmt(cutDur))), h("span", {}, h("b", {}, nCuts), " cuts"), h("span", {}, h("b", {}, nFill), " fillers"));
  }
  // fine cut actions, exact to the millisecond. A cut is exact as it is ("remove" is applied last). A put-back is a "restore",
  // which the engine opens up by 0.04 s each side (scripts/studio_cut.py, same as finalKeeps): it is pulled in by that much, and
  // anything it still opens beyond the part asked for is cut again exactly, so the result is exactly the part asked for.
  const r3c = t => Math.round(t * 1000) / 1000;
  const cutOut = (s, e) => { s = r3c(Math.max(0, s)); e = r3c(Math.min(D, e)); if (e - s < 0.001) return; change(() => { (C.remove = C.remove || []).push([s, e]); }); };
  const putBack = (s, e) => { s = r3c(Math.max(0, s)); e = r3c(Math.min(D, e)); if (e - s < 0.001) return; change(() => {
    const want = mergeK([...finalKeeps(), [s, e]]);
    C.remove = (C.remove || []).flatMap(([a, b]) => b <= s || a >= e ? [[a, b]] : [...(a < s ? [[a, s]] : []), ...(b > e ? [[e, b]] : [])]);
    if (!finalKeeps().some(k => k[0] <= s + 0.0005 && k[1] >= e - 0.0005)) (C.restore = C.restore || []).push([r3c(s + 0.04), r3c(Math.max(s + 0.04, e - 0.04))]);
    for (const [a, b] of finalKeeps()) { let p = a; for (const [x, y] of want) { if (y <= p || x >= b) continue; if (x > p + 0.0005) C.remove.push([r3c(p), r3c(Math.min(x, b))]); p = Math.max(p, y); } if (b > p + 0.0005) C.remove.push([r3c(p), r3c(b)]); }
  }); };
  fine = fineCut({ id: cur.id, src: media(cur.id, "proxy.mp4"), D, words, getK: () => K, seek: t => pl.seekSrc(t), now: () => pl.now(), playing: () => pl.playing(), mode: () => pl.mode(), ro, cutOut, putBack, undo, redo,
    fps: (() => { const f = String((P.media || {}).fps || "").split("/"); return f[1] ? +f[0] / +f[1] : +f[0] || (P.media || {}).fpsFloat || 0; })() }); fineHold.append(fine.el);
  paint(); syncCtl();
  if (keep && keep.scroll) requestAnimationFrame(() => { tx.scrollTop = keep.scroll; });
  window._keepView = () => ({ t: pl.now(), mode: pl.mode(), scroll: tx.scrollTop });
  const playerKeys = window._keys; document.removeEventListener("keydown", playerKeys);       // ⌘Z / ⇧⌘Z first, then the player's own keys
  // select words in the transcript, then Backspace / Delete: they're cut; if all of them are cut already, they're put back
  // (Jet 2026-12-15: "i can't cut when clicking backspace on the word or select")
  const txKeys = e => {
    if (ro || typing() || e.metaKey || e.ctrlKey || e.altKey || (e.key !== "Backspace" && e.key !== "Delete")) return false;
    const S = window.getSelection(); if (!S || S.isCollapsed || !tx.contains(S.anchorNode)) return false;
    const ws = spans.filter(x => x._w && S.containsNode(x, true)); if (!ws.length) return false;
    e.preventDefault();
    const a = Math.min(...ws.map(x => x._w.s)), b = Math.max(...ws.map(x => x._w.e)), K0 = finalKeeps();
    const anyKept = ws.some(x => inK(K0, (x._w.s + x._w.e) / 2) >= 0);
    change(() => {
      C.restore = minus(C.restore, a, b); C.remove = minus(C.remove, a, b);
      if (anyKept) C.remove.push([+a.toFixed(3), +b.toFixed(3)]);
      else if (!ws.some(x => inK(finalKeeps(), (x._w.s + x._w.e) / 2) >= 0)) C.restore.push([+a.toFixed(3), +b.toFixed(3)]);
    });
    S.removeAllRanges(); toast(anyKept ? "Cut. ⌘Z to undo" : "Put back. ⌘Z to undo", 1600); return true;
  };
  window._keys = e => {
    if ((e.metaKey || e.ctrlKey) && !e.altKey && (e.key === "z" || e.key === "Z") && !typing() && !$(".askBg")) { e.preventDefault(); if (!ro) (e.shiftKey ? redo : undo)(); return; }
    if (txKeys(e)) return;
    if (fine && fine.keys(e)) return;
    playerKeys(e);
  };
  document.addEventListener("keydown", window._keys);
  const loop = () => { pl.tick(); if (fine) fine.tick(pl.now()); loops[0] = requestAnimationFrame(loop); }; loops[0] = requestAnimationFrame(loop);
}

// ---------- 3. the look
const capOf = (L, lay, S) => (L.capByLayout && L.capByLayout[lay]) || L.caption || S.caption;
// Caption previews drawn the way the real styles render them, in the creator's own fonts (sizes are fractions of the
// 1080-wide frame: anchor 195 px, small words 48 px, plain line 52 px for the fitted stack). CT = this layout's caption design:
// words per caption, lines, accent on/off, caption animation, emphasis animation.
const ACC_DEFAULT = { plain: false, boxed: false, outline: false, "ear-to-ear": false, minimal: false, "bold-stack": false, column: false, yellow: false };   // column / yellow: one colour, no stressed word (their templates have none)
function capPreview(style, words, CT) {
  CT = CT || {}; const def = CAT.captionStyles.find(c => c.id === style) || {};
  if (style === "ear-to-ear") CT = { ...CT, words: def.words || 6, lines: 1, anim: "words", accent: false };   // its grouping and fade-up are the style
  const N = Math.max(1, CT.words || def.words || 3), LN = Math.max(1, Math.min(3, CT.lines || def.lines || 1));
  const acc = CT.accent !== undefined ? CT.accent : (ACC_DEFAULT[style] !== undefined ? ACC_DEFAULT[style] : true);
  const emA = acc ? (CT.emAnim || (style === "signature" ? "echo" : "none")) : "none";
  // the anchor is a word worth stressing: a longer content word, not "there's" / "actually" / "really"
  const STOP = new Set("there's there that's these those about would could should which where while their there them they've you're we're actually really basically literally because before after other every something anything everything going gonna".split(" "));
  const good = x => (/^[A-Za-z]{5,11}$/.test(x) || /^[\u1000-\u109F]{3,14}$/.test(x)) && !STOP.has(x.toLowerCase());      // AURAi: a Burmese word can be the stressed one too
  let a = -1, best = 0;
  for (let i = Math.floor(words.length * .3); i < Math.min(words.length - 2, Math.floor(words.length * .7)); i++) if (good(words[i]) && words[i].length > best && i > 2) { best = words[i].length; a = i; }
  if (a < 0) a = 3;
  const pool = words.length ? words : "the one thing that matters most in every single video you make".split(" ");
  const start = Math.max(0, Math.min(pool.length - N, a - Math.floor((N - 1) / 2))), seg = pool.slice(start, start + N), ai = Math.min(seg.length - 1, Math.max(0, a - start));
  const box = h("div", { class: `capv ${style}${acc ? "" : " noacc"}${acc && CT.emFont ? " ef" : ""} an-${CT.anim || def.anim || (style === "ear-to-ear" ? "words" : "cut")} em-${emA}` });
  let wi = 0; const idx = el => { el.style.setProperty("--i", wi++); return el; };
  const word = (w, em) => idx(h("span", { class: "cw" + (em ? " emw" : "") }, w));
  // signature echo: the solid word first, then a ghost above, then a ghost below, each at its own time
  const echo = txt => idx(h("span", { class: "sig emw" }, h("span", { class: "sl up" }, txt), h("span", { class: "sl dn" }, txt), h("span", { class: "sl main" }, txt)));
  const emWord = (w, phrase) => emA === "echo" ? echo(phrase || w) : word(w, acc);
  const lines = arr => { const per = Math.ceil(arr.length / LN), out = []; for (let i = 0; i < arr.length; i += per) out.push(arr.slice(i, i + per)); return out; };
  const fill = (target, arr, emIdx) => lines(arr.map((w, i) => [w, i === emIdx])).forEach((ln, k) => { if (k) target.append(h("br")); ln.forEach(([w, em], j) => { if (j) target.append(" "); target.append(em ? emWord(w) : word(w)); }); });
  if (style === "ear-to-ear") {             // left side first, then the right, either side of the head (--egap = the head's width)
    const l = seg.slice(0, Math.ceil(seg.length / 2)), r = seg.slice(l.length), side = (ws, c) => h("span", { class: c }, ...ws.flatMap((w, i) => [i ? " " : "", word(w)]));
    box.append(side(l, "el"), h("span", { class: "egap" }), side(r, "er"));
  } else if (style === "fitted-stack" && acc && emA !== "echo") {
    const pre = seg.slice(0, ai), post = seg.slice(ai + 1);
    box.append(h("div", { class: "fpre" }, ...pre.flatMap((w, i) => [i ? " " : "", word(w)])), idx(h("div", { class: "fem emw" }, seg[ai] || "matters")), h("div", { class: "fpost" }, ...post.flatMap((w, i) => [i ? " " : "", word(w)])));
  } else if (style === "bold-stack") {     // the stressed word goes bold and bigger on its own line, accent on or off: weight is the emphasis here
    const pre = seg.slice(0, ai).map(w => word(w)), bw = idx(h("span", { class: "cw bsw" + (acc ? " emw" : "") }, seg[ai] || "matters")), post = seg.slice(ai + 1).map(w => word(w));      // made in reading order so the words rise in that order
    const row = (...els) => h("div", { class: "bl" }, ...els.flatMap((el, i) => [i ? " " : "", el]));
    if (LN === 1) box.append(row(...pre, bw, ...post));
    else if (LN === 2) box.append(row(...pre), row(bw, ...post));
    else { if (pre.length) box.append(row(...pre)); box.append(row(bw)); if (post.length) box.append(row(...post)); }
  } else if (style === "signature") {
    const ph = seg.slice(Math.max(0, ai - 1), ai + 2).slice(0, 3).join(" ");
    box.append(acc ? echo(ph) : h("span", { class: "sig flat" }, ph)); box.append(h("div", { class: "sigsub" }, "Other lines: plain words"));
  } else if (style === "one-word") fill(box, seg.map(w => w.toUpperCase()), acc ? ai : -1);
  else if (style === "karaoke") fill(box, seg, ai);
  else if (style === "boxed") lines(seg).forEach((ln, k) => { if (k) box.append(h("br")); box.append(h("span", { class: "bx" }, ...ln.flatMap((w, j) => [j ? " " : "", acc && start + seg.indexOf(w) === a ? emWord(w) : word(w)]))); });
  else if (style !== "none") fill(box, seg, acc ? ai : -1);
  return box;
}
// ---- font menus: the creator's setup fonts, then a short list of good caption fonts, then the rest. Symbol fonts and fonts for
// other alphabets (dozens of Noto scripts, CJK, Arabic...) stay hidden unless searched for or "Show every font" is ticked.
const GOOD_SANS = ["SF Pro Display", "SF Pro", "Inter", "Montserrat", "Poppins", "Helvetica Neue", "Avenir Next", "Avenir", "Futura", "Proxima Nova", "Gotham", "DM Sans", "Manrope", "Plus Jakarta Sans",
  "Archivo", "Archivo Black", "League Spartan", "Outfit", "Space Grotesk", "Work Sans", "Rubik", "Barlow", "Bebas Neue", "Oswald", "Anton", "Roboto", "Open Sans", "Lato", "Arial Black", "Impact", "Gill Sans"];
const GOOD_SERIF = ["Playfair Display", "Instrument Serif", "DM Serif Display", "Fraunces", "Cormorant Garamond", "EB Garamond", "Libre Baskerville", "Lora", "Merriweather", "Canela", "Georgia", "Didot",
  "Bodoni 72", "Baskerville", "Big Caslon", "Hoefler Text", "New York", "Times New Roman", "Abril Fatface"];
const SCRIPT_FONT = /\b(Arabic|Hebrew|Devanagari|Bangla|Bengali|Gujarati|Gurmukhi|Kannada|Khmer|Lao|Malayalam|Myanmar|Oriya|Odia|Sinhala|Tamil|Telugu|Thai|Tibetan|Georgian|Armenian|Ethiopic|Cherokee|Mongolian|Syriac|Thaana|CJK|JP|KR|Symbols?|Dingbats|Ornaments|Emoji|Braille|Math|Sangam|Unicode)\b/i;
const MAC_SCRIPT_FONT = /^(Al [A-Z]|Apple (SD|LiGothic|LiSung|Myungjo|Symbols|Braille|Color)|AppleGothic|AppleMyungjo|Ayuthaya|Baghdad|Beirut|BiauKai|Corsiva Hebrew|Damascus|DecoType|Diwan|Euphemia|Farah|Farisi|Geeza|GungSeo|Hannotate|HanziPen|HeadLineA|Heiti|Hei$|Hiragino|InaiMathi|ITF Devanagari|Kailasa|Kaiti|Kai$|Kefa|Klee|Kohinoor|Kokonor|Krungthep|KufiStandard|Lantinghei|LiHei|LiSong|Libian|Mishafi|Mshtakan|Muna|Nadeem|Nanum|New Peninim|Osaka|PCMyungjo|PingFang|Plantagenet|Raanana|ST(Fangsong|Heiti|Kaiti|Song)|STIX(?!Two Text)|Font Awesome|Material (Icons|Symbols)|Sana$|Sathu|Silom|Songti|Sukhumvit|Thonburi|Toppan|Tsukushi|Waseem|Wawati|Weibei|Xingkai|Yu ?Gothic|Yu ?Kyokasho|Yu ?Mincho|Yuanti|Yuppy|Webdings|Wingdings|Zapf Dingbats|Symbol$|LastResort|Bodoni Ornaments|Noto (Sans|Serif) (?!Display$|Mono$)|Noto (Kufi|Naskh|Nastaliq|Rashi|Music|Traditional|Znamenny|Color))/;
const hiddenFont = n => !(window.auraiLang && window.auraiLang() === "my" && /Myanmar|Pyidaungsu|Padauk/i.test(n)) && (SCRIPT_FONT.test(n) || MAC_SCRIPT_FONT.test(n) || !/[A-Za-z]/.test(n));      // AURAi: a Myanmar account sees its Myanmar fonts      // last: a name with no Latin letters at all
// the creator's own fonts from setup that are installed fonts (a family name, {local: [...]} or {file: ...}); file paths are "Your main/accent font"
function setupFonts(F) {
  const B = CFG.brand || {}, out = [], base = p => String(p || "").split("/").pop().toLowerCase();
  for (const v of [B.font_main, B.font_accent, { local: B.font_main_local }, { local: B.font_accent_local }, CFG.font_main_bold, CFG.font_main, CFG.font_accent]) {
    const names = !v ? [] : typeof v === "string" ? (v.includes("/") ? [] : [v]) : Array.isArray(v.local) ? v.local : [];
    for (const n of names) { const f = F.find(x => x.family.toLowerCase() === String(n).toLowerCase()); if (f && !out.includes(f)) out.push(f); }
    const file = v && typeof v === "object" && v.file; if (file) { const f = F.find(x => base(x.bold) === base(file) || base(x.italic) === base(file)); if (f && !out.includes(f)) out.push(f); }
  }
  return out;
}
// An edition may offer only a few fonts (Clyp v0.5: three that every Mac has); Clyp itself offers every font.
const ED_FONTS = window.CLYP_EDITION && Array.isArray(window.CLYP_EDITION.fonts) ? window.CLYP_EDITION.fonts.map(n => n.toLowerCase()) : null;
const edFonts = F => ED_FONTS ? (F || []).filter(f => ED_FONTS.includes(String(f.family).toLowerCase())) : F; window.clypEdFonts = edFonts;
function fontPick(CT, key, kind, onPick) {
  const label = () => { const c = CT[key]; return !c ? "Style default" : c.brand ? (c.brand === "main" ? "Your main font" : "Your accent font") : c.family; };
  const btn = h("button", { class: "fsel fbtn", type: "button", title: "Choose a font (type to search)" }, h("span", {}, label()), h("i", {}, "▾")), wrap = h("div", { class: "fpick" }, btn);
  btn.onclick = async e => {
    e.stopPropagation(); const open = $(".fpanel", wrap); $$(".fpanel").forEach(x => x.remove()); if (open) return;
    let F = window._fonts; if (!F) { try { F = window._fonts = edFonts(await api("/api/fonts")); } catch (er) { F = []; toast("Couldn't list the fonts on this computer: " + errText(er), 6000); } }
    const q = h("input", { placeholder: `Search ${F.length} fonts…`, spellcheck: "false" }), list = h("div", { class: "flist" }), allIn = h("input", { type: "checkbox", onchange: () => fill() });
    const panel = h("div", { class: "fpanel" }, q, list, h("label", { class: "fall small" }, allIn, "Show every font (symbols and other alphabets too)"));
    wrap.append(panel); q.focus();
    if (panel.getBoundingClientRect().right > document.documentElement.clientWidth - 8) Object.assign(panel.style, { left: "auto", right: "0" });   // no room on the right: open leftwards
    const choose = v => { CT[key] = v; btn.firstChild.textContent = label(); panel.remove(); onPick(); };
    // the face's file, plus which face inside a .ttc collection (Helvetica Neue, Avenir Next, Futura…) and its PostScript name, so the preview and the render pick the same face
    const fv = f => { const it = kind === "italic", i = +(it ? f.italicIndex : f.boldIndex) || 0, ps = it ? f.italicPs : f.boldPs, v = { family: f.family, file: it ? f.italic : f.bold }; if (i) v.index = i; if (ps) v.ps = ps; return v; };
    const item = (name, v, on, face) => h("div", { class: "fitem" + (on ? " on" : ""), style: face ? { fontFamily: `"${face}", var(--fmain)` } : null, onclick: ev => { ev.stopPropagation(); choose(v); } }, name);
    const fill = () => {
      list.innerHTML = ""; const ql = q.value.trim().toLowerCase(), c = CT[key], isCur = f => !!c && !c.brand && c.family === f.family, byName = {};
      F.forEach(f => byName[f.family.toLowerCase()] = f);
      const sec = t => list.append(h("div", { class: "fsec" }, t));
      if (!ql) {
        list.append(item("Style default", undefined, !c));
        const mine = [];
        if (CFG.fonts && CFG.fonts.main) mine.push(item("Your main font", { brand: "main", family: "your main font" }, !!c && c.brand === "main", "Brand Main"));
        if (CFG.fonts && CFG.fonts.accent) mine.push(item("Your accent font", { brand: "accent", family: "your accent font" }, !!c && c.brand === "accent", "Brand Accent"));
        for (const f of setupFonts(F)) mine.push(item(f.family, fv(f), isCur(f), f.family));
        if (mine.length) { sec("Your fonts"); list.append(...mine); }
        const good = (kind === "italic" ? [...GOOD_SERIF, ...GOOD_SANS] : [...GOOD_SANS, ...GOOD_SERIF]).map(n => byName[n.toLowerCase()]).filter(Boolean);
        if (good.length) { sec("Good for captions"); good.forEach(f => list.append(item(f.family, fv(f), isCur(f), f.family))); }
        sec(allIn.checked ? "Every font on this computer" : "All fonts");
      }
      let n = 0;
      for (const f of F) { if (ql ? !f.family.toLowerCase().includes(ql) : (!allIn.checked && hiddenFont(f.family))) continue; list.append(item(f.family, fv(f), isCur(f))); n++; }
      if (ql && !n) list.append(h("div", { class: "small dim", style: { padding: "8px 10px" } }, "No font on this computer matches."));
      const on = $(".fitem.on", list); if (on && !ql) list.scrollTop = Math.max(0, on.offsetTop - list.clientHeight / 2);      // only the list scrolls, never the page
    };
    q.oninput = fill; q.onkeydown = ev => { if (ev.key === "Escape") { panel.remove(); btn.focus(); } else if (ev.key === "Enter" && q.value.trim()) { const first = $(".fitem", list); if (first) first.click(); } };
    fill();
  };
  return wrap;
}
// the camera moved down for this video (suggest.json reframe): the face track and the playback copy are still on the recording's own framing
const reDy = () => CH && CH.moveDown != null ? +CH.moveDown / 1920 : +(P && P.suggest && P.suggest.reframe && P.suggest.reframe.dy) || 0;      // choices.moveDown: Move me down on The look, not made yet
function placeClearOfFace(L) {
  if ((L.autoPos && (L.autoPos.dy || 0) === reDy()) || !cuMain()) return;  // place hook + captions clear of the face (text never covers it)
  const B = cuMain().boxes, med = k => { const a = B.map(b => b[k]).sort((x, y) => x - y); return a[a.length >> 1]; }, dy = reDy();
  const top = med(2) + dy, bot = med(2) + med(4) + dy;
  L.autoPos = { hook: { x: .5, y: +Math.max(.13, top - .12).toFixed(3) },   // .13: a two-line hook's top stays under the app's top bar (safe area, Jet 2026-11-27)
  full: { x: .5, y: +Math.min(.82, bot + .15).toFixed(3) }, ...(dy ? { dy } : {}) };
  // AURAi 2026-11-08, a 16:9 edit of a short-form template: little room above the head on a wide frame, so the hook sits in the
  // middle of the space above the hair (hairline = face top - 0.3 face height, as headBox), captions just under the chin, and
  // a split's captions in the middle of the graphic's left half (the camera is the right half), never across the face
  if (isWideReel()) { const hair = top - .3 * med(4);
    L.autoPos.hook = { x: .5, y: +Math.max(.1, hair / 2).toFixed(3) }; L.autoPos.full = { x: .5, y: +Math.min(.88, bot + .1).toFixed(3) }; L.autoPos.split = { x: .25, y: .7 }; }   // hook .1: 5 % off the top edge on a wide frame (safe area)
}
// style faceOnTop (Split Reel): the camera fills the top half, with the eyes 40% of the way down it as split-reel crops them. The object-position that gives on the 9:16 playback copy
function faceTopY() {
  const a = ((cuMain() || {}).boxes || []).map(b => b[2] + b[4] * .4).sort((x, y) => x - y); if (!a.length) return "50%";
  return (Math.min(1, Math.max(0, (a[a.length >> 1] - .2) / .5)) * 100).toFixed(1) + "%";
}
function rLook(v) {
  const E = effective(), S = { ...styleOf(), layouts: E.layouts, caption: E.caption, hook: E.hook }, sug = P.suggest || {};
  const mixNames = mixOf().filter(m => (m.parts || []).length && sty(m.style).installed).map(m => sty(m.style).name);
  CH.look = CH.look || {}; CH.sound = CH.sound || {}; const L = CH.look, SD = CH.sound;
  const pos = L.pos = L.pos || {}, dp = CAT.defaultPositions; L.capByLayout = L.capByLayout || {}; const HO = L.hookOpts = L.hookOpts || {};
  placeClearOfFace(L);
  const LO = layOwner(E), BP = !isLong() && LO.bottomPanel ? cuPanelFit(LO.bottomPanel, cuRises(L, LO)) : null;      // the real bottom panel, on templates that have one
  const P0 = k => pos[k] || (k === "split" && BP && BP.spot) || (L.autoPos && L.autoPos[k]) || dp[k];
  const HK = L.hook || S.hook;          // caption and hook stay unset until the creator picks one, so they follow the style (even one chosen later)
  if (!L.filter) L.filter = "none";
  const sdf = styleOf().soundDefaults || {}; if (SD.music === undefined) SD.music = sdf.music !== undefined ? sdf.music : !!CFG.music_dir; if (!SD.sfx) SD.sfx = sdf.sfx || (CFG.sfxReady ? "key" : "off"); if (!SD.track) SD.track = "auto";      // no music folder yet = none; sound effects: off unless their folder exists or setup saved an sfx_map.json (/api/config sfxReady, as in the brief)
  let lay = S.layouts.includes(lookLay) ? lookLay : S.layouts[0];
  const lname = l => layName(l, LO), cname = id => (CAT.captionStyles.find(c => c.id === id) || { name: id }).name;
  const w = h("div", { class: "wrap" }), long = isLong();         // long-form: a 16:9 frame, no text hook, no phone buttons
  const capOnly = S.kind === "caption", clo = !!S.clone, noHook = long || capOnly || clo;   // a caption template: captions only (no hook, filter, sound or zooms). Clone: two titles instead of a hook
  w.append(h("h1", { html: "The <em>look</em>" }), capOnly ? h("p", { class: "sub" }, `Captions only, with ${S.name}: choose the font, colour and size. Your footage stays as it is.`)
    : clo ? h("p", { class: "sub" }, `The titles above both of you, the caption boxes, a filter and sound for ${S.name}. Claude places the titles over each head and the captions on the speaker's chest.`) : h("p", { class: "sub" }, tt("Captions, {1}a filter and sound for {2}{3}.", { 1: long ? "" : tt("the text hook, "), 2: S.name, 3: mixNames.length ? tt(" mixed with {1}", { 1: mixNames.join(" and ") }) : "" }) + " " + tt(long ? "Pick a part under your video, style it, and drag it to where you want it on the frame." : S.layouts.length > 1 ? "Each layout saves its own caption style and position: pick a tab, then style and drag." : "Drag the hook and the captions where you want them.")));
  const grid = h("div", { class: "lookGrid" }); w.append(grid); v.append(w);
  // ---- the frame
  const wide = isWide(), phone = h("div", { class: "phone" + (wide ? " wide" : "") }), fcol = h("div", { class: "frameCol" });   // long-form styles render 16:9
  const short = () => Math.min(phone.clientWidth, phone.clientHeight);      // sizes are fractions of the frame's short side (1080)
  const tabs = h("div", { class: "layTabs" }, ...S.layouts.map(l => h("button", { class: "ltab" + (l === lay ? " on" : ""), onclick: () => { lookLay = l; render(); } },
    h("b", {}, lname(l)), h("small", {}, cname(capOf(L, l, S)) + (pos[l] ? " · moved" : "")))));
  // safe zones: the apps' buttons and caption areas drawn over the frame. Settings decides which apps are offered; the ones ticked
  // here are saved (choices.look.safe), so Claude keeps the hook, captions and graphics clear of them too.
  const ZD = CAT.safeZones || SAFE_ZONES, offered = (Array.isArray(CFG.safe_zones) ? CFG.safe_zones : ["instagram"]).filter(z => ZD[z]);
  const onZ = () => (L.safe || []).filter(z => offered.includes(z));
  const zl = h("div", { class: "safe" }), zoneWarn = h("div", { class: "zoneWarn hidden", role: "status" }), zoneInfo = h("div", { class: "small dim zoneInfo hidden" }), backEl = h("div", { class: "small backSpot hidden" });
  const safeCtl = wide || !offered.length ? null : h("div", { class: "safeCtl" }, h("span", { class: "small muted" }, "Check for:"),
    ...offered.map(z => h("button", { class: "zchip z-" + z + (onZ().includes(z) ? " on" : ""), "aria-pressed": String(onZ().includes(z)), title: `Show ${poss(ZD[z].name)} buttons and caption area over your video`,
      onclick: e => { const set = new Set(onZ()); if (set.has(z)) set.delete(z); else set.add(z); L.safe = offered.filter(x => set.has(x)); if (!L.safe.length) delete L.safe; save();
        e.currentTarget.classList.toggle("on", set.has(z)); e.currentTarget.setAttribute("aria-pressed", String(set.has(z))); drawZones(); } }, h("i"), ZD[z].name)));
  fcol.append(S.layouts.length > 1 ? tabs : h("div", { class: "small muted" }, tt(lname(lay)) + (wide ? " · 16:9" : "")), phone, safeCtl, zoneWarn, zoneInfo, backEl, h("div", { class: "small dim" }, capOf(L, lay, S) === "ear-to-ear" ? "Wide-Line is placed for you: Claude tracks your head through the video." : wide ? "Drag it anywhere on the frame. Saved as you drag." : "Saved as you drag, separately for each layout."));
  grid.append(fcol);
  const fil = (CAT.filters.find(f => f.id === L.filter) || {}).css || "none";
  const faceTop = !wide && lay === "split" && !!LO.faceOnTop;
  const vid = h("video", { src: media(cur.id, "proxy.mp4") + "#t=" + Math.min(4, (P.media && P.media.duration || 8) / 3).toFixed(1), muted: true, preload: "auto", playsinline: true, style: { filter: fil, ...(wide && lay === "split" ? { top: "0", height: "100%", left: "50%", width: "50%" } : faceTop ? { top: "0", height: "50%", objectPosition: "50% " + faceTopY() } : { top: lay === "split" ? "50%" : reDy() * 100 + "%", height: lay === "split" ? "50%" : "100%" }) } });
  if (lay === "split" && BP) { phone.append(h("div", { class: "panelA bp" }, h("div", {}, "Animation")), cuPanelMock(BP, vid)); videoWait(vid, phone); }
  else if (lay !== "anim") { phone.append(vid); videoWait(vid, phone); }
  if (lay === "split" && !BP) phone.append(h("div", { class: "panelA" + (wide ? " side" : faceTop ? " low" : "") }, h("div", {}, "Animation")));     // 16:9: graphic on the left, you on the right
  if (lay === "anim") phone.append(h("div", { class: "panelA full" }, h("div", {}, "Full-screen animation")));
  if (!wide) phone.append(zl);
  // Clone: the recording holds one of you at a time, so the frame shows Claude's still of both of you once it's made
  const CL = L.clone || {}, SC = sug.clone || {}, cloneEls = h("div", { class: "cloneOv" });
  const ctv = (sd, k) => { const o = CL[sd] || {}; return o[k] !== undefined ? o[k] : ((SC[sd] || {})[k] || ""); };
  const accSide = () => CL.accent || SC.accent || "right";
  const setCL = (sd, k, v) => { const o = { ...(CL[sd] || {}) }; if (v) o[k] = v; else delete o[k]; if (Object.keys(o).length) CL[sd] = o; else delete CL[sd]; if (Object.keys(CL).length) L.clone = CL; else delete L.clone; save(); };
  function paintClone() {
    cloneEls.innerHTML = ""; const cxs = { left: +(SC.cx && SC.cx[0]) || .27, right: +(SC.cx && SC.cx[1]) || .73 }, ty = +SC.titleY || .15, cy = +SC.capY || .43;
    const sample = (capWords.length > 8 ? capWords.slice(2, 5) : ["I", "do", "this"]).join(" ");
    for (const sd of ["left", "right"]) {
      const t = (ctv(sd, "title") || (sd === "left" ? "The usual\nway" : "The better\nway")).split("\n"), br = ctv(sd, "bracket");
      cloneEls.append(h("div", { class: "clt", style: { left: cxs[sd] * 100 + "%", top: ty * 100 + "%" } }, ...t.slice(0, 2).map(x => h("div", { class: "l" }, x)), br ? h("div", { class: "br" }, "(" + br + ")") : null));
      if (capStyle !== "none") cloneEls.append(h("div", { class: "clc " + (sd === accSide() ? "acc" : "plain"), style: { left: cxs[sd] * 100 + "%", top: cy * 100 + "%" } }, sample));
    }
  }
  if (clo) {
    const still = media(cur.id, "clone_still.jpg"), im = h("img", { class: "cstill", alt: "", style: { filter: fil } });
    im.onload = () => phone.classList.add("hasStill"); im.onerror = () => im.remove(); im.src = still;
    phone.append(im, cloneEls);
  }
  // hook
  const hookText = L.hookText || sug.hookText || "Your hook goes\nhere";
  const hk = h("div", { class: "drag hk " + HK });
  const fillHook = txt => {
    hk.innerHTML = ""; const lines = txt.split("\n");
    if (HK === "lower-box") {
      lines.forEach((ln, i) => { hk.append(h("span", { class: "tl" }, ln)); if (i < lines.length - 1) hk.append(h("br")); });
      if (L.hookBracket) hk.append(h("br"), h("span", { class: "tl tb" }, "(" + L.hookBracket + ")"));      // the third line: in brackets, smaller, opposite colours
    }
    else { hk.append(h("div", { class: "l1" }, lines[0])); if (lines.length > 1) hk.append(h("div", { class: "l2" }, lines.slice(1).join(" "))); }
  };
  fillHook(hookText);
  const boxDef = sty(E.from.hook || styleOf().id).hookBox || styleOf().hookBox || "white";      // the box colour of the style giving the hook (Feed Native, even mixed in: black)
  const HOOK_W = 984 / 1080;                                   // widest a hook line may run: 48 px margins on the 1080 frame
  let fitNote = null;
  const hookVars = () => {
    if (noHook) return; hk.style.setProperty("--hs", HO.size || 1);
    requestAnimationFrame(() => {                                 // too wide at this size? shrink to the widest that fits (never a third line)
      if (!phone.clientWidth) return; hk.style.setProperty("--hs", HO.size || 1);
      const max = phone.clientWidth - (1 - HOOK_W) * short(), wdt = hk.getBoundingClientRect().width, fit = wdt > max ? (HO.size || 1) * max / wdt : null;
      if (fit) hk.style.setProperty("--hs", fit.toFixed(3));
      const nf = fit ? +fit.toFixed(2) : undefined; if (HO.fit !== nf) { HO.fit = nf; save(); }
      if (fitNote) fitNote.textContent = fit ? `At its widest: ${Math.round(fit * 100)}% fits this text on ${hk.querySelector(".l2") || hk.querySelectorAll(".tl").length > 1 ? "two lines" : "one line"}. Shorten a line to go bigger.` : "";
    });
    if (HK === "glass-pill") { const t = HO.tint || "dark"; hk.dataset.tint = t; hk.dataset.shape = HO.shape || "pill"; hk.style.setProperty("--gb", ((HO.blur ?? 22) * short() / 1080).toFixed(1) + "px"); }
    if (HK === "lower-box") {
      hk.dataset.box = HO.box || boxDef;
      for (const [v, k] of [["--hb", "boxColor"], ["--ht", "textColor"]]) if (hk.dataset.box === "custom" && HO[k]) hk.style.setProperty(v, HO[k]); else hk.style.removeProperty(v);
    }
  };
  // captions for this layout
  const capWords = (P.cut && P.cut.words || []).filter(x => !x.f).map(x => x.w.replace(/[^\p{L}\p{M}\p{N}'’-]/gu, "")).filter(Boolean);
  L.capType = L.capType || {}; const CT = L.capType[lay] = L.capType[lay] || {};
  const capStyle = capOf(L, lay, S), cap = h("div", { class: "drag cap" }, capPreview(capStyle, capWords, CT));
  // replay the caption's animation every few seconds so the choice can be seen
  clearInterval(window._capLoop); const replay = () => { const b = $(".capv", cap); if (!b) return; b.classList.remove("cplay"); void b.offsetWidth; b.classList.add("cplay"); };
  window._capLoop = setInterval(replay, 2600); requestAnimationFrame(replay);
  const repaintCap = () => { cap.innerHTML = ""; cap.append(capPreview(capStyle, capWords, CT)); applyType(); replay(); recheck(); };
  // like the real script: the stressed word follows the Size slider, and shrinks only if it gets wider than the frame allows (940 of 1080).
  // With an app's side buttons checked under "Check for", it also stays clear of them at its height: Claude sizes it the same way in
  // the render (the brief's SAFE ZONES), so the big word alone never asks for a drag. emClear = whose buttons it was sized for.
  let emClear = [];
  function fitEm() { requestAnimationFrame(() => { const em = $(".fem", cap); emClear = []; if (!em || !phone.clientWidth || !cap.isConnected) { checkZones(); return; } em.style.fontSize = "";
    const r = phone.getBoundingClientRect(), o = em.getBoundingClientRect(), W = r.width, cx = (o.left + o.width / 2 - r.left) / W, t = (o.top - r.top) / r.height, b = (o.bottom - r.top) / r.height;
    let max = phone.clientWidth - 140 / 1080 * short(); const who = [];
    if (!wide) for (const z of onZ()) for (const a of ZD[z].areas || []) {
      if (a.r - a.l > .4 || Math.min(b, a.b) - Math.max(t, a.t) <= .005) continue;           // only an app's side buttons, at the word's height
      const half = (a.l > .5 ? a.l - cx : cx - a.r) - .012; if (half > .05 && 2 * half * W < phone.clientWidth - 140 / 1080 * short()) { max = Math.min(max, 2 * half * W); if (!who.includes(ZD[z].name)) who.push(ZD[z].name); }
    }
    if (o.width > max) { em.style.fontSize = `calc(var(--fw) * .1806 * var(--cs,1) * ${(max / o.width).toFixed(4)})`; emClear = who; }
    checkZones(); }); }
  if (!noHook) phone.append(hk); if (capStyle !== "none" && !clo) phone.append(cap); if (HK === "none") hk.classList.add("hidden");
  if (clo) paintClone();
  const place = (el, p) => { el.style.left = p.x * 100 + "%"; el.style.top = p.y * 100 + "%"; };
  // Wide-Line: level with the eyes, either side of the head (from the face track; the skill tracks the head itself when it renders)
  let ear = { x: .5, y: .38, gap: .26 };            // head centre, eye level and head width (+ clearance), as fractions of the frame
  function earPos() {
    const B = cuMain() && cuMain().boxes, med = k => { const a = B.map(b => b[k]).sort((x, y) => x - y); return a[a.length >> 1]; };
    if (B && B.length) ear = { x: +(med(1) + med(3) / 2).toFixed(3), y: +(med(2) + med(4) * .42).toFixed(3), gap: med(3) * 1.9 + .06 };
    return ear;
  }
  // the caption box spans the frame symmetrically round the head, so the gap sits on the head whatever each side's length
  const earSize = () => { const pw = phone.clientWidth; cap.style.setProperty("--egap", ear.gap * pw + "px"); cap.style.setProperty("--ew", 2 * Math.min(ear.x, 1 - ear.x) * pw + "px"); };
  requestAnimationFrame(() => {
    phone.style.setProperty("--ph", phone.clientHeight + "px"); phone.style.setProperty("--fw", short() * WTXT() + "px"); hookVars();
    if (capStyle === "ear-to-ear") earSize();
    fitEm(); paintBack(); requestAnimationFrame(drawZones);              // the zones check the hook once its fitted size is known
  });
  place(hk, P0("hook")); place(cap, capStyle === "ear-to-ear" ? earPos() : P0(lay));
  // the app areas ticked under "Check for", and a yellow line when the hook or the captions sit in one of them
  function drawZones() {
    zl.innerHTML = "";
    const on = onZ(), top = [], bot = [];
    on.forEach(z => { for (const a of ZD[z].areas || []) { zl.append(h("i", { class: "z-" + z, title: `${ZD[z].name}: ${a.label}`, style: { left: a.l * 100 + "%", top: a.t * 100 + "%", width: (a.r - a.l) * 100 + "%", height: (a.b - a.t) * 100 + "%" } }));
      if (a.r - a.l > .4) (a.t <= 0 ? top : a.b >= 1 ? bot : []).push([z, a]); } });
    // one label for the top bars and one for the caption areas, naming the apps (three stacked labels don't fit a top bar)
    const lab = (list, where) => { if (!list.length) return; const names = [...new Set(list.map(([z]) => ZD[z].name))], kinds = [...new Set(list.map(([, a]) => a.label))];
      zl.append(h("span", { class: "zlab " + where, title: list.map(([z, a]) => `${ZD[z].name}: ${a.label}`).join(" · ") }, `${kinds.length === 1 ? kinds[0].charAt(0).toUpperCase() + kinds[0].slice(1) : where === "top" ? "Top bar" : "Caption area"} · ${names.join(", ")}`)); };
    lab(top, "top"); lab(bot, "bot");
    fitEm();                                      // the stressed word may need to clear the buttons just turned on (then the check runs)
  }
  function checkZones() {
    const r = phone.getBoundingClientRect(); if (wide || !r.width) return;
    const hits = (el, skip) => { if (!el.isConnected || el.classList.contains("hidden")) return []; const out = [];
      for (const part of skip ? $$(skip, el) : [el]) { const o = part.getBoundingClientRect(); if (!o.width) continue;
        const f = { l: (o.left - r.left) / r.width, t: (o.top - r.top) / r.height, r: (o.right - r.left) / r.width, b: (o.bottom - r.top) / r.height };
        for (const z of onZ()) for (const a of ZD[z].areas || []) if (Math.min(f.r, a.r) - Math.max(f.l, a.l) > .01 && Math.min(f.b, a.b) - Math.max(f.t, a.t) > .005) out.push(`${poss(ZD[z].name)} ${a.label}`); }
      return [...new Set(out)]; };
    const and = a => a.length < 2 ? a.join("") : a.slice(0, -1).join(", ") + " and " + a[a.length - 1];
    // a fitted stack is checked line by line: the stressed word was sized to clear the side buttons above, the small lines are what can be dragged clear
    const fitted = capStyle === "fitted-stack" && !!$(".fem", cap);
    const hh = noHook ? [] : hits(hk), ch = capStyle === "none" ? [] : hits(cap, fitted ? ".fpre .cw, .fem, .fpost .cw" : null), parts = [], it = hh.length && !ch.length ? "it" : "them";
    if (hh.length) parts.push("the hook is under " + and(hh)); if (ch.length) parts.push("the captions are under " + and(ch));
    zoneWarn.textContent = parts.length ? `Heads up: ${parts.join("; ")}. Drag ${it} clear of the shaded areas so the app doesn't cover ${it}.` : "";
    zoneWarn.classList.toggle("hidden", !parts.length);
    zoneInfo.textContent = emClear.length ? `The big stressed word is sized to stay clear of ${emClear.length > 1 ? "the side buttons (" + emClear.join(", ") + ")" : poss(emClear[0]) + " buttons"}. Claude sizes it the same way in the render.` : "";
    zoneInfo.classList.toggle("hidden", !emClear.length);
  }
  const recheck = () => requestAnimationFrame(checkZones);
  // dragged somewhere else: a way back to where Claude placed it (clear of the face), per item
  const paintTab = () => { const t = $$(".ltab", tabs).find(b => b.classList.contains("on")); if (t) $("small", t).textContent = cname(capOf(L, lay, S)) + (pos[lay] ? " · moved" : ""); };
  function paintBack() {
    const moved = [!noHook && HK !== "none" && pos.hook ? "hook" : null, capStyle !== "none" && pos[lay] ? lay : null].filter(Boolean), name = k => k === "hook" ? "the hook" : "the captions";
    backEl.innerHTML = ""; backEl.classList.toggle("hidden", !moved.length); if (!moved.length) return;
    const back = k => { delete pos[k]; save(); place(k === "hook" ? hk : cap, P0(k)); paintBack(); paintTab(); fitEm(); };
    const link = (k, txt) => h("a", { href: "#", title: `Put ${name(k)} back where Claude placed ${k === "hook" ? "it" : "them"}`, onclick: e => { e.preventDefault(); back(k); } }, txt);
    backEl.append(`You moved ${moved.map(name).join(" and ")}. `, ...(moved.length === 1 ? [link(moved[0], "Back to Claude's spot")] : ["Back to Claude's spot: ", link("hook", "hook"), " · ", link(lay, "captions")]));
  }
  const drag = (el, key) => el.onpointerdown = e => {
    e.preventDefault(); el.setPointerCapture(e.pointerId); el.classList.add("grab"); const r = phone.getBoundingClientRect(), o = el.getBoundingClientRect();
    const dx = e.clientX - (o.left + o.width / 2), dy = e.clientY - (o.top + o.height / 2);
    el.onpointermove = ev => { const p = { x: Math.min(.95, Math.max(.05, (ev.clientX - dx - r.left) / r.width)), y: Math.min(.97, Math.max(.03, (ev.clientY - dy - r.top) / r.height)) }; pos[key] = { x: +p.x.toFixed(3), y: +p.y.toFixed(3) }; place(el, p); if (el === cap) fitEm(); else recheck(); };
    el.onpointerup = () => { el.onpointermove = null; el.classList.remove("grab"); save(); paintTab(); paintBack(); fitEm(); };
  };
  drag(hk, "hook"); if (capStyle !== "ear-to-ear") drag(cap, lay);
  // ---- side panel
  const side = h("div", { class: "side" }); grid.append(side);
  const LP = capOnly ? { lays: [], rest: [] } : lookParts({ L, S, E, wide, long, words: capWords, save, render });     // layouts first; text, pictures, long-form parts after Captions
  // long-form: the parts of the edit, one at a time on the frame, with their controls at the top of this panel
  const partBox = LP.parts ? h("div", { class: "partBox" }, h("h3", {}, (LF_PARTS.find(x => x[0] === lookPart) || LF_PARTS[0])[1]), ...LP.parts.controls(lookPart)) : null;
  if (partBox) {
    const ST = LP.parts.stage(lookPart), covers = (ST.under || []).length > 0, tip = ST.tip ? h("div", { class: "small dim stTip" }, ST.tip) : null, partBack = h("div", { class: "small backSpot" });
    const PK = { text: ["text"], chapter: ["chapter"], pictures: ["pictures"], intro: ["agenda", "stay"], subscribe: ["subscribe"], ending: ["ending"], captions: [lay] };
    phone.after(h("div", { class: "layTabs lfTabs", role: "tablist" }, ...LF_PARTS.map(([k, n]) => h("button", { class: "ltab" + (k === lookPart ? " on" : ""), role: "tab", "aria-selected": String(k === lookPart), onclick: () => { lookPart = k; lookPartJump = true; render(); } }, h("b", {}, n), PK[k].some(x => pos[x]) ? h("small", {}, "moved") : null))), ...(tip ? [tip] : []), partBack);
    phone.append(...(ST.under || [])); if (ST.note || (lookPart === "captions" && capStyle === "none")) phone.append(h("div", { class: "stNote" }, ST.note || "No captions on this video. Pick a style to see them here."));
    if (capStyle !== "none" && !clo && (covers || lookPart !== "captions")) cap.classList.add("behind");      // the part in hand sits over the captions, and they can't be dragged by accident
    // a warning when a dragged part sits on the face (the median face box of the person on screen); the render keeps it off the face either way
    const onFace = el => { const B = cuMain() && cuMain().boxes; if (!B || !B.length) return false; const med = k => B.map(b => b[k]).sort((x, y) => x - y)[B.length >> 1], r = phone.getBoundingClientRect(), o = el.getBoundingClientRect(), fx = med(1), fy = med(2), fw = med(3), fh = med(4);
      return Math.min((o.right - r.left) / r.width, fx + fw) - Math.max((o.left - r.left) / r.width, fx) > .005 && Math.min((o.bottom - r.top) / r.height, fy + fh) - Math.max((o.top - r.top) / r.height, fy) > .005; };
    const warn = els => { const on = !covers && els.some((el, i) => pos[ST.items[i].key] && onFace(el)); zoneWarn.textContent = on ? "Heads up: this sits on your face. Drag it clear, or Claude will nudge it off your face in the edit." : ""; zoneWarn.classList.toggle("hidden", !on); };
    const fit = (d, p) => { place(d, p); d.style.maxWidth = Math.min(92, 200 * Math.min(p.x, 1 - p.x) - 2).toFixed(1) + "%"; };      // near an edge a part gets narrower and wraps, as in the render, so it never runs off the frame
    const items = (ST.items || []).map(it => { const d = h("div", { class: "drag part", title: "Drag to place it" }, it.el); phone.append(d); fit(d, pos[it.key] || it.def);
      d.onpointerdown = e => { e.preventDefault(); d.setPointerCapture(e.pointerId); d.classList.add("grab"); const r = phone.getBoundingClientRect(), o = d.getBoundingClientRect(), dx = e.clientX - (o.left + o.width / 2), dy = e.clientY - (o.top + o.height / 2);
        d.onpointermove = ev => { const p = { x: Math.min(.97, Math.max(.03, (ev.clientX - dx - r.left) / r.width)), y: Math.min(.97, Math.max(.03, (ev.clientY - dy - r.top) / r.height)) }; pos[it.key] = { x: +p.x.toFixed(3), y: +p.y.toFixed(3) }; fit(d, p); warn(items); };
        d.onpointerup = () => { d.onpointermove = null; d.classList.remove("grab"); save(); render(); }; };
      return d; });
    if (items.length) requestAnimationFrame(() => warn(items));
    const mv = (ST.items || []).filter(it => pos[it.key]);
    if (mv.length) { partBack.append(`You moved ${mv.map(x => x.name).join(" and ")}. `, h("a", { href: "#", onclick: e => { e.preventDefault(); mv.forEach(x => delete pos[x.key]); save(); render(); } }, "Back to the template's spot")); }
    if (S.screenInput) side.append(...LP.lays);      // Screen + Camera asks for the screen recording first
    side.append(partBox);
    if (lookPartJump) { lookPartJump = false; requestAnimationFrame(() => grid.scrollIntoView({ block: "start" })); }
  }
  if (!(partBox && S.screenInput)) side.append(...LP.lays);
  side.append(...[cuMovePanel(phone, lay === "full" ? vid : null, save, render), cuTplPanel(L, save), cuPacePanel(L, save)].filter(Boolean));
  { const slot = h("div"); side.append(slot); cuRulesBox().then(b => { if (slot.isConnected) slot.replaceWith(b); }); }
  const opt = (label, items, cur, set) => h("div", { class: "hopt" }, h("span", { class: "small muted" }, label), h("div", { class: "seg sm" }, ...items.map(([k, n]) => h("button", { class: cur === k ? "on" : "", onclick: () => { set(k); save(); render(); } }, n))));
  const sizeSl = h("input", { type: "range", min: 70, max: 150, value: Math.round((HO.size || 1) * 100), oninput: e => { HO.size = +(e.target.value / 100).toFixed(2); hookVars(); save(); requestAnimationFrame(recheck); } });
  fitNote = h("div", { class: "hint" });
  const hookOpts = h("div", { class: "hopts" }, h("div", { class: "hopt" }, h("span", { class: "small muted" }, "Size"), sizeSl));
  if (HK === "glass-pill") {
    hookOpts.append(opt("Glass", [["dark", "Dark"], ["light", "Light"], ["clear", "Clear"], ["accent", "Accent"]], HO.tint || "dark", k => HO.tint = k),
      opt("Shape", [["pill", "Pill"], ["card", "Rounded"]], HO.shape || "pill", k => HO.shape = k),
      h("div", { class: "hopt" }, h("span", { class: "small muted" }, "Blur"), h("input", { type: "range", min: 0, max: 40, value: HO.blur ?? 22, oninput: e => { HO.blur = +e.target.value; hookVars(); save(); } })));
  }
  if (HK === "lower-box") {
    // the colours: black or white boxes by default, the brand colour, or any two colours. The bracket line always takes the opposite pair.
    hookOpts.append(opt("Colours", [["black", "Black box"], ["white", "White box"], ["accent", "Brand colour"], ["custom", "Custom"]], HO.box || boxDef, k => {
      HO.box = k; if (k === "custom") { HO.boxColor = HO.boxColor || "#000000"; HO.textColor = HO.textColor || "#ffffff"; } }));
    const pick = (label, k) => h("label", { class: "hopt" }, h("span", { class: "small muted" }, label),
      h("input", { type: "color", value: HO[k], oninput: e => { HO[k] = e.target.value; hookVars(); save(); } }));
    if ((HO.box || boxDef) === "custom") hookOpts.append(pick("Box", "boxColor"), pick("Text", "textColor"));
    hookOpts.append(h("div", { class: "hint" }, "A bracket line under the hook always takes the opposite colours."));
  }
  const two = t => { const ls = t.split("\n"); return ls.length > 2 ? ls[0] + "\n" + ls.slice(1).join(" ").replace(/\s+/g, " ") : t; };      // a hook is two lines at most
  // an empty box = Claude's hook (that's what gets rendered), shown as the placeholder; "No text hook" is the way to have none
  const hookHint = h("div", { class: "hint" }), paintHookHint = () => { hookHint.textContent = hookOptions().some(o => sameHook(o.text, L.hookText)) ? "Your pick on the Hook tab. Change anything." : sug.hookText ? (L.hookText ? "You changed Claude's hook. Clear the box to go back to Claude's." : "Claude wrote this from your opening line. Change anything. To have no hook, pick “No hook”.") : (L.hookText ? "Your hook. Claude writes one from your opening line if you clear this." : "Claude writes this from your opening line."); };
  paintHookHint();
  if (clo) {
    const tbox = sd => { const ta = h("textarea", { rows: 2, placeholder: (SC[sd] && SC[sd].title ? "Claude's: " + SC[sd].title.replace(/\n/g, " / ") : "Two short lines: press return once for line two"),
        onkeydown: e => { if (e.key === "Enter" && e.target.value.includes("\n")) e.preventDefault(); },
        oninput: e => { const t = two(e.target.value); if (t !== e.target.value) e.target.value = t; setCL(sd, "title", t.trim() ? t : ""); paintClone(); } }, two((CL[sd] || {}).title || ""));
      const bi = h("input", { type: "text", placeholder: SC[sd] && SC[sd].bracket ? `Claude's: (${SC[sd].bracket})` : (sd === "left" ? "Bracket line, e.g. (no plan)" : "Bracket line, e.g. (one weekly plan)"), value: (CL[sd] || {}).bracket || "",
        oninput: e => { setCL(sd, "bracket", e.target.value.replace(/^\s*\(|\)\s*$/g, "").trim()); paintClone(); } });
      return h("div", { class: "ctl" }, h("div", { class: "small muted" }, sd === "left" ? "Left: you standing on the left" : "Right: you standing on the right"), ta, bi); };
    side.append(h("h3", {}, "Titles above your heads"), h("div", { class: "cloneT" }, tbox("left"), tbox("right")),
      h("div", { class: "hint" }, SC.left || SC.right ? "Claude wrote these from your lines. Empty boxes use Claude's titles. They stay on screen from the first frame to the last, in your brand colour." : "Two short lines each and a bracket line under them. Empty boxes: Claude writes them from your lines."),
      h("div", { class: "hopt", style: { marginTop: "10px" } }, h("span", { class: "small muted", style: { minWidth: "max-content" } }, "The better way is on the"),
        h("div", { class: "seg sm" }, ...[["left", "Left"], ["right", "Right"]].map(([k, n]) => h("button", { class: accSide() === k ? "on" : "", onclick: () => { CL.accent = k; L.clone = CL; save(); render(); } }, n)))),
      h("div", { class: "hint" }, "The side doing it the better way gets the brand-colour caption box. The other side's box is white."));
  }
  const hvName = () => { const id = L.hookVisual || (sug.hookVisual && sug.hookVisual.pick); return id && id !== "style" ? (CAT.hookVisuals.find(x => x.id === id) || {}).name : null; };
  if (!noHook) side.append(h("h3", {}, "Text hook"), hvName() ? h("div", { class: "hint", style: { marginBottom: "6px" } }, `Opens with “${hvName()}”. Change how it opens on the Hook tab.`) : null, h("textarea", { rows: 2, placeholder: sug.hookText ? "Empty uses Claude's hook: " + sug.hookText.replace(/\n/g, " / ") : "Two lines at most: press return once for line two",
      onkeydown: e => { if (e.key === "Enter" && e.target.value.includes("\n")) e.preventDefault(); },
      oninput: e => { const t = two(e.target.value); if (t !== e.target.value) { const c = e.target.selectionStart; e.target.value = t; e.target.selectionEnd = Math.min(c, t.length); }
        if (t.trim()) L.hookText = t; else delete L.hookText; save(); fillHook(t.trim() ? t : (sug.hookText || "Your hook goes\nhere")); hookVars(); paintHookHint(); requestAnimationFrame(recheck); } }, two(L.hookText || sug.hookText || "")),
    HK === "lower-box" ? h("input", { type: "text", placeholder: "Optional third line, in brackets (smaller)", value: L.hookBracket || "",
      oninput: e => { const t = e.target.value.replace(/^\s*\(|\)\s*$/g, "").trim(); if (t) L.hookBracket = t; else delete L.hookBracket; save(); fillHook(L.hookText || sug.hookText || "Your hook goes\nhere"); hookVars(); requestAnimationFrame(recheck); } }) : null,
    hookHint, fitNote,
    h("div", { class: "chips", style: { marginTop: "10px" } }, ...CAT.hookStyles.map(x => h("button", { class: "chip" + (HK === x.id ? " on" : ""), title: x.id === "none" ? "No hook text and no hook pictures: the video opens straight on you" : null, onclick: () => { L.hook = x.id; if (x.id === "none") CH.hookPick = "none"; else if (CH.hookPick === "none") delete CH.hookPick; delete HO.fit; save(); render(); } }, x.id === "none" ? "No hook" : x.name))));
  const cdesc = id => id === "none" ? "captions off" : cname(id);
  const earSkill = CAT.styles.find(x => x.kind === "caption" && x.caption === "ear-to-ear");
  const fitSkill = CAT.styles.find(x => x.kind === "caption" && x.caption === "fitted-stack"), fitBy = "Made by the Fit-to-Frame Captions skill" + (fitSkill && !fitSkill.installed ? " (not installed yet)" : "");
  (!partBox ? side : lookPart === "captions" ? partBox : h("div")).append(h("h3", {}, partBox ? "Style" : "Captions"),
    h("div", { class: "chips" }, ...CAT.captionStyles.filter(x => clo ? (x.only === "clone" || x.id === "none") : capOnly ? x.id === S.caption || x.id === capStyle : !x.only && (!x.wide || wide || capStyle === x.id)).map(x => h("button", { class: "chip" + (capStyle === x.id ? " on" : ""), title: x.id === "fitted-stack" ? fitBy : x.blurb || null, onclick: () => { L.capByLayout[lay] = x.id; if (S.layouts.length === 1) L.caption = x.id; save(); render(); } }, x.name))),
    capStyle === "fitted-stack" ? h("div", { class: "hint" }, "Fit-to-frame: " + fitBy.charAt(0).toLowerCase() + fitBy.slice(1) + ".") : null,
    capStyle === "ear-to-ear" ? h("div", { class: "hint" }, "Wide-Line: placed for you, level with your eyes either side of your head, never touching it. 2 to 4 words build on the left, then on the right, one line each." + (earSkill && !earSkill.installed ? " Made by the Wide-Line Captions skill (not installed yet)." : "")) : null,
    S.layouts.length > 1 ? h("div", { class: "hint" }, "Each layout keeps its own captions. This is ", h("b", {}, lname(lay)), ". ", ...S.layouts.filter(l => l !== lay).map((l, i, arr) => [`${lname(l)}: ${cdesc(capOf(L, l, S))}`, i < arr.length - 1 ? " · " : ". "]).flat(), " ",
      h("a", { href: "#", onclick: e => { e.preventDefault(); for (const l of S.layouts) { L.capByLayout[l] = capStyle; L.capType = L.capType || {}; L.capType[l] = { ...(L.capType[lay] || {}) }; if (pos[lay]) pos[l] = { ...pos[lay], ...(l === "split" ? { y: pos[l] ? pos[l].y : pos[lay].y } : {}) }; } save(); render(); toast(`${cname(capStyle)} on every layout`); } }, "Use this style on every layout")) : null);
  // caption type for this layout: font, emphasis font, letter spacing, size. Fonts: the creator's own first, then good caption fonts, then everything on this computer.
  const applyType = () => {
    cap.style.setProperty("--cf", CT.font ? ufam(CT.font, "bold") + ", var(--fmain)" : "var(--fmain)");
    cap.style.setProperty("--cef", CT.emFont ? ufam(CT.emFont, "italic") + ", var(--faccent)" : "var(--faccent)");
    cap.style.setProperty("--cls", ((CT.spacing || 0) / 100).toFixed(3) + "em"); cap.style.setProperty("--cs", CT.size || 1);
    cap.style.setProperty("--cc", CT.color || "#ffffff"); if (CT.accentColor) cap.style.setProperty("--accent", CT.accentColor); else cap.style.removeProperty("--accent");
    fitEm(); recheck();
  };
  const fontSel = (key, kind) => fontPick(CT, key, kind, () => { save(); applyType(); });
  const tRow = (label, el, rc) => h("div", { class: "hopt" + (rc ? " " + rc : "") }, h("span", { class: "small muted" }, label), el);      // rc "col": a long label sits above its control
  const segRow = (label, items, curv, set, after = repaintCap, cls = "seg sm", rc) => tRow(label, h("div", { class: cls }, ...items.map(([k, n, t]) => h("button", { class: (cls.includes("chips") ? "chip" : "") + (curv === k ? " on" : ""), title: t || "", onclick: e => { set(k); save(); $$("button", e.currentTarget.parentNode).forEach(b => b.classList.toggle("on", b === e.currentTarget)); after(k); } }, n))), rc);
  const cdef = CAT.captionStyles.find(c => c.id === capStyle) || {};
  const accOn = CT.accent !== undefined ? CT.accent : (ACC_DEFAULT[capStyle] !== undefined ? ACC_DEFAULT[capStyle] : true);
  const wordsLab = h("span", { class: "small", style: { minWidth: "62px", textAlign: "right" } }), wN = () => CT.words || cdef.words || 3;
  wordsLab.textContent = (window.auraiLang && auraiLang() === "my" ? tt("{1} words", { 1: wN() }) : wN() + (wN() > 1 ? " words" : " word"));
  const isEar = capStyle === "ear-to-ear", isClo = capStyle === "clone-box";          // words per side, one line and the fade-up are the style itself; Clone boxes: one line, no stressed words, the box colours are the style
  const capTypeBox = capStyle === "none" ? null : h("div", { class: "hopts" },
    isEar ? null : tRow("Words", h("div", { class: "row", style: { flex: 1, gap: "10px", flexWrap: "nowrap" } }, h("input", { type: "range", min: 1, max: 8, value: wN(), style: { flex: 1 },
      oninput: e => { CT.words = +e.target.value; wordsLab.textContent = (window.auraiLang && auraiLang() === "my" ? tt("{1} words", { 1: wN() }) : wN() + (wN() > 1 ? " words" : " word")); save(); repaintCap(); } }), wordsLab)),
    capStyle === "signature" || capStyle === "fitted-stack" || isEar || isClo ? null : segRow("Lines", [[1, "One"], [2, "Two"], [3, "Three"]], CT.lines || cdef.lines || 1, k => CT.lines = k),
    isEar || isClo ? null : segRow("Animate", (CAT.captionAnims || []).map(x => [x.id, x.name, x.hint]), CT.anim || cdef.anim || "cut", k => CT.anim = k),
    isEar || isClo ? null : tRow("Accent", h("label", { class: "switch small" }, h("input", { type: "checkbox", checked: accOn, onchange: e => { CT.accent = e.target.checked; save(); render(); } }), h("i"), accOn ? "On the words you stress" : "Off: one font all the way through")),
    accOn ? tRow("Accent font", fontSel("emFont", "italic")) : null,
    accOn ? segRow("Stressed word", (CAT.emphasisAnims || []).map(x => [x.id, x.name]), CT.emAnim || (capStyle === "signature" ? "echo" : "none"), k => CT.emAnim = k, repaintCap, "chips") : null,
    isClo ? null : tRow("Colours", h("div", { class: "row", style: { gap: "14px", flexWrap: "nowrap" } },
      h("label", { class: "small", style: { display: "flex", alignItems: "center", gap: "6px" } }, h("input", { type: "color", class: "swatch", value: CT.color || "#ffffff", oninput: e => { CT.color = e.target.value; applyType(); save(); } }), "Text"),
      accOn ? h("label", { class: "small", style: { display: "flex", alignItems: "center", gap: "6px" } }, h("input", { type: "color", class: "swatch", value: CT.accentColor || accentHex(), oninput: e => { CT.accentColor = e.target.value; applyType(); save(); } }), "Accent") : null,
      (CT.color || CT.accentColor) ? h("a", { href: "#", class: "small", onclick: e => { e.preventDefault(); delete CT.color; delete CT.accentColor; save(); render(); } }, "Your brand colours") : null)),
    tRow("Font", fontSel("font", "bold")),
    tRow("Spacing", h("input", { type: "range", min: -10, max: 20, value: CT.spacing || 0, oninput: e => { CT.spacing = +e.target.value || undefined; applyType(); save(); } })),
    tRow("Size", h("input", { type: "range", min: 70, max: 140, value: Math.round((CT.size || 1) * 100), oninput: e => { const v = +(e.target.value / 100).toFixed(2); CT.size = v === 1 ? undefined : v; applyType(); save(); } })),
    h("div", { class: "hint", style: { margin: 0 } }, capStyle === "bold-stack" ? "Bold stack: one font in a centred stack. The word you stress goes bold and bigger, the rest stay medium, and the words rise in one at a time. " : capStyle === "signature" ? "Signature echo: plain captions, and on the words you stress (one word, or up to three) the phrase repeats three times, layered, fading up one after another. " : "",
      "The preview replays the animation every few seconds. Font menus: type to search every font on this computer. ",
      h("a", { href: "#", onclick: e => { e.preventDefault(); L.capType[lay] = {}; save(); render(); } }, "Reset")));
  // zooms: slow drift per layout, strength, punch-ins on sentence cuts, a fast intro zoom with motion blur
  L.zoom = L.zoom || {}; const Z = L.zoom; Z.drift = Z.drift || {};
  const driftOn = l => Z.drift[l] !== undefined ? Z.drift[l] : l !== "split";
  const zv = () => $("video", phone) || $("img", phone);
  // quick preview on the phone when a zoom option is picked: a label says what is showing, so the size is easy to judge
  // (Jet 2026-11-27: "when i click theese, show the qucik preview on the side so ican see how much is it")
  const zBadge = (txt, ms) => { let b = $(".zBadge", phone); if (!b) { b = h("div", { class: "zBadge", style: { position: "absolute", left: "50%", top: "12px", transform: "translateX(-50%)", zIndex: 30, padding: "4px 10px", borderRadius: "999px", background: "rgba(0,0,0,.72)", color: "#fff", font: "600 12px/1.4 system-ui", pointerEvents: "none", whiteSpace: "nowrap" } }); if (getComputedStyle(phone).position === "static") phone.style.position = "relative"; phone.append(b); }
    b.textContent = txt; b.style.opacity = "1"; clearTimeout(b._t); b._t = setTimeout(() => { b.style.opacity = "0"; }, ms); };
  const demoPunch = k => { const v0 = zv(); if (!v0) return; if (!k) { zBadge("No zoom on new sentences", 1200); return; } v0.style.transformOrigin = eyeAt(); const z = `scale(${1 + k / 100})`;
    zBadge(`Zoom in on a new sentence: ${k}%`, 2600);
    const a = v0.animate([{ transform: "scale(1)", offset: 0 }, { transform: "scale(1)", offset: .3 }, { transform: z, offset: .3001 }, { transform: z, offset: .85 }, { transform: "scale(1)", offset: .8501 }, { transform: "scale(1)", offset: 1 }], { duration: 2600, easing: "linear" });
    a.onfinish = () => { v0.style.transformOrigin = ""; }; };
  const demoDrift = () => { const v0 = zv(); if (!v0) return; const zs = Z.strength === "medium" ? 1.1 : 1.05; v0.style.transformOrigin = eyeAt();
    zBadge(`Slow zoom, ${Z.strength === "medium" ? "medium" : "subtle"}: ${Math.round((zs - 1) * 100)}% over each block`, 2800);
    const a = v0.animate([{ transform: `scale(${zs})` }, { transform: "scale(1)" }], { duration: 2400, easing: "cubic-bezier(.25,.6,.3,1)" }); a.onfinish = () => { v0.style.transformOrigin = ""; }; };
  const applyZoom = () => { const v0 = zv(); if (!v0) return; v0.style.setProperty("--zs", Z.strength === "medium" ? 1.1 : 1.05); v0.classList.toggle("zdrift", driftOn(lay)); };
  // intro: a smooth zoom on the first shot around the eyes (they stay at the same height), never smaller than the shot (no black edges), no blur
  const eyeAt = () => { const B = cuMain() && cuMain().boxes, med = k => { const a = B.map(b => b[k]).sort((x, y) => x - y); return a[a.length >> 1]; };
    return B && B.length ? `${((med(1) + med(3) / 2) * 100).toFixed(1)}% ${((med(2) + med(4) * .42) * 100).toFixed(1)}%` : "50% 38%"; };
  const iDur = () => Z.introDur || 2, iZ = () => 1 + (Z.introPct || 30) / 100;
  const demoIntro = k => { const v0 = zv(); if (!v0 || !k || k === "none") return; v0.style.transformOrigin = eyeAt(); const z = `scale(${iZ()})`;
    zBadge(`Intro ${k === "in" ? "zoom in" : "zoom out"}: ${Z.introPct || 30}% over ${iDur().toFixed(1)} s`, iDur() * 1000 + 900);
    const a = v0.animate(k === "in" ? [{ transform: "scale(1)" }, { transform: z }] : [{ transform: z }, { transform: "scale(1)" }], { duration: iDur() * 1000, easing: "cubic-bezier(.45,0,.55,1)", fill: "forwards" });
    a.onfinish = () => setTimeout(() => { a.cancel(); v0.style.transformOrigin = ""; }, k === "in" ? 700 : 0); };
  const iLab = h("span", { class: "small", style: { minWidth: "44px", textAlign: "right" } }, iDur().toFixed(1) + " s");
  const iRow = h("div", { class: "hopts", style: { margin: 0 } },
    tRow("Intro length", h("div", { class: "row", style: { flex: 1, gap: "10px", flexWrap: "nowrap" } }, h("input", { type: "range", min: 5, max: 40, step: 1, value: Math.round(iDur() * 10), style: { flex: 1 },
      oninput: e => { Z.introDur = +(e.target.value / 10).toFixed(1); iLab.textContent = Z.introDur.toFixed(1) + " s"; save(); }, onchange: () => demoIntro(Z.intro) }), iLab)),
    segRow("How far", [[15, "15%"], [20, "20%"], [30, "30%"], [40, "40%"]], Z.introPct || 30, k => Z.introPct = k, () => demoIntro(Z.intro)));
  iRow.style.display = (Z.intro || "none") === "none" ? "none" : "";
  const zoomBox = h("div", { class: "hopts" },
    tRow("Slow zoom", h("div", { class: "chips" }, ...S.layouts.map(l => h("button", { class: "chip" + (driftOn(l) ? " on" : ""), onclick: e => { Z.drift[l] = !driftOn(l); e.currentTarget.classList.toggle("on", driftOn(l)); save(); applyZoom(); } }, lname(l))))),
    segRow("Strength", [["subtle", "Subtle"], ["medium", "Medium"]], Z.strength || "subtle", k => Z.strength = k, () => { applyZoom(); demoDrift(); }),
    segRow("Zoom in on new sentences", [[0, "Off"], [5, "5%"], [10, "10%"], [15, "15%"], [20, "20%"]], Z.punch === false ? 0 : (Z.punchPct ?? 10), k => { Z.punchPct = k; Z.punch = k > 0; }, demoPunch, "seg sm", "col"),
    segRow("Intro", (CAT.zoomIntros || []).map(x => [x.id, x.name, x.hint]), Z.intro || "none", k => Z.intro = k, k => { iRow.style.display = k === "none" ? "none" : ""; demoIntro(k); }), iRow,
    h("div", { class: "hint", style: { margin: 0 } }, "Slow zoom = an eased zoom out over each block, on the layouts that are lit. Zoom in on new sentences = how far it cuts in when a new sentence starts. Intro = a smooth zoom on the first shot around your eyes, eased in and out (pick one to see it)."));
  requestAnimationFrame(applyZoom);
  requestAnimationFrame(applyType);
  if (!capOnly) side.append(h("h3", {}, "Filter"), h("div", { class: "filters" }, ...CAT.filters.map(f => h("div", { class: "ftile" + (L.filter === f.id ? " on" : ""), onclick: () => { L.filter = f.id; save(); $$("video", phone).forEach(x => x.style.filter = f.css); $$(".ftile", side).forEach(t => t.classList.toggle("on", t._f === f.id)); } }, h("div", { class: "fi", style: { backgroundImage: `url(${media(cur.id, "thumb.jpg")})`, filter: f.css } }), h("div", {}, f.name)))));
  $$(".ftile", side).forEach((t, i) => t._f = CAT.filters[i].id);
  // sound: music from the creator's folder. "Claude picks" (by the style's music rules), or choose a song and drag where it starts.
  const mus = h("div", { class: "mus" }), musMore = h("div", { class: "mus" }), audio = window._mAudio || (window._mAudio = new Audio());
  const fmtS = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
  // "I'll choose" opens the song list; nothing changes until a song is clicked (until then it's still Claude's pick)
  const choosing = () => SD.track === "auto" && songPick === cur.id;
  const claudePicks = data => { songPick = null; SD.track = "auto"; delete SD.trackStart; save(); audio.pause(); paintMusic(data); };
  const iChoose = data => { if (SD.track === "auto") songPick = cur.id; window._songList = true; paintMusic(data); };
  // in Sound: the folder, and "Claude picks" or the song you chose (with a way back to Claude's pick)
  const paintMusSum = data => {
    mus.innerHTML = ""; if (!SD.music) { if (!data.dir) mus.append(h("div", { class: "hint" }, "No music folder yet, so there's no music. Turn Music on to choose your folder.")); return; }
    const name = d => (d || "").split("/").filter(Boolean).pop() || "no folder yet";
    mus.append(h("div", { class: "row small", style: { gap: "8px", marginTop: "8px" } }, h("span", { class: "muted" }, "From"), h("b", { title: data.dir || "" }, name(data.dir)),
      h("a", { href: "#", onclick: async e => { e.preventDefault(); toast("Choose your music folder in the window that opens…", 4000); try { const r = await api("/api/music/folder", { method: "POST" }); if (r.dir) { CFG.music_dir = r.dir; toast("Music folder set"); load(); } } catch (er) { toast(errText(er), 7000); } } }, data.dir ? "Change folder" : "Choose your music folder")));
    if (choosing()) { mus.append(h("div", { class: "hint" }, "Pick a song in the list under More options. Until you do, Claude picks one. ", h("a", { href: "#", onclick: e => { e.preventDefault(); claudePicks(data); } }, "Let Claude pick"))); return; }
    if (SD.track === "auto") { mus.append(h("div", { class: "hint" }, `Claude picks a song from ${data.files.length ? `your ${data.files.length} songs` : "your music folder"} to suit the video, and where it starts. `,
      data.files.length ? h("a", { href: "#", onclick: e => { e.preventDefault(); iChoose(data); openMore(musSec); } }, "Choose it yourself") : null)); return; }
    const c0 = data.files.find(f => f.path === SD.track);
    mus.append(h("div", { class: "row small", style: { gap: "10px", marginTop: "8px" } }, h("span", {}, "♪ ", h("b", {}, c0 ? c0.name : String(SD.track).split("/").pop()), " " + tt("from {1}", { 1: fmtS(SD.trackStart || 0) })),
      h("a", { href: "#", onclick: e => { e.preventDefault(); openMore(musSec); } }, "Change"), h("button", { class: "btn sm quiet", onclick: () => claudePicks(data) }, "Let Claude pick")));
  };
  const paintMusic = (data, q) => {
    paintMusSum(data); musMore.innerHTML = ""; const mus = musMore;      // below: the song picker in More options
    if (!SD.music) { mus.append(h("div", { class: "hint", style: { margin: 0 } }, "Music is off. Turn it on under Sound to choose a song.")); return; }
    const auto = SD.track === "auto" && !choosing();
    mus.append(h("div", { class: "seg" },
      h("button", { class: auto ? "on" : "", onclick: () => claudePicks(data) }, "Claude picks"),
      h("button", { class: auto ? "" : "on", onclick: () => iChoose(data) }, "I'll choose")));
    if (auto) { mus.append(h("div", { class: "hint" }, `Claude picks a song from ${data.files.length ? `your ${data.files.length} songs` : "your music folder"} to suit the video, and where it starts.`)); return; }
    if (!data.files.length) { mus.append(h("div", { class: "hint" }, data.dir ? `No songs found in ${data.dir}` : "Choose your music folder first.")); return; }
    // the songs, as on the Preview's Edit tab (Jet 2026-11-09: "i want the music selection to have click button to listen"):
    // cover, title, artist; click a row to hear it from where it would start, "Use" to pick it; a chip per mood (music-profile.json)
    const prof = f => (musicProf && musicProf.get(f.path)) || null, vibesOf = f => { const p = prof(f); return p && p.vibes && p.vibes.length ? p.vibes : ["More songs"]; };
    const startOf = f => { const p = prof(f), sf = p && p.start_for; if (!sf) return 0; const len = (P && P.cut && P.cut.dur) || 60, k = ["30", "60", "90"].find(k => +k >= len) || "90"; return +(sf[k] ?? sf["60"] ?? 0) || 0; };
    const prev = window._mPrev || (window._mPrev = new Audio());
    const search = h("input", { type: "search", placeholder: "Search songs, artists or moods", value: q || "", style: { width: "100%", marginTop: "8px" }, onkeydown: e => e.stopPropagation(), oninput: () => fill() });
    const chips = h("div", { class: "sgChips" }), list = h("div", { class: "songs sgList" });
    const useIt = f => { prev.pause(); SD.track = f.path; SD.trackStart = startOf(f); songPick = null; window._songList = false; save(); audio.pause(); paintMusic(data); };
    const hear = (f, row) => {
      const url = new URL(abs(cur.id, f.path), location.href).href, on = prev.src === url && !prev.paused;
      list.querySelectorAll(".sgRow.playing").forEach(x => x.classList.remove("playing")); if (on) { prev.pause(); return; }
      audio.pause(); if (prev.src !== url) prev.src = url; const t0 = startOf(f); prev.currentTime = t0; prev.play().catch(() => {}); row.classList.add("playing");
      prev.ontimeupdate = () => { if (prev.currentTime > t0 + 20) prev.pause(); }; prev.onpause = prev.onended = () => row.classList.remove("playing");
    };
    const songRow = f => {
      const p = prof(f) || {}, picked = f.path === SD.track, url = new URL(abs(cur.id, f.path), location.href).href;
      const title = p.title || f.name.replace(/\s+-\s+[^-]+$/, ""), artist = p.artist || (/\s-\s(.+)$/.exec(f.name) || [, f.folder || t("Your song")])[1];
      const cov = h("div", { class: "sgCover" }); if (p.cover) cov.append(h("img", { src: "/aurai/libfile?p=" + encodeURIComponent(p.cover), alt: "", loading: "lazy" }));
      cov.insertAdjacentHTML("beforeend", '<span class="sgPlay"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path class="pl" d="M8 5v14l11-7z"/><path class="pa" d="M7 5h4v14H7zM13 5h4v14h-4z"/></svg></span>');
      const use = h("button", { class: "btn sm sgUse" + (picked ? "" : " primary"), disabled: picked, onclick: e => { e.stopPropagation(); useIt(f); } }, picked ? "Picked" : "Use");
      const row = h("div", { class: "sgRow" + (picked ? " on" : "") + (prev.src === url && !prev.paused ? " playing" : ""), title: "Click to listen" }, cov, h("div", { class: "sgText" }, h("b", {}, title), h("span", {}, artist)), use);
      row.onclick = () => hear(f, row); return row;
    };
    let cat = window._songCat || "all";
    const fill = () => {
      const all = data.files, ql = search.value.trim().toLowerCase(), n = new Map(); all.forEach(f => vibesOf(f).forEach(v => n.set(v, (n.get(v) || 0) + 1)));
      const picks = all.filter(f => (prof(f) || {}).jet_taste).length, cats = [["all", "All", all.length], ...(picks ? [["picks", "Jet's picks", picks]] : []), ...[...n].sort((a, b) => b[1] - a[1]).map(([v, c]) => [v, v, c])];
      if (!cats.some(([k]) => k === cat)) cat = "all";
      chips.innerHTML = ""; for (const [k, label, c] of cats) chips.append(h("button", { type: "button", class: "sgChip" + (cat === k ? " on" : ""), onclick: () => { cat = window._songCat = k; fill(); list.scrollTop = 0; } }, label, h("i", {}, String(c))));
      const hit = f => { const p = prof(f) || {}; return !ql || [f.name, f.folder, p.title, p.artist, ...(p.vibes || [])].some(x => x && String(x).toLowerCase().includes(ql)); };
      let rows = all.filter(hit); if (cat === "picks") rows = rows.filter(f => (prof(f) || {}).jet_taste); else if (cat !== "all") rows = rows.filter(f => vibesOf(f).includes(cat));
      list.innerHTML = ""; if (!rows.length) { list.append(h("div", { class: "hint", style: { margin: "10px" } }, "Nothing matches that.")); return; }
      if (cat === "all" && !ql) { const g = new Map(); rows.forEach(f => { const v = vibesOf(f)[0]; if (!g.has(v)) g.set(v, []); g.get(v).push(f); });
        for (const [v, fs] of [...g].sort((a, b) => b[1].length - a[1].length)) { list.append(h("div", { class: "sgGroup" }, v, h("i", {}, String(fs.length)))); fs.forEach(f => list.append(songRow(f))); } }
      else rows.forEach(f => list.append(songRow(f)));
      const on = list.querySelector(".sgRow.on"); if (on && !list.dataset.scrolled) { list.dataset.scrolled = 1; requestAnimationFrame(() => { list.scrollTop = on.offsetTop - list.offsetTop - 40; }); }
    };
    const cur0 = data.files.find(f => f.path === SD.track), browse = !cur0 || window._songList;
    if (browse) { fill(); mus.append(choosing() ? h("div", { class: "hint", style: { margin: "8px 0 0" } }, "Click a song to hear it, then Use to pick it. Until you do, Claude picks.") : null, search, chips, list); }
    if (!cur0) return;
    // waveform: drag (or click) to set where the song starts
    const cv = h("canvas", { class: "wave", width: 560, height: 70 }), lab = h("span", { class: "small" }), play = h("button", { class: "btn sm" }, "▶ Play from here");
    mus.append(h("div", { class: "row small", style: { marginTop: "10px", gap: "10px" } }, h("b", {}, "♪ " + cur0.name), h("a", { href: "#", onclick: e => { e.preventDefault(); window._songList = !window._songList; paintMusic(data); } }, window._songList ? "Hide songs" : "Change song")), cv, h("div", { class: "row", style: { gap: "10px", marginTop: "6px" } }, play, lab, h("span", { class: "small dim" }, "Drag on the waveform to choose where it starts")));
    const src0 = new URL(abs(cur.id, cur0.path), location.href).href; if (audio.src !== src0) { audio.pause(); audio.src = src0; }
    const paintPlay = () => { play.textContent = audio.paused ? "▶ Play from here" : "❚❚ Stop"; }; audio.onplay = audio.onpause = audio.onended = paintPlay; paintPlay();
    api("/api/music/wave?p=" + encodeURIComponent(cur0.path)).then(w => {
      if (!w.peaks) { lab.textContent = "Couldn't read this song"; return; }
      const D = w.duration, ctx = cv.getContext("2d"), draw = () => { const W = cv.width, H = cv.height, n = w.peaks.length, x0 = (SD.trackStart || 0) / D * W; ctx.clearRect(0, 0, W, H);
        w.peaks.forEach((p, i) => { const x = i / n * W, hh = Math.max(1, p * H); ctx.fillStyle = x < x0 ? "rgba(255,255,255,.18)" : accentHex(); ctx.fillRect(x, (H - hh) / 2, Math.max(1, W / n - .5), hh); });
        ctx.fillStyle = "#fff"; ctx.fillRect(x0 - 1, 0, 2, H); lab.textContent = `Starts at ${fmtS(SD.trackStart || 0)} of ${fmtS(D)}`; };
      const at = e => { const r = cv.getBoundingClientRect(); SD.trackStart = +Math.max(0, Math.min(D - 1, (e.clientX - r.left) / r.width * D)).toFixed(2); draw(); };
      cv.onpointerdown = e => { cv.setPointerCapture(e.pointerId); at(e); cv.onpointermove = at; }; cv.onpointerup = () => { cv.onpointermove = null; save(); paintMusSum(data); if (!audio.paused) { audio.currentTime = SD.trackStart || 0; } };
      play.onclick = () => { if (!audio.paused) { audio.pause(); return; } prev.pause(); audio.currentTime = SD.trackStart || 0; audio.play().catch(() => {}); };
      audio.ontimeupdate = () => { if (audio.currentTime > (SD.trackStart || 0) + 15) audio.pause(); };
      draw();
    });
  };
  let musicData = { dir: null, files: [] }, musicProf = window._musicProf || null;
  const load = () => api("/api/music").then(async m => { musicData = m;
    if (!musicProf || musicProf.dir !== m.dir) { try { const pr = await (await fetch("/aurai/libfile?p=" + encodeURIComponent((m.dir || "") + "/music-profile.json"))).json(); musicProf = new Map((pr.songs || []).map(x => [x.file, x])); } catch { musicProf = new Map(); } musicProf.dir = m.dir; window._musicProf = musicProf; }
    paintMusic(m); }).catch(() => paintMusic(musicData));
  if (!capOnly) side.append(h("h3", {}, "Sound"),
    h("div", { class: "row" }, h("label", { class: "switch" }, h("input", { type: "checkbox", checked: SD.music, onchange: e => { SD.music = e.target.checked; save(); if (!SD.music) audio.pause(); paintMusic(musicData); if (CU.mix) CU.mix(); } }), h("i"), "Music")), mus,
    h("div", { style: { marginTop: "14px" } }, h("div", { class: "small muted", style: { marginBottom: "6px" } }, "Sound effects"),
      h("div", { class: "seg" }, ...CAT.sfxModes.map(x => h("button", { class: SD.sfx === x.id ? "on" : "", title: x.hint || "", onclick: () => { SD.sfx = x.id; save(); render(); } }, x.name))),
      h("div", { class: "hint" }, CFG.sfxReady ? (CAT.sfxModes.find(x => x.id === SD.sfx) || {}).hint || "No sound effects." :      // nothing to use yet: say so, and where to set it
        [h("span", { style: SD.sfx === "off" ? null : { color: "var(--warn)" } }, (CFG.sfx_dir ? `Your sound-effects folder isn't there (${CFG.sfx_dir}), so ` : SD.sfx === "off" ? "No sound-effects folder yet, so " : "There's no sound-effects folder yet, so ")
          + (SD.sfx === "off" ? "no sound effects. " : "Claude has no effects to add. ")), h("a", { href: "#/settings" }, CFG.sfx_dir ? "Change your sound-effects folder" : "Choose your sound-effects folder")])));
  load();
  // The box shows only the user's own note. Lines the app writes for Claude (the client's B-roll folder, Clip Finder's clip
  // notes, variation briefs) stay in look.note so Claude still reads them, but are kept out of the box and put back on every
  // save (Jet 2026-11-27: "why those notes showing here? ... no more space or looking messy").
  const SYS_NOTE = /^(B-ROLL \(Clip Finder\):|CLIP FINDER NOTE: |VARIATION \d+ of \d+ \(Clip Finder\):)/;
  const noteLines = String(L.note || "").split("\n"), sysNote = noteLines.filter(l => SYS_NOTE.test(l)), ownNote = noteLines.filter(l => !SYS_NOTE.test(l)).join("\n").trim();
  side.append(h("h3", {}, "Anything else?"), h("textarea", { rows: 3, placeholder: "None of these quite right? Mix two hook or caption styles, a font you want, a colour... tell Claude.",
    oninput: e => { const t = [e.target.value.trim() ? e.target.value : "", ...sysNote].filter(Boolean).join("\n"); L.note = t || undefined; save(); } }, ownNote), h("div", { class: "hint" }, "Claude reads this with your choices and builds it into the preview."));
  // ---- More options: the fine detail, folded away (open or closed is remembered on this computer)
  const sec = (title, ...kids) => h("div", { class: "moSec" }, h("h4", {}, title), ...kids), musSec = sec("Song", musMore);
  const moreBox = h("details", { class: "moreOpts", open: lsGet(LOOK_MORE) === "1" },
    h("summary", {}, h("span", {}, "More options"), h("span", { class: "small dim" }, (window.auraiLang && auraiLang() === "my" ? [!noHook && HK !== "none" ? tt(HK === "glass-pill" ? "hook size and glass" : "hook size") + "၊ " + tt("hook timing") : "", capTypeBox ? tt("caption fonts and animation") : "", capOnly || clo ? "" : tt("zooms"), capOnly ? "" : tt("choosing the song, sound mix")].filter(Boolean).join("၊ ") : [!noHook && HK !== "none" ? "hook size" + (HK === "glass-pill" ? " and glass" : "") + ", hook timing" : "", capTypeBox ? "caption fonts and animation" : "", capOnly || clo ? "" : "zooms", capOnly ? "" : "choosing the song, sound mix"].filter(Boolean).join(", ")))),
    !noHook && HK !== "none" ? sec(HK === "glass-pill" ? "Hook size and glass" : "Hook", hookOpts) : null,
    !noHook && HK !== "none" ? sec("Hook timing", cuHookTiming(L, save, hk)) : null,
    capTypeBox && !partBox ? sec(S.layouts.length > 1 ? `Caption type · ${lname(lay)}` : "Caption type", capTypeBox) : null,
    capOnly || clo ? null : sec("Zooms", zoomBox), capOnly ? null : musSec, capOnly ? null : sec("Sound mix", cuMixer(SD, save, styleOf())));
  if (partBox && capTypeBox && lookPart === "captions") partBox.append(h("h3", {}, "Caption type"), capTypeBox);      // long-form: everything about the captions is in the Captions part
  moreBox.addEventListener("toggle", () => lsSet(LOOK_MORE, moreBox.open ? "1" : "0"));
  function openMore(el) { if (!moreBox.open) moreBox.open = true; requestAnimationFrame(() => el.scrollIntoView({ block: "nearest", behavior: "smooth" })); }
  side.append(moreBox);
  side.append(h("h3", {}, "Save time next video"), h("div", { class: "row" },
    h("button", { class: "btn sm", onclick: e => busy(e.currentTarget, "Saving…", async () => {       // a copy, so later tweaks here never change the saved look
      const look = clone({ ...L, hookText: undefined, hookBracket: undefined, clone: undefined, autoPos: undefined, note: undefined }); if (look.hookOpts) delete look.hookOpts.fit; if (/^my-/.test(look.hookVisual || "")) delete look.hookVisual;
      const body = { look, sound: clone(SD) }; await api("/api/my-look", { method: "PUT", body }); CFG.defaultLook = clone(body); toast("Saved as your look. Use it on any video from here."); }, true) }, "Save as my look"),
    CFG.defaultLook ? h("button", { class: "btn sm quiet", onclick: () => { const d = clone(CFG.defaultLook) || {}; CH.look = { ...(d.look || {}), hookText: L.hookText, hookBracket: L.hookBracket, clone: L.clone, autoPos: L.autoPos, note: L.note };
      if (CH.look.hookOpts) delete CH.look.hookOpts.fit; CH.sound = d.sound || {}; save(); render(); toast("Your saved look is on this video"); } }, "Use my saved look") : null, batchBtn()),
    h("div", { class: "hint" }, "Your look is everything on this page (captions, hook style, filter, sound, layouts, zooms) except this video's own words: its hook text, bracket line, titles and note. Use it on any video in any style. To keep the whole edit, save it as your own style at the end."));
  save();
}
let lookLay = null, songPick = null;          // songPick: the video whose song list is open with no song chosen yet

// a font the creator picked, as a face the page can draw (kind "italic" = the accent face)
function ufam(f, kind) {
  if (!f) return ""; const src = f.brand ? "/brandfont/" + f.brand : "/fontfile?p=" + encodeURIComponent(f.file) + (+f.index ? "&i=" + (+f.index) : ""), key = "uf" + [...(src + kind)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
  const it = kind === "italic" && (f.brand === "accent" || /italic|oblique/i.test((f.file || "") + " " + (f.ps || "")));
  if (!document.getElementById(key)) document.head.append(h("style", { id: key }, `@font-face{font-family:"${key}";src:url("${src}"),local("${f.family}");font-weight:100 900;font-style:${it ? "italic" : "normal"}}`));
  return `"${key}"`;
}
// long-form: each part of the edit, shown one at a time on the creator's own frame at its real size. look.pos[part] = where they dragged it: its centre, as fractions of the frame
const LF_PARTS = [["text", "On-screen text"], ["chapter", "Chapters"], ["pictures", "Pictures"], ["intro", "Intro"], ["subscribe", "Subscribe"], ["ending", "Ending"], ["captions", "Captions"]];
let lookPart = "text", lookPartJump = false;
// ---- The look, the parts every template shares: layout switches, on-screen text, pictures and (long-form) the intro, chapters,
// subscribe pop and ending. Every choice is a small moving frame on the creator's own video, never just a word.
// look.text / look.images / look.long hold only what the creator picked; anything unset is the template's own way
// (catalog style lookDefaults, else the "Template's way" tile, which shows the template's picture).
function lookParts(o) {
  const { L, S, E, wide, save, render } = o, long = o.long ?? wide, LOP = CAT.lookOptions || {}, out = [], lays = [];
  const thumb = media(cur.id, "thumb.jpg"), words = (o.words && o.words.length >= 3 ? o.words.slice(0, 5) : ["Your", "words", "on", "screen"]);
  const frame = (...kids) => h("div", { class: "dfr" + (wide ? " wide" : ""), style: { backgroundImage: `url(${thumb})` } }, ...kids);
  const ph = (cls = "", st = {}) => h("i", { class: "dph " + cls, style: st });
  const tiles = (items, curId, pick, demo, defId) => h("div", { class: "dgrid" + (wide ? " wide" : "") }, ...items.map(it => h("button", { class: "dtile" + (curId === it.id ? " on" : ""), title: it.hint || "", onclick: () => { pick(it.id); save(); render(); } },
    demo(it.id), h("span", { class: "dlab" }, it.name, defId === it.id ? h("small", {}, " · template") : null))));
  // a section of tiles for one field; "tpl" adds the Template's way tile when the template has no default of its own for it
  const group = (g, k, label, demo) => {
    const R = L[g] = L[g] || {}, def = ((S.lookDefaults || {})[g] || {})[k], items = (LOP[g] || {})[k] || [];
    const dragged = g === "text" && k === "pos" && (L.pos || {}).text, curId = dragged ? "dragged" : R[k] !== undefined ? R[k] : def !== undefined ? def : "tpl";      // dragged on the frame: no tile is lit, and picking one puts it back
    const all = def === undefined ? [{ id: "tpl", name: "Template's way", hint: tt("As {1} does it", { 1: S.name }) }, ...items] : items;
    const set = id => { if (dragged) delete L.pos.text; if (id === "tpl" || id === def) delete R[k]; else R[k] = id; if (!Object.keys(R).length) delete L[g]; };
    return h("div", { class: "dsec" }, h("div", { class: "small muted" }, label), tiles(all, curId, set, id => id === "tpl" ? tplTile() : demo(id), def));
  };
  const tplTile = () => S.thumb ? h("div", { class: "dfr" + (wide ? " wide" : ""), style: { backgroundImage: `url(${S.thumb})` } }) : frame(h("b", { class: "dglyph" }, glyphOf(S.name)));
  const cur0 = (g, k) => { const R = L[g] || {}, d = ((S.lookDefaults || {})[g] || {})[k]; return R[k] !== undefined ? R[k] : d !== undefined ? d : null; };

  // layouts: three switches, each with its own little frame. A layout the template doesn't use can be switched on, with a warning.
  // Screen + Camera templates have their own Screen layouts section below instead (the switches would contradict it).
  if (S.kind !== "caption" && !S.screenInput && !S.clone) {
    const base = E.baseLayouts || S.layouts, on = l => E.layouts.includes(l), lo = layOwner(E), nameOf = l => layName(l, lo);
    const flip = l => {
      const next = LAYS.filter(x => x === l ? !on(x) : on(x));
      if (!next.length) return toast("Keep at least one layout on");
      L.layoutsOn = Object.fromEntries(LAYS.map(x => [x, next.includes(x)])); L.layoutsFor = styleOf().id;
      if (LAYS.every(x => next.includes(x) === base.includes(x))) { delete L.layoutsOn; delete L.layoutsFor; }
      if (next.includes(l) && !base.includes(l)) toast(`${S.name} doesn't use ${nameOf(l).toLowerCase()}. Claude will add it, but the edit won't look quite like the template.`, 7000);
      save(); render();
    };
    const lf = l => frame(...(l === "split" && lo.bottomPanel && !wide ? [h("i", { class: "dpanel bp" }), h("i", { class: "dbp", style: { backgroundImage: `url(${thumb})` } })] : [l === "split" ? h("i", { class: "dpanel " + (wide ? "left" : lo.faceOnTop ? "bot" : "top") }) : l === "anim" ? h("i", { class: "dpanel all" }) : null]));
    const extra = E.layouts.filter(l => !base.includes(l));
    lays.push(h("h3", {}, "Layouts"), h("div", { class: "dgrid lays" + (wide ? " wide" : "") }, ...LAYS.map(l => h("button", { class: "dtile" + (on(l) ? " on" : " offL"), "aria-pressed": String(on(l)), onclick: () => flip(l) },
      lf(l), h("span", { class: "dlab" }, h("span", { class: "dsw" + (on(l) ? " on" : "") }), nameOf(l)), base.includes(l) ? null : h("small", { class: "dnot" }, "Not in this template")))),
      extra.length ? h("div", { class: "hint warnTxt" }, `Heads up: ${S.name} doesn't use ${extra.map(l => nameOf(l).toLowerCase()).join(" or ")}. Claude will add it where it fits, but the edit won't look quite like the template.`) : null,
      h("div", { class: "hint" }, `${S.name} starts with ${base.map(l => nameOf(l).toLowerCase()).join(", ")}. Switch any layout off, or on.`));
  }

  // screen + camera templates (style.screenInput): the screen recording itself, then the Tella-style layouts that show it.
  // look.screen holds only what the creator changed (layouts, side, switch, bg); anything unset is the template's lookDefaults.screen.
  // choices.screen = {path, name}: the screen recording (the camera is the project's own video). Each tile loops the swap:
  // you full screen, then the layout, then full screen again, on the creator's own frame (thumb.jpg, screen_thumb.jpg, person.png).
  if (S.screenInput) {
    const SO = LOP.screen || {}, D = (S.lookDefaults || {}).screen || {};
    const val = k => (L.screen || {})[k] !== undefined ? L.screen[k] : D[k];
    const setv = (k, v) => { const r = L.screen = L.screen || {}; if (JSON.stringify(v) === JSON.stringify(D[k])) delete r[k]; else r[k] = v; if (!Object.keys(r).length) delete L.screen; };
    const picks = val("layouts") || [], side = val("side") || "right", bgv = val("bg") || "dark", mv = val("move") || "smooth";
    const scrImg = media(cur.id, "screen_thumb.jpg"), person = media(cur.id, "person.png");
    // person.png (you cut out, made by the skill) only once it's there; until then Cut-out / Pop-out show your frame in a soft oval
    const hasPerson = lookParts.person === person;
    if (!hasPerson && lookParts.tried !== person) { lookParts.tried = person; const im = new Image(); im.onload = () => { lookParts.person = person; render(); }; im.src = person; }
    const demo = (it, sd = side, bg = bgv, m0 = mv) => {
      const m = sd === "left", bx = b => { const [x, y, w, hh] = b; return { "--x": (m ? 100 - x - w : x) + "%", "--y": y + "%", "--w": w + "%", "--h": hh + "%" }; };
      const scr = h("i", { class: "dscr" + (it.scrOnTop ? " top" : "") + (it.fill ? " fill" : ""), style: { ...bx(it.scr), "--tilt": (it.tilt ? (m ? -it.tilt : it.tilt) : 0) + "deg", backgroundImage: `url("${scrImg}")` } });
      const cam = it.cam ? h("i", { class: "dcam s-" + it.shape, style: { ...bx(it.cam), backgroundImage: `url("${thumb}")`, backgroundPosition: it.faceAt ? (m ? 100 - it.faceAt * 100 : it.faceAt * 100) + "% 50%" : "50% 50%" } },
        it.shape === "popout" || it.shape === "cutout" ? h("i", { class: "dperson" + (hasPerson ? " real" : ""), style: { backgroundImage: `url("${hasPerson ? person : thumb}")` } }) : null) : h("i", { class: "dcam gone", style: { backgroundImage: `url("${thumb}")` } });
      return h("div", { class: `dfr wide dsl bg-${bg} mv-${m0}` }, scr, cam);
    };
    const all = SO.layouts || [], first = all.find(x => x.id === (picks[0] || "card")) || all[0];
    const flipL = id => { const next = picks.includes(id) ? picks.filter(x => x !== id) : [...picks, id]; if (!next.length) return toast("Keep at least one screen layout"); setv("layouts", all.map(x => x.id).filter(x => next.includes(x))); save(); render(); };
    const one = (k, label, mk) => h("div", { class: "dsec" }, h("div", { class: "small muted" }, label), h("div", { class: "dgrid wide" }, ...(SO[k] || []).map(it => h("button", { class: "dtile" + (val(k) === it.id ? " on" : ""), title: it.hint || "", onclick: () => { setv(k, it.id); save(); render(); } },
      mk(it.id), h("span", { class: "dlab" }, it.name, D[k] === it.id ? h("small", {}, " · template") : null)))));
    const sc = CH.screen || null, nm = sc ? (sc.name || String(sc.path).split("/").pop()) : "";
    const pickScreen = async () => { try { const r = await api("/api/choose", { method: "POST", body: { add: false } }); if (!r.paths || !r.paths.length) return;
      if (VOICE_FILE.test(r.paths[0])) return toast("That's a sound file. Pick the screen recording video.");
      CH.screen = { path: r.paths[0], name: r.paths[0].split("/").pop() }; save(); render(); toast("Screen recording added. Claude lines it up with your camera when it edits."); } catch (e) { toast(e.message); } };
    const pathIn = h("input", { type: "text", placeholder: "…or paste its file path, or a Tella link", style: { flex: "1", minWidth: "0" }, onkeydown: e => { if (e.key !== "Enter") return; const v = e.target.value.trim(); if (!v) return;
      CH.screen = /tella\.tv\//i.test(v) ? { tella: v, name: "Tella video" } : { path: v, name: v.split("/").pop() }; save(); render(); } });
    lays.push(h("h3", {}, "Your screen recording"),
      sc ? h("div", { class: "hopt" }, h("span", { class: "small" }, "✓ " + nm), h("a", { href: "#", class: "small", onclick: e => { e.preventDefault(); CH.screen = null; save(); render(); } }, "Change"))
        : h("div", {}, h("div", { class: "hint warnTxt" }, `${S.name} needs two files: this video (your camera) and the screen recording made at the same time.`),
          h("div", { class: "hopt", style: { gap: "8px" } }, h("button", { class: "btn sm", onclick: pickScreen }, "Choose the screen recording"), pathIn),
          h("div", { class: "hint" }, "Recorded in Tella? Paste the video's link: Claude pulls the camera and screen tracks from Tella for you.")),
      h("h3", {}, "Screen layouts"),
      h("div", { class: "hint" }, "Tella's layouts. You go full screen when you talk to the camera, and one of these whenever you're showing the screen. Pick as many as you like."),
      h("div", { class: "dgrid lays wide" }, ...all.map(it => h("button", { class: "dtile" + (picks.includes(it.id) ? " on" : " offL"), "aria-pressed": String(picks.includes(it.id)), title: it.hint, onclick: () => flipL(it.id) },
        demo(it), h("span", { class: "dlab" }, h("span", { class: "dsw" + (picks.includes(it.id) ? " on" : "") }), it.name), (D.layouts || []).includes(it.id) ? h("small", { class: "dnot" }, "Template") : null))),
      picks.some(id => (all.find(x => x.id === id) || {}).matte) ? h("div", { class: "hint" }, "Cut-out and Pop-out cut you out of your room on every frame: the preview takes a little longer.") : null,
      picks.length > 1 ? one("switch", "When there's more than one", id => demo(all.find(x => x.id === (id === "rotate" ? picks[1] : picks[0])) || first)) : null,
      one("move", "Between layouts", id => demo(first, side, bgv, id)),
      one("side", "Where you sit", id => demo(first, id)),
      one("bg", "Background behind the frames", id => demo(first, side, id)));
  }

  // on-screen text: how any text Claude puts on screen (lists, titles, key lines) looks
  const T = () => ({ anim: cur0("text", "anim") || "type", bg: cur0("text", "bg") || "none", pos: cur0("text", "pos") || "lower-left", color: (L.text || {}).color });
  const txt = (p = {}) => { const t = { ...T(), ...p }, col = t.color || (t.bg === "white" ? "#111" : "#fff");
    const body = t.anim === "words" ? words.map((w, i) => h("span", { class: "w", style: { animationDelay: (i * .32).toFixed(2) + "s" } }, w + " ")) : [h("span", { class: "l" }, words.join(" "))];
    return frame(h("div", { class: `dtx a-${t.anim} b-${t.bg} p-${t.pos}`, style: { color: col } }, ...body)); };

  // pictures: where photos, screenshots and proof go, what's behind them, how they arrive, and whether they pile up
  const I = () => ({ place: cur0("images", "place") || "beside", bg: cur0("images", "bg") || "none", enter: cur0("images", "enter") || "cut", stack: cur0("images", "stack") || "pile" });
  const pics = (p = {}) => { const t = { ...I(), ...p }, n = t.place === "full" || t.place === "split" ? 1 : t.stack === "pile" ? 3 : 2;
    return frame(h("div", { class: `dpics pl-${t.place} bg-${t.bg} en-${t.enter} st-${t.stack}` }, ...Array.from({ length: n }, (_, i) => ph("k" + i, { animationDelay: (i * .55).toFixed(2) + "s" })))); };
  if (!long) return { lays, rest: out };    // a short-form template places its own text and pictures (also on a 16:9 canvas)

  // ---- long-form (16:9): one part at a time. The controls for the part sit at the top of the side panel, the part itself on the big frame, where it can be dragged
  const POS = L.pos = L.pos || {}, SP = cuBase().stagePx || {};
  const sz = (px, k) => `calc(${(px / 19.2).toFixed(3)}cqw * ${k || 1})`, fam = f => f ? ufam(f, "bold") + ", var(--fmain)" : "var(--fmain)";
  const cased = (x, c) => c === "upper" ? x.toUpperCase() : c === "lower" ? x.toLowerCase() : x;
  const opts = (g, k) => ((LOP[g] || {})[k] || []).map(x => [x.id, x.name, x.hint]);
  const setIn = (g, k, v) => { const R = L[g] = L[g] || {}; if (v === undefined) delete R[k]; else R[k] = v; if (!Object.keys(R).length) delete L[g]; save(); };
  const row = (g, k, label, items, def) => cuRow(label, cuSeg(items, (L[g] || {})[k] !== undefined ? L[g][k] : def, v => { setIn(g, k, v === def ? undefined : v); render(); }), "col");
  const sizeRow = (g, label, live) => cuRow(label, cuSlide({ min: 60, max: 170, step: 5, value: Math.round(((L[g] || {}).size || 1) * 100), show: v => v + "%" }, v => { setIn(g, "size", v === 100 ? undefined : +(v / 100).toFixed(2)); live(v / 100); }), "col");
  const colourRow = (g, label, def) => cuRow(label, h("div", { class: "row", style: { gap: "10px", flexWrap: "nowrap" } }, h("input", { type: "color", class: "swatch", value: (L[g] || {}).color || def, oninput: e => setIn(g, "color", e.target.value), onchange: () => render() }),
    (L[g] || {}).color ? h("a", { href: "#", class: "small", onclick: e => { e.preventDefault(); setIn(g, "color"); render(); } }, "Template's colour") : null));
  const fontRow = g => cuRow("Font", fontPick(L[g] = L[g] || {}, "font", "bold", () => { save(); render(); }));
  const sideOf = () => { const B = cuMain() && cuMain().boxes; if (!B || !B.length) return .24; const a = B.map(b => b[1] + b[3] / 2).sort((x, y) => x - y)[B.length >> 1]; return a < .5 ? .76 : .24; };   // the side with more room beside them
  const SPOT = { "upper-left": [.22, .15], "left-middle": [.22, .5], "lower-left": [.24, .84], center: [.5, .5], "right-middle": [.78, .5], "lower-right": [.76, .84] };
  const textAt = () => { const p = T().pos; if (p === "beside") return { x: sideOf(), y: .5 }; const q = SPOT[p] || SPOT["lower-left"]; return { x: q[0], y: q[1] }; };
  const alignOf = (p, set) => set || (p.x < .4 ? "left" : p.x > .6 ? "right" : "center");
  const sample = (all, n) => { const k = Math.ceil(all.length / n), out = []; for (let i = 0; i < n && i * k < all.length; i++) out.push(all.slice(i * k, (i + 1) * k).join(" ")); return out; };
  const typed = (lines, anim) => anim === "words" ? lines.map(x => h("span", { class: "l" }, ...x.split(" ").map((w, i) => h("span", { class: "w", style: { animationDelay: (i * .22).toFixed(2) + "s" } }, w + " ")))) : lines.map(x => h("span", { class: "l" }, x));
  const stageWords = words.length >= 5 ? words : "This is your text".split(" ");
  const partAt = (key, def) => POS[key] || def;

  // the parts, each as {key, el, def} (drag handles), the layers under them, and a line when there's nothing to show
  const STAGE = {
    text() {
      const t = T(), R = L.text || {}, at = partAt("text", textAt()), solid = SP.screen && (t.bg === "black" || t.bg === "white");
      const col = t.color || (t.bg === "white" ? "#111" : "#fff"), lines = sample(cased(stageWords.join(" "), R.case).split(" "), R.lines || 2);
      const el = h("div", { class: `dtx stg a-${t.anim} b-${solid ? "none" : t.bg}`, style: { color: col, fontFamily: fam(R.font), fontSize: sz(SP.text || 64, R.size), textAlign: alignOf(at, R.align) } }, ...typed(lines, t.anim));
      return { items: [{ key: "text", el, def: textAt(), name: "the text" }], under: solid ? [h("div", { class: "stSolid" + (t.bg === "white" ? " wt" : "") })] : [], tip: solid ? `${S.name} cuts to a ${t.bg} screen for its text, with your voice carrying on underneath.` : "" };
    },
    chapter() {
      const set = cur0("long", "chapters"), m = set || "black", C = L.chapter || {}, low = m === "lower-third" || m === "corner", card = ["black", "white", "glass", "accent"].includes(m);
      if (m === "none") return { note: "No chapter cards: chapters just cut. Pick a card to see it here." };
      const def = m === "corner" ? { x: .13, y: .09 } : m === "lower-third" ? { x: .27, y: .84 } : { x: .5, y: .47 }, at = partAt("chapter", def);
      const anim = C.anim || (T().anim === "fade" || T().anim === "slide" ? T().anim : "type"), n = C.label === "number" ? "02" : C.label === "word" ? cased("Chapter 2", C.case) : null;
      const el = h("div", { class: `dchap m-${m} a-${anim}`, style: { color: C.color || (m === "white" ? "#111" : "#fff"), fontFamily: fam(C.font), fontSize: sz(m === "corner" ? 34 : m === "lower-third" ? 52 : SP.chapter || 104, C.size), textAlign: low ? "left" : alignOf(at) } },
        n ? h("span", { class: "tag" }, n) : null, ...typed([cased("How to fix it", C.case)], anim));
      return { items: [{ key: "chapter", el, def, name: "the chapter title" }], under: m === "full-black" ? [h("div", { class: "stSolid" })] : card ? [h("div", { class: "stVeil" }), h("div", { class: "stCard c-" + m })] : [],
        tip: (set ? "" : `${S.name}'s own card may differ: pick one to set it. `) + "The title is an example. Claude writes the real ones from what you say." };
    },
    pictures() {
      const t = I(), R = L.images || {};
      if (t.place === "full" || t.place === "split") return { under: [h("div", { class: "dpics stPic pl-" + t.place }, h("i", { class: "dph k0" }))], tip: t.place === "full" ? "The picture fills the frame, so there's nothing to place." : "The picture takes half the frame, so there's nothing to place." };
      const w = { small: 15, medium: 22, large: 31 }[R.size || "medium"], def = t.place === "corner" ? { x: sideOf() < .5 ? .12 : .88, y: .2 } : { x: sideOf(), y: .46 }, n = t.stack === "pile" ? 3 : 1;
      const el = h("div", { class: `stPics bg-${t.bg} en-${t.enter} c-${R.corners || "rounded"}${R.shadow === false ? " noShadow" : ""}`, style: { width: w + "cqw" } }, ...Array.from({ length: n }, (_, i) => h("i", { class: "dph k" + i, style: { animationDelay: (i * .4).toFixed(2) + "s" } })));
      return { items: [{ key: "pictures", el, def, name: "the pictures" }], tip: "Claude keeps each picture's own shape, and off your face." };
    },
    intro() {
      const A = cur0("long", "agenda"), Y = cur0("long", "stay"), items = [], mk = (L.long || {}).agendaMarker || "number", R = L.text || {}, t = T();
      if (A === "on") items.push({ key: "agenda", name: "the agenda", def: { x: .26, y: .72 }, el: h("div", { class: `dtx stg a-${t.anim} list`, style: { color: t.color || "#fff", fontFamily: fam(R.font), fontSize: sz(60, R.size), textAlign: "left" } }, ...typed(["What it is", "How to fix it", "Make it last"].map((x, i) => (mk === "number" ? `${i + 1}. ` : mk === "bullet" ? "• " : "") + cased(x, R.case)), t.anim)) });
      if (Y === "auto") items.push({ key: "stay", name: "the line", def: { x: .76, y: .86 }, el: h("div", { class: `dtx stg a-${t.anim}`, style: { color: t.color || "#fff", fontFamily: fam(R.font), fontSize: sz(36, R.size) } }, ...typed([cased("Plus a story at the end!", R.case)], t.anim)) });
      return items.length ? { items } : { note: "The agenda and the “stay till the end” line are off. Turn one on to place it." };
    },
    subscribe() {
      if (cur0("long", "subscribe") === "off") return { note: "The subscribe reminder is off. Turn it on to place it." };
      return { items: [{ key: "subscribe", name: "the reminder", def: { x: .76, y: .84 }, el: h("div", { class: "dsub stg" }, h("i", { class: "like" }), h("b", {}, "SUBSCRIBED"), h("i", { class: "bell" })) }], tip: cur0("long", "subscribe") === null ? `${S.name} sets how often it shows.` : "" };
    },
    ending() {
      const e = cur0("long", "ending"), line = (L.long || {}).endLine || "See the description below";
      if (e === "none") return { note: "No call to action at the end. Pick one to place it." };
      return { items: [{ key: "ending", name: "the ending line", def: { x: .74, y: .88 }, el: h("span", { class: "dend stg" }, line) }], under: e === "offer" ? [h("i", { class: "dphone stPh" })] : [] };
    },
    captions() { return {}; }
  };

  // the controls for each part
  const CTRL = {
    text: () => [h("div", { class: "hint" }, "Any text Claude puts on screen: lists, titles, key lines. Drag it on the frame to put it anywhere."),
      group("text", "anim", "How it comes on", id => txt({ anim: id })), group("text", "bg", "Behind it", id => txt({ bg: id })),
      group("text", "pos", "Where", id => txt({ pos: id })), POS.text ? h("div", { class: "hint" }, "You dragged it to your own spot. Pick one of these to go back.") : null,
      h("div", { class: "hopts" }, fontRow("text"), sizeRow("text", "Size", k => $$(".dtx.stg").forEach(e => e.style.fontSize = sz(SP.text || 64, k))),
        row("text", "lines", "Most lines", opts("text", "lines"), 2), row("text", "case", "Letters", opts("text", "case"), "said"), row("text", "align", "Line up", [["auto", "Auto", "Follows where the text sits"], ...opts("text", "align")], "auto"), colourRow("text", "Colour", "#ffffff"))],
    chapter: () => { const hold = (cuBase().settings || []).some(x => x.id === "chapterHold"), C = L.chapter || {}; return [
      group("long", "chapters", "Style", id => frame(id === "none" ? null : h("div", { class: "dcard c-" + id }, h("span", { class: "l" }, "Chapter two")))),
      h("div", { class: "hopts" }, row("chapter", "label", "What it says", opts("chapter", "label"), "title"), row("chapter", "anim", "Comes on", [["tpl", "Template's way"], ...opts("chapter", "anim")], "tpl"),
        hold ? null : cuRow("Stays on", cuSlide({ min: 1, max: 6, step: .5, value: C.hold || 2, label: C.hold ? undefined : "Template's", show: v => v + " s" }, v => setIn("chapter", "hold", v)), "col"),
        fontRow("chapter"), sizeRow("chapter", "Size", k => $$(".dchap").forEach(e => e.style.fontSize = sz(cur0("long", "chapters") === "corner" ? 34 : cur0("long", "chapters") === "lower-third" ? 52 : SP.chapter || 104, k))),
        row("chapter", "case", "Letters", opts("text", "case"), "said"), colourRow("chapter", "Colour", "#ffffff"))]; },
    pictures: () => [h("div", { class: "hint" }, "Your photos, screenshots and proof, when Claude puts them on screen."),
      group("images", "place", "Where they go", id => pics({ place: id })), group("images", "bg", "Behind them", id => pics({ bg: id })), group("images", "enter", "How they come on", id => pics({ enter: id })), group("images", "stack", "More than one", id => pics({ stack: id })),
      h("div", { class: "hopts" }, row("images", "size", "Size", opts("images", "size"), "medium"), row("images", "corners", "Corners", opts("images", "corners"), "rounded"), row("images", "shadow", "Soft shadow", [["tpl", "Template's way"], [true, "On"], [false, "Off"]], "tpl"))],
    intro: () => { const ag = ["1. What it is", "2. How to fix it", "3. Make it last"], ty = (lines, cls) => h("div", { class: "dtx a-type b-none " + cls }, ...lines.map((x, i) => h("span", { class: "l ln", style: { animationDelay: (i * .7).toFixed(2) + "s" } }, x)));
      return [group("long", "agenda", "Agenda in the intro", id => frame(id === "on" ? ty(ag, "p-lower-left list") : null)), cur0("long", "agenda") === "on" ? h("div", { class: "hopts" }, row("long", "agendaMarker", "Markers", opts("long", "agendaMarker"), "number")) : null,
        group("long", "stay", "“Stay till the end” line", id => frame(id === "auto" ? ty(["Plus a story at the end!"], "p-lower-right small") : null))]; },
    subscribe: () => [group("long", "subscribe", "How often", id => frame(id === "off" ? null : h("div", { class: "dsub" }, h("i", { class: "like" }), h("b", {}, "SUBSCRIBED"), h("i", { class: "bell" }), h("i", { class: "cur" })), id === "three" ? h("span", { class: "dx" }, "×3") : null))],
    ending: () => [group("long", "ending", "What's on screen", id => frame(id === "offer" ? h("i", { class: "dphone" }) : null, id === "none" ? null : h("span", { class: "dend" }, "See the description below"))),
      cur0("long", "ending") === "none" ? null : h("div", { class: "hopts" }, cuRow("The line", h("input", { type: "text", maxlength: 60, value: (L.long || {}).endLine || "", placeholder: "See the description below", oninput: e => { setIn("long", "endLine", e.target.value.trim() || undefined); $$(".dend.stg").forEach(x => x.textContent = e.target.value.trim() || "See the description below"); } }), "col"))],
    captions: () => []
  };
  return { lays, rest: out, parts: { stage: k => STAGE[k](), controls: k => CTRL[k]().filter(Boolean) } };
}
// the apps' own buttons and caption areas on a 9:16 frame, as fractions (l, t, r, b). catalog.json "safeZones" wins over this copy.
const SAFE_ZONES = {
  instagram: { name: "Instagram", areas: [{ label: "top bar", l: 0, t: 0, r: 1, b: .08 }, { label: "buttons", l: .86, t: .42, r: 1, b: .8 }, { label: "caption area", l: 0, t: .8, r: 1, b: 1 }] },
  tiktok: { name: "TikTok", areas: [{ label: "top tabs", l: 0, t: 0, r: 1, b: .075 }, { label: "buttons", l: .86, t: .36, r: 1, b: .78 }, { label: "caption area", l: 0, t: .78, r: 1, b: 1 }] },
  shorts: { name: "Shorts", areas: [{ label: "top bar", l: 0, t: 0, r: 1, b: .065 }, { label: "buttons", l: .85, t: .46, r: 1, b: .79 }, { label: "title area", l: 0, t: .79, r: 1, b: 1 }] } };

// ---------- the hook (stage 3, right after the rough cut: the pick shows on The look)
const hookOptions = () => (P && P.suggest && Array.isArray(P.suggest.hookOptions) ? P.suggest.hookOptions : []).filter(o => o && o.id && o.text);
// no text hook to choose in this edit: long-form, captions only, Clone's titles, or a style that opens without one (turned on under The look, it counts)
function noTextHook() {
  if (!(CH.style || rec())) return false; const S = styleOf();
  return isLong() || S.kind === "caption" || !!S.clone || ((CH.look && CH.look.hook) || effective().hook) === "none";
}
// Jet 2026-11-16 "all our new templates follow the editing process": a style with no text hook still gets a Hook step when
// Claude wrote opening-only options (hookOptions with openOnly: the line the video opens on, nothing on screen). Clone keeps none.
const openOnlyOpts = () => hookOptions().filter(o => o.openOnly);
const hookOff = () => noTextHook() && !(openOnlyOpts().length && !styleOf().clone);
// Jet 2026-11-26 "add the option of No hook": the creator turned the hook off (look.hook "none" on a style that opens on a text hook).
// The build then draws no hook text and no hook pictures and opens straight on the speaker; the Hook step still shows, so it can be turned back on.
function noHookPicked() {
  if (!(CH.style || rec()) || !CH.look || CH.look.hook !== "none") return false; const S = styleOf();
  return !isLong() && S.kind !== "caption" && !S.clone && effective().hook !== "none";
}
const sameHook = (a, b) => String(a || "").trim() === String(b || "").trim();
// the head in a 9:16 frame of the video, as fractions of the frame (from the face track; a wider recording is cropped round the face, as the camera layer is)
function headBox() {
  const B = cuMain() && cuMain().boxes; if (!B || !B.length) return { cx: .5, top: .24 + reDy(), bot: .46 + reDy() };
  const med = k => { const a = B.map(b => b[k]).sort((x, y) => x - y); return a[a.length >> 1]; }, M = P.media || {}, as = /^(\d+):(\d+)$/.exec(M.aspect || ""), ar = as ? +as[1] / +as[2] : (M.width && M.height ? M.width / M.height : 9 / 16);
  let x = med(1), w = med(3); const y = med(2), hh = med(4);
  if (ar > 9 / 16 + .01 && !isWideReel()) { const cw = (9 / 16) / ar, x0 = Math.min(1 - cw, Math.max(0, x + w / 2 - cw / 2)); x = (x - x0) / cw; w /= cw; }
  return { cx: x + w / 2, top: Math.max(.04, y + reDy() - hh * .3), bot: Math.min(.92, y + reDy() + hh * 1.02) };
}
const fileUrl = s => !s ? null : s.startsWith("/") ? abs(cur.id, s) : /^https?:/.test(s) ? s : media(cur.id, s);
const isVideoFile = s => /\.(mp4|mov|m4v|webm)$/i.test(s || "");
const frameUrl = (t, layer, fg) => `/frame/${cur.id}?t=${(+t || 0).toFixed(2)}${layer && layer !== "full" ? "&layer=" + layer : ""}${fg ? "&fg=1" : ""}${reDy() ? "&r=" + reDy() : ""}`;
const HV_EASE = "cubic-bezier(.16,1,.3,1)", HV_LOOP = 5200;
// the pictures for an opening: Claude's for this hook, else real pictures it already found for Visuals
function hookPics() {
  const sug = P.suggest || {}, o = hookOptions().find(x => x.id === CH.hookPick), own = (o && o.images) || (sug.hookVisual && sug.hookVisual.images) || [];
  const clean = x => (x && x.src && !isVideoFile(x.src) ? x : x && x.thumb ? { ...x, src: x.thumb } : null);
  if (own.length) return own.map(clean).filter(Boolean).slice(0, 4);
  const out = []; for (const sl of (P.visuals && P.visuals.slots) || []) { if (sl.kind === "graphic" || out.length >= 3) continue; const x = clean((sl.options || [])[sl.pick || 0]); if (x && !out.some(y => y.src === x.src)) out.push(x); }
  return out;
}
// where each picture sits, fractions of the 9:16 frame: x, y = its top left. from = where it starts when it comes on
function hvSpots(where, n, H) {
  const room = Math.max(.2, H.top - .012), out = [], k = Math.max(1, Math.min(n, where === "above" ? 3 : 4));
  if (where === "above") {
    const w = k === 1 ? .52 : k === 2 ? .43 : .295, gap = .018, hh = Math.min(room - .05, k === 1 ? .24 : .205), x0 = (1 - k * w - (k - 1) * gap) / 2, y = .05 + (room - .05 - hh) / 2;
    for (let i = 0; i < k; i++) out.push({ x: x0 + i * (w + gap), y, w, h: hh, r: 0, from: k > 1 && i === 0 ? "translateX(-125%)" : k > 1 && i === k - 1 ? "translateX(125%)" : "translateY(-125%)" });
  } else if (where === "behind") {
    const S = [{ x: .015, y: H.top - .015, w: .37, h: .25 }, { x: .615, y: H.top - .015, w: .37, h: .25 }, { x: .305, y: Math.max(.035, H.top - .19), w: .39, h: .205 }, { x: .02, y: H.top + .245, w: .3, h: .17 }];
    for (let i = 0; i < k; i++) { const s = k === 1 ? S[2] : S[i], dx = (H.cx - (s.x + s.w / 2)) / s.w * 100, dy = ((H.top + H.bot) / 2 - (s.y + s.h / 2)) / s.h * 100; out.push({ ...s, r: 0, from: `translate(${dx.toFixed(0)}%,${dy.toFixed(0)}%) scale(.72)` }); }
  } else {
    const S = [[-.13, .012, -7], [.125, .0, 6], [-.01, .03, -2], [.03, -.005, 9]], w = .46, hh = Math.min(room - .03, .235), y = Math.max(.03, (room - hh) / 2);
    for (let i = 0; i < k; i++) out.push({ x: .5 - w / 2 + S[i][0], y: y + S[i][1], w, h: hh, r: S[i][2], from: `translateY(-55%) scale(1.22)` });
  }
  return out;
}
// one opening on a real frame of the video: returns the phone and how to play it. Everything comes on exactly as the brief tells the build it should.
function hookVisualCard(v, c) {
  const WR = isWideReel(), phone = h("div", { class: "hphone" + (WR ? " wide" : ""), style: { backgroundImage: `url("${media(cur.id, "thumb.jpg")}")` } }), parts = [], H = c.head, I = v.images, T = v.text || {};
  const frame = h("img", { class: "hvFr", alt: "", src: v.frame ? fileUrl(v.frame) : c.frame, onerror: e => e.target.remove() }), back = h("div", { class: "hvL" }), front = h("div", { class: "hvL" }); phone.append(frame, back);
  if (v.behind) phone.append(h("img", { class: "hvFg", alt: "", src: v.fg ? fileUrl(v.fg) : c.fg, onerror: e => e.target.remove() }));
  phone.append(front);
  if (I) (I.spots || hvSpots(I.where, c.pics.length || 3, H)).forEach((s0, i) => {
    const s = { r: 0, from: "translateY(-125%)", ...s0 }, pic = c.pics[i], rot = s.r ? `rotate(${s.r}deg)` : "none", el = h("div", { class: "hvPic" + (pic ? "" : " ph"), style: { left: s.x * 100 + "%", top: s.y * 100 + "%", width: s.w * 100 + "%", height: s.h * 100 + "%", transform: rot, backgroundImage: pic ? `url("${fileUrl(pic.src)}")` : "" } }, pic ? null : "Picture");
    (I.where === "behind" ? back : front).append(el);
    if (I.in !== "none") parts.push({ el, frames: [{ opacity: 0, transform: `${s.from}${s.r ? " " + rot : ""}` }, { opacity: 1, transform: rot }], at: I.at + i * (I.stagger || 0), dur: I.dur });
  });
  if (v.html) {                                              // Claude's own page for this opening (anything the settings can't say), played live over the frame
    const fr = h("iframe", { class: "hvPage", src: `/play/${cur.id}?f=${encodeURIComponent(v.html)}&s=${(HV_LOOP / 1000).toFixed(1)}`, title: v.name, tabindex: "-1" }); fr.onload = () => fr.classList.add("on"); front.append(fr);
    c.fit.push(() => { const W = phone.clientWidth; if (W) fr.style.transform = `scale(${W / (WR ? 1920 : 1080)})`; });
  }
  const lines = String(c.text).split("\n");
  if (T.where === "none" || v.html && !T.where) { /* the words are part of the page */ }
  else if (T.where === "split") {
    const ws = String(c.text).replace(/\s+/g, " ").trim().split(" "), first = []; while (ws.length && (first.join(" ").length + ws[0].length < 15 || !first.length)) first.push(ws.shift());
    const rest = []; for (const w of ws) { const l = rest[rest.length - 1]; if (l && (l + " " + w).length <= 19) rest[rest.length - 1] = l + " " + w; else rest.push(w); }
    const big = h("div", { class: "hvBig", style: { top: Math.max(.1, H.top - .012) * 100 + "%" } }, h("span", {}, first.join(" "))); back.append(big);
    const stack = h("div", { class: "hvStack", style: { top: (H.bot + .03) * 100 + "%" } }, ...rest.slice(0, 3).map(x => h("div", { class: "hvLn" }, x))); front.append(stack);
    const inn = big.firstChild; parts.push({ el: inn, frames: [{ opacity: 0, transform: "translateY(45%)" }, { opacity: 1, transform: "none" }], at: T.at, dur: T.dur });
    $$(".hvLn", stack).forEach((l, i) => parts.push({ el: l, frames: [{ opacity: 0, transform: "translateY(60%)" }, { opacity: 1, transform: "none" }], at: T.at + (i + 1) * T.stagger, dur: T.dur }));
    c.fit.push(() => { const W = phone.clientWidth; if (!W) return; inn.style.fontSize = ""; const wd = inn.getBoundingClientRect().width, max = W * 984 / 1080; if (wd > max) inn.style.fontSize = (parseFloat(getComputedStyle(inn).fontSize) * max / wd).toFixed(1) + "px"; });
  } else {
    const spot = T.y !== undefined ? { x: T.x ?? .5, y: T.y } : T.where === "chin" && !(c.L.pos && c.L.pos.hook) ? { x: .5, y: Math.min(.84, H.bot + .085) } : c.spot, hk = h("div", { class: "drag hk " + c.HK, style: { left: spot.x * 100 + "%", top: spot.y * 100 + "%" } });
    if (c.HK === "lower-box") lines.forEach((ln, i) => { hk.append(h("span", { class: "tl" }, ln)); if (i < lines.length - 1) hk.append(h("br")); });
    else { hk.append(h("div", { class: "l1" }, lines[0])); if (lines.length > 1) hk.append(h("div", { class: "l2" }, lines.slice(1).join(" "))); }
    if (c.HK === "glass-pill") { hk.dataset.tint = c.HO.tint || "dark"; hk.dataset.shape = c.HO.shape || "pill"; }
    if (c.HK === "lower-box") hk.dataset.box = c.HO.box || c.boxDef;
    front.append(hk); if (T.in === "fade") parts.push({ el: hk, frames: [{ opacity: 0 }, { opacity: 1 }], at: T.at, dur: T.dur });
    c.fit.push(() => { const W = phone.clientWidth; if (!W) return; hk.style.setProperty("--hs", c.HO.size || 1); const wd = hk.getBoundingClientRect().width, max = W * 984 / 1080; if (wd > max) hk.style.setProperty("--hs", ((c.HO.size || 1) * max / wd).toFixed(3)); if (c.HK === "glass-pill") hk.style.setProperty("--gb", ((c.HO.blur ?? 22) * W / 1080).toFixed(1) + "px"); });
  }
  return { phone, play: () => parts.forEach(p => { p.el.getAnimations().forEach(a => a.cancel()); p.el.animate(p.frames, { delay: p.at * 1000, duration: p.dur * 1000, easing: HV_EASE, fill: "backwards" }); }) };
}
// the Hook step for a style with no text hook: pick the line the video opens on (Claude's options, each heard from the recording)
// The look holds the hook (Jet 2026-12-13: "merge them, put that hook section in the look process with one tab"): one step with
// two tabs and one Next, so Claude gets one press (look next, with hook: true while the hook was still to pick) instead of two.
// A style with no hook to choose shows The look alone. A video parked on the old Hook step opens on the Hook tab.
const lookTab = {};
const hookTabOn = () => { try { return !(hookOff() && !noHookPicked()); } catch { return false; } };
function rLookTabs(v, keep) {
  if (!hookTabOn()) return rLook(v, keep);
  const t = lookTab[cur.id] || (["ready", "working", "failed"].includes(stOf("hook")) ? "hook" : "look"); lookTab[cur.id] = t;
  const tab = (k, label) => h("button", { class: "stab" + (k === t ? " on" : ""), role: "tab", "aria-selected": String(k === t),
    onclick: () => { if (lookTab[cur.id] === k) return; lookTab[cur.id] = k; const vv = v.closest("[data-k]"); if (vv) vv.dataset.k = ""; render(); } },
    h("b", {}, label), k === "hook" && stOf("hook") === "working" ? h("i", { class: "spin sm" }) : null);
  v.append(h("div", { class: "stageTabs", role: "tablist" }, tab("hook", "Hook"), tab("look", "Captions & sound")));
  (t === "hook" ? rHook : rLook)(v, keep);
}
function rOpening(v, w) {
  const OO = openOnlyOpts();
  w.querySelector("h1").innerHTML = "Pick how it <em>opens</em>";
  w.append(h("p", { class: "sub" }, `${styleOf().name} puts no hook text on screen: the hook is the first thing you say. Keep your opening, or start on a stronger line from later in your video. Nothing is added on screen.`));
  const sel = () => (OO.find(o => o.id === CH.hookPick) || OO[0]).id;
  const ear = h("video", { src: media(cur.id, "proxy.mp4"), preload: "none", playsinline: true, class: "hidden" }); let stopAt = 0;
  ear.ontimeupdate = () => { if (ear.currentTime >= stopAt) ear.pause(); };
  const hear = o => { const r = o.open || o.hear || { t0: 0, t1: 3 }; ear.currentTime = r.t0; stopAt = r.t1; ear.play().catch(() => toast("Claude is still preparing your video's playback copy. Try again in a minute.", 5000)); };
  const list = h("div", { class: "hookWords" });
  const paint = () => $$(".hword", list).forEach(c => { const on = c.dataset.id === sel(); c.classList.toggle("on", on); c.setAttribute("aria-pressed", String(on)); });
  const pick = o => { CH.hookPick = o.id; save(); paint(); };
  OO.forEach((o, i) => list.append(h("div", { class: "hword", "data-id": o.id, role: "button", tabindex: "0", onclick: () => pick(o), onkeydown: e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(o); } } },
    h("span", { class: "pick" }, i === 0 ? "Claude's pick" : o.angle || "Option"), h("div", { class: "htxt" }, "\u201c" + String(o.text).split("\n").join(" ") + "\u201d"),
    o.why ? h("div", { class: "small muted" }, o.why) : null,
    h("div", { class: "hopen small" }, h("b", {}, o.open ? "New opening: " : "As recorded: "), o.open ? "this line moves to the very start" : "your video starts the way you filmed it", h("button", { class: "btn sm quiet", onclick: e => { e.stopPropagation(); hear(o); } }, "\u25b6 Hear it")))));
  w.append(list, ear); paint(); v.append(w);
}
function rHook(v) {
  const sug = P.suggest || {}, opts = hookOptions(), L = CH.look = CH.look || {}, w = h("div", { class: "wrap" }), working = stOf("hook") === "working", SV = sug.hookVisual || {};
  w.append(h("h1", { html: "Build your <em>hook</em>" }));
  const offPick = noHookPicked();
  if (hookOff() && !offPick) { w.append(h("div", { class: "card muted" }, `${styleOf().name} doesn't open on a text hook, so there's nothing to choose here. To add one, turn it on under The look.`)); v.append(w); return; }
  if (noTextHook() && !offPick) { rOpening(v, w); return; }
  if (!opts.length && (working || stOf("hook") === "waiting") && !sug.hookText) { v.append(waiting("Claude is writing your hooks", "A few different angles on this video, all from what you actually say.")); return; }
  const ask = async (btn, action, extra, message) => {
    try { await flushSave(); const r = await api(`/api/projects/${cur.id}/next`, { method: "POST", body: { stage: "hook", action, message, extra } }); sampleSaid(r); loadNow(); }
    catch (e) { toast(errText(e), 7000); btn.disabled = false; }
  };
  w.append(h("p", { class: "sub" }, "A hook is more than its words: what's on screen, how it moves and what comes first. Pick what it says, then how it opens. Everything here is your real frame, your real text and the real timing."));
  if (working) w.append(h("div", { class: "banner" }, h("div", { class: "grow small" }, "Claude is working on your hook. Your picks stay here while it does.")));
  const selected = () => { if (noHookPicked()) return "none"; const t = L.hookText || sug.hookText; return (opts.find(o => o.id === CH.hookPick && sameHook(o.text, t)) || opts.find(o => sameHook(o.text, t)) || {}).id; };
  const own = opts.length && L.hookText && !selected() ? h("div", { class: "banner" }, h("div", { class: "grow small" }, h("b", {}, "You wrote your own on The look: "), `“${L.hookText.replace(/\n/g, " / ")}”. Picking one here replaces it.`)) : null;
  if (own) w.append(own);
  placeClearOfFace(L);
  // 1. what it says
  const words = h("div", { class: "hookWords" });
  const ear = h("video", { src: media(cur.id, "proxy.mp4"), preload: "none", playsinline: true, class: "hidden" }); let stopAt = 0;    // the line a card opens on, played from the recording (one at a time)
  ear.ontimeupdate = () => { if (ear.currentTime >= stopAt) ear.pause(); };
  const hear = o => { ear.currentTime = o.open.t0; stopAt = o.open.t1; ear.play().catch(() => toast("Claude is still preparing your video's playback copy. Try again in a minute.", 5000)); };
  words.append(h("div", { class: "hword nohook", "data-id": "none", role: "button", tabindex: "0", onclick: () => pickNone(), onkeydown: e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pickNone(); } } },
    h("span", { class: "pick" }, "Off"), h("div", { class: "htxt" }, "No hook"), h("div", { class: "small muted" }, "No hook text and no hook pictures. Your video opens straight on you, on your first words.")));
  for (const o of opts) words.append(h("div", { class: "hword", "data-id": o.id, role: "button", tabindex: "0", onclick: () => pick(o), onkeydown: e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(o); } } },
    h("span", { class: "pick" }, o.asked ? "Your request" : sameHook(o.text, sug.hookText) ? "Claude's pick" : o.angle || "Option"), h("div", { class: "htxt" }, String(o.text).split("\n").join(" ")), o.asked ? h("div", { class: "small muted asked" }, `“${o.asked}”`) : o.why ? h("div", { class: "small muted" }, o.why) : null,
    h("button", { class: "tweak", onclick: e => { e.stopPropagation(); pick(o); note.focus(); } }, "Tweak this"),
    o.open ? h("div", { class: "hopen small" }, h("b", {}, "New opening: "), `you start on “${o.open.text}”`, h("button", { class: "btn sm quiet", onclick: e => { e.stopPropagation(); hear(o); } }, "▶ Hear it")) : null));
  const paint = () => { const id = selected(), o = opts.find(x => x.id === id); $$(".hword", words).forEach(c => { c.classList.toggle("on", c.dataset.id === id); c.setAttribute("aria-pressed", String(c.dataset.id === id)); });
    note.placeholder = o ? `Tweak “${String(o.text).replace(/\n/g, " ")}”, or ask for something completely different.` : "Tell Claude what you want your hook to say."; };
  const pickNone = () => { L.hook = "none"; CH.hookPick = "none"; save(); if (own) own.remove(); paint(); paintOpen(); };      // No hook: nothing on screen at the start
  const pick = o => { if (L.hook === "none") delete L.hook; CH.hookPick = o.id; if (sameHook(o.text, sug.hookText)) delete L.hookText; else L.hookText = o.text; if (L.hookOpts) delete L.hookOpts.fit; save(); if (own) own.remove(); paint(); paintOpen(); };
  w.append(h("h2", { class: "hsec" }, h("span", {}, "1"), "What it says"));
  const note = h("textarea", { class: "vnote" + (CH.hookWordsNote ? " has" : ""), rows: 1, oninput: e => { const t = e.target.value.trim(); if (t) CH.hookWordsNote = e.target.value; else CH.hookWordsNote = null; e.target.classList.toggle("has", !!t); more.textContent = t ? "Send to Claude" : opts.length ? "Write 3 more" : "Write my hooks"; save(); } }, CH.hookWordsNote || "");
  const more = h("button", { class: "btn", disabled: working, onclick: e => { e.currentTarget.disabled = true; const n = note.value.trim(), o = opts.find(x => x.id === selected()); CH.hookWordsNote = null; save(); ask(e.currentTarget, "rewrite", n ? { note: n, ...(o ? { pick: o.id, pickText: o.text } : {}) } : undefined, n ? "Claude is working on your hook…" : "Claude is writing more hooks…"); } }, CH.hookWordsNote ? "Send to Claude" : opts.length ? "Write 3 more" : "Write my hooks");
  if (opts.length) { w.append(words, ear); paint(); } else { w.append(h("p", { class: "small muted" }, sug.hookText ? `Claude's hook for this video: “${sug.hookText.replace(/\n/g, " ")}”.` : "Claude hasn't written any hooks for this video yet."), words); paint(); }
  if (!opts.length) paint();
  w.append(h("div", { class: "hookMore" }, note, more));
  // 2. how it opens: every opening looping on the real frame, with the words picked above
  const CUSTOM = (Array.isArray(SV.custom) ? SV.custom : []).filter(x => x && x.id && x.name).reverse().map(x => ({ steps: [], ...x }));       // Claude's answers to what they asked for, newest first
  const K = (SV.order || []).map(id => CAT.hookVisuals.find(x => x.id === id)).filter(Boolean), VS = [...K, ...CAT.hookVisuals.filter(x => !K.includes(x))], mine = SV.pick && [...CAT.hookVisuals, ...CUSTOM].some(x => x.id === SV.pick) ? SV.pick : "style";
  if (mine !== "style" && VS.some(x => x.id === mine)) { const i = VS.findIndex(x => x.id === mine); VS.unshift(...VS.splice(i, 1)); }
  const STY = { id: "style", name: `${styleOf().name}'s own opening`, blurb: "No pictures added: the way this style normally opens, with your text in its usual spot.", steps: ["The style's own opening"], text: { where: "spot", in: "none" } };
  const all = [...CUSTOM, ...(mine === "style" ? [STY, ...VS] : [...VS, STY])], sel = () => (all.some(x => x.id === L.hookVisual) ? L.hookVisual : mine), grid = h("div", { class: "hookGrid" }), hvT = SV.t ?? .8;
  const openBits = () => ({ text: L.hookText || sug.hookText || "Your hook goes\nhere", pics: hookPics(), L, HK: L.hook || effective().hook, HO: L.hookOpts || {}, boxDef: sty(effective().from.hook || styleOf().id).hookBox || styleOf().hookBox || "white",
    spot: (L.pos && L.pos.hook) || (L.autoPos && L.autoPos.hook) || CAT.defaultPositions.hook, head: headBox(), frame: frameUrl(hvT), fg: frameUrl(hvT, "full", true), fit: [] });
  let cards = [], fit = [];
  const paintSel = () => { $$(".hcard", grid).forEach(c => { const on = c.dataset.id === sel(); c.classList.toggle("on", on); c.setAttribute("aria-pressed", String(on)); });
    vnote.placeholder = `Tweak “${(all.find(x => x.id === sel()) || {}).name || "this opening"}”, or describe a completely different opening: what's on screen, how it moves, what comes first.`; };
  const pickOpen = x => { if (x.id === mine) delete L.hookVisual; else L.hookVisual = x.id; save(); paintSel(); };
  function paintOpen() {
    if (noHookPicked()) { grid.innerHTML = ""; cards = []; fit = []; grid.append(h("div", { class: "card muted", style: { gridColumn: "1 / -1" } }, "No hook: nothing is added at the start, so there's no opening to choose. Pick a hook above to choose how it opens.")); return; }
    const c = openBits(); grid.innerHTML = ""; fit = c.fit;
    cards = all.map(x => { const { phone, play } = hookVisualCard(x, c);
      grid.append(h("div", { class: "hcard", "data-id": x.id, role: "button", tabindex: "0", title: x.blurb, onclick: () => pickOpen(x), onkeydown: e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pickOpen(x); } } }, phone,
        x.asked ? h("span", { class: "pick" }, "Your request") : x.id === mine ? h("span", { class: "pick" }, "Claude's pick") : null, h("div", { class: "hb" }, h("div", { class: "htxt" }, x.name), x.asked ? h("div", { class: "small muted asked" }, `“${x.asked}”`) : null, h("ol", { class: "hvSteps" }, ...x.steps.map(s => h("li", {}, s))),
          h("button", { class: "tweak", onclick: e => { e.stopPropagation(); pickOpen(x); vnote.focus(); } }, "Tweak this"))));
      return play; });
    paintSel(); sized(); requestAnimationFrame(playAll);
  }
  const sized = () => { $$(".hphone", grid).forEach(p => { if (p.clientWidth) p.style.setProperty("--fw", (p.classList.contains("wide") ? p.clientWidth * 1080 / 1920 * WTXT() : p.clientWidth) + "px"); }); fit.forEach(f => f()); };   // a 16:9 opening: the hook keeps its 1080-frame size on the 1920 frame
  const playAll = () => { if (!grid.isConnected) { clearInterval(window._hvLoop); return; } cards.forEach(f => f()); };
  w.append(h("h2", { class: "hsec" }, h("span", {}, "2"), "How it opens"), h("p", { class: "small muted", style: { margin: "0 0 12px" } }, "What's on screen in the first seconds, how it moves, and what comes on first. Click one to use it, tweak it, or ask Claude for something else."));
  const pics = hookPics();
  const vnote = h("textarea", { class: "vnote" + (CH.hookVisualNote ? " has" : ""), rows: 1, oninput: e => { const t = e.target.value.trim(); if (t) CH.hookVisualNote = e.target.value; else CH.hookVisualNote = null; e.target.classList.toggle("has", !!t); vsend.disabled = working || !t; save(); } }, CH.hookVisualNote || "");
  const vsend = h("button", { class: "btn", disabled: working || !CH.hookVisualNote, onclick: e => { const n = vnote.value.trim(); if (!n) return; e.currentTarget.disabled = true; const x = all.find(y => y.id === sel()); CH.hookVisualNote = null; save(); ask(e.currentTarget, "tweak", { note: n, visual: x.id, visualName: x.name, text: L.hookText || sug.hookText || "" }, "Claude is working on your opening…"); } }, "Send to Claude");
  w.append(h("div", { class: "hookMore ask" }, vnote, vsend));
  if (!pics.length) w.append(h("div", { class: "banner" }, h("div", { class: "grow small" }, h("b", {}, "No pictures yet. "), "The empty spots show where they'd go."), h("button", { class: "btn sm", disabled: working, onclick: e => { e.currentTarget.disabled = true; ask(e.currentTarget, "images", undefined, "Claude is finding pictures for your hook…"); } }, "Find pictures for my hook")));
  w.append(grid); clearInterval(window._hvLoop); window._hvLoop = setInterval(playAll, HV_LOOP);
  if (pics.length) w.append(h("div", { class: "hookMore end" }, h("button", { class: "btn quiet", disabled: working, onclick: e => { e.currentTarget.disabled = true; ask(e.currentTarget, "images", undefined, "Claude is finding different pictures…"); } }, "Find different pictures")));
  v.append(w); paintOpen(); new ResizeObserver(sized).observe(grid);
}

// Clyp: the Visuals step can run 15–45 minutes, so its waiting screen shows what Claude has made so far instead of a bare
// spinner: three steps, the moments and pictures found (from /aurai/progress, read straight off the project folder), the
// time since Next was pressed, and the newest pictures as they arrive. It refreshes itself every 4 s while on screen.
function visProgress() {
  const id = cur.id, box = h("div", { class: "waiting vprog" }), steps = h("ol", { class: "vpSteps" }), meta = h("div", { class: "small vpMeta" }), strip = h("div", { class: "vpStrip" });
  // Jet 2026-11-12 "show me loading tab as well with percent": a percent and a bar, worked out from the three steps (reading
  // 0-15%, pictures 15-85% by how many of the moments' pictures are in, choices 85-98%); it never goes back and stops at 98%
  // until the choices are on screen
  const pctN = h("b", { class: "vpPct" }, "0%"), pctBar = h("div", { class: "vpBar" }, h("i", { style: { width: "0%" } }));
  const spin = h("div", { class: "spin" }), title = h("b", {}, tt("Claude is planning the B-roll and graphics"));
  box.append(spin, title, h("div", { class: "vpProg" }, pctN, pctBar), steps, meta, strip);
  const NAMES = ["Reading your script", "Finding pictures for each moment", "Getting your choices ready"];
  let shown = "", pctWas = 0;
  const setPct = (g, at) => {
    const asking = stOf("visuals") === "chat";      // Claude is waiting on your answer: the bar holds and the screen says so
    spin.classList.toggle("hidden", asking); box.classList.toggle("vpAsk", asking);
    title.textContent = asking ? tt("Paused: Claude is waiting for your answer above") : tt("Claude is planning the B-roll and graphics");
    if (asking) { pctN.textContent = Math.round(pctWas) + "%"; return; }
    // real only (Jet 2026-12-04): the step it's on and the pictures found per moment, no time-based creep
    const want = Math.max(3, (g.moments || 0) * 3), byStep = at === 0 ? 3 : at === 1 ? 15 + 70 * Math.min(1, (g.pictures || 0) / want) : 85;
    pctWas = Math.min(98, Math.max(pctWas, byStep));
    pctN.textContent = Math.round(pctWas) + "%"; pctBar.firstChild.style.width = pctWas.toFixed(1) + "%";
  };
  function draw() {
    const c = bpCompute(); if (!c) return;
    num.textContent = Math.round(c.pct) + "%"; bar.firstChild.style.width = c.pct.toFixed(1) + "%";
    step.textContent = tt("Step {n} of 4", { n: c.at + 1 }) + " · " + tt(c.doing);
    left.classList.toggle("warn", c.warn); left.textContent = c.left;
  }
  const every = setInterval(() => { if (!box.isConnected) { if (box.dataset.on) clearInterval(every); return; } if (BP.id === id) draw(); }, 1000);
  async function tick() {
    if (!box.isConnected && box.dataset.on) return; box.dataset.on = 1;
    let g = {}; try { g = await (await fetch("/aurai/progress/" + encodeURIComponent(id), { cache: "no-store" })).json(); } catch {}
    if (id !== cur.id) return;
    const quiet = g.lastAt && g.now - g.lastAt > 120e3, at = !g.pictures ? 0 : quiet ? 2 : 1;
    steps.replaceChildren(...NAMES.map((n, i) => h("li", { class: i < at ? "done" : i === at ? "on" : "" }, h("span", { class: "vpDot" }, i < at ? "✓" : String(i + 1)), h("span", {}, tt(n)),
      i === 1 && g.pictures ? h("span", { class: "vpCount" }, tt("{n} moments · {m} pictures so far", { n: g.moments, m: g.pictures })) : null)));
    setPct(g, at);
    const min = g.since ? Math.floor((g.now - g.since) / 60e3) : 0;
    meta.textContent = min < 1 ? tt("Started just now · usually 15–45 min") : tt("Started {n} min ago · usually 15–45 min", { n: min });
    const key = (g.latest || []).join("|");
    if (key !== shown) { shown = key; strip.replaceChildren(...(g.latest || []).map(f => h("div", { class: "vpTile", style: { backgroundImage: `url("${media(id, "thumb.jpg")}")` } }, h("img", { src: media(id, f) + "?t=" + (g.lastAt | 0), alt: "", loading: "lazy", onerror: e => e.target.closest(".vpTile").remove() })))); }
    setTimeout(() => { if (box.isConnected) tick(); }, 4000);
  }
  tick(); return box;
}


// Clyp (Jet 2026-11-09: "i want to add this a loading preview so we can see how much it left to finish, and see its being work
// on"): the first preview build's waiting screen. Four steps read off the disk (aurai-api.js buildProgress), a bar and the
// minutes left (Claude's own percent when it gives one, else from how long this creator's previews usually take), when the
// last file was written (it's moving), and the newest pictures the build made. Refreshes every 4 s while on screen.
// The build's percent, step and time left, worked out once and shared by the build screen and the top pill (Jet 2026-11-09:
// "show estimate time in our web privew as well"). The percent moves through each step's share of the bar with time, so it
// never disagrees with the time left, and never goes back.
const BP_NAMES = ["Reading your picks", "Building the graphics and captions", "Rendering the preview", "Checking it before you see it"];
const BP_SHARE = [[0, 8], [8, 55], [55, 92], [92, 99]];
const BP = { id: null, floor: 0, calc: null, timer: 0, g: null, gAt: 0, step: -1, stepAt: 0 };
const bpMins = ms => Math.max(1, Math.round(ms / 60e3));
// Jet 2026-11-09: "show real progess percent ... so they can see its moving even if its slow. 55-56-57 ect ... not stting there
// too long". Inside each step the percent climbs with the time that step usually takes (steady, then easing, never stopping),
// and real signals push it ahead: the overlaps fixed in a check loop, the frames rendered, Claude's own percent. Redrawn every
// second from the last reading, so the number visibly moves between readings.
function bpFeed(id, g) { if (BP.id !== id) { BP.id = id; BP.floor = 0; BP.step = -1; BP.stepAt = 0; BP.stepBytes = null; } BP.g = g; BP.gAt = Date.now(); return bpCompute(); }
function bpCompute() {
  const g = BP.g, id = BP.id; if (!g) return null;
  const now = (g.now || Date.now()) + (Date.now() - BP.gAt), at = Math.min(3, g.step || 0), el = g.since ? now - g.since : 0, typ = g.typical || 20 * 60e3, [lo, hi] = BP_SHARE[at];
  const exp = Math.max(30e3, typ * (hi - lo) / 100);                 // how long this step usually takes
  if (BP.step !== at) { BP.step = at; BP.stepBytes = null; BP.stepAt = BP.stepAt && at > 0 ? now : Math.min(now, (g.since || now) + typ * lo / 100); }
  const t = Math.max(0, now - BP.stepAt);
  // REAL progress only (Jet 2026-12-04: "show real progress: if it is 10% finished, show 10%, or if it's stuck at 10%, it makes
  // sense"): the step read off the disk, the share of problems fixed, the share of frames rendered, Claude's own percent. No
  // time-based creep any more (it replaced the 2026-11-09 "keep it moving" curve); the status line under the bar says whether
  // the job is working, stuck or stopped, and the time left stays an estimate
  let f = 0;
  const cl = g.claude, is = cl && cl.issues;
  if (at === 1 && is && is.most) f = Math.max(0, 1 - is.now / is.most);                    // checking: share of the problems fixed
  if (at === 2 && g.renderFrac != null) f = g.renderFrac;                                  // rendering: share of the frames written
  // the work Claude has done in this step (Jet 2026-12-19: "if it is stuck ... they're going to think it's not working"): its
  // session log grows with every action, so the bar climbs while it plans and builds, slowing toward the step's end, and
  // stands still only when Claude does (still real progress, never time-based creep)
  if (cl && cl.bytes > 0) {
    if (BP.stepBytes == null || cl.bytes < BP.stepBytes) BP.stepBytes = cl.bytes;
    f = Math.max(f, .9 * (1 - Math.exp(-(cl.bytes - BP.stepBytes) / 700e3)));
  }
  let pct = lo + (hi - lo) * Math.min(.98, f);
  if (g.pct != null) pct = Math.max(pct, Math.min(99, +g.pct));                          // Claude's own percent, as given
  pct = Math.max(pct, BP.floor); BP.floor = pct;
  // what Claude is doing right now, read off Claude Code itself (aurai-api.js claudeActivity): a check-and-fix pass on the
  // graphics can run for minutes without a new file, and that is work, not a stall (Jet: "i want to avoid those stuck error")
  const doing = g.pct != null && g.label && !/^Building your .* preview$/i.test(g.label) ? g.label : cl && cl.doing === "check" && at < 2 ? "Checking the graphics and fixing what overlaps" : BP_NAMES[at];
  const stepRest = exp - t, rest = g.eta_s != null ? g.eta_s * 1000 - (Date.now() - BP.gAt) : Math.min(Math.max(0, stepRest) + typ * (100 - hi) / 100, pct >= 30 ? el * (100 - pct) / pct : Infinity), late = g.eta_s == null && at < 3 && stepRest < -exp;
  const seen = Math.max(g.lastAt || 0, cl ? cl.lastAt : 0), quiet = seen ? now - seen : el;
  const stopped = !noClaude() && cl && cl.status === "idle" && quiet > 3 * 60e3, silent = !noClaude() && !stopped && quiet > 6 * 60e3;
  const warn = noClaude() || stopped || silent;
  const left = noClaude() ? tt("Claude isn't connected. In Claude Code, say: open my edit studio")
    : stopped ? tt("Claude stopped before it finished. In Claude Code, say: carry on with my edit")
    : silent ? tt("Claude has been quiet for {n} min. Check Claude Code: it may be waiting for your OK.", { n: Math.floor(quiet / 60e3) })
    : late ? tt("Bigger than usual, Claude is still on it") : at >= 3 || rest < 60e3 ? tt("Almost done") : tt("About {n} min left", { n: bpMins(rest) });
  const short = warn ? tt("Check Claude Code") : late ? tt("still on it") : at >= 3 || rest < 60e3 ? tt("almost done") : tt("{n} min left", { n: bpMins(rest) });
  BP.calc = { id, pct, at, doing, left, short, warn, done: !!g.done };
  bpPill(); return BP.calc;
}
// the top pill: "Preview & export ▬ 55% · 7 min left", on every tab while the build runs
function bpPill() {
  const c = BP.calc, pill = document.querySelector("#progPill"); if (!c || !pill || c.id !== cur.id || !P || stOf("preview") !== "working") return;
  if (pill.classList.contains("hidden") || !pill.querySelector(".pp")) { setPill(pill, "work", (STAGES.find(x => x[0] === "preview") || [0, "Preview"])[1], c.pct, null, c.left); pill.classList.remove("hidden"); }
  const i = pill.querySelector(".pbar i"), t = pill.querySelector(".pp"), p = Math.round(c.pct);
  if (i) i.style.width = Math.max(3, c.pct) + "%"; if (t) t.textContent = p + "%";
  let e = pill.querySelector(".bpEta"); if (!e) { pill.querySelectorAll(".ptxt").forEach(x => x.remove()); e = h("span", { class: "bpEta" }); pill.append(e); }
  e.textContent = c.short; e.classList.toggle("warn", c.warn); pill.title = c.left;
}
// keeps the pill current on every tab (the build screen polls on its own while it's open)
function bpWatch() {
  if (BP.timer || !P || stOf("preview") !== "working") return;
  const id = cur.id;
  BP.timer = setTimeout(async () => {
    BP.timer = 0; if (!P || cur.id !== id || stOf("preview") !== "working") return;
    if (!document.querySelector(".bprog")) { try { bpFeed(id, await (await fetch("/aurai/build-progress/" + encodeURIComponent(id), { cache: "no-store" })).json()); } catch {} }
    bpWatch();
  }, BP.calc && BP.calc.id === id ? 5000 : 50);
  if (!BP.tick) BP.tick = setInterval(() => { if (P && BP.g && BP.id === cur.id && stOf("preview") === "working" && !document.querySelector(".bprog")) bpCompute(); }, 1000);
}
function buildProgressBox() {
  // Jet 2026-11-09: "make this look simple ... remove alot of subtext, and put the percent to be more visible". One big percent,
  // the bar, the step it's on, the time left.
  const id = cur.id, box = h("div", { class: "waiting bprog" }), num = h("div", { class: "bpNum" }, "0%"), bar = h("div", { class: "bpBar" }, h("i")),
    step = h("div", { class: "bpStep" }), left = h("div", { class: "bpLeft" }), strip = h("div", { class: "bpStrip" });
  box.append(h("div", { class: "bpTitle" }, tt("Building your edit")), num, bar, step, left, jobLine(id), strip);
  let shown = "";
  function draw() {
    const c = bpCompute(); if (!c) return;
    num.textContent = Math.round(c.pct) + "%"; bar.firstChild.style.width = c.pct.toFixed(1) + "%";
    step.textContent = tt("Step {n} of 4", { n: c.at + 1 }) + " · " + tt(c.doing);
    left.classList.toggle("warn", c.warn); left.textContent = c.left;
  }
  const every = setInterval(() => { if (!box.isConnected) { if (box.dataset.on) clearInterval(every); return; } if (BP.id === id) draw(); }, 1000);
  async function tick() {
    if (!box.isConnected && box.dataset.on) return; box.dataset.on = 1;
    let g = {}; try { g = await (await fetch("/aurai/build-progress/" + encodeURIComponent(id), { cache: "no-store" })).json(); } catch {}
    if (id !== cur.id) return;
    bpFeed(id, g); draw();
    const key = (g.latest || []).slice(0, 5).join("|");
    if (key !== shown) { shown = key; strip.replaceChildren(...(g.latest || []).slice(0, 5).map(f => h("div", { class: "bpTile" }, h("img", { src: media(id, f) + "?t=" + (g.lastAt | 0), alt: "", loading: "lazy", onerror: e => e.target.closest(".bpTile").remove() })))); }
    if (g.done) { loadNow(); return; }
    setTimeout(() => { if (box.isConnected) tick(); }, 4000);
  }
  tick(); return box;
}

// Clyp: the rows of a see-through graphic page that hold something (alpha), across the caption's width; cached per picture.
const CAPROWS = new Map();
function capRows(url) {
  if (CAPROWS.has(url)) return CAPROWS.get(url);
  const pr = new Promise(res => { const im = new Image(); im.onload = () => { try {
      const N = 96, W = 48, c = document.createElement("canvas"); c.width = W; c.height = N; const x = c.getContext("2d", { willReadFrequently: true });
      x.drawImage(im, 0, 0, W, N); const d = x.getImageData(0, 0, W, N).data, rows = [];
      for (let r = 0; r < N; r++) { let n = 0; for (let k = Math.round(W * .08); k < Math.round(W * .92); k++) if (d[(r * W + k) * 4 + 3] > 40) n++; rows.push(n > 1); }
      res(rows); } catch (e) { res(null); } }; im.onerror = () => res(null); im.src = url; });
  CAPROWS.set(url, pr); return pr;
}
// the caption's new centre (0-1) when the graphic draws over it, else null: nearest clear band that also stays off the face
async function capClear(url, pos, F, HALF) {
  const rows = await capRows(url); if (!rows) return null; const N = rows.length;
  const busy = (y0, y1) => { for (let r = Math.max(0, Math.floor(y0 * N)); r <= Math.min(N - 1, Math.ceil(y1 * N)); r++) if (rows[r]) return true; return false; };
  const H = HALF + .012, ok = y => y - H >= .05 && y + H <= .95 && !busy(y - H, y + H) && !(F && y + H > F[0] && y - H < F[1]);
  if (!busy(pos.y - H, pos.y + H)) return null;
  for (let d = .01; d < .9; d += .01) { if (ok(pos.y + d)) return pos.y + d; if (ok(pos.y - d)) return pos.y - d; }
  return null;
}
// ---------- 4. visuals
// where an option lands on the video. Claude says so with place (protocol.md); without it the slot's layout decides. x, y = its centre, w, h = its size, fractions of the frame
function spotOf(sl, o) {
  const sp = { ...(sl.place || {}), ...(o.place || {}) }; if (sp.w) return { cam: "full", ...sp };
  const H = headBox(), S = styleOf(), where = (CH.placement && CH.placement[sl.id]) || sl.placement || (S.overhead ? (S.id === "below-head-explainer" ? "below" : "above") : null);
  if (sl.layout === "split" && isWideReel()) return { x: .25, y: .5, w: .5, h: 1, cam: "split", in: "none" };     // a 16:9 edit: the graphic on the left, you on the right
  if (sl.layout === "split" && !isLong()) return layOwner(effective()).faceOnTop ? { x: .5, y: .75, w: 1, h: .5, cam: "splitTop", in: "none" } : { x: .5, y: .25, w: 1, h: .5, cam: "split", in: "none" };
  if (where === "above") { const y1 = Math.max(.2, H.top - .01); return { x: .5, y: (.05 + y1) / 2, w: .82, h: y1 - .05, cam: "full", in: "fade" }; }
  if (where === "below") { const y0 = Math.min(.8, H.bot + .08); return { x: .5, y: (y0 + .95) / 2, w: .82, h: .95 - y0, cam: "full", in: "fade" }; }
  return { x: .5, y: .5, w: 1, h: 1, cam: "none", in: "none" };
}
const bakedOn = (sl, o) => o.onVideo || ((sl.kind === "graphic" || o.html) && !o.overlay && !sl.place && !o.place);     // Claude's mock-up already has the real frame in it
function picBox(sp, W, url) {
  const full = sp.w >= 1 && sp.h >= 1, el = h("div", { class: "vpic" + (full || sp.shadow === false ? "" : " shadow"), style: { left: (sp.x - sp.w / 2) * 100 + "%", top: (sp.y - sp.h / 2) * 100 + "%", width: sp.w * 100 + "%", height: sp.h * 100 + "%", borderRadius: full ? "0" : (sp.radius ?? .03) * W + "px", backgroundImage: url ? `url("${url}")` : "", backgroundSize: sp.fit || "cover", backgroundPosition: `50% ${(sp.fy ?? .5) * 100}%` } });
  return el;
}
// a tile: the option over a real frame of this moment, where it will really go
function onVideoTile(sl, o) {
  const src = o.thumb || o.src, url = fileUrl(src), wide = isWide() || o.wide, cls = "om onv" + (wide ? " wide" : "");
  if (bakedOn(sl, o)) return h("div", { class: cls, style: { backgroundImage: url ? `url("${url}")` : "" } });
  const sp = spotOf(sl, o), om = h("div", { class: cls }), W = 150, pic = !isVideoFile(o.src) && o.src && !o.html ? fileUrl(o.src) : url;
  if (sp.cam !== "none") om.append(h("img", { class: "vfr" + (sp.cam === "split" ? " low" : sp.cam === "splitTop" ? " high" : sp.cam === "panel" ? " panel" : ""), alt: "", loading: "lazy", src: frameUrl(sl.t0 + .05, sp.cam === "full" ? (isLong() ? "source" : "full") : "split"), onerror: e => e.target.remove() }));
  if (isVideoFile(o.src) && !o.thumb) { const b = picBox(sp, W, null); b.append(h("video", { class: "vmov", src: fileUrl(o.src), muted: true, playsinline: true, preload: "metadata" })); om.append(b); } else { const b = picBox(sp, W, pic); if (o.overlay) b.classList.add("ovl"); om.append(b); }     // AURAi (Jet 2026-11-09): a see-through page shows the camera under it, never a blank frame
  if (sp.behind) om.append(h("img", { class: "vfr", alt: "", loading: "lazy", src: frameUrl(sl.t0 + .05, "full", true), onerror: e => e.target.remove() }));
  noPicCard(om, o, isVideoFile(o.src) ? "" : pic || url);
  return om;
}
// Jet 2026-11-27 ("those visual not showing properly ... i want to have no issue with those"): an option never shows as an empty
// grey box. With no picture (older plans, or a picture that won't load) the tile shows what the option is, in words, and that
// Claude makes it when it builds. visuals_check fails NO PREVIEW for this, so new plans always carry a real preview.
function noPicCard(om, o, url) {
  const card = () => { if (om.querySelector(".noPic")) return; om.append(h("div", { class: "noPic" }, h("b", {}, o.label || o.source || tt("This option")), h("span", {}, tt("No preview yet: Claude makes it when it builds")))); };
  if (!url && !isVideoFile(o.src)) { card(); return; }
  if (url && !/^(data:|blob:)/.test(url)) { const im = new Image(); im.onerror = card; im.src = url; }
}
// the creator's words for this option's graphic (visuals.json fields): the waiting graphic-text edit after a preview, else choices.graphicText
function visWords(sl, o) {
  const i = (sl.options || []).indexOf(o); if (i < 0 || !(o.fields || []).length) return null;
  const e = typeof cuEditOf === "function" && cuAfter && cuAfter() ? cuEditOf("graphic-text", sl.id) : null, g = e ? e.to : (((CH.graphicText || {})[sl.id] || {})[i] || null);
  return g && Object.keys(g).length ? g : null;
}
// the player beside the options: this moment of the real video, with the option coming on and going off where and when it really does
function visPlayer() {
  const long = isLong(), wideF = isWide(), phone = h("div", { class: "vphone" + (wideF ? " wide" : "") }), still = h("img", { class: "vpStill", alt: "" }), cam = h("video", { class: "vpCam", muted: true, playsinline: true, preload: "auto" });
  const hold = h("img", { class: "vpHold hidden", alt: "" }), layer = h("div", { class: "vpLayer" }), fg = h("img", { class: "vpHold hidden", alt: "" }), capBox = h("div", { class: "vpLayer" }), ico = h("div", { class: "vpIco hidden" }, "▶"), when = h("div", { class: "small muted vpWhen" });
  let useCam = true, S = null, raf = 0, on = false, playing = false, clock = 0, last = 0, wait = 0; const PAD = .7;
  cam.onerror = () => { useCam = false; cam.remove(); }; cam.src = `/footage/${cur.id}/${long ? "cut_master" : "cam_full"}`;
  phone.append(still, cam, hold, layer, fg, capBox, ico);
  const stop = () => { clearInterval(raf); clearTimeout(wait); playing = false; if (useCam) cam.pause(); ico.classList.remove("hidden"); };
  const leave = () => { on = false; layer.innerHTML = ""; capBox.style.visibility = "hidden";      /* AURAi: the moment's caption only while the moment is on */ hold.classList.add("hidden"); fg.classList.add("hidden"); phone.classList.remove("split", "splitTop", "panelCam", "hideCam"); cam.style.objectPosition = still.style.objectPosition = ""; };
  function enter() {
    on = true; capBox.style.visibility = ""; const { sl, o } = S, baked = bakedOn(sl, o), sp = baked ? { x: .5, y: .5, w: 1, h: 1, cam: "none", in: "none" } : spotOf(sl, o), W = phone.clientWidth || 300;
    if (sp.cam === "split") phone.classList.add("split"); if (sp.cam === "splitTop") { phone.classList.add("splitTop"); cam.style.objectPosition = still.style.objectPosition = "50% " + faceTopY(); } if (sp.cam === "panel") phone.classList.add("panelCam"); if (sp.cam === "none") phone.classList.add("hideCam");
    if (sp.behind) { hold.src = frameUrl(sl.t0 + .05); fg.src = frameUrl(sl.t0 + .05, "full", true); hold.classList.remove("hidden"); fg.classList.remove("hidden"); }
    const url = fileUrl(o.src && !isVideoFile(o.src) && !o.html ? o.src : o.thumb || o.src), box = picBox(sp, W, isVideoFile(o.src) || (o.html && o.motion) ? null : url); if (o.overlay) box.classList.add("ovl"); layer.append(box);
    if (isVideoFile(o.src)) { const m = h("video", { class: "vmov", src: fileUrl(o.src), muted: true, loop: true, playsinline: true, autoplay: true }); m.currentTime = +o.in || 0; box.append(m); }
    if (o.crop) cuCropBox(box, o.crop);
    if (o.html && o.motion) { const BW = (o.wide || wideF ? 1920 : 1080) * sp.w, k = (phone.clientWidth * sp.w) / BW, gw = visWords(sl, o), fr = h("iframe", { src: `/play/${cur.id}?f=${encodeURIComponent(o.html)}&s=${Math.max(0, (+sl.t1 || 0) - (+sl.t0 || 0)).toFixed(1)}${gw ? "&g=" + encodeURIComponent(JSON.stringify(gw)) : ""}`, title: "Animation preview", tabindex: "-1", style: { width: BW + "px", height: (o.wide || long ? 1080 : 1920) * sp.h + "px", transform: `scale(${k})` } }); box.classList.add("frameOn"); box.style.backgroundImage = url ? `url("${url}")` : ""; fr.onload = () => { fr.classList.add("on"); box.style.backgroundImage = ""; }; box.append(fr); }
    const IN = { fade: [{ opacity: 0 }, { opacity: 1 }], rise: [{ opacity: 0, transform: "translateY(16%)" }, { opacity: 1, transform: "none" }], drop: [{ opacity: 0, transform: "translateY(-16%)" }, { opacity: 1, transform: "none" }], left: [{ opacity: 0, transform: "translateX(-18%)" }, { opacity: 1, transform: "none" }], right: [{ opacity: 0, transform: "translateX(18%)" }, { opacity: 1, transform: "none" }], pop: [{ opacity: 0, transform: "scale(.82)" }, { opacity: 1, transform: "none" }] }[sp.in];
    if (IN) box.animate(IN, { delay: (+sp.at || 0) * 1000, duration: (+sp.dur || .45) * 1000, easing: HV_EASE, fill: "backwards" });
  }
  // AURAi (Jet 2026-11-08: "make sure our text is not covering the face", "motion and text overlap"): while one of our graphics that
  // carries its own words is on, the caption steps aside; any other caption that would land on the face moves just below it, or
  // above it when there's no room. The Studio's own options keep their caption places. The build follows the same rule (asset-search SKILL.md).
  const ourWords = o => !!o && !!(o.libraryId || /AURAi/.test(o.source || "")) && (+o.words > 0 || (Array.isArray(o.fields) && o.fields.some(f => f && String(f.text || "").trim())));   // words = visible words, counted by asset-search apply
  function faceBand(sl, o) {            // the face in this moment's framing, [top, bottom] as fractions of the frame; null when it isn't on screen
    const B = headBox(), d = B.bot - B.top, H = { top: B.top + d * .227, bot: B.top + d * .985 }, sp = bakedOn(sl, o)      // headBox pads hair and neck; this is the face itself
       ? { cam: sl.layout === "split" ? "split" : sl.layout === "anim" ? "none" : "full" } : spotOf(sl, o);
    if (sp.cam === "none" || sp.cam === "panel") return null;
    if (sp.cam === "split") return [.5 + (H.top - .25) / 2, .5 + (H.bot - .25) / 2];      // the camera fills the lower half, cropped to its middle
    if (sp.cam === "splitTop") return [Math.max(0, (H.top - .25) / 2), Math.max(0, (H.bot - .25) / 2)];
    return [H.top, H.bot];
  }
  // AURAi (Jet 2026-11-08 "avoid those text overlap error"): on a 16:9 reel any graphic that carries words takes the caption's
  // place for its span (the template's own hide rule: "a headline already shows the words, so no caption is drawn")
  const wordedWide = o => isWideReel() && !!o && Array.isArray(o.fields) && o.fields.some(f => f && String(f.text || "").trim());
  function caption(sl, o) {
    capBox.innerHTML = ""; const L = CH.look || {}, lay = sl.layout || "full", E = effective(), St = { ...styleOf(), layouts: E.layouts, caption: E.caption }, cs = capOf(L, lay, St); if (!sl.line || cs === "none" || long || ourWords(o) || wordedWide(o) || o.ownCaption) return;      // ownCaption: the option's page already shows the style's caption where the build puts it (Swapping)
    const ws = String(sl.line).split(/\s+/).map(x => x.replace(/[^\p{L}\p{M}\p{N}'’-]/gu, "")).filter(Boolean);
    let pos = (L.pos && L.pos[lay]) || (L.autoPos && L.autoPos[lay]) || CAT.defaultPositions[lay] || CAT.defaultPositions.full;
    const F = faceBand(sl, o), HALF = .045;
    if (F && pos.y + HALF > F[0] && pos.y - HALF < F[1]) pos = { ...pos, y: F[1] + HALF + .02 <= .92 ? F[1] + HALF + .02 : Math.max(.08, F[0] - HALF - .02) };
    // AURAi (Jet 2026-11-09 "we can put that in the middle rn overlapping with text"): a picture placed on the camera never covers the caption.
    // The caption moves just above the picture when that stays off the face, else just below it.
    const sp = bakedOn(sl, o) ? null : spotOf(sl, o);
    if (sp && sp.cam !== "none" && (sp.w < 1 || sp.h < 1)) { const P0 = sp.y - sp.h / 2, P1 = sp.y + sp.h / 2;
      if (pos.y + HALF > P0 && pos.y - HALF < P1) { const up = P0 - HALF - .01, down = P1 + HALF + .01;
        pos = { ...pos, y: up >= .06 && (!F || up - HALF >= F[1]) ? up : down <= .94 ? down : up }; } }
    const capEl = h("div", { class: "drag cap", style: { left: pos.x * 100 + "%", top: pos.y * 100 + "%" } }, capPreview(cs, ws.length > 2 ? ws : [...ws, ...ws, ...ws].slice(0, 3), (L.capType || {})[lay]));
    capBox.append(capEl);
    // Clyp (Jet 2026-11-09, after the Swapping badge fix: "not just for this tempalte, update our system as well"): a full-screen
    // graphic page (a badge, card or panel drawn somewhere on a see-through page) never covers the caption either, in every
    // template. Where the page draws is read from its finished still (the option's transparent PNG thumb): the caption moves to
    // the nearest clear band, off the face, the same way it steps off a placed picture above.
    if (sp && (sp.w >= 1 && sp.h >= 1) && o.overlay && o.thumb && /\.png$/i.test(o.thumb)) capClear(fileUrl(o.thumb), pos, F, HALF).then(y => {
      if (y != null && capEl.isConnected && S && S.o === o) capEl.style.top = y * 100 + "%"; });
  }
  const now = () => (useCam && cam.readyState >= 2 ? cam.currentTime : clock);
  function tick() {                                          // a timer, not animation frames: the slot's in and out stay on time when the pane is in the background
    if (!phone.isConnected) return stop(); const ms = performance.now();
    clock += (ms - last) / 1000; last = ms; const t = now(), { t0, t1 } = S.sl;
    if (t >= t0 && t < t1 && !on) enter(); if (t >= t1 && on) leave();
    if (t >= t1 + PAD) { clearInterval(raf); if (useCam) cam.pause(); wait = setTimeout(start, 500); }
  }
  // Clyp (Jet 2026-11-10: "when i click ... its not showing instantly, like i gotta click twice"): a click or hover starts ON the
  // moment, so the option is on screen at once; only the replay loop (and play after a pause) keeps the 0.7 s lead-in
  function start(now) { clearInterval(raf); clearTimeout(wait); leave(); const a = now === true ? Math.max(0, S.sl.t0) : Math.max(0, S.sl.t0 - PAD); clock = a; playing = true; ico.classList.add("hidden"); if (useCam) { try { cam.currentTime = a; } catch {} cam.play().catch(() => {}); } last = performance.now(); raf = setInterval(tick, 33); }
  phone.onclick = () => { if (!S) return; if (playing) stop(); else start(); };
  addEventListener("clyp-fields", e => { if (S && on && phone.isConnected && e.detail === S.sl.id) { leave(); enter(); } });      // a word typed in the form: the playing graphic shows it now
  const show = (sl, o, play) => { const same = S && S.sl === sl && S.o === o; S = { sl, o }; phone.style.setProperty("--fw", (isWideReel() ? phone.clientHeight * WTXT() : phone.clientWidth || 300) + "px"); when.textContent = `${fmt1(sl.t0)}–${fmt1(sl.t1)}${o.label ? " · " + o.label : ""}`; if (same && playing) return;
    stop(); leave(); caption(sl, o); still.src = frameUrl(sl.t0 + .05, long ? "source" : "full"); if (useCam) { try { cam.currentTime = sl.t0 + .05; } catch {} } if (play) start(true); else enter(); };
  return { el: h("aside", { class: "visSide" }, h("div", { class: "small muted" }, "On your video"), phone, when, h("div", { class: "small dim" }, "Hover an option to watch it here. Click the video to pause.")), show };
}

// ---------- 4. visuals
let visFocus = null;      // AURAi: the moment last clicked, so the preview stays on it when the tab redraws
function rVisuals(v) {
  if (window.soundTab && soundTab.wrap(v)) return;      // the Visuals | Sound switch (sound-tab.js, 2026-11-27): Sound draws its own page
  const vis = P.visuals;
  if (!vis) { const vw = stOf("visuals") === "working" || stOf("look") === "done"; if (vw && !noClaude()) { v.append(visProgress()); return; } v.append(waiting(vw ? "Claude is planning the B-roll and graphics" : "Visuals come after the look", vw ? "It picks one for each moment and finds two alternatives, so you can swap without waiting." : "Finish the earlier stages first, or press Next.")); return; }
  CH.visuals = CH.visuals || {};
  if (cuAfter() && (CU.editsId !== cur.id || Date.now() - (CU.editsAt || 0) > 4000)) { CU.editsAt = Date.now(); cuLoadEdits().then(() => { if (cur.stage === "visuals") render(); }); }     // once a preview exists, changes here are direct edits
  const redraw = () => { const y = v.scrollTop; render(); v.scrollTop = y; };
  const w = h("div", { class: "wrap" });
  const any = (vis.slots || []).length > 0;
  w.append(h("h1", { html: "B-roll &amp; <em>visuals</em>" }), h("p", { class: "sub" }, any ? "Every option is shown on your video, where it will really sit. Hover one to watch that moment play. Claude's pick is first: click an alternative to swap it, or write a note if none of them is right or you want two combined. Nothing renders until you build the preview, so change as much as you like."
    : "Here you'd swap Claude's B-roll and pictures for the alternatives it found. This edit has none to swap, so go straight on."));
  if (!vis.slots || !vis.slots.length) w.append(h("div", { class: "card muted" }, vis.note || "This style uses no B-roll or pictures, so there is nothing to swap here."));
  const note0 = cuAfterNote(); if (note0) w.append(note0);
  const list = h("div", { class: "card" }), player = visPlayer(); let hoverT = 0;
  const pickOf0 = sl => CH.visuals[sl.id] !== undefined ? CH.visuals[sl.id] : (sl.pick || 0);
  // clyp-ownlib (Jet 2026-11-20 "fix those error, not showing properly"): an option whose file is gone (server: missing) is never shown or played
  const pickOf = sl => { const p = pickOf0(sl), o = (sl.options || [])[p]; if (!o || !o.missing) return p; const j = (sl.options || []).findIndex(x => x && !x.missing); return j < 0 ? p : j; };
  for (const sl of vis.slots || []) {
    const pick = pickOf(sl);
    const shownPick = () => { const m0 = cuMedia(sl); return m0 && !m0.off ? cuAsOption(m0, sl) : sl.options[pickOf(sl)]; };      // AURAi: hovering is only a look;
    const opts = h("div", { class: "opts", onmouseleave: () => { clearTimeout(hoverT); hoverT = setTimeout(() => player.show(sl, shownPick(), true), 350); } });   // leaving the row brings back the pick
    const ctx = { redraw, show: op => player.show(sl, op, true) };
    sl.options.forEach((o, i) => {
      const own0 = cuMedia(sl), ownOn = !!own0 && !own0.off;       // their own file in this slot: Claude's options wait
      const tile = h("div", { class: "opt" + (i === pick && !ownOn ? " on" : "") + (o.wide || isWide() ? " wide" : ""), title: o.label || "", onclick: async () => { visFocus = sl.id; const had = cuMedia(sl) && !cuMedia(sl).off, was = sl.options[pickOf(sl)], hasF = x => !!(x && x.fields && x.fields.length); CH.visuals[sl.id] = i; save();
          if (had) { const m = cuMedia(sl); if (cuAfter()) await cuClearMedia(sl); else { m.off = true; await cuSetMedia(sl, m); } }
          if (had || (was !== o && (hasF(o) || hasF(was)))) { redraw(); return; }     // the form under the options is this option's
          $$(".opt", opts).forEach((t, j) => t.classList.toggle("on", j === i)); player.show(sl, o, true); },
        onmouseenter: () => { clearTimeout(hoverT); hoverT = setTimeout(() => player.show(sl, o, true), 130); }, onmouseleave: () => clearTimeout(hoverT) },
        onVideoTile(sl, o), h("span", { class: "pick" }, i === (sl.pick || 0) ? tt("Claude's pick") : tt("Option {1}", { 1: i + 1 })), h("div", { class: "ol" }, o.label || o.source || ""));
      if ((o.motion && o.html) || isVideoFile(o.src)) tile.append(h("span", { class: "mot", title: "Hover to watch it play" }, "▶"));
      if (o.missing) tile.style.display = "none";      // kept in place (tiles are found by their index), only hidden
      opts.append(tile);
    });
    if ((sl.options || []).length && sl.options.every(x => x && x.missing)) opts.append(h("div", { class: "opt cuGoneAll" + (isWide() ? " wide" : "") },
      h("div", { class: "om cuPlus" + (isWide() ? " wide" : "") }, stOf("visuals") === "working" ? h("span", { class: "libSpin", "aria-hidden": "true" }) : h("b", {}, "!"), h("span", {}, stOf("visuals") === "working" ? "Claude is re-cutting these clips" : "These clips are gone")),
      h("div", { class: "ol" }, stOf("visuals") === "working" ? "They show here when they're ready" : "Pick your own, or ask Claude below")));
    { const lw = typeof libWaitTile === "function" ? libWaitTile(sl) : null; if (lw) opts.append(lw); }      // Clyp: a library pick on its way (library-panel.js)
    if (!(cuBase(styleOf()).cantEdit || {})["slot-media"]) opts.append(cuOwnTile(sl, ctx)); const cub = cuSlotBits(sl, pick, ctx);
    // where the picture goes (styles that offer it, e.g. Feed Native): over the creator, above them or below them
    let placeSw = null;
    if (Array.isArray(sl.placements) && sl.placements.length > 1) {
      CH.placement = CH.placement || {};
      const mine = sl.placement || sl.placements[0], now = () => CH.placement[sl.id] || mine;
      const NAMES = { cover: "Covering", above: "Above", below: "Below" };
      const TIPS = { cover: "Over most of the screen, your face too", above: "On top: you slide down so your face stays clear", below: "Under your chin: your face stays clear" };
      placeSw = h("div", { class: "place", role: "group", "aria-label": "Where this picture goes" }, h("span", { class: "plk" }, "Where it goes"));
      sl.placements.forEach(p => {
        const b = h("button", { type: "button", class: "pl pl-" + p + (now() === p ? " on" : ""), title: (TIPS[p] || p) + (p === mine ? " (Claude's choice)" : ""), "aria-pressed": now() === p ? "true" : "false",
          onclick: () => { if (p === mine) delete CH.placement[sl.id]; else CH.placement[sl.id] = p; save(); $$(".pl", placeSw).forEach(x => { x.classList.toggle("on", x === b); x.setAttribute("aria-pressed", x === b ? "true" : "false"); });
            sl.options.forEach((o, i) => { const t = $$(".opt", opts)[i], fresh = onVideoTile(sl, o); t.replaceChild(fresh, $(".om", t)); }); player.show(sl, sl.options[pickOf(sl)], true); } },
          h("span", { class: "plg" }, h("i")), NAMES[p] || p, p === mine ? h("span", { class: "plm", title: "Claude's choice" }) : null);
        placeSw.append(b);
      });
    }
    CH.visualNotes = CH.visualNotes || {};
    const note = h("textarea", { class: "vnote", rows: 1, placeholder: "None of these, or want two combined (e.g. 1 with the colours of 3)? Tell Claude here.",
      oninput: e => { const t = e.target.value.trim(); if (t) CH.visualNotes[sl.id] = e.target.value; else delete CH.visualNotes[sl.id]; e.target.classList.toggle("has", !!t); save(); } }, CH.visualNotes[sl.id] || "");
    if (CH.visualNotes[sl.id]) note.classList.add("has");
    list.append(h("div", { class: "slot" + (cuGone(sl) ? " cuOff" : "") }, h("div", {}, h("div", { class: "when" }, `${fmt1(sl.t0)}–${fmt1(sl.t1)}`), h("div", { class: "what" }, ...(window.auraiLang && auraiLang() === "my" ? [tt(sl.kind || "b-roll"), sl.label ? h("span", { class: "notr" }, " · " + sl.label) : null] : [(sl.kind || "b-roll") + (sl.label ? " · " + sl.label : "")])), sl.line ? h("div", { class: "small dim", style: { marginTop: "6px" } }, `“${sl.line}”`) : null, cub.remove), h("div", {}, placeSw, opts, ...cub.bits, note)));
  }
  const ctx0 = { redraw }, rows0 = cuAddedRows(ctx0), add0 = cuAddPanel(ctx0); if (rows0.length) list.append(...rows0); if (add0) (list.childNodes.length ? list : w).append(add0);
  if ((vis.slots || []).length || rows0.length) { w.append(h("div", { class: "visGrid" + (isWide() ? " wide" : "") }, list, player.el)); }
  v.append(w);
  const first = (vis.slots || []).find(x => x.id === visFocus) || (vis.slots || [])[0]; if (first) requestAnimationFrame(() => { const m0 = cuMedia(first); player.show(first, m0 && !m0.off ? cuAsOption(m0, first) : first.options[pickOf(first)], visFocus === first.id); });
}

// ---------- 5. faces
function rFaces(v) {
  const F = P.faces;
  if (!F) { const pj = P.jobs.prep || {}; v.append(waiting("Claude is finding faces", "Every face in the video, tracked frame by frame on this computer.", jobOn(pj) ? progBar(pj.pct, etaLeft(pj), pj.step || "") : null)); return; }
  CH.faces = CH.faces || {};
  const nb = nextLabel("faces"), people = Array.isArray(F.people) ? F.people : [];
  // Claude marked the stage done on its own (faces.json auto + message: "Only you on camera", "Nobody on camera")
  const said = String(F.message || (people.length ? "Only you on camera" : "Nobody on camera")).trim().replace(/[.,;:!\s]+$/, "");
  if (F.error || !people.length) { const w = h("div", { class: "wrap" }); w.append(h("h1", { html: "Hide <em>faces</em>" }), h("div", { class: "card muted" }, F.error || (window.auraiLang && auraiLang() === "my" ? (F.auto ? tt("{1}, so Claude marked this stage done: there's nothing to hide. Press “{2}”.", { 1: tt(said), 2: tt(nb) }) : tt("No faces found in this video, so there's nothing to hide. Press “{1}”.", { 1: tt(nb) })) : F.auto ? `${said}, so Claude marked this stage done: there's nothing to hide. Press “${nb}”.` : `No faces found in this video, so there's nothing to hide. Press “${nb}”.`))); v.append(w); return; }
  const grid = h("div", { class: "faceGrid", style: { padding: "20px 24px 0" } });
  const vid = h("video", { src: media(cur.id, "proxy.mp4"), preload: "auto", playsinline: true, controls: true }), cv = h("canvas");
  const box = h("div", { class: "vbox" }, vid, cv); videoWait(vid, box);
  grid.append(h("div", { class: "player" }, box, h("div", { class: "small dim" }, "This preview shows the effect live. The real one is drawn into the final render.")));
  const side = h("div", { style: { overflow: "auto" } }, h("h1", { html: "Hide <em>faces</em>" }), h("p", { class: "sub" }, "Every person Claude found, tracked through the whole video. Blur, pixelate or cover anyone who shouldn't be seen."),
    F.auto && people.length <= 1 ? h("div", { class: "banner" }, (window.auraiLang && auraiLang() === "my" ? h("div", { class: "grow small notr" }, h("b", {}, tt(said) + "၊ "), tt(/\bonly you\b/i.test(said) ? "so Claude marked this stage done and nothing is hidden. You can still blur or cover yourself below." : "so Claude marked this stage done and nothing is hidden. You can still blur or cover anyone below.")) : h("div", { class: "grow small" }, h("b", {}, said + ", "), "so Claude marked this stage done and nothing is hidden. You can still blur or cover " + (/\bonly you\b/i.test(said) ? "yourself" : "anyone") + " below."))) : null);
  // only solid, round faces: a see-through or spiky glyph (🫥, ⭐, 🔒, ❤️) leaves part of the face showing in the render
  const EM = ["😎", "🙂", "😶", "😊", "🙈", "🌝", "🟠", "⚫"];
  const keeps = [], keepOn = cuFramingOn(); if (keepOn) side.append(h("div", { class: "hint cuKeepHint" }, "Your video is cropped to fit the frame. Choose who it stays on: Claude frames the whole edit around them."));
  for (const p of F.people) {
    const m0 = CH.faces[p.id]; if (m0 && m0.startsWith("emoji:") && !EM.includes(m0.slice(6))) { CH.faces[p.id] = "emoji:" + EM[0]; save(); }   // an older pick that left the face visible
    const seg = h("div", { class: "seg" }), emo = h("div", { class: "emojis" }), mode = () => CH.faces[p.id] || "none";
    // changing the effect repaints these controls in place: the video keeps playing where it is (the canvas reads CH.faces every frame)
    const paint = () => { const md = mode();
      $$("button", seg).forEach(b => b.classList.toggle("on", md === b.dataset.k || (b.dataset.k === "emoji" && md.startsWith("emoji"))));
      emo.classList.toggle("hidden", !md.startsWith("emoji")); $$("button", emo).forEach(b => b.classList.toggle("on", md === "emoji:" + b.textContent)); };
    const set = m => { CH.faces[p.id] = m; save(); paint(); };
    [["none", "Show"], ["blur", "Blur"], ["pixelate", "Pixelate"], ["emoji", "Emoji"]].forEach(([k, n]) => seg.append(h("button", { "data-k": k, title: k === "emoji" ? "An emoji over the face, with a blur under it so no part of the face shows" : null, onclick: () => set(k === "emoji" ? "emoji:" + (mode().startsWith("emoji:") ? mode().slice(6) : EM[0]) : k) }, n)));
    EM.forEach(e => emo.append(h("button", { onclick: () => set("emoji:" + e) }, e)));
    const kb = keepOn ? cuKeepBtn(p, () => keeps.forEach(b => b.paint())) : null; if (kb) keeps.push(kb);
    side.append(h("div", { class: "person" }, h("img", { src: media(cur.id, p.thumb) }), h("div", { class: "grow" }, h("div", { class: "pn" }, p.label || p.id), h("div", { class: "small muted" }, `On screen ${Math.round(p.share * 100)}% of the video · ${fmt(p.first)}–${fmt(p.last)}`),
      h("div", { class: "row", style: { marginTop: "8px", gap: "8px" } }, seg, kb), emo)));
    paint();
  }
  side.append(h("div", { class: "hint" }, "Tip: you are usually Person 1. Hide clients, people in the background, or anyone who hasn't agreed to be filmed."));
  grid.append(side); v.append(grid);
  // live preview: draw the chosen effect over the video, following the track
  const ctx = cv.getContext("2d"), off = document.createElement("canvas"), octx = off.getContext("2d");
  const boxAt = (B, t) => { let lo = 0, hi = B.length; while (lo < hi) { const m = (lo + hi) >> 1; if (B[m][0] < t) lo = m + 1; else hi = m; } const a = B[lo - 1], b = B[lo]; if (a && b && b[0] - a[0] < .7) { const f = (t - a[0]) / Math.max(1e-6, b[0] - a[0]); return [1, 2, 3, 4].map(k => a[k] + (b[k] - a[k]) * f); } const n = [a, b].filter(Boolean).sort((x, y) => Math.abs(x[0] - t) - Math.abs(y[0] - t))[0]; return n && Math.abs(n[0] - t) < .35 ? n.slice(1) : null; };
  const loop = () => {
    const r = box.getBoundingClientRect(); cv.width = r.width * devicePixelRatio; cv.height = r.height * devicePixelRatio; ctx.clearRect(0, 0, cv.width, cv.height);
    if (vid.videoWidth) {      // where the picture really is: the video element's own box, its frame fitted inside it (the canvas covers the whole player)
      const vr = vid.getBoundingClientRect(), dp = devicePixelRatio, s = Math.min(vr.width / vid.videoWidth, vr.height / vid.videoHeight) * dp, dw = vid.videoWidth * s, dh = vid.videoHeight * s;
      const ox = (vr.left - r.left) * dp + (vr.width * dp - dw) / 2, oy = (vr.top - r.top) * dp + (vr.height * dp - dh) / 2;
      if (keepOn) cuFrameMask(ctx, ox, oy, dw, dh, F);
      for (const p of F.people) {
        const mode = CH.faces[p.id] || "none"; if (mode === "none") continue;
        const bx = boxAt(p.boxes, vid.currentTime); if (!bx) continue;
        let [x, y, bw, bh] = bx, g = .28; x -= bw * g; y -= bh * g * 1.2; bw *= 1 + 2 * g; bh *= 1 + 2.2 * g;
        const X = ox + x * dw, Y = oy + y * dh, Wd = bw * dw, Ht = bh * dh, sx = x * vid.videoWidth, sy = y * vid.videoHeight, sw = bw * vid.videoWidth, sh = bh * vid.videoHeight;
        // the same as the render (faces.py apply): blur = an oval blur of the face; emoji = a heavier blur first, then the emoji over it
        const blurOval = k => { ctx.save(); ctx.beginPath(); ctx.ellipse(X + Wd / 2, Y + Ht / 2, Wd / 2, Ht / 2, 0, 0, Math.PI * 2); ctx.clip(); ctx.filter = `blur(${Math.max(8, Wd / k)}px)`; ctx.drawImage(vid, sx, sy, sw, sh, X, Y, Wd, Ht); ctx.restore(); };
        if (mode === "pixelate") { const n = 7; off.width = n; off.height = Math.max(1, Math.round(n * Ht / Wd)); octx.drawImage(vid, sx, sy, sw, sh, 0, 0, off.width, off.height); ctx.imageSmoothingEnabled = false; ctx.drawImage(off, X, Y, Wd, Ht); ctx.imageSmoothingEnabled = true; }
        else if (mode.startsWith("emoji")) {
          blurOval(4);                                         // under any emoji, so no glyph can leave part of the face showing
          // the render trims the emoji to its edges and draws it 1.05x the face box, centred: measure the glyph and do the same
          const e = mode.slice(6) || "😎", sz = Math.max(Wd, Ht) * 1.05;
          ctx.save(); ctx.font = `100px "Apple Color Emoji","Segoe UI Emoji",sans-serif`; ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
          const mt = ctx.measureText(e), L = mt.actualBoundingBoxLeft || 0, R = mt.actualBoundingBoxRight || 100, A = mt.actualBoundingBoxAscent || 90, D = mt.actualBoundingBoxDescent || 10;
          ctx.translate(X + Wd / 2, Y + Ht / 2); ctx.scale(sz / Math.max(1, L + R), sz / Math.max(1, A + D)); ctx.fillText(e, (L - R) / 2, (A - D) / 2); ctx.restore();
        }
        else blurOval(9);                                    // "blur", and anything unknown still hides the face
      }
    }
    loops[0] = requestAnimationFrame(loop);
  }; loops[0] = requestAnimationFrame(loop);
}

// ---------- 6. preview + export
function rPreview(v) {
  const pv = P.preview;
  const wk = stOf("preview") === "working", allSet = ["style", "cut", "look", "visuals"].every(s => stOf(s) === "done") && facesOk();   // allSet: every stage is done and nothing has asked for the build yet
  if (!pv && stOf("preview") === "failed") return;                       // the failed banner above has the reason and "Ask Claude to try again": one way forward
  if (!pv && allSet && !wk) { const id = cur.id, bb = h("button", { class: "btn primary", onclick: () => busy(bb, "Sending…", async () => { const rc = takeRecut("faces"); if (rc.recut) save(); await flushSave(); await api(`/api/projects/${id}/next`, { method: "POST", body: { stage: "faces", message: "Claude is building your preview…", extra: { build: true, ...rc } } }); loadNow(); }) }, "Build my preview");
    v.append(h("div", { class: "waiting" }, h("b", {}, "Everything is chosen"), h("div", {}, "It renders a quick 720p preview first. You review that, then it renders the final."), bb)); return; }
  if (wk && (!pv || !pv.video) && !noClaude()) { v.append(buildProgressBox()); return; }      // Clyp: steps, a bar, time left and the newest frames
  if (!pv || wk && !pv.video) { v.append(waiting(wk ? "Claude is building your edit" : "The preview comes after faces", wk ? "It renders a quick 720p preview first. You review that, then it renders the final." : "Press “Build my preview”.")); return; }
  const versions = pv.versions && pv.versions.length ? pv.versions : [{ id: "main", label: "Main", video: pv.video }];
  window._ver = versions.find(x => x.id === window._ver) ? window._ver : versions[0].id; const ver = versions.find(x => x.id === window._ver);
  // the review screen: Review v2's player, timeline (cuts, captions, graphics, sound) and notes, embedded. Notes save straight into this project.
  const src = `/v2/?ui=20261109n&embed=1&base=/rv&id=${encodeURIComponent(cur.id)}&v=${encodeURIComponent(ver.id)}&t=${encodeURIComponent(pv.video || "")}`;
  const frame = h("iframe", { class: "rvFrame", src, title: "Review" });
  window._pvKey = pvKeyOf(P); window._barKey = barKeyOf(P);                     // what this player and these buttons were drawn from
  frame.addEventListener("load", () => {       // focused, so Space, N and the arrows work without clicking the player first; ⌘↩ and ? work in it too
    try {      // the player wears the creator's accent too (its time pill, tabs and pins), not the Studio's default
      const de = frame.contentDocument.documentElement, cs = getComputedStyle(document.documentElement);
      for (const k of ["--accent", "--accent2", "--accentBg"]) { const val = cs.getPropertyValue(k).trim(); if (val) de.style.setProperty(k, val); }
    } catch {}
    try {
      const w = frame.contentWindow; w.focus();
      w.addEventListener("keydown", e => {
        const a = w.document.activeElement, typ = !!a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName);
        if ((e.metaKey || e.ctrlKey) && e.key === "Enter") { if (typ) return; e.preventDefault(); e.stopPropagation(); if (!e.repeat) cmdEnter(); }      // typing a note: Enter saves it there
        else if (e.key === "?" && !typ && !e.metaKey && !e.ctrlKey && !w.document.querySelector("dialog[open]")) { e.preventDefault(); e.stopPropagation(); if (!closeKeys()) showKeys(); }
        else if (e.key === "Escape" && $("#keySheet")) { e.preventDefault(); e.stopPropagation(); closeKeys(); }
      }, true);
    } catch {}
  });
  // open notes on every version count: the player says how many this version has (saved or not, rv-notes), the server's list
  // (refreshed each poll) gives the other trial versions'. A note with no version shows on every version, so it's counted once here.
  P.notes = P.notes || []; window._allNotes = P.notes;
  const multi = versions.length > 1, ownTo = (n, vid) => !n.version || n.version === vid, isOpen = n => n && n.status !== "done";
  const openOf = vid => (window._allNotes || []).filter(n => isOpen(n) && ownTo(n, vid)).length;
  let openN = openOf(ver.id), paintSend = () => {}, chipN = {};
  const others = () => multi ? (window._allNotes || []).filter(n => isOpen(n) && n.version && n.version !== ver.id && versions.some(x => x.id === n.version)) : [];
  const total = () => openN + others().length;
  const where = () => { if (!multi) return ""; const by = { [ver.id]: openN }; for (const n of others()) by[n.version] = (by[n.version] || 0) + 1;
    return versions.filter(x => by[x.id]).map(x => `${by[x.id]} on ${x.label}`).join(", "); };
  const paintChips = () => { for (const x of versions) { const b = chipN[x.id]; if (!b) continue; const n = x.id === ver.id ? openN : openOf(x.id); b.textContent = n ? String(n) : ""; b.classList.toggle("hidden", !n); b.title = n ? `${n} open note${n > 1 ? "s" : ""}` : ""; } };
  window._pvCounts = () => { paintSend(); paintChips(); };
  { const id0 = cur.id; api(`/api/projects/${id0}`).then(d => { if (cur.id !== id0 || cur.stage !== "preview" || !window._pvCounts) return; window._allNotes = d.notes || []; window._pvCounts(); }).catch(() => {}); }      // P.notes can be older than the player's (it keeps its own): count from the server's list now
  let waitingEdits = 0;      // direct edits on the Edit tab that aren't sent yet (the player tells us); "pressed": it just sent them, so show Claude working straight away
  window.onmessage = e => { if (!e.data) return; if (e.data.type === "rv-notes") { openN = e.data.open; paintSend(); paintChips(); } else if (e.data.type === "rv-edits") { waitingEdits = +e.data.pending || 0; if (e.data.pressed) refreshPreview(); } };
  const EXL = CAT.exports.filter(x => !styleOf().exports || styleOf().exports.includes(x.id));        // what this style can make (Clone: MP4 only)
  CH.export = (CH.export || ["mp4-1080"]).filter(k => EXL.some(x => x.id === k)); if (!CH.export.length) CH.export = [EXL[0] ? EXL[0].id : "mp4-1080"];
  // the buttons above the player: rebuilt on their own when the stage changes (Claude finished your notes, the final is rendering...), the player is never reloaded
  const mkBar = () => {
    const working = stOf("preview") === "working", id = cur.id;
    const sendB = h("button", { class: "btn" });
    paintSend = () => { if (sendB.dataset.busy) return; const n = total(); sendB.textContent = n ? `Send ${n} note${n > 1 ? "s" : ""} to Claude` : "Send notes to Claude"; sendB.disabled = !n;      // Jet 2026-11-21 "fix live": notes send during a build too and go in as soon as it finishes
      sendB.title = working && n ? "Claude is building: your notes go in as soon as it finishes" : working ? "Claude is building: add notes, they go in as soon as it finishes" : (multi && n ? `Open notes: ${where()}. ` : "") + "Shortcut: ⌘↩"; };
    sendB.onclick = () => { const n = total(); if (!n) return toast("Add a note first: press N while watching"); sendB.dataset.busy = "1";
      // AURAi (Jet 2026-11-09: "its not fixing my notes even when i send it to claude ... make sure theres not leak"): one round
      // carries everything. Unsent timeline edits go with the notes ("edits" sends every pending edit AND the brief lists the open
      // notes, protocol.md), so nothing waits behind a second button.
      const ne = waitingEdits, what = `${n} note${n > 1 ? "s" : ""}` + (ne ? ` and ${ne} edit${ne > 1 ? "s" : ""}` : "");
      busy(sendB, "Sending…", async () => { const rc = takeRecut("preview"); if (rc.recut) save(); await flushSave(); const r = await api(`/api/projects/${id}/next`, { method: "POST", body: { stage: "preview", action: ne ? "edits" : "notes", message: `Claude is working on ${what}…`, ...(rc.recut ? { extra: rc } : {}) } }); if (!sampleSaid(r)) toast(`Sent ${what} to Claude` + (working ? ": done as soon as this build finishes" : ""), working ? 4500 : undefined); refreshPreview(); }).then(() => { delete sendB.dataset.busy; }); };
    paintSend();
    window._sendNotes = () => { if (sendB.dataset.busy) return; sendB.onclick(); };      // ⌘↩ on Preview
    // two ways out: a 1080p MP4 to post, or "Continue editing with…" Premiere Pro, DaVinci Resolve, CapCut or Final Cut Pro (Claude writes
    // the files that app imports: the timeline, camera, graphics layer, captions). Open notes (on any trial version) are NOT applied: say so, ask again in place.
    const exName = k => (CAT.exports.find(x => x.id === k) || { name: k }).name, MP4 = EXL.find(x => x.id === "mp4-1080") || EXL.find(x => x.kind !== "editor"), EDS = EXL.filter(x => x.kind === "editor");
    const approve = (btn, exports, what) => {
      const n = total(), them = n > 1 ? "them" : "it", wh = where();
      const my = window.auraiLang && auraiLang() === "my";      // Myanmar: the whole sentence is one line (English stays as written)
      // edits still waiting on the timeline go in first: the server sends them before the export (2026-11-21, protocol.md)
      if (n && !pressAgain(btn, my ? tt("{1} without the {2} notes", { 1: tt(what), 2: n }) : `${what} without the ${n} note${n > 1 ? "s" : ""}`, my ? tt("You still have {1} open notes{2}. This renders without them. Send them to Claude instead if they should be applied.", { 1: n, 2: wh ? " (" + wh + ")" : "" }) : `You still have ${n} open note${n > 1 ? "s" : ""}${wh ? " (" + wh + ")" : ""}. This renders without ${them}. Send ${them} to Claude instead if ${n > 1 ? "they" : "it"} should be applied.`)) return;
      $$("details.expDrop[open]").forEach(x => { x.open = false; });
      const ed = exports.every(k => (CAT.exports.find(x => x.id === k) || {}).kind === "editor");
      busy(btn, "Sending…", async () => { CH.export = exports; const rc = takeRecut("preview"); dropSave(); await putChoices(id, JSON.stringify(CH));
        const r = await api(`/api/projects/${id}/next`, { method: "POST", body: { stage: "preview", action: "approve", extra: { exports, openNotes: total(), applyOpenNotes: false, ...rc }, message: ed ? `Claude is making your ${exports.map(exName).join(" and ")} files…` : "Claude is rendering the final…" } });
        if (sampleSaid(r)) { go("more"); return; }                        // the sample: nothing is rendered, the app just moves on
        toast(ed ? `Claude is making the files for ${exports.map(exName).join(" and ")}.` : "Approved. Claude is rendering the final."); refreshPreview(); }, isSample());
    };
    const done = stOf("preview") === "done", made = new Set(P.exports && Array.isArray(P.exports.made) ? P.exports.made : []);
    const appr = MP4 ? h("button", { class: "btn primary", disabled: working, title: working ? "Claude is on it: wait for this round to finish" : "The finished video, ready to post", onclick: () => approve(appr, [MP4.id], "Export") }, done && made.has(MP4.id) ? "Export " + MP4.name.replace(/^MP4\s*/, "") + " again" : "Export " + MP4.name.replace(/^MP4\s*/, "")) : null;
    const other = EXL.filter(x => x.kind !== "editor" && x !== MP4);           // the 4K master: a quiet line under the editors
    const exp = EDS.length || other.length ? dropDown(h("summary", { class: "btn" + (working ? " off" : ""), title: "Open this edit in your own editing app to keep working on it" }, EDS.length ? "Continue editing with… ▾" : "More exports ▾"),
      h("div", { class: "expList card wide edList" }, EDS.length ? h("div", { class: "small muted", style: { margin: "0 0 4px" } }, "Pick your editing app. Claude makes the files it imports, with your cut, camera, B-roll, graphics and captions, so you can finish the edit with more control.") : null,
        ...EDS.map(x => { const b = h("button", { class: "edApp", disabled: working, onclick: () => approve(b, [x.id], x.name) }, h("b", {}, x.name), h("span", { class: "small dim" }, window.auraiLang && auraiLang() === "my" ? tt(x.hint) + (x.open ? "။ " + tt("Opens with {1}.", { 1: tt(x.open) }) : "") : x.hint + (x.open ? ". Opens with " + x.open + "." : "")), made.has(x.id) ? h("span", { class: "small ok" }, "Made ✓ · make again") : null); return b; }),
        EDS.length && other.length ? h("div", { class: "small dim", style: { margin: "6px 0 0" } }, "Or just a bigger file:") : null,
        ...other.map(x => { const b = h("button", { class: "edApp quiet", disabled: working, onclick: () => approve(b, [x.id], "Export") }, h("b", {}, x.name), h("span", { class: "small dim" }, x.hint)); return b; }),
        styleOf().noExport ? h("div", { class: "hint" }, styleOf().noExport) : null)) : null;
    const fileRow = f => { const fp = typeof f === "string" ? f : f.path; if (!fp) return null; const url = fp.startsWith("/") ? abs(cur.id, fp) : mediaRel(cur.id, fp);
      return h("div", { class: "frow" }, h("div", { class: "row", style: { gap: "8px", flexWrap: "nowrap" } }, h("a", { href: url, target: "_blank", download: "" }, "⬇ " + (f.label || fp.split("/").pop())), h("div", { class: "spacer" }),
        h("button", { class: "btn sm quiet finder", title: "Show this file in Finder", onclick: e => reveal(cur.id, fp, e.currentTarget) }, "Show in Finder")), h("div", { class: "small dim fpath2" }, fp)); };
    const files = P.exports && (P.exports.files || []).length ? dropDown(h("summary", { class: "btn quiet" }, `Your files (${P.exports.files.length})`),
      h("div", { class: "expList card files wide" }, ...P.exports.files.map(fileRow), P.exports.note ? h("div", { class: "hint" }, P.exports.note) : null,
        h("a", { class: "expCopy", href: "#", title: "A copy of every finished video is saved in Downloads › Clyp",
          onclick: e => { e.preventDefault(); fetch("/aurai/exports/open", { method: "POST" }).catch(() => {}); } }, "All your exports: open Downloads › Clyp"))) : null;
    const g = P.state.progress && P.state.progress.stage === "preview" ? P.state.progress : null;
    // earlier previews (preview.json "history"): a chip each, played over the page with what changed in it; "Current" is the one below
    const H = (Array.isArray(pv.history) ? pv.history : []).filter(x => x && typeof x.video === "string" && x.video), chg = (Array.isArray(pv.changes) ? pv.changes : []).filter(Boolean);
    const chgList = () => h("div", { class: "expList card wide" }, h("div", { class: "small muted" }, H.length ? "What changed in this preview, since " + (H[H.length - 1].label || "the last one") + ":" : "What changed in this preview:"), h("ul", { class: "chg" }, ...chg.map(c => h("li", { class: "notr" }, String(c)))));
    const hist = H.length ? h("div", { class: "hist" }, ...H.map((x, i) => h("button", { class: "chip sm", title: `Play ${x.label || "this earlier preview"}` + ((x.changes || []).length ? ". What changed: " + x.changes.join(" · ") : ""), onclick: () => oldPreview(x, i) }, x.label || "v" + (i + 1))),
      chg.length ? dropDown(h("summary", { class: "chip sm on", title: "The preview below: what changed in it" }, "Current · what changed ▾"), chgList()) : h("span", { class: "chip sm on", title: "The preview below" }, "Current")) : null;
    const what = !H.length && chg.length ? dropDown(h("summary", { class: "btn quiet" }, `What changed (${chg.length})`), chgList()) : null;
    chipN = {};
    const pending = window._pvPending ? h("button", { class: "btn primary sm", title: "Claude finished a new preview. Save the note you're writing first (Enter): loading it starts the player again.", onclick: () => { window._pvPending = null; render(); } }, "New preview ready: load it") : null;
    const bar = h("div", { class: "rvBar" },
      multi ? h("div", { class: "vtabs" }, ...versions.map(x => h("button", { class: "chip" + (x.id === ver.id ? " on" : ""), onclick: () => { window._ver = x.id; render(); } }, x.label, chipN[x.id] = h("span", { class: "nbadge hidden" })))) : hist ? null : h("div", { class: "small muted" }, pv.label || "Preview"),
      hist, pending,      // Jet 2026-11-12: What changed, Checks passed and Claude's notes are gone from this bar
      working ? h("div", { class: "banner blue rvWork", style: { margin: 0, padding: "6px 12px" } }, h("div", { class: "spin" }), h("div", { class: "small" }, workLine(P.state.message, g))) : null,
      h("div", { class: "spacer" }),
      sendB, appr, exp, files,
      h("button", { class: "btn quiet", title: "Save this edit's choices and what your notes taught Claude as your own style", onclick: () => { window._focusStyle = Date.now(); goMore("style"); } }, "Save as a style…"));
    paintChips(); return bar;
  };
  let bar = mkBar();
  window._rvBar = () => { const nb = mkBar(); bar.replaceWith(nb); bar = nb; };
  // keys pressed while the Studio itself has focus (after pressing a button up here) still drive the player (? is the Studio's own list)
  const KEYS = [" ", "Enter", "n", "N", "e", "E", "k", "K", "j", "J", "l", "L", "ArrowLeft", "ArrowRight", ",", ".", "[", "]", "o", "O", "-", "=", "+", "0", "s", "S", "Backspace", "Delete"];
  window._keys = e => {
    const mk = (e.metaKey || e.ctrlKey) && /^[bz]$/i.test(e.key);       /* ⌘B split, ⌘Z / ⇧⌘Z undo and redo go to the player too */
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName) || ((e.metaKey || e.ctrlKey) && !mk) || (!mk && !KEYS.includes(e.key))) return;
    const old = $("#oldPrev video"); if (old) { if (e.key === " ") { e.preventDefault(); old.paused ? old.play().catch(() => {}) : old.pause(); } return; }     // an earlier preview is open: Space is for it
    if ($(".askBg")) return;
    const w = frame.contentWindow; if (!w) return; e.preventDefault(); if (e.repeat && (e.key === " " || e.key === "Enter")) return;
    if (e.key === "Enter" || e.key === " ") { const a = document.activeElement; if (a && a !== document.body && a.blur) a.blur(); }
    try { w.focus(); w.dispatchEvent(new w.KeyboardEvent("keydown", { key: e.key, code: e.code, shiftKey: e.shiftKey, altKey: e.altKey, metaKey: e.metaKey, ctrlKey: e.ctrlKey, bubbles: true, cancelable: true })); } catch {}
  };
  document.addEventListener("keydown", window._keys);
  // Jet 2026-11-13: under step 6, one button per thing to make from this video; each opens its own page
  const mores = [["carousel", "Carousel"], ["story", "Story"], ["trial", "Trial reels"]].filter(([k]) => !(window.clypOff && window.clypOff("page:" + k)));   // an edition can turn them off (clyp-edition.js)
  const moreRow = mores.length ? h("div", { class: "pvMore" }, h("span", { class: "small muted" }, "Make more from this video"),
    ...mores.map(([k, l]) => h("button", { class: "btn sm", onclick: () => goMore(k) }, l))) : null;
  v.append(h("div", { class: "rvWrap" }, bar, ...(moreRow ? [moreRow] : []), frame));
}
// an earlier preview, played over the page with what changed in it (the review player below stays where it was)
function oldPreview(x, i) {
  closeOld();
  try { const fv = $(".rvFrame").contentWindow.document.querySelector("video"); if (fv) fv.pause(); } catch {}
  const label = x.label || "v" + (i + 1), ch = (Array.isArray(x.changes) ? x.changes : []).filter(Boolean), t = Date.parse(x.at || "");
  const vid = h("video", { src: x.video.startsWith("/") ? abs(cur.id, x.video) : mediaRel(cur.id, x.video), controls: true, autoplay: true, playsinline: true });
  const gone = h("div", { class: "vwait hidden" }, h("div", {}, h("b", {}, "This earlier preview isn't there any more."), h("div", { class: "small muted" }, "Claude may have tidied it away. The current preview is below.")));
  vid.addEventListener("error", () => gone.classList.remove("hidden"));
  const box = h("div", { class: "ask oldBox", role: "dialog", "aria-modal": "true", "aria-label": "Earlier preview " + label },
    h("div", { class: "row" }, h("h2", { style: { margin: 0 } }, "Earlier preview: " + label), isNaN(t) ? null : h("span", { class: "small dim" }, (window.auraiLang && window.auraiLang() === "my" ? window.auraiDate(new Date(t), { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : new Date(t).toLocaleString([], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }))),
      h("div", { class: "spacer" }), h("button", { class: "btn sm", onclick: () => closeOld() }, "Close")),
    h("div", { class: "oldGrid" }, h("div", { class: "oldV" }, vid, gone),
      h("div", { class: "oldC" }, h("h3", {}, "What changed in " + label), ch.length ? h("ul", { class: "chg" }, ...ch.map(c => h("li", { class: "notr" }, String(c)))) : h("div", { class: "small muted" }, "Claude didn't list what changed in this one."),
        h("div", { class: "hint" }, "Just to look back: your notes go on the current preview."))));
  const bg = h("div", { id: "oldPrev", class: "askBg", onclick: e => { if (e.target === bg) closeOld(); } }, box);
  $("#view").append(bg); $(".btn", box).focus();
}
function closeOld() { const o = $("#oldPrev"); if (!o) return false; const v = $("video", o); if (v) { v.pause(); v.removeAttribute("src"); v.load(); } o.remove(); return true; }
// a small drop-down (<details>): opening one closes the others, and its panel opens toward the side with room, never off the edge
// the checks studio_qa.py ran on this render (review/qa.json): a quiet chip, opening to what to look at. Nothing here stops the creator: Claude reads the same list first
function qaChip(q) {
  const ck = q && Array.isArray(q.checks) ? q.checks : []; if (!ck.length) return null;
  const off = ck.filter(c => c.status !== "pass"), bad = off.filter(c => c.status === "fail").length;
  const title = !off.length ? "Checks passed" : bad ? `${bad} problem${bad > 1 ? "s" : ""} found` : `${off.length} thing${off.length > 1 ? "s" : ""} to look at`;
  return dropDown(h("summary", { class: "btn quiet", title: "Sound, picture and length, checked automatically on this render" }, title),
    h("div", { class: "expList card wide" }, h("div", { class: "small muted" }, off.length ? "Checked automatically on this render:" : "Sound, picture and length all look right on this render."),
      h("ul", { class: "chg" }, ...(off.length ? off : ck).map(c => h("li", {}, h("b", {}, c.label + ": "), String(c.detail))))));
}
function dropDown(summary, list) {
  const d = h("details", { class: "expDrop" }, summary, list);
  d.addEventListener("toggle", () => {
    if (!d.open) return; $$("details.expDrop[open]").forEach(x => { if (x !== d) x.open = false; });
    const r = summary.getBoundingClientRect(), W = document.documentElement.clientWidth, left = r.left + r.width / 2 < W / 2;
    Object.assign(list.style, left ? { left: "0", right: "auto", maxWidth: (W - r.left - 12) + "px" } : { left: "auto", right: "0", maxWidth: (r.right - 12) + "px" });
  });
  return d;
}

// ---------- 7. more
const MAKING = {};                                 // project/kind -> {n: how many of that kind more.json listed when Make was pressed, at}
function rMore(v) {
  const w = h("div", { class: "wrap" }), sug = P.suggest || {}, more = P.more || { items: [] }, id = cur.id, items = more.items || [];
  const storyOK = CAT.storyInstalled === true && (CAT.storyTypes || []).length > 0, trialOK = !isLong() && styleOf().kind !== "caption" && !(styleOf().mine && (CAT.styles.find(x => x.id === styleOf().base) || {}).kind === "caption");      // the story skill isn't in every pack; no trial reels for captions only
  const kinds = ["a carousel", storyOK ? "a story sequence" : null, trialOK ? "trial reels" : null].filter(Boolean);
  const only = moreOnly(), want = k => !only || only === k;
  if (only) w.append(h("a", { class: "small", href: `#/p/${id}/preview`, style: { display: "inline-block", margin: "0 0 6px" } }, "← Back to the preview"));
  w.append(h("h1", { html: only ? MORE_KINDS[only] + " <em>from this video</em>" : "More from <em>this video</em>" }), h("p", { class: "sub" }, window.auraiLang && auraiLang() === "my" ? tt("Turn the same take into {1}. Each one is made by Claude from this edit.", { 1: kinds.length > 1 ? kinds.slice(0, -1).map(k => tt(k)).join("၊ ") + " ဒါမှမဟုတ် " + tt(kinds[kinds.length - 1]) : tt(kinds[0]) }) : "Turn the same take into " + (kinds.length > 1 ? kinds.slice(0, -1).join(", ") + (kinds.length > 2 ? "," : "") + " or " + kinds[kinds.length - 1] : kinds[0]) + ". Each one is made by Claude from this edit."));
  CH.more = CH.more || {}; const D = CH.moreDraft = CH.moreDraft || {};          // what's picked or typed here but not made yet (kept across redraws)
  const count = kind => items.filter(it => it.kind === kind).length;
  // a Make press is "in flight" until more.json lists a new item of that kind, or Claude finishes / fails this stage
  const making = kind => { const m = MAKING[id + "/" + kind]; if (!m) return false; if (count(kind) > m.n || (stOf("more") !== "working" && Date.now() - m.at > 8000)) { delete MAKING[id + "/" + kind]; return false; } return true; };
  const make = (btn, kind, opts) => busy(btn, "Sending…", async () => {
    CH.more[kind] = opts; dropSave(); await putChoices(id, JSON.stringify(CH));
    const r = await api(`/api/projects/${id}/next`, { method: "POST", body: { stage: "more", action: "make", extra: { kind, ...opts }, message: kind === "style" ? `Claude is saving “${opts.name}” as your style…` : `Claude is making your ${kind.replace("-", " ")}…` } });
    if (sampleSaid(r)) return;                                                // the sample: nothing is made
    MAKING[id + "/" + kind] = { n: count(kind), at: Date.now() }; toast("Sent to Claude"); loadNow(); }, isSample());
  const makeBtn = (kind, label, go) => { const on = making(kind), b = h("button", { class: "btn primary", disabled: on, title: on ? "Claude is making this now" : null, onclick: () => go(b) }, on ? (kind === "style" ? "Saving…" : "Making…") : label); return b; };
  // save this edit as the creator's own style (a real skill, shown first in the style gallery)
  const saved = items.filter(it => it.kind === "style"), S0 = styleOf();
  const nm = h("input", { id: "styleName", placeholder: "Name it, e.g. My Coaching Style", value: D.styleName != null ? D.styleName : ((CH.more.style && CH.more.style.name) || ""), oninput: e => { D.styleName = e.target.value; save(); } });
  const ds = h("input", { placeholder: "Optional: what it's for, e.g. client calls, tips to camera", value: D.styleDesc != null ? D.styleDesc : ((CH.more.style && CH.more.style.description) || ""), oninput: e => { D.styleDesc = e.target.value; save(); } });
  if (want("style")) w.append(h("div", { class: "card saveStyle", style: { marginBottom: "16px" } },
    h("div", { class: "row" }, h("div", { style: { flex: 1, minWidth: "240px" } }, h("h2", { style: { margin: 0 } }, "Save as your own style"),
      h("p", { class: "muted small", style: { margin: "4px 0 0" } }, `Keeps everything you chose here (${S0.name}${S0.mine ? "" : " as the base"}, your look, sound and cut speed) plus what your notes and changes taught Claude, as rules. It appears first in your styles, and you can ask for it in chat: “edit this in my … style”.`))),
    h("div", { class: "row", style: { marginTop: "12px" } }, nm, ds, makeBtn("style", "Save style", b => { if (!nm.value.trim()) { nm.focus(); return toast("Give your style a name"); } make(b, "style", { name: nm.value.trim(), description: ds.value.trim() }); })),
    h("div", { class: "hint" }, "A style is the whole edit and shows up in your styles. “Save as my look” on The look keeps only the captions, hook, filter and sound."),
    saved.length ? h("div", { class: "hint" }, "Saved from this video: " + saved.map(x => `${x.label || x.name}${x.status && x.status !== "done" ? " (" + x.status + ")" : ""}`).join(", ")) : null));
  nm.style.flex = "1"; ds.style.flex = "1.4";
  // from Preview's "Save as a style…": the name box gets the cursor. The wish lasts until it really has it (a redraw in between gets it instead), at most 4 s.
  if (window._focusStyle && Date.now() - window._focusStyle < 4000) setTimeout(() => { if (!nm.isConnected) return; nm.focus(); nm.scrollIntoView({ block: "center" }); if (document.activeElement === nm) window._focusStyle = 0; }, 0);
  const g = h("div", { class: "moreGrid" });
  // carousels: turn this reel into a carousel. Each style shows a sample slide so it's clear what it makes; styles not installed are greyed with a note
  const CS = CAT.carouselStyles || [], inst = CS.filter(c => c.installed);
  let cs = (inst.find(c => c.id === D.carousel) || inst[0] || {}).id;
  const csNote = h("div", { class: "small", style: { marginTop: "10px" } }, (CS.find(c => c.id === cs) || {}).blurb || "");
  if (want("carousel")) g.append(h("div", { class: "card wideCard" }, h("h2", {}, "Turn it into a carousel"),
    h("p", { class: "muted small", style: { marginTop: 0 } }, "Pick a look. Claude writes the slides from what you say in this video and makes them in your brand."),
    h("div", { class: "carGrid" }, ...CS.map(c => { const b = h("button", { class: "carTile" + (c.id === cs ? " on" : "") + (c.installed ? "" : " off"), disabled: !c.installed, title: c.installed ? c.blurb : c.blurb + " Not installed.",
      onclick: e => { if (!c.installed) return; cs = D.carousel = c.id; save(); $$(".carTile", e.currentTarget.parentNode).forEach(x => x.classList.toggle("on", x === b)); csNote.textContent = c.blurb || ""; } },
      h("div", { class: "carImg" }, c.thumb ? h("img", { src: c.thumb, alt: "", loading: "lazy" }) : h("span", {}, c.name)),
      h("b", {}, c.name), c.installed ? null : h("small", { class: "dim" }, "Not installed")); return b; })),
    csNote, h("div", { class: "hint" }, inst.length ? "The picture is a sample: yours uses your words, your name and your colours." : "No carousel styles installed: they come in the carousels, stories and extras zip."),
    h("div", { class: "row", style: { marginTop: "12px" } }, inst.length ? makeBtn("carousel", "Make the carousel", b => make(b, "carousel", { style: cs })) : null)));
  const hooks = sug.hooks || [];
  if (only === "trial" && !trialOK) g.append(h("div", { class: "card wideCard" }, h("h2", {}, "Trial reels"), h("p", { class: "muted small" }, isLong() ? "Trial reels are for short-form videos. This one is long-form." : "Trial reels aren't made for a captions-only edit.")));
  if (trialOK && want("trial")) {
    // trial reels: the creator says how the versions should differ (or taps a suggestion), and how many. Claude's own ideas for this video come first (suggest.json trialIdeas).
    const listy = ["list", "rank", "steps"].some(t => (styleOf().tags || []).includes(t)) || /\b(list|rank|tier|top \d|number (one|1)|tips?|steps?|mistakes|reasons|ways)\b/i.test(String(sug.detected || ""));
    const ideas = [...(Array.isArray(sug.trialIdeas) ? sug.trialIdeas : []).filter(x => x && x.text).map(x => ({ text: String(x.text), count: +x.count || null })),
      listy ? { text: "Reorder the list, create 5 trial versions", count: 5 } : null,
      hooks.length > 1 ? { text: `One version for each hook I recorded (${hooks.length} hooks)`, count: hooks.length } : null,
      { text: "Same body, a different text hook on each version", count: 3 },
      { text: "Cut the intro and start straight on the first point", count: 2 },
      { text: "Change the hook style, caption colour and B-roll order on each", count: 3 }].filter(Boolean).filter((x, i, A) => A.findIndex(y => y.text.toLowerCase() === x.text.toLowerCase()) === i).slice(0, 6);
    const defN = (ideas[0] && ideas[0].count) || (hooks.length > 1 ? hooks.length : 3);
    const nOf = () => Math.max(1, Math.min(10, +D.trialCount || defN));
    const nLab = h("b", { class: "trN" }, String(nOf())), tBtn = makeBtn("trial-reels", "", b => make(b, "trial-reels", { brief: (D.trialBrief || "").trim(), count: nOf(), hooks: CH.hooks && CH.hooks.length ? CH.hooks : hooks.map(x => x.id) }));
    const paintN = () => { nLab.textContent = String(nOf()); if (!making("trial-reels")) tBtn.textContent = `Make ${nOf()} trial reel${nOf() > 1 ? "s" : ""}`; };
    const box = h("textarea", { rows: 3, class: "trBrief", placeholder: "How should the versions differ? e.g. “Reorder the list, create 5 trial versions”, “cut the part about pricing”, “a different hook on each”…", oninput: e => { D.trialBrief = e.target.value; save(); } });
    box.value = D.trialBrief || "";
    const step = d => h("button", { class: "btn sm quiet", onclick: () => { D.trialCount = Math.max(1, Math.min(10, nOf() + d)); save(); paintN(); } }, d > 0 ? "+" : "−");
    g.append(h("div", { class: "card wideCard" }, h("h2", {}, "Trial reels"),
      h("p", { class: "muted small", style: { marginTop: 0 } }, "Versions of this reel to post as Instagram trial reels, so you can see which one wins with people who don't follow you yet. Tell Claude how they should look, or tap a suggestion."),
      h("div", { class: "chips trIdeas" }, ...ideas.map(x => h("button", { class: "chip", title: "Use this", onclick: () => { const cur = (D.trialBrief || "").trim(); D.trialBrief = cur && !cur.toLowerCase().includes(x.text.toLowerCase()) ? cur + "\n" + x.text : x.text; box.value = D.trialBrief; if (x.count) D.trialCount = x.count; save(); paintN(); box.focus(); } }, x.text))),
      box,
      h("div", { class: "row", style: { marginTop: "10px", gap: "10px" } }, h("span", { class: "small muted" }, "Versions"), step(-1), nLab, step(1), h("div", { class: "spacer" }), tBtn),
      h("div", { class: "hint" }, "Leave the box empty and Claude picks: one version per hook you recorded, with the graphics changed a little on each.")));
    paintN();
  }
  if (only === "story" && !storyOK) g.append(h("div", { class: "card wideCard" }, h("h2", {}, "Story sequence"), h("p", { class: "muted small" }, "Story sequences aren't installed on this computer.")));
  if (storyOK && want("story")) {          // no card when it can't be made
    let st = (CAT.storyTypes.find(c => c.id === D.story) || CAT.storyTypes[0]).id;
    const blurb = () => (CAT.storyTypes.find(c => c.id === st) || {}).blurb || "", sbl = h("div", { class: "small", style: { marginTop: "10px" } }, blurb());      // what each kind of sequence is for
    g.append(h("div", { class: "card wideCard" }, h("h2", {}, "Story sequence"), h("div", { class: "chips" }, ...CAT.storyTypes.map(c => { const b = h("button", { class: "chip" + (c.id === st ? " on" : ""), title: c.blurb || null, onclick: e => { st = D.story = c.id; save(); $$(".chip", e.currentTarget.parentNode).forEach(x => x.classList.toggle("on", x === b)); sbl.textContent = blurb(); } }, c.name); return b; })),
      sbl, h("div", { class: "hint" }, "5–6 story slides from frames of this video. Text never covers your face."), h("div", { class: "row", style: { marginTop: "12px" } }, makeBtn("story", "Make the stories", b => make(b, "story", { type: st })))));
  }
  w.append(g);
  const kOf = k => k === "trial" ? "trial-reels" : k, shownItems = only ? items.filter(it => it.kind === kOf(only)) : items;
  const pending = ["style", "carousel", "story", "trial-reels"].filter(k => (!only || k === kOf(only)) && making(k));
  if (shownItems.length || pending.length) {
    w.append(h("h3", {}, "Made from this video"));
    const c = h("div", { class: "card files" });
    for (const k of pending) c.append(h("div", { class: "row", style: { padding: "8px 0" } }, h("div", { class: "spin" }), h("b", {}, { style: "Your style", carousel: "Carousel", story: "Stories", "trial-reels": "Trial reels" }[k]), h("span", { class: "small dim" }, "Claude is making it…")));
    const madeFile = f => { const fp = typeof f === "string" ? f : f && f.path; if (!fp) return null;
      return h("div", { class: "row frow", style: { gap: "8px" } }, h("a", { href: fp.startsWith("/") ? abs(cur.id, fp) : mediaRel(cur.id, fp), target: "_blank" }, "⬇ " + ((f && f.label) || fp.split("/").pop())),
        h("button", { class: "btn sm quiet finder", title: "Show this file in Finder", onclick: e => reveal(cur.id, fp, e.currentTarget) }, "Show in Finder")); };
    for (const it of shownItems) c.append(h("div", { style: { padding: "8px 0", borderTop: "1px solid var(--line)" } }, h("b", {}, it.label || it.kind), h("span", { class: "small " + (it.status === "done" ? "muted" : "dim") }, "  " + (it.status || "")), ...(it.files || []).map(madeFile), it.note ? h("div", { class: "hint" }, it.note) : null));
    w.append(c);
  }
  v.append(w);
}

boot();
