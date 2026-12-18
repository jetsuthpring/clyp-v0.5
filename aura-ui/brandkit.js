// Clyp: Settings > Your brand kit, the kit picker on Style, and Template updates. Loaded before studio.js; every name here starts with kit or tpl.
// The server's routes are in brandkits.js and every kit rule is in creator-setup's scripts/brand_kit.py: this file only draws and sends changes.
const KS = { id: "default", kit: null, list: [], refill: null, poll: null, v: 0, timers: {} };
const KIT_LS = "editStudio.brandKit", KIT_CORNERS = [["top-left", "Top left"], ["top-right", "Top right"], ["bottom-left", "Bottom left"], ["bottom-right", "Bottom right"]];
const kitUrl = (tail = "") => `/api/brand-kits/${encodeURIComponent(KS.id)}${tail}`;
const kitOn = t => (parseInt(t.slice(1, 3), 16) * 299 + parseInt(t.slice(3, 5), 16) * 587 + parseInt(t.slice(5, 7), 16) * 114) / 1000 > 120 ? "#120C08" : "#FFFFFF";

async function kitRefreshList() { const r = await api("/api/brand-kits"); KS.list = r.kits || []; KS.refill = r.refill || null; KS.noProfile = r.profile === false; return r; }
async function kitOpen(id) {
  KS.id = id; try { localStorage.setItem(KIT_LS, id); } catch {}
  KS.kit = await api(kitUrl());
}
function kitCard() {
  const box = h("div", { class: "card setSec kitCard", id: "kitCard" }, h("h2", {}, "Your brand kit"), h("p", { class: "muted small" }, "Loading your brand kit…"));
  (async () => {
    try {
      await kitRefreshList(); let want = KS.id; if (KS.id === "default") { try { want = localStorage.getItem(KIT_LS) || "default"; } catch {} }
      // ?kit=<id> in the address opens that kit (Clip Finder's client page shows a client's own kit here, the owner 2026-11-21)
      const asked = new URLSearchParams(location.search).get("kit"); if (asked && KS.list.some(k => k.id === asked)) want = asked;
      if (!KS.list.some(k => k.id === want)) want = "default"; await kitOpen(want); kitDraw(box);
    } catch (e) { box.innerHTML = ""; box.append(h("h2", {}, "Your brand kit"), h("div", { class: "kitStatus bad" }, "Couldn't read your brand kit: " + errText(e))); }
  })();
  return box;
}
function kitStatusEl() {
  const r = KS.refill || {}, el = h("div", { class: "kitStatus", id: "kitStatus", role: "status" });
  const say = (cls, ...kids) => { if (cls) el.classList.add(cls); el.append(...kids); return el; };
  if (KS.noProfile && KS.id === "default" && !["failed", "queued", "running"].includes(r.state)) return say("warn", "You haven't run creator setup yet. In Claude, say “run creator setup” and this kit fills in from your answers.");
  if (KS.id !== "default") return say("", "This kit is only used on the videos you pick it for, on the Style stage. Your main brand and your templates stay as they are.");
  if (r.state === "queued" || r.state === "running") return say("work", h("span", { class: "spin" }), "Saved. Updating your templates…");
  if (r.state === "failed") return say("bad", h("div", { class: "grow" }, h("b", {}, "Saved, but your templates didn't update. "), r.error ? String(r.error) + " " : "", "New edits keep your old brand until this works."),
    h("button", { class: "btn sm", onclick: async e => { await busy(e.currentTarget, "Trying…", async () => { const x = await api("/api/brand-kits/refill", { method: "POST" }); KS.refill = x.refill; kitShowStatus(); kitWatch(); }); } }, "Try again"));
  if (r.state === "done") {
    const fix = r.toFix || [];
    return say(fix.length ? "warn" : "ok", h("div", { class: "grow" }, `Your templates are up to date${r.ready != null ? ` (${r.ready} ready)` : ""}. Videos Claude builds from now on use this kit. Finished edits stay exactly as they are.`,
      ...fix.slice(0, 4).map(t => h("div", { class: "small", style: { marginTop: "4px" } }, "To fix: " + t)), fix.length > 4 ? h("div", { class: "small muted", style: { marginTop: "4px" } }, `And ${fix.length - 4} more: say “redo my setup” in Claude.`) : null));
  }
  return say("", "Every change saves straight away and reaches your templates. Videos Claude builds from now on use it. Finished edits stay exactly as they are.");
}
function kitShowStatus() { const old = $("#kitStatus"); if (old) old.replaceWith(kitStatusEl()); }
function kitWatch() {
  clearTimeout(KS.poll); if (!KS.refill || !["queued", "running"].includes(KS.refill.state)) return;
  KS.poll = setTimeout(async () => {
    try { const r = await api("/api/brand-kits"); KS.refill = r.refill; if (r.refill.state !== "running" && r.refill.state !== "queued") { try { CFG = await api("/api/config"); applyBrand(); } catch {} } }
    catch (e) { KS.refill = { state: "failed", error: errText(e) }; }
    if (cur.stage === "settings") { kitShowStatus(); kitWatch(); }
  }, 1500);
}
// a change: saved at once; a run of keystrokes or a colour drag saves after a pause (the same key replaces the earlier wait)
function kitPutSoon(key, patch, ms = 450) { clearTimeout(KS.timers[key]); KS.timers[key] = setTimeout(() => kitPut(patch), ms); }
async function kitPut(patch, ok) {
  try {
    const r = await api(kitUrl(), { method: "PUT", body: patch }); KS.kit = { ...r }; if (r.refill) { KS.refill = r.refill; }
    if (patch.name !== undefined || patch.accent !== undefined || patch.bg !== undefined) { const i = KS.list.find(k => k.id === KS.id); if (i) Object.assign(i, { name: r.name, accent: r.accent, bg: r.bg }); kitTabsDraw(); }
    if (KS.id === "default") { kitShowStatus(); kitWatch(); if (patch.accent) { CFG.accent = r.accent; if (CFG.brand) CFG.brand.accent = r.accent; applyBrand(); } }
    kitFresh(); if (ok) toast(ok); return true;
  } catch (e) { toast(errText(e), 7000); return false; }
}
// the live page: the same page brand_kit.py writes. A new copy loads behind the old one, so a change never flashes white.
function kitFresh() {
  const host = $("#kitFrames"); if (!host) return;
  const old = $$("iframe", host).pop(); let y = 0; try { y = old && old.contentWindow ? old.contentWindow.scrollY : 0; } catch {}
  const f = h("iframe", { class: "kitFrame", title: "Your brand kit", src: kitUrl("/page?v=" + (++KS.v)) });
  f.style.opacity = "0"; f.onload = () => { try { f.contentWindow.scrollTo(0, y); } catch {} $$("iframe", host).forEach(x => { if (x !== f) x.remove(); }); f.style.opacity = "1"; };
  host.append(f);
}
const kitPoke = vars => { const f = $$("#kitFrames iframe").pop(); try { const s = f.contentDocument.documentElement.style; for (const [k, v] of Object.entries(vars)) s.setProperty(k, v); } catch {} };
function kitTabsDraw() {
  const t = $("#kitTabs"); if (!t) return; t.innerHTML = "";
  t.append(...KS.list.map(k => h("button", { class: "kitTab" + (k.id === KS.id ? " on" : ""), role: "tab", "aria-selected": String(k.id === KS.id), onclick: async () => { if (k.id === KS.id) return; try { await kitOpen(k.id); kitDraw($("#kitCard")); } catch (e) { toast(errText(e), 6000); } } },
    h("i", { style: { background: k.accent } }), k.id === "default" ? h("span", {}, k.name, h("small", {}, " main")) : k.name)));
}
// a name, typed in place: the browser's own prompt() never shows in Claude's browser pane
function kitNameRow(host, label, value, go) {
  host.innerHTML = ""; const inp = h("input", { value, maxlength: 80, placeholder: "e.g. Northwind Coffee", spellcheck: "false", "aria-label": label });
  const done = () => { host.innerHTML = ""; }, run = e => busy(e.currentTarget, "Saving…", async () => { const v = inp.value.trim(); if (!v) { inp.focus(); return toast("Give the kit a name"); } await go(v); done(); }, true);
  inp.onkeydown = e => { if (e.key === "Enter") run({ currentTarget: null }); else if (e.key === "Escape") done(); };
  host.append(h("div", { class: "row kitName" }, h("span", { class: "small muted" }, label), inp, h("button", { class: "btn sm primary", onclick: run }, "Save"), h("button", { class: "btn sm quiet", onclick: done }, "Cancel")));
  inp.focus(); inp.select();
}
function kitDraw(box) {
  const k = KS.kit; box.innerHTML = ""; const ask = h("div", { class: "kitAsk" }), isMain = k.id === "default";
  box.append(h("div", { class: "row", style: { marginBottom: "4px" } }, h("h2", { style: { margin: 0 } }, "Your brand kit"), h("span", { class: "spacer" }),
    h("span", { class: "small muted" }, "Editing for a client? Give each one a kit of their own.")));
  box.append(h("div", { class: "kitTabs", id: "kitTabs", role: "tablist" }));
  box.append(h("div", { class: "row kitActs" },
    h("button", { class: "btn sm", onclick: () => kitNameRow(ask, "New kit name", "", async v => { const n = await api("/api/brand-kits", { method: "POST", body: { name: v } }); await kitRefreshList(); await kitOpen(n.id); kitDraw($("#kitCard")); toast("Kit made from your main brand. Change whatever differs."); }) }, "New kit"),
    h("button", { class: "btn sm", onclick: () => kitNameRow(ask, "Name for the copy", k.name + " copy", async v => { const n = await api("/api/brand-kits", { method: "POST", body: { name: v, from: k.id } }); await kitRefreshList(); await kitOpen(n.id); kitDraw($("#kitCard")); toast("Duplicated"); }) }, "Duplicate"),
    h("button", { class: "btn sm", onclick: () => kitNameRow(ask, "Rename this kit", k.name, async v => { await kitPut({ name: v }); kitDraw($("#kitCard")); toast("Renamed"); }) }, "Rename"),
    isMain ? null : h("button", { class: "btn sm quiet", onclick: async e => {
      const btn = e.currentTarget, n = k.usedBy || 0; if (!pressAgain(btn, n ? `Press again: ${n} video${n > 1 ? "s use" : " uses"} it` : "Press again to delete", n ? "Those videos fall back to your main brand from their next build. Finished edits don't change." : "This can't be undone.")) return;
      await busy(btn, "Deleting…", async () => { await api(kitUrl(), { method: "DELETE" }); await kitRefreshList(); await kitOpen("default"); kitDraw($("#kitCard")); toast("Kit deleted"); }); } }, "Delete")),
    ask);
  box.append(kitStatusEl());
  const frames = h("div", { class: "kitFrames", id: "kitFrames" });
  box.append(h("div", { class: "kitGrid" }, h("div", { class: "kitEdit" }, kitPictures(k), kitColours(k), kitFonts(k), kitWords(k), kitMark(k), isMain ? null : kitFolders(k)), h("div", { class: "kitSee" }, frames)));
  kitTabsDraw(); kitFresh(); kitWatch();
}
const kitGroup = (title, hint, ...kids) => h("div", { class: "kitGroup" }, h("h3", {}, title), hint ? h("div", { class: "small muted", style: { margin: "-4px 0 10px" } }, hint) : null, ...kids);
function kitPictures(k) {
  const tile = (slot, label, on) => {
    const have = !!k.paths[slot], input = h("input", { type: "file", accept: slot === "avatar" ? "image/png,image/jpeg,image/webp" : "image/png,image/jpeg,image/webp,image/svg+xml", class: "hidden" });
    const send = async file => { if (!file) return; toast("Adding " + file.name + "…", 2000);
      try { const r = await fetch(kitUrl("/asset?slot=" + slot), { method: "POST", headers: { "Content-Type": "application/octet-stream" }, body: file }), j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || "That picture wasn't saved");
        KS.kit = j; if (j.refill) KS.refill = j.refill; kitDraw($("#kitCard")); toast(label + " saved"); } catch (e) { toast(errText(e), 7000); } };
    input.onchange = () => send(input.files[0]);
    const pic = h("div", { class: "kitPic " + on, ondragover: e => e.preventDefault(), ondrop: e => { e.preventDefault(); send(e.dataTransfer.files[0]); } },
      have ? h("img", { src: kitUrl(`/file/${slot}?v=${Date.now()}`), alt: label }) : h("span", { class: "small" }, slot === "avatar" ? "No picture yet" : "No logo yet"));
    return h("div", { class: "kitTile" }, pic, h("div", { class: "small", style: { fontWeight: 600 } }, label), h("div", { class: "row", style: { gap: "6px", marginTop: "4px" } },
      h("button", { class: "btn sm", onclick: () => input.click() }, have ? "Replace" : "Upload"),
      have ? h("button", { class: "btn sm quiet", onclick: async e => { if (!pressAgain(e.currentTarget, "Press again to remove")) return; try { const j = await api(kitUrl("/asset?slot=" + slot), { method: "DELETE" }); KS.kit = j; if (j.refill) KS.refill = j.refill; kitDraw($("#kitCard")); toast(label + " removed"); } catch (er) { toast(errText(er), 7000); } } }, "Remove") : null), input);
  };
  return kitGroup("Logo and picture", "PNG with a clear background works best. Drop a file on a box, or press Upload.", h("div", { class: "kitTiles" }, tile("logo_light", "Logo for light backgrounds", "l"), tile("logo_dark", "Logo for dark backgrounds", "d"), tile("avatar", "Profile picture", "av")));
}
function kitColours(k) {
  const row = (key, label, sub) => {
    const hexIn = h("input", { class: "kitHex", value: k[key], maxlength: 7, spellcheck: "false", "aria-label": label + " hex code" });
    const live = v => { const u = v.toUpperCase(); if (key === "accent") kitPoke({ "--acc": u, "--on": kitOn(u) }); else kitPoke({ bg: { "--ink": u }, paper: { "--paper": u }, grey: { "--grey": u } }[key]); };
    const pick = h("input", { type: "color", class: "kitColor", value: k[key].toLowerCase(), "aria-label": label, oninput: e => { hexIn.value = e.target.value.toUpperCase(); live(e.target.value); kitPutSoon("c" + key, { [key]: e.target.value }, 350); } });
    const commit = async () => { let v = hexIn.value.trim(); if (v && v[0] !== "#") v = "#" + v; if (!/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(v)) { hexIn.value = KS.kit[key]; return toast("That isn't a colour: use a hex code like #1E6BFF", 5000); }
      if (v.length === 4) v = "#" + [...v.slice(1)].map(c => c + c).join(""); v = v.toUpperCase(); if (v === KS.kit[key]) { hexIn.value = v; return; } hexIn.value = v; pick.value = v.toLowerCase(); live(v); await kitPut({ [key]: v }); };
    hexIn.onchange = commit; hexIn.onkeydown = e => { if (e.key === "Enter") e.target.blur(); };
    return h("label", { class: "kitColorRow" }, pick, h("span", { class: "kitColorName" }, h("b", {}, label), h("small", { class: "muted" }, sub)), hexIn);
  };
  const nameIn = kitInput(k, "accentName", "Name for the accent", "e.g. coral");
  const lightBg = (parseInt(k.bg.slice(1, 3), 16) + parseInt(k.bg.slice(3, 5), 16) + parseInt(k.bg.slice(5, 7), 16)) / 3 > 120;
  return kitGroup("Colours", null, row("accent", "Accent", "The key word, the active element, the glow"), row("bg", "Background", "Behind the graphics"), row("paper", "Text", "Words on dark"), row("grey", "Grey", "Quiet labels"), nameIn,
    lightBg ? h("div", { class: "hint", style: { color: "var(--warn)" } }, "These templates are built on a dark background, so glass cards and glows may need restyling on a light one.") : null);
}
function kitFontFace(cssName, url) { const has = [...document.fonts].some(f => f.family.replace(/"/g, "") === cssName); if (has) return; try { const f = new FontFace(cssName, `url("${url}")`); f.load().then(x => document.fonts.add(x)).catch(() => {}); } catch {} }
function kitFonts(k) {
  const SAY = { main: "Say it once. Say it clearly.", accent: "the words that matter most", caption: "This is how your captions read" };
  const row = (role, label, sub, plain) => {
    const fv = (k.fontView || {})[role] || {}, sample = h("div", { class: "kitSample" + (role === "accent" ? " it" : "") }, SAY[role]);
    const setFace = (name, url, local) => { if (url) { kitFontFace(name, url); sample.style.fontFamily = `"${name}", var(--fmain, sans-serif)`; } else sample.style.fontFamily = local ? `"${local}", sans-serif` : ""; };
    const showNow = () => setFace("Kit Now " + role + KS.id + (fv.path || ""), fv.path ? kitUrl("/file/font_" + role) : null, (fv.local || [])[0]);
    showNow();
    const btn = h("button", { class: "fsel fbtn", type: "button", title: "Choose a font (type to search)" }, h("span", {}, (fv.family || "Not set") + (fv.same ? " " + (window.t ? window.t("(your main font)") : "(your main font)") : "")), h("i", {}, "▾")), wrap = h("div", { class: "fpick" }, btn);
    const pickFont = async f => { $$(".fpanel").forEach(x => x.remove()); btn.firstChild.textContent = f.family; if (await kitPut({ fonts: { [role]: { family: f.family } } }, f.family + " saved")) { KS.kit = await api(kitUrl()); kitDraw($("#kitCard")); } else showNow(); };
    btn.onclick = async e => {
      e.stopPropagation(); const open = $(".fpanel", wrap); $$(".fpanel").forEach(x => x.remove()); if (open) return showNow();
      let F = window._fonts; if (!F) { try { F = window._fonts = (window.clypEdFonts || (x => x))(await api("/api/fonts")); /* an edition may offer only a few (studio.js edFonts) */ } catch (er) { F = []; toast("Couldn't list the fonts on this computer: " + errText(er), 6000); } }
      const q = h("input", { placeholder: `Search ${F.length} fonts…`, spellcheck: "false" }), list = h("div", { class: "flist" }), panel = h("div", { class: "fpanel" }, q, list);
      wrap.append(panel); q.focus();
      if (panel.getBoundingClientRect().right > document.documentElement.clientWidth - 8) Object.assign(panel.style, { left: "auto", right: "0" });
      const srcOf = f => role === "accent" ? f.italicSrc : f.boldSrc;
      const item = f => h("div", { class: "fitem" + (fv.family === f.family ? " on" : ""), onmouseenter: () => setFace("Kit Try " + f.family, srcOf(f)), onclick: ev => { ev.stopPropagation(); pickFont(f); } }, f.family);
      const fill = () => { list.innerHTML = ""; const ql = q.value.trim().toLowerCase(); if (role !== "main" && !ql) list.append(h("div", { class: "fitem" + (fv.set ? "" : " on"), onclick: async ev => { ev.stopPropagation(); $$(".fpanel").forEach(x => x.remove()); if (await kitPut({ fonts: { [role]: null } }, "Back to the default")) { KS.kit = await api(kitUrl()); kitDraw($("#kitCard")); } } }, plain));
        let n = 0; for (const f of F) { if (ql ? !f.family.toLowerCase().includes(ql) : hiddenFont(f.family)) continue; list.append(item(f)); n++; }
        if (ql && !n) list.append(h("div", { class: "small dim", style: { padding: "8px 10px" } }, "No font on this computer matches."));
        const on = $(".fitem.on", list); if (on && !ql) list.scrollTop = Math.max(0, on.offsetTop - list.clientHeight / 2); };
      q.oninput = fill; q.onkeydown = ev => { if (ev.key === "Escape") { panel.remove(); showNow(); btn.focus(); } else if (ev.key === "Enter" && q.value.trim()) { const first = $(".fitem", list); if (first) first.click(); } };
      fill();
    };
    return h("div", { class: "kitFontRow" }, h("div", { class: "row", style: { gap: "10px" } }, h("span", { class: "kitFontRole" }, h("b", {}, label), h("small", { class: "muted" }, sub)), wrap), sample, fv.missing ? h("div", { class: "hint", style: { color: "var(--warn)" } }, "That font isn't on this computer, so a stand-in shows here.") : null);
  };
  return kitGroup("Fonts", "From the fonts on this computer. Hover one in the list to try it.", row("main", "Main", "Hooks, labels, numbers"), row("accent", "Emphasis", "The key words"), row("caption", "Captions", "Read along", "Same as the main font"));
}
function kitInput(k, key, label, ph, area) {
  const opts = { value: k[key] || "", placeholder: ph || "", spellcheck: "false", "aria-label": label }, inp = area ? h("textarea", { rows: 2, placeholder: ph || "", "aria-label": label }, k[key] || "") : h("input", opts);
  const push = () => { clearTimeout(KS.timers["w" + key]); const v = inp.value; if (v === (KS.kit[key] || "")) return; kitPut({ [key]: v }).then(ok => { if (!ok) inp.value = KS.kit[key] || ""; else if (KS.kit[key] !== v && document.activeElement !== inp) inp.value = KS.kit[key] || ""; }); };
  inp.oninput = () => { clearTimeout(KS.timers["w" + key]); if (inp.value.trim()) KS.timers["w" + key] = setTimeout(push, 700); }; inp.onblur = push; inp.onkeydown = e => { if (e.key === "Enter" && !area) e.target.blur(); };
  return h("label", { class: "kitField" }, h("span", {}, label), inp);
}
function kitWords(k) {
  return kitGroup("Words", null, kitInput(k, "brandName", "Brand name", "The business or brand"), kitInput(k, "creatorName", "Name on screen", "As it appears on screen"), kitInput(k, "handle", "Handle", "@yourname"),
    kitInput(k, "website", "Website", "yourname.com"), kitInput(k, "tagline", "Tagline", "One short line"), kitInput(k, "niche", "What the brand does", "Who it helps, and with what", true), kitInput(k, "voiceNote", "How the brand sounds", "Optional: warm and direct, no jargon", true));
}
function kitMark(k) {
  const wm = k.watermark || {}, sw = h("input", { type: "checkbox", checked: !!wm.on, onchange: async e => { if (!await kitPut({ watermark: { on: e.target.checked } }, e.target.checked ? "Watermark on" : "Watermark off")) e.target.checked = !e.target.checked; else kitDraw($("#kitCard")); } });
  return kitGroup("Watermark", null, h("label", { class: "switch" }, sw, h("i"), "Show a small watermark on my videos"),
    h("div", { class: "seg kitCorners" + (wm.on ? "" : " off"), style: { marginTop: "10px" } }, ...KIT_CORNERS.map(([id, n]) => h("button", { class: wm.position === id ? "on" : "", disabled: !wm.on, onclick: async () => { if (await kitPut({ watermark: { position: id } }, "Watermark: " + n.toLowerCase())) kitDraw($("#kitCard")); } }, n))),
    h("div", { class: "hint" }, "Your logo, or your handle if there's no logo."));
}
function kitFolders(k) {
  return kitGroup("Sound for this kit", "Optional. Left empty, this kit has no music or sound effects of its own: your main folders stay yours, and only a song you pick on The look plays.", kitInput(k, "musicDir", "Music folder", "~/Music/Client"), kitInput(k, "sfxDir", "Sound-effects folder", "~/Music/Client effects"));
}

// ---------- Style: which kit this video uses. Always shown (the owner 2026-11-13: "set multi brand kit so I can switch it when I edit"),
// with a way to add a kit; with only the main brand there is nothing to pick yet, so it says how to add one.
function kitStageRow() {
  const host = h("div", { class: "kitStage hidden" });
  const addLink = () => h("a", { class: "small", href: "#/settings/brand", title: "Make a kit for a client: its own logo, colours and fonts" }, "+ New brand kit");
  api("/api/brand-kits").then(r => {
    const kits = r.kits || [];
    if (kits.length < 2) { const k = kits[0] || { name: "Your main brand" };
      host.append(h("div", { class: "row" }, h("b", {}, "Brand kit"), h("span", {}, k.name + " (main brand)"), h("span", { class: "small muted" }, "Editing for a client? Give them a kit, then pick it here."), addLink()));
      host.classList.remove("hidden"); return; }
    const chosen = kits.some(k => k.id === CH.brandKit) ? CH.brandKit : "default", locked = typeof readOnly === "function" && readOnly();
    const sel = h("select", { "aria-label": "Brand kit for this video", disabled: locked, onchange: e => { CH.brandKit = e.target.value; save(); hint.textContent = say(e.target.value); } }, ...kits.map(k => h("option", { value: k.id, selected: k.id === chosen }, k.name + (k.id === "default" ? " (main brand)" : ""))));
    const say = id => id === "default" ? "This video uses your main brand." : "This video uses that kit's logo, colours and fonts. Your main brand and your templates don't change.";
    const hint = h("span", { class: "small muted" }, say(chosen));
    host.append(h("div", { class: "row" }, h("b", {}, "Brand kit"), sel, hint, addLink()), CH.brandKit && chosen !== CH.brandKit ? h("div", { class: "hint", style: { color: "var(--warn)" } }, "The kit chosen for this video was deleted, so it uses your main brand.") : null);
    host.classList.remove("hidden");
  }).catch(() => {});
  return host;
}

// ---------- Settings: templates behind the pack (scripts/update_templates.py, each update keeps a backup in ~/.claude/skills-backup)
function tplCard() {
  const list = h("div", { class: "tplList" }), go = h("button", { class: "btn sm" }, "Check for updates"), T = { pack: "" };
  const say = (t, color) => list.append(h("div", { class: "hint", style: color ? { color } : null }, t));
  const count = t => [t.changed ? `${t.changed} changed` : "", t.new ? `${t.new} new` : "", t.removed ? `${t.removed} removed` : ""].filter(Boolean).join(", ") + (t.changed + t.new + t.removed === 1 ? " file" : " files");
  const check = async () => {
    list.innerHTML = ""; list.append(h("p", { class: "small muted" }, "Checking your templates…"));
    try {
      const r = await api("/api/templates/updates" + (T.pack ? "?pack=" + encodeURIComponent(T.pack) : "")); list.innerHTML = "";
      if (r.available === false) return say("Template updates aren't in this copy of the Studio yet.");
      const packIn = h("input", { value: T.pack, placeholder: "Paste the new pack's folder or zip", spellcheck: "false", style: { flex: 1 } });
      const pick = h("div", { class: "paths" }, packIn, h("button", { class: "btn sm", onclick: e => { T.pack = packIn.value.trim(); return busy(e.currentTarget, "Checking…", check, true); } }, "Check it"));
      if (!r.pack || !r.pack.found) { say("A new pack comes as a zip. Unzip it into Downloads, or paste where it is, and check again."); return list.append(pick); }
      const rows = r.behind || [], can = rows.filter(t => t.canApply), newer = r.newer || [];
      if (!rows.length && !newer.length) { say("Every template is up to date with this pack" + (r.pack.version ? ` (${r.pack.version})` : "") + ".", "var(--ok)"); }
      if (newer.length) say(`${newer.length > 2 ? newer.length + " templates are" : newer.map(t => t.name || t.id).join(" and ") + (newer.length > 1 ? " are" : " is")} newer than this pack${r.pack.version ? ` (${r.pack.version})` : ""}, so there's nothing to update. To go further, use a newer pack.`, rows.length ? null : "var(--ok)");
      const update = (ids, btn) => busy(btn, "Updating…", async () => {
        const x = await api("/api/templates/updates", { method: "POST", body: { ids, pack: T.pack } }), ok = x.updated || [], bad = x.failed || []; await check();
        if (ok.length) say(`${ok.length} updated. The old ${ok.length > 1 ? "copies are" : "copy is"} kept in ${x.backup || "your skills backup"}.`, "var(--ok)");
        for (const u of ok) if (u.note) say(`${u.id}: ${u.note}`);
        for (const u of bad) say(`${u.id} didn't update: ${u.error}`, "var(--bad)"); });
      if (rows.length) list.append(h("div", { class: "row", style: { margin: "6px 0 8px" } }, h("b", {}, `${rows.length} template${rows.length > 1 ? "s" : ""} behind the pack`), h("span", { class: "spacer" }), can.length > 1 ? h("button", { class: "btn sm primary", onclick: e => update(can.map(t => t.id), e.currentTarget) }, `Update all ${can.length}`) : null));
      for (const t of rows) list.append(h("div", { class: "tplRow" }, h("div", { class: "grow" }, h("b", {}, t.name || t.id), h("span", { class: "small muted" }, "  " + count(t)), (t.files || []).length ? h("div", { class: "small dim tplFiles" }, t.files.slice(0, 3).join(", ") + (t.files.length > 3 ? ` and ${t.files.length - 3} more` : "")) : null,
        (t.edited || []).length ? h("div", { class: "small", style: { color: "var(--warn)" } }, `You changed ${t.edited.length > 1 ? t.edited.length + " of its files" : t.edited[0]}. The backup keeps your copy.`) : null, t.canApply ? null : h("div", { class: "small muted" }, "Your own copy, not filled by creator setup, so it isn't updated here.")),
        t.canApply ? h("button", { class: "btn sm", onclick: e => update([t.id], e.currentTarget) }, "Update") : null));
      if (rows.length) say("Your answers and saved styles stay. Each update keeps a backup of the old template. Videos you've finished don't change.");
      for (const x of r.skipped || []) say(`${x.id}: ${x.why}`);
    } catch (e) { list.innerHTML = ""; say("Couldn't check your templates: " + errText(e), "var(--bad)"); }
  };
  go.onclick = e => busy(e.currentTarget, "Checking…", check, true);
  return h("div", { class: "card setSec" }, h("div", { class: "row" }, h("h2", { style: { margin: 0 } }, "Template updates"), h("span", { class: "spacer" }), go), h("p", { class: "small muted", style: { margin: "6px 0 0" } }, "See which installed templates are behind the pack, and what changed."), list);
}
