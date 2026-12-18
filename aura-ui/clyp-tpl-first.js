/* Clyp: pick a template before the video (the owner 2026-11-18: "right now we can only choose the template if we upload the
   footage, but sometimes we want to choose the template first").
   1. Sidebar "Templates" opens #/templates: every template (Short-form, Long-form, Caption), with hover clips and the
      Search + Format filter (clyp-tpl-filter.js).
   2. Clicking a card picks it. A bar at the bottom says which one and takes the video: drop it anywhere on the page, or
      choose it. The pick is also shown above the drop zone on Videos, so dropping there works too.
   AI animation tab (2026-12-03): Explainer Studio + Full Visual are picked like any template; Wanted Reel and Motion Studio
   open a box for an idea or a script instead (clyp-anim.js), since they need no footage.
   3. The next new video starts on the picked template: a Clyp style is set as the video's style, a Full Visual / Split
      Explainer or Montage pick sends the video to that template's own page. Videos that existed before the pick are
      never touched. A pick older than 6 hours is dropped.
   Undo: remove this file's <script> line and clyp-tpl-first.css from index.html, the Templates link in index.html, and
   the "templates" lines in studio.js / aurai-shell.js / clyp-tpl-filter.js (backups: *.before-tplfirst). */
(function () {
  "use strict";
  var KEY = "clyp.tplFirst", MAX_AGE = 6 * 3600 * 1000, tab = "short", kf = null, mt = null, an = null, gen = 0;
  // the tabs, the same four as Style (studio.js GAL_TABS): AI animation added 2026-12-03
  var TABS = [["short", "Short-form templates", "Vertical reels, Shorts and TikToks"], ["long", "Long-form templates", "Horizontal YouTube videos"], ["anim", "AI animation", "Animated videos, short-form and long-form"], ["caption", "Caption templates", "Captions only, on your footage as it is"]];
  var T = function (s, v) { return typeof window.t === "function" ? window.t(s, v) : s.replace(/\{(\w+)\}/g, function (m, k) { return v && k in v ? v[k] : m; }); };
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); };
  var note = function (s, ms) { try { toast(s, ms); } catch (e) {} };

  // ---------------------------------------------------------------- the pick, kept across pages and reloads
  function getPick() {
    try { var p = JSON.parse(localStorage.getItem(KEY) || "null"); if (p && Date.now() - p.at < MAX_AGE) return p; localStorage.removeItem(KEY); } catch (e) {}
    return null;
  }
  function setPick(p) {
    try { if (p) localStorage.setItem(KEY, JSON.stringify(p)); else localStorage.removeItem(KEY); } catch (e) {}
    paintBar(); homeChip();
  }
  // remember which videos already exist, so only a video added after the pick gets it
  function pickTpl(t) {
    var p = { kind: t.kind, id: t.id, name: t.name, art: t.art || "", aspect: t.aspect || "", at: Date.now(), known: null, format: t.format || "", style: t.style || "", kit: t.kit || null, kitId: t.kitId || "",
      directed: !!t.directed, inspo: t.inspo || "", inspoFiles: Array.isArray(t.inspoFiles) ? t.inspoFiles : [] };   // Product Demo, directed (2026-12-05)
    setPick(p);
    fetch("/api/projects", { cache: "no-store" }).then(function (r) { return r.json(); }).then(function (L) {
      var cur = getPick(); if (!cur || cur.at !== p.at) return;
      cur.known = (Array.isArray(L) ? L : []).map(function (x) { return x.id; });
      try { localStorage.setItem(KEY, JSON.stringify(cur)); } catch (e) {}
    }).catch(function () {});
  }

  // ---------------------------------------------------------------- what's on the page
  function tabOfS(s) { try { return typeof tabOf === "function" ? tabOf(s) : null; } catch (e) { return null; } }
  function lay(l, s) { try { return typeof layName === "function" ? layName(l, typeof cuBase === "function" ? cuBase(s) : s) || l : l; } catch (e) { return l; } }
  function list() {
    var out = [], styles = (typeof CAT !== "undefined" && CAT && CAT.styles) || [];
    styles.forEach(function (s) {
      if (!s.installed || s.chatOnly) return;
      var k = tabOfS(s); if (!k) return;
      out.push({ kind: "style", id: s.id, name: s.name, what: s.blurb || "", art: s.thumbWide || s.thumb || "", wide: !!s.thumbWide, video: s.video || "", tab: k, mine: !!s.mine, aspect: s.aspect || "",
        lf: k === "anim" && typeof animLong === "function" ? animLong(s) : false,
        tags: s.kind === "caption" ? [s.aspect === "16:9" ? "16:9" : "9:16", "Captions only"] : (s.layouts || []).map(function (l) { return lay(l, s); }) });
    });
    (kf && kf.templates || []).forEach(function (t) { out.unshift({ kind: "kf", id: t.id, name: t.name, what: t.what || "", art: t.art || "", video: t.video || "", tab: t.id === "full-visual" ? "anim" : "short", tags: t.tags || [], isNew: true, aspect: "9:16" }); });
    // Wanted Reel and Motion Studio (clyp-anim.js / anim-api.js): no footage, they start from an idea or a script.
    // Motion Studio makes every shape, so it has a card in both sections; Wanted Reel is vertical only.
    (an && an.tools || []).filter(function (t) { return t.installed; }).forEach(function (t) {
      var one = function (lf) { return { kind: "ai", id: t.id, name: t.name, what: t.what || "", art: (lf ? t.artLf : t.art) || t.art || "", video: (lf ? t.videoLf : t.video) || "", wide: !!(lf && t.artLf), tab: "anim", lf: lf, isNew: true, formats: lf ? ["16x9"] : t.formats.filter(function (f) { return f !== "16x9"; }),
        tags: lf ? ["Motion graphics", "16:9 for YouTube", "Idea or script"] : t.tags || [] }; };
      // Product Demo is one card (single): its chat picks 9:16, 4:5 or 16:9
      if (t.single) { var c1 = one(false); c1.formats = t.formats.slice(); out.push(c1); return; }
      if (t.formats.some(function (f) { return f !== "16x9"; })) out.push(one(false));
      if (t.formats.indexOf("16x9") >= 0) out.push(one(true));
    });
    if (mt && mt.installed) out.unshift({ kind: "mt", id: "montage", name: "Montage", what: "Paste a montage you love. Clyp copies every cut, flash and word on its own song, with your clips.", art: (mt.sample || {}).art || "", video: (mt.sample || {}).video || "", tab: "short", tags: ["Paste a link", "Same song, same beats", "Your clips"], isNew: true, aspect: "9:16" });
    return out;
  }
  function count(k) { return list().filter(function (t) { return t.tab === k; }).length; }

  function card(t) {
    var p = getPick(), on = p && p.kind === t.kind && p.id === t.id;
    var c = h("div", { class: "scard tpCard" + (t.wide ? " wideCard" : "") + (t.kind === "kf" ? " kfCard" : t.kind === "mt" ? " mtCard" : t.kind === "ai" ? " aiCard" : "") + (on ? " on" : ""), tabindex: "0", role: "button", "aria-pressed": String(!!on), "data-sid": t.kind === "style" ? t.id : "" });
    var art = t.art ? h("div", { class: "art" + (t.wide ? " wide" : ""), style: { backgroundImage: "url(" + t.art + ")" } })
      : h("div", { class: "art glyph" }, h("span", {}, (typeof glyphOf === "function" ? glyphOf(t.name) : t.name.slice(0, 2))));
    c.append(art);
    if (on) c.append(h("span", { class: "badge tpOn" }, T("Picked")));
    else if (t.isNew) c.append(h("span", { class: "badge kfBadge" }, T("New")));
    else if (t.mine) c.append(h("span", { class: "badge mine" }, T("Yours")));
    // AI animation cards show title, art and tags only: what each is best at is in its chat (the owner 2026-12-05)
    c.append(h("div", { class: "sb" }, h("div", { class: "sn" }, t.name), t.tab === "anim" ? null : h("div", { class: "sd" }, t.what), h("div", { class: "lays" }, ...t.tags.map(function (x) { return h("i", {}, x); }))));
    var go = function () {
      if (t.kind === "mt") return startMontage(c);       // Montage needs no footage: the reference link + the B-roll folder
      // the AI animation cards open their own chat: ideas, a script, paste yours or upload a video (clyp-anim-chat.js, 2026-12-03)
      if (t.kind === "ai" || (t.tab === "anim" && (t.id === "full-visual" || t.id === "explainer-studio"))) return window.clypAnimStart ? window.clypAnimStart(t) : note(T("Reload the page and try again."));
      var p0 = getPick(); if (p0 && p0.kind === t.kind && p0.id === t.id) { setPick(null); draw(); return; } pickTpl(t); draw(); };
    c.addEventListener("click", go);
    c.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } });
    if (t.video && typeof playClip === "function") { c.addEventListener("mouseenter", function () { playClip(c, t.video); }); c.addEventListener("mouseleave", function () { if (typeof stopClip === "function") stopClip(); }); }
    return c;
  }

  var view = null;
  function draw() {
    if (!view || !/^#\/templates\b/.test(location.hash)) return;
    var top = view.scrollTop;
    if (typeof stopClip === "function") stopClip();
    view.innerHTML = ""; view.dataset.k = "templates";
    var w = h("div", { class: "wrap tpPage" });
    w.append(h("h1", { html: T("Pick a <em>template</em>") }),
      h("p", { class: "sub" }, T("Choose how your video should look first, then add the video. Hover a card to see it move.")));
    w.append(h("div", { class: "galTabs", role: "tablist" }, ...TABS.filter(function (x) { return !(window.clypOff && window.clypOff("tab:" + x[0])); }).map(function (x) {
      return h("button", { class: "galTab" + (tab === x[0] ? " on" : ""), role: "tab", "aria-selected": String(tab === x[0]), onclick: function () { tab = x[0]; draw(); } }, h("b", {}, T(x[1])), h("small", {}, count(x[0]) + " · " + T(x[2])));
    })));
    var L = list().filter(function (t) { return t.tab === tab; });
    var groups = tab === "caption" ? [["caption", "Caption templates", L]]
      : tab === "anim" ? [["mine", "Your styles", L.filter(function (t) { return t.mine; })], ["sf", "Short-form AI animation", L.filter(function (t) { return !t.mine && !t.lf; })], ["lf", "Long-form AI animation", L.filter(function (t) { return !t.mine && t.lf; })]]
      : [["mine", "Your styles", L.filter(function (t) { return t.mine; })], ["all", tab === "long" ? "Long-form templates" : "Short-form templates", L.filter(function (t) { return !t.mine; })]];
    var any = false;
    groups.forEach(function (g) {
      if (!g[2].length) return; any = true;
      if (groups.length > 1) w.append(h("h3", tab === "anim" && g[0] !== "mine" ? { "data-anim": g[0] } : {}, T(g[1])));
      var grid = h("div", { class: "styleGrid" + (g[2].every(function (t) { return t.wide; }) ? " wide" : "") });
      g[2].forEach(function (t) { grid.append(card(t)); });
      w.append(grid);
    });
    if (!any) w.append(h("div", { class: "card" }, h("b", {}, T("Loading templates…"))));
    view.append(w);
    paintBar();
    view.scrollTop = top;
  }

  // ---------------------------------------------------------------- the bar: what's picked + add the video
  // Montage from Templates (the owner 2026-11-18: "i do not need to select and upload the footage cuz it gonna use the b-roll
  // folder ... im just going to put the reference style"): a new empty montage, straight to the page that takes the link
  function startMontage(c) {
    if (startMontage.on) return; startMontage.on = true; if (c) c.classList.add("on");
    fetch("/aurai/mt/new", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok || !j.id) throw new Error(j.error || "Couldn't start a montage."); return j; }); })
      .then(function (j) { location.hash = "#/mt/" + j.id; })
      .catch(function (e) { if (c) c.classList.remove("on"); note(e.message, 7000); })
      .then(function () { startMontage.on = false; });
  }
  // Full Visual from a pasted script (the owner 2026-11-26: "we either give u the raw footage ... or we paste the script and u start
  // the voiceover and start editing"): no footage, a new video whose transcript is the script word for word; Claude voices it
  function scriptable(p) { return !!p && ((p.kind === "kf" && p.id === "full-visual") || (p.kind === "style" && p.id === "explainer-studio")); }
  function pasteScript() {
    if ($(".tpScriptBox")) return;
    var tpl = (getPick() || {}).id || "full-visual";
    var bg = h("div", { class: "askBg" }), box = h("div", { class: "ask tpScriptBox", role: "dialog", "aria-modal": "true", "aria-label": T("Paste a script") });
    var title = h("input", { type: "text", placeholder: T("Title (optional)"), maxlength: "80", "aria-label": T("Title") });
    var ta = h("textarea", { rows: 12, placeholder: T("Paste the words to be spoken, exactly as they should be read."), "aria-label": T("Script") });
    var go = h("button", { type: "button", class: "btn primary sm" }, T("Start"));
    var close = function () { bg.remove(); document.removeEventListener("keydown", key); };
    var key = function (e) { if (e.key === "Escape") close(); };
    go.onclick = function () {
      var script = ta.value.trim(); if (!script) { ta.focus(); return; }
      go.disabled = true;
      fetch("/aurai/kf/new", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ template: tpl, title: title.value.trim(), script: script }) })
        .then(function (r) { return r.json().then(function (j) { if (!r.ok || !j.id) throw new Error(j.error || T("Couldn't start the video.")); return j; }); })
        .then(function (j) { close(); setPick(null); note(T("Sent. Claude voices your script, then makes the video."), 5000); location.hash = (tpl === "full-visual" ? "#/kf/" : "#/p/") + j.id; })
        .catch(function (e) { go.disabled = false; note(e.message, 7000); });
    };
    box.append(h("h2", {}, T("Paste a script")), title, ta,
      h("div", { class: "row", style: { marginTop: "12px" } }, h("div", { class: "spacer" }), h("button", { type: "button", class: "btn quiet sm", onclick: close }, T("Cancel")), go));
    bg.append(box); document.body.append(bg);
    bg.onclick = function (e) { if (e.target === bg) close(); };
    document.addEventListener("keydown", key);
    ta.focus();
  }
  // a card's chat → "Upload a video": the card becomes the pick (with its shape and brand kit), then the Mac's file picker opens;
  // the new video starts on it in tryApply below
  window.clypTplUpload = function (t) { pickTpl(t); draw(); chooseVideos(); };
  function chooseVideos() {
    if (chooseVideos.on) return; chooseVideos.on = true; note(T("Choose your videos in the window that opens…"), 4000);
    api("/api/choose", { method: "POST", body: { add: false } }).then(function (r) {
      if (Array.isArray(r.paths)) {
        if (!r.paths.length) return;
        var p = getPick();   // a voiceover (no picture) is made a video in the picked template's shape
        return api("/api/projects", { method: "POST", body: { paths: r.paths, shape: p && p.aspect === "16:9" ? "16:9" : undefined } }).then(function (x) { if (x.ids && x.ids.length) location.hash = "#/p/" + x.ids[0]; });
      }
      if (r.ids && r.ids.length) location.hash = "#/p/" + r.ids[0];
    }).catch(function (e) { note(typeof errText === "function" ? errText(e) : String(e && e.message || e), 7000); })
      .then(function () { chooseVideos.on = false; });
  }
  function paintBar() {
    var bar = $("#tpBar"), on = /^#\/templates\b/.test(location.hash), p = getPick();
    document.body.classList.toggle("tpHasBar", !!(on && p));
    if (!on || !p) { if (bar) bar.remove(); return; }
    if (!bar) { bar = h("div", { id: "tpBar", class: "tpBar", role: "region", "aria-label": T("Picked template") }); document.body.append(bar); }
    bar.innerHTML = "";
    bar.append(h("div", { class: "tpTh", style: { backgroundImage: p.art ? "url(" + p.art + ")" : "" } }),
      h("div", { class: "tpWhat" }, h("small", {}, T("Picked template")), h("b", {}, p.name)),
      h("div", { class: "tpHint small muted" }, scriptable(p) ? T("Drop your video anywhere on this page, or paste a script and Claude voices it.") : T("Drop your video anywhere on this page, or choose it.")),
      h("button", { type: "button", class: "tpClear", onclick: function () { setPick(null); draw(); } }, T("Clear")),
      scriptable(p) ? h("button", { type: "button", class: "btn tpAdd tpScript", onclick: pasteScript }, T("Paste a script")) : null,
      h("button", { type: "button", class: "btn primary tpAdd", onclick: chooseVideos }, T("Add your video")));
  }

  // dropping a video anywhere on the Templates page adds it (Clyp's own upload, so it's used where it is on the Mac)
  function dropZone() {
    var over = 0;
    var isFiles = function (e) { return e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types || [], "Files") >= 0; };
    document.addEventListener("dragenter", function (e) { if (!/^#\/templates\b/.test(location.hash) || !isFiles(e)) return; over++; document.body.classList.add("tpDrag"); });
    document.addEventListener("dragleave", function () { if (over && --over <= 0) { over = 0; document.body.classList.remove("tpDrag"); } });
    document.addEventListener("dragover", function (e) { if (/^#\/templates\b/.test(location.hash) && isFiles(e)) e.preventDefault(); });
    document.addEventListener("drop", function (e) {
      if (!/^#\/templates\b/.test(location.hash) || !isFiles(e)) return;
      e.preventDefault(); over = 0; document.body.classList.remove("tpDrag");
      if (!getPick()) { note(T("Pick a template first, then drop your video."), 5000); return; }
      if (typeof upload === "function") upload(Array.prototype.slice.call(e.dataTransfer.files));
    });
  }

  // ---------------------------------------------------------------- Videos page: show the pick above the drop zone
  function homeChip() {
    var old = $("#tpChip"), home = $("#view") && $("#view").dataset.k === "home", drop = home && $("#view .drop");
    if (!drop) { if (old) old.remove(); return; }
    var p = getPick();
    var chip = h("div", { id: "tpChip", class: "tpChip" + (p ? " on" : "") });
    if (p) chip.append(h("div", { class: "tpTh", style: { backgroundImage: p.art ? "url(" + p.art + ")" : "" } }),
      h("div", { class: "grow" }, h("small", {}, T("Picked template")), h("b", {}, p.name), h("div", { class: "small muted" }, T("Your next video starts on this template."))),
      h("a", { href: "#/templates", class: "small" }, T("Change")), h("button", { type: "button", class: "tpClear", onclick: function () { setPick(null); } }, T("Clear")));
    else chip.append(h("span", { class: "small muted" }, T("Know the look you want?")), h("a", { href: "#/templates", class: "small tpLink" }, T("Pick a template first →")));
    if (old && old.outerHTML === chip.outerHTML && old.nextElementSibling === drop) return;
    if (old) old.remove();
    drop.parentNode.insertBefore(chip, drop);
  }

  // ---------------------------------------------------------------- a new video starts on the picked template
  var applying = null;
  function shapeOk(p) {
    var a = typeof P !== "undefined" && P && P.media && P.media.aspect;
    if (!a || !p.aspect) return "";
    if (p.aspect === "9:16" && a !== "9:16") return T("{1} needs a vertical video. This one isn't, so pick a style for it here.", { 1: p.name });
    if (p.aspect === "16:9" && a !== "16:9") return T("{1} needs a horizontal video. This one isn't, so pick a style for it here.", { 1: p.name });
    return "";
  }
  function tryApply() {
    var p = getPick(), m = location.hash.match(/^#\/p\/([\w-]+)/);
    if (!p || !m || applying === m[1]) return;
    var id = m[1];
    if (p.known ? p.known.indexOf(id) >= 0 : !(typeof LIST !== "undefined" && (LIST || []).some(function (x) { return x.id === id && Date.parse(x.created || 0) >= p.at - 5000; }))) return;   // only a video added after the pick
    applying = id;
    var n = 0, wait = setInterval(function () {
      var ready = typeof cur !== "undefined" && cur.id === id && typeof P !== "undefined" && P && P.project;
      if (!ready) { if (++n > 150) { clearInterval(wait); applying = null; } return; }
      clearInterval(wait);
      // a video an AI animation card started (no recording: project.anim / a pasted script) never takes the pick
      // (2026-12-05: a waiting Split Explainer pick was sent to the Gindai Product Demo test film); the pick stays for the next upload
      if (P.project.anim || (P.project.script && !P.project.source)) return;
      setPick(null);
      if (p.kind === "ai") {   // Wanted Reel / Motion Studio on an uploaded video: its own recording is the voice
        fetch("/aurai/anim/v/" + id, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "use", tool: p.id, format: p.format || "", style: p.style || "", kit: p.kit || null, directed: !!p.directed, inspo: p.inspo || "", inspoFiles: p.inspoFiles || [] }) })
          .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || "Couldn't start that template."); }); })
          .then(function () { if (window.clypAnimOwn) window.clypAnimOwn(id, p.id); note(T("Starting on {1}", { 1: p.name }), 4000); location.hash = "#/ai/" + id; })
          .catch(function (e) { note(e.message, 7000); });
        return;
      }
      if (p.kind === "kf" || p.kind === "mt") {
        var api0 = p.kind === "kf" ? "/aurai/kf/v/" : "/aurai/mt/v/", body = p.kind === "kf" ? { action: "use", template: p.id, kit: p.kit || null } : { action: "use" };
        fetch(api0 + id, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
          .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || "Couldn't start that template."); }); })
          .then(function () { note(T("Starting on {1}", { 1: p.name }), 4000); location.hash = (p.kind === "kf" ? "#/kf/" : "#/mt/") + id; })
          .catch(function (e) { note(e.message, 7000); });
        return;
      }
      var no = shapeOk(p); if (no) { note(no, 8000); location.hash = "#/p/" + id + "/style"; return; }
      if (CH.style && CH.style !== p.id) return;                          // someone already chose a style for it
      var s = (CAT.styles || []).filter(function (x) { return x.id === p.id; })[0];
      if (!s) { note(T("{1} isn't installed any more.", { 1: p.name }), 6000); return; }
      CH.style = s.id; CH.mix = (CH.mix || []).filter(function (x) { return x.style !== s.id; });
      if (p.kitId) CH.brandKit = p.kitId;                                 // the brand kit picked in the card's chat
      // an AI template runs hands-off to the ready preview, no approvals (the owner 2026-12-04), and counts as the creator's own job
      if (p.id === "explainer-studio") { CH.auto = true; CH.from = "clyp-ai"; if (!Array.isArray(CH.export) || !CH.export.length) CH.export = ["mp4-1080"]; }
      try { if (s.mine && typeof useMyStyle === "function") useMyStyle(s); else if (typeof syncLookToMix === "function") syncLookToMix(); } catch (e) {}
      save(); render();
      note(T("Using {1}. Claude is getting your video ready.", { 1: p.name }), 5000);
    }, 200);
  }

  // ---------------------------------------------------------------- wiring
  window.clypTemplatesPage = function (v) {
    view = v; var my = ++gen;
    draw();
    Promise.all([
      fetch("/aurai/kf", { cache: "no-store" }).then(function (r) { return r.json(); }).catch(function () { return null; }),
      fetch("/aurai/mt", { cache: "no-store" }).then(function (r) { return r.json(); }).catch(function () { return null; }),
      fetch("/aurai/anim", { cache: "no-store" }).then(function (r) { return r.json(); }).catch(function () { return null; })
    ]).then(function (x) { if (my !== gen) return; kf = x[0]; mt = x[1]; an = x[2]; draw(); });
  };
  window.addEventListener("hashchange", function () { paintBar(); tryApply(); setTimeout(homeChip, 0); });
  new MutationObserver(function () { homeChip(); }).observe(document.getElementById("view") || document.body, { childList: true });
  dropZone(); tryApply(); setTimeout(homeChip, 300);
})();
