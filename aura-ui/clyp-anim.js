/* Clyp: the AI animation tab's own tools, Wanted Reel and Motion Studio (2026-12-03). the owner: "i want explainer studio, keyframe
   studio, and the wanted file, a different tab in clyp, so that i have a specific place for ai animation for both lf and sf.
   make those 4 their own card preview and process".
   1. Cards. On Templates (clyp-tpl-first.js) they open a box: an idea or a pasted script, plus the style or shape. On a
      video's Style page (studio.js, tab AI animation) they put that video on the tool, its recording as the voice.
      Motion Studio has a card in both sections (short-form 9:16 / 4:5, long-form 16:9); Wanted Reel is vertical only.
   2. A video on one of them opens at #/ai/<id>: Clyp's step bar with the tool's own steps, Claude's progress, and one panel
      per step. Every press goes to Claude on Clyp's queue (anim-api.js); the work runs in that tool's own folder and skill.
   Explainer Studio (a Clyp style) and Full Visual (clyp-keyframes.js) sit on the same tab with their own steps.
   Undo: remove this file's <script> line and clyp-anim.css from index.html, and anim-api.js from serve.js. */
(function () {
  "use strict";
  var API = "/aurai/anim", info = null, owned = {}, st = null, timer = null, gen = 0;
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); };
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var T = function (s, v) { return typeof window.t === "function" ? window.t(s, v) : s.replace(/\{(\w+)\}/g, function (m, k) { return v && k in v ? v[k] : m; }); };
  var tick = '<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path d="M3.5 8.4l3 3 6-6.6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  var SHAPES = { "9x16": "9:16 vertical", "4x5": "4:5 feed", "16x9": "16:9 YouTube" };
  // Wanted Reel's three styles as tags with what each suits best (the owner 2026-12-04: "show me these 3 option tags, and a short
  // brief of use case ... so that i can choose instead of going every time default"). Nothing is picked until the creator
  // picks; a second click un-picks. It answers .value like the old <select>, so the rest of the code is unchanged.
  var STYLE_TAGS = [["classic", "Classic", "Tips, lists, tools, opinions, AI or business news"], ["explainer3d", "Explainer 3D", "How a gadget, app, the body or a system really works"], ["voxel", "Voxel", "Stories with people and places: a business, customers, a team"]];
  function styleTags() {
    var box = document.createElement("div"), cur = "";
    box.className = "aiStyleTags"; box.setAttribute("role", "radiogroup"); box.setAttribute("aria-label", T("Style"));
    STYLE_TAGS.forEach(function (s) {
      var b = document.createElement("button"); b.type = "button"; b.className = "aiStyleTag"; b.dataset.v = s[0];
      b.setAttribute("role", "radio"); b.setAttribute("aria-checked", "false");
      b.innerHTML = "<b>" + esc(T(s[1])) + "</b><span>" + esc(T(s[2])) + "</span>";
      b.addEventListener("click", function () {
        cur = cur === s[0] ? "" : s[0];
        box.querySelectorAll(".aiStyleTag").forEach(function (x) { x.setAttribute("aria-checked", String(x.dataset.v === cur)); });
      });
      box.append(b);
    });
    Object.defineProperty(box, "value", { get: function () { return cur; } });
    return box;
  }


  function toast(t, ms) { var el = $("#toast"); if (!el) return; el.textContent = t; el.classList.remove("hidden"); clearTimeout(el._ai); el._ai = setTimeout(function () { el.classList.add("hidden"); }, ms || 2600); }
  function get(u) { return fetch(u, { cache: "no-store" }).then(function (r) { return r.json(); }); }
  function postTo(u, body) {
    return fetch(u, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || "Couldn't send that."); return j; }); });
  }
  function load() {
    return Promise.all([get(API).catch(function () { return { tools: [], videos: {} }; }), get("/aurai/kf").catch(function () { return null; })]).then(function (x) {
      info = x[0]; owned = info.videos || {};
      var fv = x[1] && (x[1].templates || []).some(function (t) { return t.id === "full-visual"; }) ? 1 : 0;
      window.clypAnimExtra = fv + (info.tools || []).filter(function (t) { return t.installed; }).reduce(function (n, t) { return n + (t.id === "motion" ? 2 : 1); }, 0);
    });
  }
  function aiRoute() { var m = location.hash.match(/^#\/ai\/([\w-]+)(?:\/(\w+))?/); return m ? { id: m[1], step: m[2] || null } : null; }
  // a video started somewhere else (another tab, the chat agent, a script) isn't in this tab's list yet: ask the server once
  // (2026-12-05, the owner on Gindai directed opening the editor's steps: "this gonna has its own process")
  var asked = {};
  function redirect() {
    var m = location.hash.match(/^#\/p\/([\w-]+)/); if (!m) return false;
    var id = m[1];
    if (owned[id]) { location.replace("#/ai/" + id); return true; }
    if (!asked[id]) {
      asked[id] = 1;
      get(API + "/v/" + id).then(function (j) {
        if (!j || !j.tool) return;
        owned[id] = { tool: j.tool };
        var now = location.hash.match(/^#\/p\/([\w-]+)/);
        if (now && now[1] === id) location.replace("#/ai/" + id);
      }).catch(function () { asked[id] = 0; });
    }
    return false;
  }

  // ---------------------------------------------------------------- 1a. the start box (Templates: no footage)
  // the card's chat (clyp-anim-chat.js) remembers a video it started, so its #/p link opens the steps here
  window.clypAnimOwn = function (id, tool) { owned[id] = { tool: tool }; };
  // the old quick box, kept for when the chat isn't loaded; clyp-anim-chat.js sets clypAnimStart to the card's chat
  window.clypAnimQuick = window.clypAnimStart = function (t) {
    if ($(".aiStartBox")) return;
    var isScript = false, formats = t.formats && t.formats.length ? t.formats : ["9x16"];
    var bg = h("div", { class: "askBg" }), box = h("div", { class: "ask aiStartBox", role: "dialog", "aria-modal": "true", "aria-label": T("Start a {1}", { 1: t.name }) });
    var seg = h("div", { class: "seg aiSeg", role: "radiogroup", "aria-label": T("Start from") });
    var ta = h("textarea", { rows: 9, "aria-label": T("What the video is about") }), help = h("p", { class: "small muted aiHelp" });
    var mode = function (v) {
      isScript = v; seg.querySelectorAll("button").forEach(function (b, i) { var on = (i === 1) === v; b.classList.toggle("on", on); b.setAttribute("aria-checked", String(on)); });
      ta.placeholder = v ? T("Paste the words to be spoken, exactly as they should be read.") : T("What's the video about? A topic, an angle, the point you want to land. Claude writes the script.");
      help.textContent = t.id === "motion" ? T("You read the brief and storyboard before anything is drawn.") : v ? T("Claude keeps your words exactly as they are and voices them.") : T("You read the script before anything is voiced or animated.");
    };
    [["An idea", false], ["My script", true]].forEach(function (x) { seg.append(h("button", { type: "button", role: "radio", onclick: function () { mode(x[1]); ta.focus(); } }, T(x[0]))); });
    var title = h("input", { type: "text", placeholder: T("Title (optional)"), maxlength: "80", "aria-label": T("Title") });
    var styleSel = null, shapeSel = null, extra = h("div", { class: "aiFields" });
    if (t.id === "wanted") {
      styleSel = styleTags();
      extra.append(h("div", { class: "aiField aiStyleField" }, h("span", { class: "small muted" }, T("Style")), styleSel), h("span", { class: "small muted aiShape" }, T("9:16 vertical")));
    } else if (formats.length > 1) {
      shapeSel = h("select", { "aria-label": T("Shape") }); formats.forEach(function (f) { shapeSel.append(h("option", { value: f }, T(SHAPES[f] || f))); });
      extra.append(h("label", { class: "aiField" }, h("span", { class: "small muted" }, T("Shape")), shapeSel));
    } else extra.append(h("span", { class: "small muted aiShape" }, T(SHAPES[formats[0]] || formats[0])));
    var go = h("button", { type: "button", class: "btn primary sm" }, T("Start"));
    var close = function () { bg.remove(); document.removeEventListener("keydown", key); };
    var key = function (e) { if (e.key === "Escape") close(); };
    go.onclick = function () {
      var text = ta.value.trim(); if (!text) { ta.focus(); return; }
      go.disabled = true;
      postTo(API + "/new", { tool: t.id, text: text, isScript: isScript, title: title.value.trim(), style: styleSel ? styleSel.value : null, format: shapeSel ? shapeSel.value : formats[0] })
        .then(function (j) { close(); owned[j.id] = { tool: t.id }; toast(t.id === "motion" ? T("Sent. Claude writes the brief and storyboard first.") : isScript ? T("Sent. Claude reads your script first.") : T("Sent. Claude writes the script first."), 5000); location.hash = "#/ai/" + j.id; })
        .catch(function (e) { go.disabled = false; toast(e.message, 7000); });
    };
    box.append(h("h2", {}, T("Start a {1}", { 1: t.name })), h("p", { class: "small muted" }, t.what || ""), seg, ta, help, title, extra,
      h("div", { class: "row", style: { marginTop: "12px" } }, h("div", { class: "spacer" }), h("button", { type: "button", class: "btn quiet sm", onclick: close }, T("Cancel")), go));
    mode(false);
    bg.append(box); document.body.append(bg);
    bg.onclick = function (e) { if (e.target === bg) close(); };
    document.addEventListener("keydown", key);
    ta.focus();
  };

  // ---------------------------------------------------------------- 1b. the cards on a video's Style page (its recording = the voice)
  function cards() {
    var m = location.hash.match(/^#\/p\/([\w-]+)\/style/); if (!m || !info) return;
    var id = m[1];
    (info.tools || []).filter(function (t) { return t.installed; }).forEach(function (t) {
      (t.single ? [["sf", t.formats.slice()]] : [["sf", t.formats.filter(function (f) { return f !== "16x9"; })], ["lf", t.formats.filter(function (f) { return f === "16x9"; })]]).forEach(function (sec) {
        if (!sec[1].length) return;
        var grid = document.querySelector('#view .styleGrid[data-anim="' + sec[0] + '"]');
        if (!grid || grid.querySelector('.aiCard[data-ai="' + t.id + '"]')) return;
        var c = document.createElement("div");
        c.className = "scard aiCard"; c.tabIndex = 0; c.setAttribute("role", "button"); c.dataset.ai = t.id;
        var tags = t.single ? [t.tags[0], t.tags[2] || t.tags[1], "Your recording as the evidence"] : sec[0] === "lf" ? ["Motion graphics", "16:9 for YouTube", "Your recording as the voice"] : t.tags.slice(0, 2).concat(["Your recording as the voice"]);
        var lf = sec[0] === "lf", artU = lf ? t.artLf || t.art : t.art, vidU = lf ? t.videoLf || t.video : t.video;
        if (lf && t.artLf) c.classList.add("wideCard");
        c.innerHTML = '<div class="art' + (lf && t.artLf ? " wide" : "") + '"' + (artU ? ' style="background-image:url(' + esc(artU) + ')"' : "") + "></div>" + '<span class="badge kfBadge">' + esc(T("New")) + "</span>" +
          '<div class="sb"><div class="sn">' + esc(t.name) + '</div><div class="sd">' + esc(t.what) + '</div><div class="lays">' + tags.map(function (x) { return "<i>" + esc(T(x)) + "</i>"; }).join("") + "</div></div>";
        var go = function () {
          var stg = typeof P !== "undefined" && P && P.state && P.state.stages || {};
          var edited = Object.keys(stg).some(function (k) { return k !== "style" && stg[k] === "done"; });
          if (edited && !confirm(T("This video already has a Clyp edit. Put it on {1} instead?", { 1: t.name }) + "\n\n" + T("Your Clyp edit is kept. \"Back to my Clyp edit\" on the next page brings it back."))) return;
          c.classList.add("on");
          postTo(API + "/v/" + id, { action: "use", tool: t.id, format: sec[1][0] }).then(function () { owned[id] = { tool: t.id }; location.hash = "#/ai/" + id; })
            .catch(function (e) { c.classList.remove("on"); toast(e.message, 7000); });
        };
        if (vidU && typeof playClip === "function") { c.addEventListener("mouseenter", function () { playClip(c, vidU); }); c.addEventListener("mouseleave", function () { if (typeof stopClip === "function") stopClip(); }); }
        c.addEventListener("click", go); c.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } });
        grid.append(c);
      });
    });
    // a section with no card says so, instead of an empty gap
    ["sf", "lf"].forEach(function (k) {
      var g = document.querySelector('#view .styleGrid[data-anim="' + k + '"]'); if (!g) return;
      var empty = !g.querySelector(".scard"), n = g.nextElementSibling && g.nextElementSibling.classList.contains("aiEmpty") ? g.nextElementSibling : null;
      if (empty && !n) g.after(h("p", { class: "small muted aiEmpty" }, T("Nothing here on this Mac yet.")));
      else if (!empty && n) n.remove();
    });
  }

  // ---------------------------------------------------------------- 2. the video's page
  function stageBar(r) {
    var nav = $("#stages"); if (!nav || !st || !st.steps) return;
    var showing = r.step || st.current || st.steps[st.steps.length - 1].id;
    nav.classList.remove("hidden"); nav.dataset.at = "ai/" + st.id;
    nav.innerHTML = st.steps.map(function (s, i) {
      var cls = "s-" + s.status + (s.id === showing ? " cur" : "");
      return '<a href="#/ai/' + esc(st.id) + "/" + s.id + '" class="' + cls + '"><b>' + (s.status === "done" && s.id !== showing ? "✓" : i + 1) + "</b>" + esc(T(s.label)) + "</a>";
    }).join("");
    var pt = $("#pickTitle"); if (pt && st.title) { pt.dataset.t = st.title; pt.innerHTML = '<span class="vtm">' + esc(st.title) + "</span>"; }
    ["#nextBtn", "#skipBtn"].forEach(function (s) { var b = $(s); if (b) b.classList.add("hidden"); });
  }
  var INTRO = {
    script: ["script", "The", "What the voice will say. Read it, then say go or tell Claude what to change."],
    voice: ["voice", "The", "Claude voices the script and times every word, so each animation lands on its word."],
    storyboard: ["storyboard", "The", "The one idea that carries the video, the props, and what happens on every line."],
    brief: ["brief", "The", "What the video is for, who it's for, the shape and the feel."],
    character: ["character", "Pick the", "Who acts out this reel. Pick one of your figures, or build a new one in chat. A new one gets its rig and pose sheet built once, then every reel reuses it."],
    draft: ["draft", "The", "A fast, half-size render to check the motion and timing before the final."],
    // Product Demo (Keyframes pack)
    study: ["product", "Study the", "Claude studies the product: who it's for, what changes for them, and what it can really show."],
    plan: ["plan", "The", "The story the film tells, the order of scenes, and a proof still of the look."],
    film: ["film", "The", "Claude builds the scenes, the narration and the sound, then renders the film."],
  };
  // what the creator presses once a step is done (the gates)
  var GATE = { wanted: { script: ["Looks good, make the reel", "voice"] }, motion: { storyboard: ["Looks good, make the draft", "draft"], draft: ["Make the final", "final"] },
    "product-demo": { plan: ["Looks good, make the film", "film"] } };
  // Product Demo only has a gate when it was started directed ("Stop after the plan", 2026-12-05); otherwise no stops
  function gates() { return st.tool === "product-demo" && !st.directed ? {} : GATE[st.tool] || {}; }

  function title(word, rest) { return '<h1><span class="fr-hi kfHi" aria-hidden="true">' + (st.tool === "wanted" ? "✦" : st.tool === "product-demo" ? "▣" : "◆") + "</span>" + esc(T(rest)) + " <em>" + esc(T(word)) + "</em></h1>"; }
  function noteBox(step, label) {
    return '<div class="kfNote"><textarea data-ai-note="' + step + '" rows="3" placeholder="' + esc(T(label || "Anything to change? Tell Claude in your own words.")) + '"></textarea>' +
      '<button type="button" class="btn quiet" data-ai="note:' + step + '">' + esc(T("Send to Claude")) + "</button></div>";
  }
  function waiting(text) { return '<div class="banner kfWait"><span class="kfSpin" aria-hidden="true"></span><div class="grow small"><b>' + esc(T("Claude has this.")) + " </b>" + esc(T(text)) + "</div></div>"; }
  function docs(step) {
    return (st.docs || []).filter(function (d) { return d.step === step; }).map(function (d) {
      if (d.image) return '<figure class="aiSheet"><img src="' + esc(d.url) + '" alt="' + esc(T(d.name)) + '" loading="lazy"><figcaption class="small muted">' + esc(T(d.name)) + "</figcaption></figure>";
      return '<details class="kfDoc" data-src="' + esc(d.url) + '"' + (d.open ? ' data-open="1"' : "") + "><summary>" + esc(T(d.name)) + '</summary><pre class="kfPre notranslate" translate="no">' + esc(T("Loading…")) + "</pre></details>";
    }).join("");
  }
  function videoBlock(v, isDraft) {
    var wide = st.format === "16x9";
    return '<div class="kfVideo' + (wide ? " aiWide" : "") + '"><video src="' + esc(v.url) + '" controls playsinline preload="metadata"></video><div class="kfSide">' +
      (isDraft ? '<p class="small muted">' + esc(T(st.tool === "product-demo" ? "First render: Claude still reviews and exports it." : "Draft: half size, no motion blur.")) + "</p>" : "") +
      '<a class="btn quiet" href="' + esc(v.url) + '" download>' + esc(T(isDraft ? "Download draft" : "Download video")) + "</a>" +
      (st.folder ? '<p class="small muted">' + esc(T("Files: {1}", { 1: st.folder })) + "</p>" : "") +
      noteBox(isDraft ? "draft" : st.steps[st.steps.length - 1].id, "A change to this video? Say it here.") + "</div></div>";
  }
  // ---------- the Character step of a figure reel: the library as cards (anim-api.js /aurai/anim/chars)
  var chars = null, charsAt = 0;
  var cfClient = function () { return (new URLSearchParams(location.search).get("cfClient") || "_all").replace(/[^\w-]/g, "").slice(0, 80) || "_all"; };
  function charCard(c) {
    var picked = st.character && st.character.slug === c.slug, locked = st.character && !picked && st.steps.some(function (s) { return s.id === "brief" && s.status === "done"; });
    return '<div class="aiCharCard' + (picked ? " on" : "") + '"><div class="aiCharArt">' + (c.image ? '<img src="' + esc(c.image) + '" alt="' + esc(T("{1}'s pose sheet", { 1: c.name })) + '" loading="lazy">' : '<span class="small muted">' + esc(T("Rig and pose sheet not built yet")) + "</span>") + "</div>" +
      '<div class="aiCharInfo"><b>' + esc(c.name) + "</b>" + (c.about ? '<span class="small muted">' + esc(c.about) + "</span>" : "") +
      (c.brands.length ? '<span class="aiCharTags">' + c.brands.map(function (b) { return "<i>" + esc(b) + "</i>"; }).join("") + "</span>" : "") + "</div>" +
      (picked ? '<span class="aiCharPicked">' + tick + " " + esc(T("In this reel")) + "</span>" : locked ? "" : '<button type="button" class="btn sm' + (st.character ? "" : " primary") + '" data-ai="pick:' + esc(c.slug) + '">' + esc(T("Use this character")) + "</button>") + "</div>";
  }
  function charsHtml() {
    var list = chars ? chars.map(charCard).join("") : '<p class="small muted">' + esc(T("Loading your characters…")) + "</p>";
    var none = chars && !chars.length ? '<p class="small muted">' + esc(T("No characters yet. Build your first one: it's a short chat.")) + "</p>" : "";
    return '<div class="aiChars">' + list + none + '<button type="button" class="aiCharNew" data-ai="newchar"><b>+</b><span>' + esc(T("Build a new character")) + "</span><small>" + esc(T("Design it in chat, then save")) + "</small></button></div>";
  }
  function loadChars(force) {
    if (!force && chars && Date.now() - charsAt < 15000) return Promise.resolve(chars);
    return get(API + "/chars?client=" + encodeURIComponent(cfClient())).then(function (j) { chars = j.chars || []; charsAt = Date.now(); return chars; }).catch(function () { chars = chars || []; return chars; });
  }
  function fillChars(view) { var box = view.querySelector(".aiChars"); if (!box) return; loadChars(true).then(function () { var b = view.querySelector(".aiChars"); if (b) b.outerHTML = charsHtml(); }); }
  function charPanel(s) {
    var intro = INTRO.character, c = st.character, html = title(intro[0], intro[1]) + '<p class="sub">' + esc(T(intro[2])) + "</p>" + docs("character");
    if (s.status === "working" && c && !c.ready) html += waiting(T("Claude is building {1}'s rig and pose sheet, then writes the brief.", { 1: c.name || "the character" }));
    else if (s.status === "working") html += waiting(T("Claude is getting the character ready."));
    if (s.status === "done") {
      var nxt = st.steps[st.steps.indexOf(s) + 1];
      html += '<div class="banner kfDone"><span class="kfOk">' + tick + '</span><div class="grow small"><b>' + esc(T("{1} is in this reel.", { 1: c ? c.name : "" })) + "</b></div>" +
        (nxt ? '<a class="btn primary" href="#/ai/' + esc(st.id) + "/" + nxt.id + '">' + esc(T("Next: {1}", { 1: T(nxt.label) })) + "</a>" : "") + "</div>";
    }
    return html + charsHtml();
  }
  // Product Demo's plan as cards (2026-12-05, the owner: "very simple, minimalistic and clean ... visual suggestion ... music to pick")
  var pdPick = {};
  function planCards() {
    var p = st.plan, locked = !!st.approved, m0 = p.music[0] ? p.music[0].id : "";
    var picked = (st.music && st.music.id) || pdPick[st.id] || m0;
    var beats = p.beats.map(function (b) {
      return '<figure class="pdBeat"><div class="pdPicBox' + (st.format === "16x9" ? " wide" : st.format === "4x5" ? " feed" : "") + '">' +
        (b.still ? '<img src="' + esc(b.still) + '" alt="" loading="lazy">' : '<span class="small muted">' + esc(T("Picture coming")) + "</span>") +
        (b.ref ? '<a class="pdRef" href="' + esc(b.ref) + '" target="_blank" rel="noopener" title="' + esc(T("From your inspo") + (b.from ? ": " + b.from : "")) + '"><img src="' + esc(b.ref) + '" alt=""></a>' : "") +
        '<span class="pdT">' + esc(b.t) + "</span></div><figcaption>" +
        (b.vo ? '<p class="pdVo">' + esc(b.vo) + "</p>" : "") + (b.picture ? '<p class="pdWhat">' + esc(b.picture) + "</p>" : "") + "</figcaption></figure>";
    }).join("");
    var music = p.music.length ? '<div class="pdMusic"><h3>' + esc(T("Music")) + "</h3>" + p.music.map(function (m, i) {
      var on = m.id === picked;
      return '<label class="pdTrack' + (on ? " on" : "") + '"><input type="radio" name="pdMusic" value="' + esc(m.id) + '"' + (on ? " checked" : "") + (locked ? " disabled" : "") + ">" +
        '<span class="pdTrackName"><b>' + esc(m.name || m.id) + "</b>" + (i === 0 ? "<i>" + esc(T("Claude's pick")) + "</i>" : "") + (m.why ? "<small>" + esc(m.why) + "</small>" : "") + "</span>" +
        (m.url ? '<audio controls preload="none" src="' + esc(m.url) + '"></audio>' : "") + "</label>";
    }).join("") + "</div>" : "";
    return (p.moment ? '<p class="pdMoment">' + esc(p.moment) + "</p>" : "") + '<div class="pdBeats" style="--n:' + (p.beats.length <= 8 ? p.beats.length : Math.ceil(p.beats.length / 2)) + '">' + beats + "</div>" + music +
      (p.look ? '<p class="pdLine"><b>' + esc(T("Look")) + "</b> " + esc(p.look) + "</p>" : "") + (p.sound ? '<p class="pdLine"><b>' + esc(T("Sound")) + "</b> " + esc(p.sound) + "</p>" : "");
  }
  // the long files (working record) stay one click away, closed
  function detailsOf(step) {
    var d = (st.docs || []).filter(function (x) { return x.step === step && !x.image; });
    if (!d.length) return "";
    return '<details class="pdMore"><summary>' + esc(T("Details")) + "</summary>" + d.map(function (x) { return '<details class="kfDoc" data-src="' + esc(x.url) + '"><summary>' + esc(T(x.name)) + '</summary><pre class="kfPre">' + esc(T("Loading…")) + "</pre></details>"; }).join("") + "</details>";
  }
  function panel(step) {
    if (step === "character" && st.figure) return charPanel(st.steps.filter(function (x) { return x.id === "character"; })[0]);
    var s = st.steps.filter(function (x) { return x.id === step; })[0] || st.steps[0], last = step === st.steps[st.steps.length - 1].id;
    var html = "", gate = gates()[step], idx = st.steps.indexOf(s), nxt = st.steps[idx + 1];
    if (last) {
      html += title("video", "Your");
      if (st.video) html += videoBlock(st.video, false);
      else if (s.status === "working") html += waiting(st.tool === "wanted" ? "It's voicing, animating and checking every frame. The reel lands here." : st.tool === "product-demo" ? "It's building, narrating and reviewing the film. The finished film lands here." : "It's rendering the final at full size with motion blur.") + (st.draft ? videoBlock(st.draft, true) : "");
      else if (s.status === "ready") {
        var g0 = Object.keys(gates()).filter(function (k) { return gates()[k][1] === step; })[0], lab = g0 ? gates()[g0] : ["Make the reel", "voice"];
        html += (st.draft ? videoBlock(st.draft, true) : "") + '<div class="kfActs"><button type="button" class="btn primary" data-ai="next:' + lab[1] + '">' + esc(T(lab[0])) + "</button></div>";
      } else html += '<p class="sub">' + esc(T("This step opens once the earlier ones are done.")) + "</p>";
      return html + docs(step);
    }
    var intro = INTRO[step] || [s.label.toLowerCase(), "", ""];
    var cards = step === "plan" && st.plan && st.plan.beats && st.plan.beats.length;
    html += title(intro[0], intro[1]) + (cards ? planCards() + detailsOf(step) : '<p class="sub">' + esc(T(intro[2])) + "</p>" + docs(step));
    if (step === "plan" && st.directed && !st.approved) html += '<p class="small muted aiDirected">' + esc(T("You asked to see the plan first. Claude stops here: read it, send changes, or press the button to make the film.")) + "</p>";
    if ((step === "draft" || step === "film") && st.draft) html += videoBlock(st.draft, true);
    if (s.status === "done") {
      var later = nxt && nxt.status !== "waiting" && nxt.status !== "ready";
      html += '<div class="banner kfDone"><span class="kfOk">' + tick + '</span><div class="grow small"><b>' + esc(T("Done.")) + "</b></div>" +
        (gate && !later ? '<button type="button" class="btn primary" data-ai="next:' + gate[1] + '">' + esc(T(gate[0])) + "</button>" : nxt ? '<a class="btn primary" href="#/ai/' + esc(st.id) + "/" + nxt.id + '">' + esc(T("Next: {1}", { 1: T(nxt.label) })) + "</a>" : "") + "</div>";
      if (step !== "draft") html += noteBox(step);
    } else if (s.status === "working") html += waiting("Claude is on " + s.label.toLowerCase() + " now. This page fills in as it goes.");
    else if (s.status === "ready") {
      // a gate's step not pressed yet (or Claude's queue was missed): the creator can send it again
      var g = Object.keys(gates()).filter(function (k) { return gates()[k][1] === step; })[0];
      html += '<div class="kfActs"><button type="button" class="btn primary" data-ai="next:' + step + '">' + esc(T(g ? gates()[g][0] : "Start")) + "</button></div>";
    } else html += '<p class="sub">' + esc(T("This step opens once the earlier ones are done.")) + "</p>";
    return html;
  }
  function progressHtml() {
    var p = st.progress || { pct: 0, notes: [] }, pct = Math.max(0, Math.min(100, p.pct || 0));
    var notes = (p.notes || []).slice(0, 4), live = !st.complete && st.steps.some(function (s) { return s.status === "working"; });
    var head = notes[0] ? notes[0].text : st.complete ? T("Done") : live ? T("Claude is getting started") : T("Waiting for you");
    return '<div class="kfProgHead"><span class="kfPct">' + pct + '%</span><span class="kfNow">' + (live ? '<span class="kfSpin" aria-hidden="true"></span>' : "") + esc(head) + "</span>" +
      (st.language === "my" ? '<span class="kfLang">' + esc(T("Burmese")) + "</span>" : "") + '<span class="kfLang">' + esc(T(SHAPES[st.format] || st.format)) + "</span>" +
      '</div><div class="kfBar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + pct + '"><i style="width:' + pct + '%"></i></div>' +
      (window.clypJob ? window.clypJob.slot(st.id) : "") +      // working / waiting / stuck / stopped + retry, and the time left (clyp-job.js)
      (notes.length > 1 ? '<ul class="kfNotes">' + notes.slice(1).map(function (n) { return "<li>" + esc(n.text) + "</li>"; }).join("") + "</ul>" : "");
  }
  function draw(view) {
    var r = aiRoute(); if (!r || !st || st.id !== r.id) return;
    if (!st.tool) { view.innerHTML = '<div class="wrap"><p class="muted">' + esc(T("This video isn't on an AI animation tool.")) + ' <a href="#/p/' + esc(r.id) + '/style">' + esc(T("Pick a style")) + "</a></p></div>"; return; }
    var a = document.activeElement; if (a && a.tagName === "TEXTAREA" && view.contains(a) && a.value) { var pb = view.querySelector(".kfProg"); if (pb) pb.innerHTML = progressHtml(); return; }
    var playing = view.querySelector(".kfVideo video"); if (playing && !playing.paused) { var pb2 = view.querySelector(".kfProg"); if (pb2) pb2.innerHTML = progressHtml(); return; }
    stageBar(r);
    var step = r.step || st.current || st.steps[st.steps.length - 1].id;
    var key = JSON.stringify([step, st.steps, st.sent, st.docs.map(function (d) { return d.url; }), st.video && st.video.url, st.draft && st.draft.url, st.character && [st.character.slug, st.character.image]]);
    if (view.dataset.aik === key && view.dataset.k === "ai/" + st.id) { var pb3 = view.querySelector(".kfProg"); if (pb3) pb3.innerHTML = progressHtml(); return; }
    var open = Array.prototype.map.call(view.querySelectorAll("details.kfDoc[open]"), function (d) { return d.dataset.src; });
    view.dataset.k = "ai/" + st.id; view.dataset.aik = key;
    var from = st.mode === "footage" ? T("from your recording") : st.mode === "script" ? T("from your script") : T("from your idea");
    view.innerHTML = '<div class="wrap kfWrap aiWrap"><div class="kfProg card">' + progressHtml() + "</div>" + panel(step) +
      '<p class="kfFoot small muted">' + esc(st.name) + " · " + esc(from) + (st.mode === "footage" ? ' · <a href="#" data-ai="leave">' + esc(T(st.clypEdit ? "Back to my Clyp edit" : "Use a different style")) + "</a>" : "") + "</p></div>";
    if (step === "character") fillChars(view);
    view.querySelectorAll("details.kfDoc").forEach(function (d) {
      var fill = function () { if (d._done) return; d._done = true; fetch(d.dataset.src, { cache: "no-store" }).then(function (x) { return x.text(); }).then(function (t) { d.querySelector("pre").textContent = t; }); };
      d.addEventListener("toggle", function () { if (d.open) fill(); });
      if (open.indexOf(d.dataset.src) >= 0 || d.dataset.open) { d.open = true; fill(); }
    });
  }
  function refresh(view, force) {
    var r = aiRoute(); if (!r) return;
    var my = ++gen;
    get(API + "/v/" + r.id).then(function (j) {
      if (my !== gen || !aiRoute() || aiRoute().id !== r.id) return;
      return get("/api/projects/" + r.id).then(function (p) { j.title = p && p.project && p.project.title; }, function () {}).then(function () {
        if (force) view.dataset.aik = "";
        st = j; draw(view);
      });
    }).catch(function () { view.innerHTML = '<div class="wrap"><div class="banner bad"><div class="grow small"><b>' + esc(T("Couldn't read this video.")) + " </b>" + esc(T("Reload the page.")) + "</div></div></div>"; });
  }
  window.clypAnim = function (view) {
    clearInterval(timer);
    view.dataset.k = ""; view.dataset.aik = ""; view.innerHTML = '<div class="wrap"><p class="muted">' + esc(T("Loading…")) + "</p></div>";
    refresh(view, true);
    timer = setInterval(function () { if (aiRoute()) refresh(view); else clearInterval(timer); }, 4000);
  };

  document.addEventListener("change", function (e) {
    var r = e.target; if (!st || r.name !== "pdMusic") return;
    pdPick[st.id] = r.value;
    document.querySelectorAll(".pdTrack").forEach(function (l) { l.classList.toggle("on", !!l.querySelector("input:checked")); });
  });
  document.addEventListener("click", function (e) {
    var b = e.target.closest("[data-ai]"); if (!b || !st) return;
    var r = aiRoute(); if (!r) return;
    e.preventDefault();
    var a = b.dataset.ai.split(":"), act = a[0], arg = a[1], view = $("#view");
    if (act === "newchar") {
      if (typeof window.clypAnimStart !== "function") return toast(T("Reload the page and try again."), 5000);
      window.clypAnimStart({ id: "character", name: "Character Studio", kind: "char", formats: ["9x16"], video: r.id,
        onSaved: function () { chars = null; view.dataset.aik = ""; refresh(view, true); } });
      return;
    }
    if (act === "pick") {
      b.disabled = true;
      postTo(API + "/v/" + r.id, { action: "pick", character: arg }).then(function (j) {
        toast(T("Picked. Claude is on it.")); j.title = st.title; st = j; chars = null; view.dataset.aik = ""; draw(view);
      }).catch(function (err) { b.disabled = false; toast(err.message, 6000); });
      return;
    }
    if (act === "leave") { var back = st.clypEdit; postTo(API + "/v/" + r.id, { action: "leave" }).then(function () { delete owned[r.id]; location.hash = "#/p/" + r.id + (back ? "" : "/style"); }); return; }
    var body = act === "note" ? { action: "note", step: arg, note: (view.querySelector('[data-ai-note="' + arg + '"]') || {}).value || "" } : { action: "next", step: arg };
    var mus = view.querySelector('input[name="pdMusic"]:checked'); if (act === "next" && mus) body.music = mus.value;   // the music picked on the plan
    if (act === "note" && !body.note.trim()) { toast(T("Write the change first.")); return; }
    b.disabled = true;
    postTo(API + "/v/" + r.id, body).then(function (j) {
      toast(act === "note" ? T("Sent to Claude.") : T("Sent. Claude is on it."));
      j.title = st.title; st = j; view.dataset.aik = ""; if (document.activeElement) document.activeElement.blur();
      if (act === "next") location.hash = "#/ai/" + r.id + "/" + arg; else draw(view);
    }).catch(function (err) { b.disabled = false; toast(err.message, 6000); });
  });
  window.addEventListener("hashchange", function () {
    if (redirect()) return;
    var r = aiRoute(), v = $("#view");
    if (r && st && st.id === r.id) { v.dataset.aik = ""; draw(v); refresh(v); }
    else if (r) refresh(v, true);
  });
  new MutationObserver(function () { cards(); }).observe(document.getElementById("view") || document.body, { childList: true, subtree: true });
  load().then(function () { if (!redirect()) cards(); });
})();
