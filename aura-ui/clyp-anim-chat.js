// Each AI animation card opens its own chat (the owner 2026-12-03: "make those where i can go back and forth chat with them there, like
// i can ask for idea, script etc or just give my script ... without me needing to touch inside claude"; "put a upload video option
// as well"; "make sure all the template follow the brandkit that the user has set").
// Three ways in, one box: chat with the card's partner (ideas, scripts, questions; it knows the connected folder: clients, brand
// sheets, vaults), paste a script and start, or upload a video. When the partner's script is ready it ends with a clyp-start
// block, drawn here as a "Ready to make" card with a Start button. The brand kit picked here goes with the start.
// Server: chief-api.js (agent chats, same engine and history as the chief), anim-agents.js (each card's instructions),
// anim-api.js (/aurai/anim/new) and keyframes-api.js (/aurai/kf/new). Upload: clyp-tpl-first.js (clypTplUpload).
(function () {
  if (window.clypAnimChatOn) return;
  window.clypAnimChatOn = true;
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var T = function (s, v) { return typeof window.t === "function" ? window.t(s, v) : s.replace(/\{(\w+)\}/g, function (m, k) { return v && k in v ? v[k] : m; }); };
  function toast(t, ms) { var el = document.getElementById("toast"); if (!el) return; el.textContent = t; el.classList.remove("hidden"); clearTimeout(el._ac); el._ac = setTimeout(function () { el.classList.add("hidden"); }, ms || 2600); }
  function api(path, body) {
    return fetch(path, { method: body ? "POST" : "GET", cache: "no-store", headers: body ? { "content-type": "application/json" } : {}, body: body ? JSON.stringify(body) : undefined })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error(j.error || "Clyp's server answered " + r.status + "."); return j; }); },
        function () { throw new Error("Can't reach Clyp's server. Is Clyp still running?"); });
  }
  var SHAPES = { "9x16": "9:16 vertical", "4x5": "4:5 feed", "16x9": "16:9 YouTube" };
  // Wanted Reel's three styles as tags with what each suits best (the owner 2026-12-04: "show me these 3 option tags, and a short
  // brief of use case ... so that i can choose instead of going every time default"). Nothing is picked until the creator
  // picks; a second click un-picks. It answers .value like the old <select>, so the rest of the code is unchanged.
  var STYLE_TAGS = [["classic", "Classic", "Tips, lists, tools, opinions, AI or business news"], ["explainer3d", "Explainer 3D", "How a gadget, app, the body or a system really works"], ["voxel", "Voxel", "Stories with people and places: a business, customers, a team"]];
  function styleTags(storeKey) {
    var box = document.createElement("div"), cur = "";
    try { cur = storeKey ? localStorage.getItem(storeKey) || "" : ""; } catch (e) {}
    if (!STYLE_TAGS.some(function (s) { return s[0] === cur; })) cur = "";
    box.className = "aiStyleTags"; box.setAttribute("role", "radiogroup"); box.setAttribute("aria-label", T("Style"));
    STYLE_TAGS.forEach(function (s) {
      var b = document.createElement("button"); b.type = "button"; b.className = "aiStyleTag"; b.dataset.v = s[0];
      b.setAttribute("role", "radio"); b.setAttribute("aria-checked", String(s[0] === cur));
      b.innerHTML = "<b>" + esc(T(s[1])) + "</b><span>" + esc(T(s[2])) + "</span>";
      b.addEventListener("click", function () {
        cur = cur === s[0] ? "" : s[0];
        try { if (storeKey) { cur ? localStorage.setItem(storeKey, cur) : localStorage.removeItem(storeKey); } } catch (e) {}
        box.querySelectorAll(".aiStyleTag").forEach(function (x) { x.setAttribute("aria-checked", String(x.dataset.v === cur)); });
      });
      box.append(b);
    });
    Object.defineProperty(box, "value", { get: function () { return cur; } });
    return box;
  }

  var CARDS = {
    wanted: { sub: "Ideas, a script, then the reel. Or paste your script, or upload a video.", scriptOnly: false },
    motion: { sub: "Ideas, a brief, then the motion video. Or paste your script, or upload a video.", scriptOnly: false },
    "product-demo": { sub: "Give a product link or repo, chat about the angle, or paste your narration, or upload a screen recording.", scriptOnly: false },
    "full-visual": { sub: "Ideas and a script to voice, or paste yours, or upload your video.", scriptOnly: true },
    "explainer-studio": { sub: "Ideas and a script to voice, or paste yours, or upload your video.", scriptOnly: true },
    // opened from a figure reel's Character step (clyp-anim.js): design a figure, Save puts it in the library
    character: { sub: "Design your own figure in chat. Save it and Clyp builds its rig and pose sheet once.", scriptOnly: false, chars: true },
  };
  // what each card is best at, shown in a new chat before anything is said (the owner 2026-12-05: "write their main advantage on
  // these chat opening. like a brief so when i choose the animation skill ... i know where they are best at")
  var BRIEF = {
    "full-visual": ["Your words made visible, line by line.", "Every line gets its own moving picture of the real thing.", "Best for tips, \"why this happens\" and breakdowns.", "Start from your video (you stay on screen) or a script (AI voice)."],
    "explainer-studio": ["The most premium look.", "One animated world built for your topic. A big hero object acts on the key words, and the camera keeps moving.", "Best for explaining one real thing in depth (30 to 90 s).", "Not for talking heads, rankings or mood reels."],
    wanted: ["The fastest way from one idea to a finished reel: script, AI voice, animated scenes and its own check.", "Classic: tips, lists, tools and news.", "Explainer 3D: how a gadget, an app, the body or a system works.", "Voxel: stories with people and places."],
    "product-demo": ["A real product film: Claude studies the product and shows what it does.", "Starts from a link, a GitHub repo, an app or a screen recording.", "Plans the story, builds the scenes, narrates, then reviews the export.", "9:16 reels, 4:5 feed or 16:9 launch films."],
    motion: ["Motion graphics made with code: moving words, logo stings and explainers.", "Stickman reels that tell a short story without words.", "9:16, 4:5 or 16:9, so long YouTube videos too.", "Still being built."],
  };
  var SUGGEST = {
    character: ["Design a new stickman for this brand", "Start from a course template and make it mine", "Make one that looks different from my others"],
    "product-demo": ["Make a 30-second demo of this product: ", "Give me 3 angles for a launch film of…", "Write the narration for a demo of…"],
    motion: ["Give me 5 ideas in different styles", "Give me 5 figure reel ideas", "Write a free-style script about…"],
  };
  // Motion Studio's three kinds (2026-12-04): a figure reel (a library character), free style (every scene from the script) or motion graphics
  var reelOf = function (spec) { return !spec ? "motion" : spec.reel === "figure" || spec.figure ? "figure" : spec.reel === "free" || spec.free ? "free" : "motion"; };
  var client = function () { return (new URLSearchParams(location.search).get("cfClient") || "_all").replace(/[^\w-]/g, "").slice(0, 80) || "_all"; };
  var ls = { get: function (k) { try { return localStorage.getItem(k) || ""; } catch (e) { return ""; } }, set: function (k, v) { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch (e) {} } };

  // ---------- Markdown → safe HTML (the chief's renderer, kept small) ----------
  function inline(s) {
    var codes = [];
    s = s.replace(/`([^`\n]+)`/g, function (_, c) { return "\u0000" + (codes.push(c) - 1) + "\u0000"; });
    s = s.replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>')
      .replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/(^|[^*\w])\*(?!\s)([^*\n]+?)\*(?!\w)/g, "$1<i>$2</i>");
    return s.replace(/\u0000(\d+)\u0000/g, function (_, i) { return "<code>" + codes[+i] + "</code>"; });
  }
  function md(t) {
    var lines = esc(String(t || "")).replace(/\r/g, "").split("\n"), out = "", para = [], list = null, i, m;
    // the owner 2026-12-15 "the output chat look like messy, make it clean and neat": a run of 3+ lines (a script) is a card with
    // one line per row and a Copy button; a line that is all bold is a title; Burmese gets a taller line (class "my")
    var MY = /[\u1000-\u109f]/, my = function (x) { return MY.test(x) ? ' class="my"' : ""; };
    // The whole script is ONE card (the owner 2026-12-17: "its not making the cards properly. it should be inside but its out"): a
    // reply that split its lines with a blank line left the first lines outside the card. Paragraphs are held until something
    // else (a list, heading, code, the end) closes them; then every paragraph next to a 3+ line one, in the same language
    // (Burmese or not) and not a bold title, joins its card. A ```script block is always one card.
    var held = [], TITLE = /^\*\*[^*]+\*\*(\s*\([^)]*\))?$/;
    var scriptCard = function (ls) { return '<div class="mdScript"><button type="button" class="mdCopy" data-a="copy-script" title="' + esc(T("Copy")) + '">' + esc(T("Copy")) + "</button>" + ls.map(function (x) { return "<p" + my(x) + ">" + inline(x) + "</p>"; }).join("") + "</div>"; };
    var fp = function () { if (para.length) held.push(para); para = []; };
    var fh = function () {
      fp(); var i0 = 0;
      while (i0 < held.length) {
        var b = held[i0];
        if (b.length === 1 && TITLE.test(b[0].trim())) { out += '<p class="h' + (MY.test(b[0]) ? " my" : "") + '">' + inline(b[0]) + "</p>"; i0++; continue; }
        var j = i0, lang = MY.test(b.join(" ")), big = false;
        while (j < held.length && !(held[j].length === 1 && TITLE.test(held[j][0].trim())) && MY.test(held[j].join(" ")) === lang) { if (held[j].length >= 3) big = true; j++; }
        if (big) { out += scriptCard([].concat.apply([], held.slice(i0, j))); i0 = j; continue; }
        out += "<p" + my(b.join(" ")) + ">" + b.map(inline).join("<br>") + "</p>"; i0++;
      }
      held = [];
    };
    var NOTE = /^\*\*([^*]{1,40}?):?\*\*:?\s+([\s\S]+)$/;
    var fl = function () { if (list && list.tag === "ul" && list.items.length >= 2 && list.items.every(function (x) { return NOTE.test(x.t) && !x.sub.length; })) {
        out += '<div class="mdNotes"><div class="mdNotesH">' + esc(T("Notes")) + "</div>" + list.items.map(function (x) { var m = x.t.match(NOTE); return '<div class="mdNote"><b>' + inline(m[1]) + "</b><span" + my(m[2]) + ">" + inline(m[2]) + "</span></div>"; }).join("") + "</div>"; list = null; return; }
      if (list) { out += "<" + list.tag + (list.start > 1 ? ' start="' + list.start + '"' : "") + ">" + list.items.map(function (x) { return "<li>" + inline(x.t) + (x.sub.length ? "<ul>" + x.sub.map(function (y) { return "<li>" + inline(y) + "</li>"; }).join("") + "</ul>" : "") + "</li>"; }).join("") + "</" + list.tag + ">"; list = null; } };
    var last = function () { return list.items[list.items.length - 1]; };
    for (i = 0; i < lines.length; i++) {
      var l = lines[i];
      if (/^\s*```/.test(l)) { fh(); fl(); var lang0 = l.replace(/^\s*```\s*/, "").trim().toLowerCase(), code = []; i++; while (i < lines.length && !/^\s*```/.test(lines[i])) code.push(lines[i++]);
        if (lang0 === "script") { code = code.filter(function (x) { return x.trim(); }); if (code.length) out += scriptCard(code); } else out += "<pre>" + code.join("\n") + "</pre>"; continue; }
      if ((m = l.match(/^\s*#{1,6}\s+(.*)/))) { fh(); fl(); out += '<p class="h">' + inline(m[1]) + "</p>"; continue; }
      if ((m = l.match(/^(\s*)[-•*+]\s+(.*)/))) { fh(); if (list && list.items.length && (list.tag === "ol" || m[1].length >= 2)) { last().sub.push(m[2]); continue; } if (!list || list.tag !== "ul") { fl(); list = { tag: "ul", items: [] }; } list.items.push({ t: m[2], sub: [] }); continue; }
      if ((m = l.match(/^\s*(\d+)[.)]\s+(.*)/))) { fh(); if (!list || list.tag !== "ol") { fl(); list = { tag: "ol", start: +m[1], items: [] }; } list.items.push({ t: m[2], sub: [] }); continue; }
      if ((m = l.match(/^\s*&gt;\s?(.*)/))) { fh(); fl(); out += "<blockquote>" + inline(m[1]) + "</blockquote>"; continue; }
      if (!l.trim()) { fp(); continue; }   // a blank line keeps a list open
      if (list && /^\s{2,}\S/.test(l)) { var x = last(); if (x.sub.length) x.sub[x.sub.length - 1] += " " + l.trim(); else x.t += " " + l.trim(); continue; }
      fl(); para.push(l);
    }
    fh(); fl(); return out;
  }
  // the partner's start block → {title, kind, text, format, style}; the rest of the reply without it
  var START_RE = /```\s*clyp-start\s*\n([\s\S]*?)```/;
  // Character Studio's save block → {name, brands, about, figure}, drawn as a Save card (it shares the start slot)
  var CHAR_RE = /```\s*clyp-character\s*\n([\s\S]*?)```/;
  function splitStart(text) {
    var c = String(text || "").match(CHAR_RE);
    if (c) { var cs = null; try { cs = JSON.parse(c[1]); } catch (e) {} if (cs && String(cs.figure || "").trim() && String(cs.name || "").trim()) return { text: String(text).replace(CHAR_RE, "").trim(), start: null, char: cs }; }
    var m = String(text || "").match(START_RE); if (!m) return { text: text, start: null };
    var spec = null; try { spec = JSON.parse(m[1]); } catch (e) {}
    if (!spec || !String(spec.text || "").trim()) return { text: text, start: null };
    return { text: String(text).replace(START_RE, "").trim(), start: spec };
  }

  // ---------- brand kits: the client's own kit if it has one, else the main kit; the pick is remembered per client ----------
  var kits = null;
  function loadKits() { return kits ? Promise.resolve(kits) : api("/api/brand-kits").then(function (j) { kits = j.kits || []; return kits; }).catch(function () { kits = []; return kits; }); }
  // no picker in the box (the owner 2026-12-03: "no need specific brand kit, all the template gonna auto set base on the clyp brand kit
  // they choose"): the kit set in Clyp for this client, else the main kit, goes with every start without asking
  function kitFor() {
    var c = client(), ids = (kits || []).map(function (k) { return k.id; });
    // a client workspace says which kit is its own (window.clypWorkspace = {kit, batch}, Clip Finder's client menu): that kit, always
    var ws = window.clypWorkspace; if (ws && ws.kit && ids.indexOf(ws.kit) >= 0) return ws.kit;
    if (c !== "_all" && ids.indexOf(c) >= 0) return c;
    return ids.indexOf("default") >= 0 ? "default" : ids[0] || "";
  }

  // ---------------------------------------------------------------- the box
  window.clypAnimStart = function (t) {
    if (document.querySelector(".aiChat")) return;
    var agent = t.id, card = CARDS[agent]; if (!card) return window.clypAnimQuick && window.clypAnimQuick(t);
    var KEY = "a-" + agent + "-" + client(), STORE = "clyp-anim-chat:" + KEY;
    var formats = agent === "motion" || agent === "product-demo" ? (t.formats && t.formats.length ? t.formats : agent === "product-demo" ? ["9x16", "16x9", "4x5"] : ["9x16", "4x5", "16x9"]) : ["9x16"];
    var C = { chat: null, msgs: [], run: null, es: null, poll: 0, view: "chat", chats: [], del: "", edit: null, kit: null };

    var bg = document.createElement("div"); bg.className = "askBg aiChatBg";
    bg.innerHTML =
      '<div class="ask aiChat" role="dialog" aria-modal="true" aria-label="' + esc(t.name) + '">' +
      '<header class="aiChatHead"><div class="aiChatTitle"><b>' + esc(t.name) + '</b><small>' + esc(T(card.sub)) + '</small></div><span class="grow"></span>' +
      '<span class="aiChatFolder"></span>' +
      '<button type="button" class="chief-ic" data-a="history" title="' + esc(T("Past chats")) + '" aria-label="' + esc(T("Past chats")) + '"></button>' +
      '<button type="button" class="chief-x" data-a="new">' + T("New") + '</button>' +
      '<button type="button" class="chief-x" data-a="close" aria-label="' + esc(T("Close")) + '">✕</button></header>' +
      '<div class="aiChatBar"></div>' +
      '<div class="aiChatLog chief-log"></div><div class="aiChatList chief-list" hidden></div>' +
      '<div class="aiChatGrip" role="separator" aria-orientation="horizontal" title="' + esc(T("Drag to make the box taller or shorter. Double-click to reset.")) + '"><i></i></div>' +
      '<form class="aiChatIn chief-in"><textarea rows="1"></textarea><button class="btn aiStop" type="button" hidden>' + T("Stop") + '</button><button class="btn primary aiSend" type="submit">' + T("Send") + '</button></form>' +
      '<div class="aiChatAlt"><button type="button" class="btn sm" data-a="upload">' +
      '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 16V4"/><path d="M7 9l5-5 5 5"/><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/></svg> ' + T("Upload a video") + '</button>' +
      '<button type="button" class="btn sm" data-a="paste">' + T("Paste my script") + '</button>' +
      '<span class="small muted">' + T("Your video's own voice, or your script word for word.") + '</span></div></div>';
    document.body.append(bg);
    var $ = function (s) { return bg.querySelector(s); };
    var log = $(".aiChatLog"), list = $(".aiChatList"), form = $(".aiChatIn"), ta = $("textarea"), send = $(".aiChatIn .aiSend"), stopBtn = $(".aiChatIn .aiStop"), grip = $(".aiChatGrip"), bar = $(".aiChatBar"), icon = $('[data-a="history"]');
    // pictures in the chat: 📎, paste or drop (chat-attach.js, the owner 2026-12-15: "make sure I can upload an image to all chats")
    var att = window.ClypAttach ? window.ClypAttach.wire({ form: form, ta: ta, drop: bg.querySelector(".aiChat") || bg, note: function (m) { toast(m, 5000); } }) : null;
    var jetHtml = function (t) { return window.ClypAttach ? window.ClypAttach.html(t, md) : md(t); };
    if (card.chars) { $(".aiChatAlt").remove(); bar.hidden = true; }
    if (window.ClypFolder) $(".aiChatFolder").append(window.ClypFolder.chip());
    var I_HIST = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l3 2"/></svg>';
    var I_BACK = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>';

    // the bar: shape and style. The brand kit is Clyp's own (kitFor), loaded quietly and sent with the start.
    var kitId = "", shapeSel = null, styleSel = null;
    var field = function (label, el) { var l = document.createElement("label"); l.className = "aiField"; l.innerHTML = '<span class="small muted">' + esc(T(label)) + "</span>"; l.append(el); return l; };
    if (formats.length > 1) { shapeSel = document.createElement("select"); formats.forEach(function (f) { var o = document.createElement("option"); o.value = f; o.textContent = T(SHAPES[f] || f); shapeSel.append(o); }); bar.append(field("Shape", shapeSel)); }
    else { var sh = document.createElement("span"); sh.className = "small muted aiShape"; sh.textContent = T(SHAPES[formats[0]]); bar.append(sh); }
    if (agent === "wanted") { styleSel = styleTags("clyp.anim.style." + agent); var sf = document.createElement("div"); sf.className = "aiField aiStyleField"; sf.innerHTML = '<span class="small muted">' + esc(T("Style")) + "</span>"; sf.append(styleSel); bar.append(sf); }
    // Product Demo, directed (2026-12-05, the owner: "how can i achieve the best quality and get the style i want"): an optional stop
    // after the plan, and inspo (links + what he likes in each, video/picture files). anim-api.js saves both with the video.
    var dirBox = null, insp = null;
    if (agent === "product-demo") {
      var DK = "clyp.anim.directed." + agent, IK = "clyp.anim.inspo." + agent;
      dirBox = document.createElement("input"); dirBox.type = "checkbox"; dirBox.checked = ls.get(DK) === "1";
      dirBox.addEventListener("change", function () { ls.set(DK, dirBox.checked ? "1" : ""); });
      var df = field("Stop after the plan", dirBox); df.classList.add("aiDirField");
      df.title = T("Claude studies the product, writes the plan and one proof still, then waits for your OK before it builds the film.");
      bar.append(df);
      insp = { files: [], btn: document.createElement("button"), el: document.createElement("div") };
      insp.btn.type = "button"; insp.btn.className = "btn sm aiInspoBtn";
      insp.el.className = "aiInspo"; insp.el.hidden = true;
      insp.el.innerHTML = '<textarea rows="3" maxlength="4000" placeholder="' + esc(T("Links to films you like, and what you like in each: the pace, the type, how they show the app, the sound…")) + '"></textarea>' +
        '<div class="aiInspoRow"><label class="btn sm aiInspoAdd"><input type="file" accept="video/*,image/*" multiple hidden>' + esc(T("Add video or picture")) + '</label><span class="aiInspoFiles"></span></div>' +
        '<p class="small muted">' + esc(T("Claude learns the idea behind each one and never copies a layout.")) + "</p>";
      insp.ta = insp.el.querySelector("textarea"); insp.ta.value = ls.get(IK);
      var inspoDraw = function () {
        var n = (insp.ta.value.trim() ? 1 : 0) + insp.files.length;
        insp.btn.textContent = T("Inspo") + (n ? " · " + n : "") + (insp.el.hidden ? " ▾" : " ▴");
        insp.el.querySelector(".aiInspoFiles").innerHTML = insp.files.map(function (f, i) {
          return '<span class="aiInspoFile' + (f.err ? " bad" : "") + '">' + esc(f.name) + (f.id ? "" : f.err ? " · " + esc(f.err) : " · " + esc(T("uploading…"))) + ' <button type="button" data-x="' + i + '" aria-label="' + esc(T("Remove")) + '">✕</button></span>';
        }).join("");
      };
      insp.ta.addEventListener("input", function () { ls.set(IK, insp.ta.value.slice(0, 4000)); inspoDraw(); });
      insp.btn.addEventListener("click", function () { insp.el.hidden = !insp.el.hidden; inspoDraw(); if (!insp.el.hidden) insp.ta.focus(); });
      insp.el.addEventListener("click", function (e) { var x = e.target.closest("[data-x]"); if (!x) return; insp.files.splice(+x.getAttribute("data-x"), 1); inspoDraw(); });
      insp.el.querySelector("input[type=file]").addEventListener("change", function (e) {
        Array.prototype.slice.call(e.target.files || []).slice(0, 12 - insp.files.length).forEach(function (file) {
          var f = { name: file.name, id: "", err: "" }; insp.files.push(f);
          fetch("/aurai/anim/inspo?name=" + encodeURIComponent(file.name), { method: "POST", headers: { "Content-Type": "application/octet-stream" }, body: file })
            .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || "Upload failed"); return j; }); })
            .then(function (j) { f.id = j.id; inspoDraw(); }, function (er) { f.err = er.message || T("Upload failed"); inspoDraw(); });
        });
        e.target.value = ""; inspoDraw();
      });
      bar.append(insp.btn); bar.after(insp.el); inspoDraw();
    }
    // what a start (or an upload) carries for Product Demo; null while an inspo file is still uploading
    var inspoBody = function () {
      if (!insp) return {};
      if (insp.files.some(function (f) { return !f.id && !f.err; })) return null;
      return { directed: !!dirBox.checked, inspo: insp.ta.value.trim().slice(0, 4000), inspoFiles: insp.files.filter(function (f) { return f.id; }).map(function (f) { return f.id; }) };
    };
    var inspoClear = function () { if (insp) { ls.set("clyp.anim.inspo." + agent, ""); insp.files = []; } };
    var dirPage = function () { if (!insp) return ""; var n = (insp.ta.value.trim() ? 1 : 0) + insp.files.length; return (dirBox.checked ? " · directed (stops after the plan for my OK)" : "") + (n ? " · inspo added in the Inspo box" : ""); };
    loadKits().then(function () {
      kitId = kitFor();
      if (kitId) api("/api/brand-kits/" + encodeURIComponent(kitId)).then(function (full) { C.kit = full; }).catch(function () {});
    });
    var kitBody = function () { return C.kit && C.kit.id === kitId ? C.kit : null; };

    // ---------- drawing ----------
    var running = function () { return C.run && C.run.state === "running"; };
    var nearBottom = function () { return log.scrollHeight - log.scrollTop - log.clientHeight < 80; };
    var stepName = function (s) { return String(s || "").replace(/ · .*/, ""); };
    function readyHtml(spec, i) {
      return '<div class="aiReady"><small>' + T("Ready to make") + '</small><b>' + esc(spec.title || T("Untitled")) + '</b>' +
        '<div class="aiReadyText">' + esc(spec.text) + '</div>' +
        '<div class="row"><span class="small muted">' + esc(spec.kind === "idea" ? T(agent === "product-demo" ? "A brief: Claude studies the product and writes the narration next." : "An idea: Claude writes the script on the next step.") : (agent === "motion" ? (reelOf(spec) === "figure" ? T("Figure reel: you pick its character next.") : reelOf(spec) === "free" ? T("Free style: Claude picks every scene from the script.") : T("Kept word for word.")) : T("Voiced word for word."))) + '</span><span class="spacer"></span>' +
        startedBtns(i) + '</div></div>';
    }
    // a card that was started shows where its video is instead of Start (the owner 2026-12-04: pressing it twice made a second,
    // overlapping video); the mark lives in the chat file, so it survives a refresh and another tab
    function startedBtns(i) {
      var st = C.msgs[i] && C.msgs[i].started;
      if (st && st.videoId) return '<span class="aiStarted">' + T("Started") + "</span>" + (st.href ? '<a class="btn sm" href="' + esc(st.href) + '" data-a="go">' + T("Open it") + "</a>" : "");
      if (st && st.pending && Date.now() - Date.parse(st.at || 0) < 120000) return '<span class="aiStarted">' + T("Starting…") + "</span>";
      return '<button type="button" class="btn sm" data-a="edit" data-i="' + i + '">' + T("Edit first") + '</button>' +
        '<button type="button" class="btn primary sm" data-a="start" data-i="' + i + '">' + T("Start this video") + "</button>";
    }
    function charHtml(c, i) {
      var saved = C.saved && C.saved[i];
      return '<div class="aiReady aiChar"><small>' + T("Ready to save") + '</small><b>' + esc(c.name) + '</b>' +
        (c.about ? '<div class="small muted">' + esc(c.about) + "</div>" : "") +
        '<details class="aiCharFig"><summary class="small">' + T("Its FIGURE.md") + '</summary><div class="aiReadyText">' + esc(c.figure) + "</div></details>" +
        '<div class="row"><span class="small muted">' + esc(saved ? T("Saved. Claude builds its rig and pose sheet now.") : T("Saving adds it to your library. Claude then builds its rig and a pose sheet once.")) + '</span><span class="spacer"></span>' +
        (saved ? "" : '<button type="button" class="btn primary sm" data-a="save-char" data-i="' + i + '">' + T(t.video ? "Save and use in this reel" : "Save this character") + "</button>") + "</div></div>";
    }
    function editorHtml() {
      var e = C.edit;
      return '<div class="aiReady aiEdit"><small>' + (e.fresh ? T("Your script") : T("Edit before starting")) + '</small>' +
        '<input type="text" class="aiEdTitle" maxlength="80" placeholder="' + esc(T("Title (optional)")) + '" value="' + esc(e.title || "") + '">' +
        '<textarea class="aiEdText" rows="9" placeholder="' + esc(card.scriptOnly || e.kind !== "idea" ? T("Paste the words to be spoken, exactly as they should be read.") : T("What's the video about?")) + '">' + esc(e.text || "") + '</textarea>' +
        (card.scriptOnly ? "" : '<div class="seg aiSeg" role="radiogroup"><button type="button" data-a="kind" data-k="script" class="' + (e.kind !== "idea" ? "on" : "") + '">' + T("My script") + '</button><button type="button" data-a="kind" data-k="idea" class="' + (e.kind === "idea" ? "on" : "") + '">' + T("An idea") + '</button></div>') +
        (agent === "motion" ? '<div class="seg aiSeg aiReel" role="radiogroup" title="' + esc(T("Figure reel: pick or build its character first. Free style: every scene comes from the script, any cast or world. Motion graphics: kinetic type, explainers, logo stings.")) + '">' +
          [["figure", "Figure reel"], ["free", "Free style"], ["motion", "Motion graphics"]].map(function (r) { return '<button type="button" data-a="reel" data-r="' + r[0] + '" class="' + ((e.reel || "motion") === r[0] ? "on" : "") + '">' + T(r[1]) + "</button>"; }).join("") + "</div>" : "") +
        '<div class="row"><span class="spacer"></span><button type="button" class="btn quiet sm" data-a="edit-no">' + T("Cancel") + '</button>' +
        '<button type="button" class="btn primary sm" data-a="edit-go">' + T("Start this video") + '</button></div></div>';
    }
    function liveHtml() {
      var r = C.run, secs = Math.max(0, Math.round((Date.now() - new Date(r.started || Date.now())) / 1000));
      var shown = splitStart(r.text || "").text.replace(/```\s*clyp-(start|character)[\s\S]*$/, "");
      return (shown ? '<div class="md">' + md(shown) + '</div>' : "") +
        '<div class="chief-status"><span class="dots"><i></i><i></i><i></i></span>' + esc(stepName(r.steps && r.steps[r.steps.length - 1]) || (r.text ? T("Writing") : T("Thinking"))) + '…<span class="t">' + (secs >= 5 ? (secs < 60 ? secs + " s" : Math.floor(secs / 60) + " min " + (secs % 60) + " s") : "") + "</span></div>";
    }
    // Wanted Reel: a 10-second sample of each style, playing under "Best at" (the owner 2026-12-07: "make 10 sec video for these 3.
    // i want to see the style"). Muted loops; a tap plays that one with sound from the start, a second tap mutes it. Built once
    // per panel so a redraw doesn't restart them; a missing sample just isn't shown.
    // Every other AI animation card shows up to three of its own newest finished videos the same way (the owner 2026-12-17: "for
    // all the ai animation card. show preview like image 2"), from /aurai/anim/samples/<card>.
    var samples = null;
    function samplesNode() {
      if (samples) return samples;
      samples = document.createElement("div"); samples.className = "aiSamples";
      var add = function (src, name) {
        var fig = document.createElement("figure"), v = document.createElement("video"), snd = document.createElement("span"), cap = document.createElement("figcaption");
        fig.className = "aiSample"; fig.title = T("Tap for sound");
        v.muted = true; v.loop = true; v.playsInline = true; v.autoplay = true; v.preload = "auto"; v.src = src;
        v.addEventListener("loadeddata", function () { if (v.videoWidth > v.videoHeight) fig.classList.add("wide"); fig.classList.add("on"); });
        v.addEventListener("error", function () { fig.remove(); });
        snd.className = "aiSampleSnd"; snd.textContent = "🔇";
        if (name) cap.innerHTML = "<b>" + esc(T(name)) + "</b>";
        fig.append(v, snd); if (name) fig.append(cap);
        fig.addEventListener("click", function () {
          var on = v.muted;
          samples.querySelectorAll(".aiSample").forEach(function (f) { var x = f.querySelector("video"); x.muted = true; f.querySelector(".aiSampleSnd").textContent = "🔇"; });
          if (on) { v.muted = false; v.currentTime = 0; snd.textContent = "🔊"; }
          v.play().catch(function () {});
        });
        samples.append(fig);
      };
      if (agent === "wanted") STYLE_TAGS.forEach(function (s) { add("/aurai/anim/style/" + s[0] + ".mp4", s[1]); });
      else fetch("/aurai/anim/samples/" + encodeURIComponent(agent), { cache: "no-store" }).then(function (x) { return x.json(); })
        .then(function (j) { (j.items || []).forEach(function (it) { add(it.src); }); }).catch(function () {});
      return samples;
    }
    function draw() {
      if (C.view === "history") return drawList();
      var stick = nearBottom() || !log.innerHTML, html = "";
      if (!C.msgs.length && !C.edit) html += '<div class="chief-empty aiEmptyChat' + (BRIEF[agent] && !card.chars ? " hasSamples" : "") + '">' + (card.chars ? '<b>' + T("Who should star in your reels?") + '</b><span>' + T("Tell me the brand and the feel you want. I'll pitch three figures, we refine one together, and Save puts it in your character library.") + '</span>'
          : BRIEF[agent] ? '<b>' + T("Best at") + '</b><ul class="aiBrief">' + (agent === "wanted" ? BRIEF[agent].slice(0, 1) : BRIEF[agent]).map(function (l) { return "<li>" + esc(T(l)) + "</li>"; }).join("") + "</ul>" + '<div class="aiSamplesSlot"></div>' : "") +
        '<div class="aiSuggest">' + (SUGGEST[agent] || (agent === "full-visual" || agent === "explainer-studio" ? ["Give me 5 video ideas", "Write a 45-second script about…", "Check my script before we voice it"] : ["Give me 5 video ideas", "Write a script about…", "Turn my idea into a hook and script"]))
          .map(function (s) { return '<button type="button" class="btn sm" data-a="suggest">' + esc(T(s)) + "</button>"; }).join("") + "</div></div>";
      C.msgs.forEach(function (m, i) {
        if (m.role === "me") { html += '<div class="cm me">' + jetHtml(m.text) + "</div>"; return; }
        var steps = m.steps && m.steps.length ? '<details class="chief-steps"><summary>' + T("Did {1} step(s)", { 1: m.steps.length }) + "</summary><ol>" + m.steps.map(function (s) { return "<li>" + esc(stepName(s)) + "</li>"; }).join("") + "</ol></details>" : "";
        var sp = splitStart(m.text);
        html += '<div class="cm bot">' + steps + (sp.text ? '<div class="md">' + md(sp.text) + "</div>" : "") + (m.error ? '<div class="chief-err">' + esc(m.error) + (i === C.msgs.length - 1 && !running() ? retryBtn() : "") + "</div>" : "") + "</div>";
        if (sp.start) html += readyHtml(sp.start, i);
        if (sp.char) html += charHtml(sp.char, i);
      });
      if (running()) html += '<div class="cm bot live">' + liveHtml() + "</div>";
      // a reply that never came back (connection dropped, Claude down, Clyp restarted): say so, with Retry (the owner 2026-12-07:
      // "if the internet connection lost, show error with retry icon")
      var lastM = C.msgs[C.msgs.length - 1];
      if (!running() && lastM && lastM.role === "me" && !(C.queue || []).length && !C.netErr) html += '<div class="cm bot"><div class="chief-err">' + esc(T("This reply was cut off: the connection dropped or Clyp restarted.")) + retryBtn() + "</div></div>";
      if (C.netErr) html += '<div class="cm bot"><div class="chief-err">' + esc(T("Can't reach Clyp right now. Check your connection.")) + " <small>(" + esc(C.netErr) + ")</small>" + '<button type="button" class="aiRetry" data-a="reload">↻ ' + esc(T("Retry")) + "</button></div></div>";
      (C.queue || []).forEach(function (q, qi) { html += '<div class="cm me queued">' + jetHtml(q.text) + '<div class="aiQueued small"><span>' + T("Sends after this reply") + '</span><button type="button" class="chief-ic sm" data-a="unqueue" data-i="' + qi + '" title="' + esc(T("Remove")) + '">✕</button></div></div>'; });
      if (C.edit) html += editorHtml();
      log.innerHTML = html; if (stick || C.edit) log.scrollTop = log.scrollHeight;
      var slot = log.querySelector(".aiSamplesSlot");
      if (slot) { slot.replaceWith(samplesNode()); samples.querySelectorAll(".aiSample").forEach(function (f) { var x = f.querySelector("video"); x.muted = true; f.querySelector(".aiSampleSnd").textContent = "🔇"; x.play().catch(function () {}); }); }
      log.hidden = false; list.hidden = true; form.hidden = false;
      icon.innerHTML = I_HIST;
      // the box stays open while Claude works (the owner 2026-12-04: "make it available so that I can pre-type"): Send then queues
      stopBtn.hidden = !running(); ta.disabled = false; send.textContent = running() ? T("Queue") : T("Send");
      ta.placeholder = running() ? T("Claude is working. Type your next message: it sends when this reply is done") : C.msgs.length ? T("Reply…") : card.chars ? T("Name the brand and the feel you want") : T("Ask for ideas or a script, or paste yours");
      if (C.edit && C.edit.focus) { C.edit.focus = false; var x = log.querySelector(".aiEdText"); if (x) x.focus(); }
    }
    function drawLive() { var el = log.querySelector(".cm.live"); if (!el || !running()) return draw(); var stick = nearBottom(); el.innerHTML = liveHtml(); if (stick) log.scrollTop = log.scrollHeight; }
    function drawList() {
      log.hidden = true; list.hidden = false; form.hidden = true; icon.innerHTML = I_BACK;
      if (!C.chats.length) { list.innerHTML = '<div class="chief-empty"><b>' + T("No past chats yet") + "</b><span>" + T("Your chats with this card are saved here.") + "</span></div>"; return; }
      list.innerHTML = C.chats.map(function (c) {
        if (C.del === c.id) return '<div class="chief-row del"><span class="ttl">' + esc(T("Delete “{1}”? This can't be undone.", { 1: c.title })) + '</span><button class="btn bad" data-a="del-yes" data-id="' + esc(c.id) + '">' + T("Delete") + '</button><button class="btn" data-a="del-no">' + T("Cancel") + "</button></div>";
        return '<div class="chief-row' + (C.chat && c.id === C.chat.id ? " cur" : "") + '" data-a="open" data-id="' + esc(c.id) + '" role="button" tabindex="0"><span class="ttl">' + esc(c.title) + "</span>" +
          (c.running ? '<span class="tag">' + T("working…") + "</span>" : '<span class="dt">' + esc(new Date(c.updated).toLocaleDateString([], { day: "numeric", month: "short" })) + "</span>") +
          '<button class="chief-ic sm" data-a="del" data-id="' + esc(c.id) + '" title="' + esc(T("Delete this chat")) + '">✕</button></div>';
      }).join("");
    }

    // ---------- data ----------
    function stopFollow() { if (C.es) { C.es.close(); C.es = null; } clearInterval(C.poll); C.poll = 0; }
    // opening the card after a video was started from the last chat (nothing said there since): a new chat, the old one stays in
    // Past chats (the owner 2026-12-04: "i was trying to make a new one but when i click it, it still showing like this")
    function afterStart(d) {
      var ls0 = d.chat && d.chat.lastStart, last = d.chat && (d.chat.messages || []).slice(-1)[0];
      if (!ls0 || !ls0.at || (d.run && d.run.state === "running") || (d.chat.queue || []).length) return false;
      return !last || Date.parse(ls0.at) >= Date.parse(last.at || 0);
    }
    function openChat(id, opening) {
      stopFollow(); C.view = "chat"; C.del = "";
      if (!id) { C.chat = null; C.msgs = []; C.queue = []; C.run = null; ls.set(STORE, ""); draw(); return Promise.resolve(); }
      return api("/aurai/chief?key=" + encodeURIComponent(KEY) + "&chat=" + encodeURIComponent(id)).then(function (d) {
        if (opening && afterStart(d)) return openChat("");
        if (!d.chat) { ls.set(STORE, ""); C.chat = null; C.msgs = []; C.queue = []; C.run = null; } else { C.chat = d.chat; C.msgs = d.chat.messages || []; C.queue = d.chat.queue || []; C.run = d.run; ls.set(STORE, d.chat.id); }
        C.netErr = ""; draw(); if (running()) follow(C.run.id);
      }).catch(function (e) { C.run = null; if (C.msgs.length) C.netErr = e.message || "no answer"; else C.msgs = [{ role: "chief", error: e.message }]; draw(); });
    }
    function showHistory() {
      C.view = "history"; C.del = ""; drawList();
      api("/aurai/chief/chats?key=" + encodeURIComponent(KEY)).then(function (j) { C.chats = j.chats || []; if (C.view === "history") drawList(); }).catch(function (e) { list.innerHTML = '<div class="chief-empty"><span class="chief-err">' + esc(e.message) + "</span></div>"; });
    }
    function follow(id) {
      stopFollow();
      var chatId = C.chat && C.chat.id, done = function () { stopFollow(); if (C.chat && C.chat.id === chatId) openChat(chatId).then(autoGo); };
      var es; try { es = new EventSource("/aurai/chief/run/" + id + "/live"); } catch (e) { return pollRun(id, done); }
      C.es = es;
      var on = function (tp, f) { es.addEventListener(tp, function (e) { if (C.es !== es) return; var d = {}; try { d = JSON.parse(e.data); } catch (x) {} f(d); }); };
      on("snap", function (d) { C.run = d; if (d.state !== "running") return done(); drawLive(); });
      on("delta", function (d) { if (C.run) { C.run.text = (C.run.text || "") + d.text; drawLive(); } });
      on("reset", function () { if (C.run) { C.run.text = ""; drawLive(); } });
      on("step", function (d) { if (C.run) { (C.run.steps = C.run.steps || []).push(d.step); drawLive(); } });
      on("done", done);
      es.onerror = function () { if (C.es !== es) return; es.close(); C.es = null; pollRun(id, done); };
    }
    // "start" means start (the owner 2026-12-07: "when i said start the generation. it has to start"): a reply that just finished with
    // a start block starts the video by itself when the block says "go" or the creator's message asked to start or generate.
    // Only a reply that finished while the card was open: reopening an old chat never starts anything.
    var GO_RE = /(^|[^a-z])(start|go ahead|let'?s go|generat\w*|make the video|create the video)([^a-z]|$)|(^|[^a-z])(go|make it|create it|render it)( now)?[\s.!]*$|စလုပ်|စထုတ်|စလိုက်|ထုတ်ပေး/i;
    function autoGo() {
      var i = C.msgs.length - 1, m = C.msgs[i]; if (!m || m.role === "me" || m.started || starting) return;
      var sp = splitStart(m.text).start; if (!sp) return;
      var asked = null; for (var k = i - 1; k >= 0; k--) if (C.msgs[k] && C.msgs[k].role === "me") { asked = C.msgs[k]; break; }
      if (sp.go === true || (asked && GO_RE.test(String(asked.text || "").slice(-400)))) start(sp, null, i);
    }
    function pollRun(id, done) {
      clearInterval(C.poll);
      C.poll = setInterval(function () { api("/aurai/chief/run/" + id).then(function (r) { C.run = r; if (r.state !== "running") return done(); drawLive(); }).catch(done); }, 1200);
    }
    var ticker = setInterval(function () { if (running() && C.view === "chat") drawLive(); }, 1000);
    function retryBtn() { return '<button type="button" class="aiRetry" data-a="retry">↻ ' + esc(T("Retry")) + "</button>"; }
    // Retry sends the last message again in the same chat; the server drops the failed try so it shows once
    function retry() {
      if (running()) return;
      var j = -1; for (var k = C.msgs.length - 1; k >= 0; k--) if (C.msgs[k].role === "me") { j = k; break; }
      if (j < 0) return;
      var text = C.msgs[j].text; C.msgs = C.msgs.slice(0, j); C.netErr = ""; say(text, true);
    }
    function say(text, again) {
      text = String(text || "").trim(); if (!text) return;
      if (running()) {
        var sh0 = shapeSel ? shapeSel.value : formats[0], st0 = styleSel && styleSel.value ? " · style " + styleSel.value : "";
        (C.queue = C.queue || []).push({ text: text }); draw(); log.scrollTop = log.scrollHeight;
        api("/aurai/chief", { key: KEY, agent: agent, client: client(), chat: C.chat ? C.chat.id : "", page: "AI animation · " + t.name + " · shape " + sh0 + st0 + dirPage(), picks: { shape: sh0, style: styleSel ? styleSel.value : "" }, title: document.title, text: text, kit: kitBody(), queue: true })
          .then(function (d) { if (d.chat) { C.queue = d.chat.queue || []; C.msgs = d.chat.messages || C.msgs; } if (d.run && !running()) { C.run = d.run; follow(C.run.id); } draw(); })
          .catch(function (e) { C.queue.pop(); C.msgs.push({ role: "chief", error: e.message }); draw(); });
        return;
      }
      C.view = "chat"; C.msgs.push({ role: "me", text: text }); C.run = { state: "running", steps: [], text: "", started: new Date().toISOString() }; draw();
      var shape = shapeSel ? shapeSel.value : formats[0], style = styleSel && styleSel.value ? " · style " + styleSel.value : "";
      api("/aurai/chief", { key: KEY, agent: agent, client: client(), chat: C.chat ? C.chat.id : "", page: "AI animation · " + t.name + " · shape " + shape + style + dirPage(), picks: { shape: shape, style: styleSel ? styleSel.value : "" }, title: document.title, text: text, kit: kitBody(), retry: !!again })
        .then(function (d) { C.chat = d.chat; C.msgs = (d.chat && d.chat.messages) || C.msgs; C.queue = (d.chat && d.chat.queue) || []; C.run = d.run; ls.set(STORE, d.chat ? d.chat.id : ""); draw(); if (running()) follow(C.run.id); })
        .catch(function (e) { C.run = null; C.msgs.push({ role: "chief", error: e.message }); draw(); });
    }

    // ---------- starting the video ----------
    var starting = false;
    function start(spec, btn, from) {
      var text = String(spec.text || "").trim(); if (!text || starting) return;
      var ib = inspoBody(); if (!ib) return toast(T("An inspo file is still uploading. Start again in a moment."), 5000);
      var kind = card.scriptOnly ? "script" : spec.kind === "idea" ? "idea" : "script";
      var format = shapeSel ? shapeSel.value : formats[0], style = styleSel ? styleSel.value || (["classic", "explainer3d", "voxel"].indexOf(spec.style) >= 0 ? spec.style : null) : null;
      starting = true; if (btn) btn.disabled = true;
      var kit = kitBody(), title = String(spec.title || "").trim().slice(0, 80);
      var reel = agent === "motion" ? reelOf(spec) : "", figure = reel === "figure", free = reel === "free";
      // the card it came from is claimed first, so a second press (or another tab) can't start the same video twice
      var chatId = C.chat ? C.chat.id : "", msg = from != null && C.msgs[from] ? C.msgs[from] : null;
      var mark = function (step, extra) { return chatId ? api("/aurai/chief/started", Object.assign({ key: KEY, chat: chatId, i: msg ? from : null, at: msg ? msg.at || "" : "", step: step }, extra || {})) : Promise.resolve({}); };
      var go = (msg ? mark("claim") : Promise.resolve()).then(function () {
        return (t.kind === "ai" ? api("/aurai/anim/new", Object.assign({ tool: agent, text: text, isScript: kind === "script", title: title, style: style, format: format, kit: kit, figure: figure, free: free, batch: (window.clypWorkspace || {}).batch || "" }, ib))
          : api("/aurai/kf/new", { template: agent, script: text, title: title, kit: kit, batch: (window.clypWorkspace || {}).batch || "" })).then(function (j) {
          var href = t.kind === "ai" ? "#/ai/" + j.id : (agent === "full-visual" ? "#/kf/" : "#/p/") + j.id;
          return mark("done", { videoId: j.id, href: href }).catch(function () {}).then(function () { return j; });
        }, function (e) { if (msg) mark("release").catch(function () {}); throw e; });
      });
      go.then(function (j) {
        if (t.kind === "ai") inspoClear();
        close();
        if (t.kind === "ai") { if (window.clypAnimOwn) window.clypAnimOwn(j.id, agent); toast(j.figure ? T("Saved. Pick the character for this reel.") : free ? T("Sent. Claude plans a picture for every line first.") : agent === "product-demo" ? (ib.directed ? T("Sent. Claude studies the product and stops at the plan for you.") : T("Sent. Claude studies the product first.")) : agent === "motion" ? T("Sent. Claude writes the brief and storyboard first.") : kind === "script" ? T("Sent. Claude reads your script first.") : T("Sent. Claude writes the script first."), 5000); location.hash = "#/ai/" + j.id; }
        else { toast(T("Sent. Claude voices your script, then makes the video."), 5000); location.hash = (agent === "full-visual" ? "#/kf/" : "#/p/") + j.id; }
      }).catch(function (e) { starting = false; if (btn) btn.disabled = false; toast(e.message, 7000); if (chatId) openChat(chatId); });
    }
    function upload() {
      if (typeof window.clypTplUpload !== "function") return toast(T("Reload the page and try again."), 5000);
      var kit = kitBody(), ib = inspoBody(); if (!ib) return toast(T("An inspo file is still uploading. Try again in a moment."), 5000);
      inspoClear(); close();
      window.clypTplUpload(Object.assign(ib, { kind: t.kind, id: agent, name: t.name, art: t.art || "", aspect: (shapeSel ? shapeSel.value : formats[0]) === "16x9" ? "16:9" : "9:16", format: shapeSel ? shapeSel.value : formats[0], style: styleSel ? styleSel.value : "", kit: kit, kitId: kitId || "" }));
    }

    // ---------- events ----------
    function close() { stopFollow(); clearInterval(ticker); bg.remove(); document.removeEventListener("keydown", key); var p = document.querySelector(".cfPanel"); if (p) p.remove(); }
    var key = function (e) { if (e.key !== "Escape" || document.querySelector(".cfPanel")) return; if (C.view === "history") openChat(C.chat && C.chat.id); else close(); };
    document.addEventListener("keydown", key);
    bg.addEventListener("mousedown", function (e) { bg._down = e.target === bg; });
    bg.addEventListener("click", function (e) {
      if (e.target === bg && bg._down) return close();
      var el = e.target.closest("[data-a]"); if (!el) return;
      var a = el.dataset.a, id = el.dataset.id, i = +el.dataset.i;
      if (a === "copy-script") {
        var lines = Array.prototype.map.call(el.closest(".mdScript").querySelectorAll("p"), function (p) { return p.textContent; }).join("\n");
        var done = function () { el.textContent = "✓"; el.classList.add("on"); setTimeout(function () { el.textContent = T("Copy"); el.classList.remove("on"); }, 1400); };
        var old = function () { var t = document.createElement("textarea"); t.value = lines; t.style.cssText = "position:fixed;opacity:0;top:0;left:0"; document.body.append(t); t.select(); var ok = false; try { ok = document.execCommand("copy"); } catch (x) {} t.remove(); if (ok) done(); };
        (navigator.clipboard ? navigator.clipboard.writeText(lines) : Promise.reject()).then(done).catch(old);
        return;
      }
      if (a === "close") close();
      if (a === "retry") return retry();
      if (a === "reload") { C.netErr = ""; return openChat(C.chat && C.chat.id); }
      if (a === "go") close();      // "Open it" on a started card: the link opens the video, the panel steps aside
      if (a === "history") return C.view === "history" ? openChat(C.chat && C.chat.id) : showHistory();
      if (a === "new") { C.edit = null; openChat(""); setTimeout(function () { ta.focus(); }, 30); }
      if (a === "open") openChat(id);
      if (a === "del") { e.stopPropagation(); C.del = id; drawList(); }
      if (a === "del-no") { C.del = ""; drawList(); }
      if (a === "del-yes") api("/aurai/chief/delete", { key: KEY, chat: id }).then(function (j) { C.chats = j.chats || []; C.del = ""; if (C.chat && C.chat.id === id) { C.chat = null; C.msgs = []; C.run = null; ls.set(STORE, ""); } drawList(); }).catch(function (er) { toast(er.message, 6000); });
      if (a === "suggest") { ta.value = el.textContent.replace(/…$/, " "); ta.focus(); ta.dispatchEvent(new Event("input")); }
      if (a === "upload") upload();
      if (a === "paste") { C.view = "chat"; C.edit = { fresh: true, kind: "script", title: "", text: "", reel: "free", focus: true }; draw(); }
      var spec = (a === "start" || a === "edit") && C.msgs[i] ? splitStart(C.msgs[i].text).start : null;
      if (a === "start" && spec) start(spec, el, i);
      if (a === "edit" && spec) { C.edit = { kind: spec.kind === "idea" ? "idea" : "script", title: spec.title || "", text: spec.text || "", reel: reelOf(spec), from: i, focus: true }; draw(); }
      if (a === "reel" && C.edit) { keepEdit(); C.edit.reel = el.dataset.r; draw(); }
      if (a === "save-char" && C.msgs[i]) saveChar(splitStart(C.msgs[i].text).char, i, el);
      if (a === "kind" && C.edit) { keepEdit(); C.edit.kind = el.dataset.k; draw(); }
      if (a === "edit-no") { C.edit = null; draw(); }
      if (a === "edit-go" && C.edit) { keepEdit(); if (!String(C.edit.text || "").trim()) { var x = log.querySelector(".aiEdText"); if (x) x.focus(); return; } start(C.edit, el, C.edit.from); }
    });
    function keepEdit() { var tt = log.querySelector(".aiEdTitle"), tx = log.querySelector(".aiEdText"); if (C.edit && tx) { C.edit.title = tt ? tt.value : ""; C.edit.text = tx.value; } }
    // Character Studio: Save → the library (and, from a reel's Character step, that reel's character + its rig build)
    function saveChar(c, i, btn) {
      if (!c || C.saving) return; C.saving = true; if (btn) btn.disabled = true;
      var brands = Array.isArray(c.brands) && c.brands.length ? c.brands : client() !== "_all" ? [client()] : [];
      api("/aurai/anim/chars", { video: t.video || "", name: c.name, brands: brands, about: c.about || "", figure: c.figure })
        .then(function (j) { C.saving = false; (C.saved = C.saved || {})[i] = j.slug; toast(T("{1} saved. Claude builds its rig and pose sheet.", { 1: c.name }), 5000); if (typeof t.onSaved === "function") { close(); t.onSaved(j); } else draw(); })
        .catch(function (e) { C.saving = false; if (btn) btn.disabled = false; toast(e.message, 7000); });
    }
    list.addEventListener("keydown", function (e) { if (e.key === "Enter" && e.target.dataset && e.target.dataset.a === "open") openChat(e.target.dataset.id); });
    log.addEventListener("keydown", function (e) { e.stopPropagation(); });
    log.addEventListener("input", function (e) { if (e.target.matches(".aiEdTitle,.aiEdText")) keepEdit(); });
    log.addEventListener("change", function (e) { if (e.target.matches(".aiEdFig")) keepEdit(); });
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      if (att && att.busy()) { toast("Still attaching your picture. Send again in a moment."); return; }
      var v = att ? att.take(ta.value) : ta.value; if (!v.trim()) return; ta.value = ""; ls.set(DRAFT, ""); fitBox(); say(v);
    });
    stopBtn.addEventListener("click", function () { api("/aurai/chief/stop", { key: KEY, chat: C.chat ? C.chat.id : "" }).catch(function () {}); });
    log.addEventListener("click", function (e) { var b = e.target.closest('[data-a="unqueue"]'); if (!b) return; e.stopPropagation(); api("/aurai/chief/unqueue", { key: KEY, chat: C.chat ? C.chat.id : "", i: +b.dataset.i }).then(function (d) { if (d.chat) C.queue = d.chat.queue || []; draw(); }).catch(function () {}); });
    ta.addEventListener("keydown", function (e) { e.stopPropagation(); if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit(); } });
    // drag the grip to size the box (the owner 2026-12-04: "I can adjust by clicking and dragging up and down" for long pasted scripts)
    var BOXH = "clyp.anim.boxH", boxH = +ls.get(BOXH) || 0;
    var maxH = function () { return Math.max(120, Math.round(bg.querySelector(".ask.aiChat").getBoundingClientRect().height * 0.7)); };
    function fitBox() {
      if (boxH) { ta.style.maxHeight = "none"; ta.style.height = Math.min(boxH, maxH()) + "px"; return; }
      ta.style.maxHeight = ""; ta.style.height = ""; ta.style.height = Math.min(220, ta.scrollHeight + 2) + "px";
    }
    var DRAFT = "clyp.anim.draft." + agent;
    ta.value = ls.get(DRAFT);
    ta.addEventListener("input", function () { fitBox(); ls.set(DRAFT, ta.value); });
    grip.addEventListener("pointerdown", function (e) {
      e.preventDefault(); grip.setPointerCapture(e.pointerId); grip.classList.add("on");
      var y0 = e.clientY, h0 = ta.getBoundingClientRect().height;
      var move = function (ev) { boxH = Math.max(40, Math.min(maxH(), Math.round(h0 + (y0 - ev.clientY)))); fitBox(); };
      var up = function () { grip.classList.remove("on"); grip.removeEventListener("pointermove", move); grip.removeEventListener("pointerup", up); grip.removeEventListener("pointercancel", up); ls.set(BOXH, String(boxH)); };
      grip.addEventListener("pointermove", move); grip.addEventListener("pointerup", up); grip.addEventListener("pointercancel", up);
    });
    grip.addEventListener("dblclick", function () { boxH = 0; ls.set(BOXH, ""); fitBox(); });
    fitBox();

    openChat(ls.get(STORE), true).then(function () { setTimeout(function () { ta.focus(); }, 30); });
  };
})();
