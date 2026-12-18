// AURAi "Frame" look: less text on screen. Each page's intro paragraph (the p.sub right after its title) folds into a
// small ⓘ button beside the title; one tap opens it in place. The paragraph itself stays in the page, unchanged and
// still translated by i18n.js: this only hides it and shows a copy on demand. No Studio code or button is touched.
(function () {
  "use strict";
  var T = function (s) { return window.t ? window.t(s) : s; };
  function tuck(root) {
    (root || document).querySelectorAll("#view p.sub:not(.fr-tucked)").forEach(function (sub) {
      var h1 = sub.previousElementSibling;
      if (!h1 || h1.tagName !== "H1" || h1.querySelector(".fr-info")) return;
      sub.classList.add("fr-tucked");
      var b = document.createElement("button");
      b.type = "button"; b.className = "fr-info"; b.textContent = "i";
      b.setAttribute("aria-label", T("About this step")); b.setAttribute("aria-expanded", "false");
      b.addEventListener("click", function (e) {
        e.preventDefault(); e.stopPropagation();
        var open = h1.querySelector(".fr-tip");
        if (open) { open.remove(); b.setAttribute("aria-expanded", "false"); return; }
        var tip = document.createElement("span");
        tip.className = "fr-tip"; var tx = document.createElement("span"); tx.className = "fr-tipTxt"; tx.textContent = sub.textContent; tip.appendChild(tx);
        h1.appendChild(tip); b.setAttribute("aria-expanded", "true");
      });
      h1.appendChild(b);
    });
    // home's side column: a card with nothing to press (only explanation) folds away
    (root || document).querySelectorAll("#view .homeGrid .card:not(.fr-explainer):not(.fr-keep)").forEach(function (c) {
      if (c.closest(".card .card")) return;
      c.classList.add(c.querySelector("button,a,input,select,textarea,[role=button],[onclick]") ? "fr-keep" : "fr-explainer");
    });
  }
  // the owner 2026-11-09: "rn im seeing alot of subtext everywhere i want to clean those up i want my app to look clean simple
  // minimalistic and only add those on necessary place". Explainer lines (tips, "Claude does X when...", intros, row
  // descriptions) go quiet; kept: labels beside controls, warnings and errors, status lines, quoted words, every control.
  // Hidden with a class only: the text stays in the page (and translated), nothing is removed, no handler is touched.
  var NEED = /needs|need to|can.t|couldn.t|failed|missing|no api key|not found|error|warning|too |isn.t|wasn.t|won.t|only you on camera/i;
  var CTRL = "a,button,input,select,textarea,label,[role=button],[onclick]";
  var quietEl = function (el) { el.classList.add("fr-quiet"); };
  function quiet(root) {
    root.querySelectorAll(".hint:not(.fr-q), p.muted.small:not(.fr-q), .small.dim:not(.fr-q), .dim:not(.fr-q), .sxIntro:not(.fr-q), .sxNote:not(.fr-q), .sxPage small:not(.fr-q)").forEach(function (el) {
      el.classList.add("fr-q");
      if (el.closest(".cmenu,.toast,.fixLine,.turn,.vcard,.srt,.gal,.rail,.frBar,#frBar,.stages")) return;
      var t = (el.textContent || "").trim();
      if (!t || NEED.test(t) || /^[“"‘']/.test(t)) return;                          // a warning, or the creator's own quoted words
      if (el.style.color || el.closest("[style*='--warn'],[style*='--bad']")) return;
      var isHint = el.classList.contains("hint") || el.matches("p.muted.small,.sxIntro,.sxNote");
      if (!isHint && t.length < 32) return;                                              // a short label beside a control
      if (el.matches(".sxPage small") && t.length < 32) return;
      if (!el.querySelector(CTRL)) return quietEl(el);
      // a line with a link or button in it: the words go quiet, the control stays
      [].slice.call(el.childNodes).forEach(function (n) {
        if (n.nodeType === 3 && n.textContent.trim()) { var sp = document.createElement("span"); sp.className = "fr-quiet"; n.replaceWith(sp); sp.appendChild(n); }
        else if (n.nodeType === 1 && !n.matches(CTRL) && !n.querySelector(CTRL) && !n.style.color && !NEED.test(n.textContent)) n.classList.add("fr-quiet");
      });
    });
  }
  var view = document.getElementById("view");
  if (!view) return;
  // the next frame, or 60 ms when frames are paused (a background tab): whichever comes first, once
  var soon = function (f) { var done = false, go = function () { if (!done) { done = true; f(); } }; requestAnimationFrame(go); setTimeout(go, 60); };
  var icon = function (id, n) { return window.auraiIcon ? window.auraiIcon(id, n) : ""; };

  // ---- AURAi's cartoon icons (aurai-icons.js): the sidebar, the usage coin, and one beside each page title ------------
  var PAGE_ICON = { "": "queue", style: "styles", cut: "tool-cut", hook: "hook", look: "tool-look", visuals: "carousels",
    faces: "face", preview: "queue", export: "queue", more: "tool-effects", settings: "gear" };
  function pageIcon() {
    var h = location.hash, m = h.match(/^#\/p\/[^/]+\/(\w+)/);
    if (/^#\/settings/.test(h)) return PAGE_ICON.settings;
    if (/^#\/gallery/.test(h)) return "library";
    if (/^#\/sort/.test(h)) return "sort";
    if (/^#\/templates/.test(h)) return "styles";
    if (m) return PAGE_ICON[m[1]] || "styles";
    if (/^#\/p\//.test(h)) return "styles";
    return PAGE_ICON[""];
  }
  function railIcons() {
    [["railVideos", "queue"], ["railTemplates", "styles"], ["railGallery", "library"], ["railSort", "sort"], ["railCarousel", "carousels"], ["railStory", "formats"], ["railTrial", "trials"], ["railSettings", "gear"]].forEach(function (r) {
      var a = document.getElementById(r[0]), old = a && a.querySelector("svg.ni");
      if (old && !old.classList.contains("ni-" + r[1])) old.outerHTML = icon(r[1], 26);
    });
    var mi = document.querySelector(".rail .meter .mi");
    if (mi && !mi.querySelector(".ni-credits")) mi.innerHTML = icon("credits", 22);
  }
  railIcons();
  var railEl = document.getElementById("rail");
  if (railEl) new MutationObserver(function () { railIcons(); }).observe(railEl, { childList: true, subtree: true });
  function titleIcon() {
    var h1 = view.querySelector("h1");
    if (!h1 || h1.querySelector(".fr-hi")) return;
    var s = document.createElement("span"); s.className = "fr-hi"; s.setAttribute("aria-hidden", "true"); s.innerHTML = icon(pageIcon(), 30);
    h1.insertBefore(s, h1.firstChild);
  }
  var queued = false;
  new MutationObserver(function () {
    if (queued) return; queued = true;
    soon(function () { queued = false; [quiet, tuck, titleIcon].forEach(function (f) { try { f(view); } catch (e) { console.warn("aurai-frame", f.name, e); } }); });
  }).observe(view, { childList: true, subtree: true });
  tuck(view); titleIcon(); quiet(view);
  var enterT, lastPage = "";
  function enter() {
    var page = location.hash.replace(/\?.*$/, "");
    if (page === lastPage) return; lastPage = page;
    view.classList.add("fr-enter"); clearTimeout(enterT);
    enterT = setTimeout(function () { view.classList.remove("fr-enter"); }, 900);
  }
  window.addEventListener("hashchange", enter); enter();

  // ---- the playful bits (Duolingo's feel): a pick bounces, a finished stage pops, a main button throws sparks ----------
  var calm = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  var TILE = ".scard,.galTab,.hword,.hcard,.opt,.ftile,.dtile,.chip,.seg button,.sxPills button";
  function bump(el) {
    if (calm || !el) return;
    el.classList.remove("fr-bump"); void el.offsetWidth; el.classList.add("fr-bump");
    setTimeout(function () { el.classList.remove("fr-bump"); }, 520);
  }
  // a class change that makes something chosen ("on", aria-pressed) or a stage done/current
  new MutationObserver(function (list) {
    list.forEach(function (m) {
      var el = m.target, was = m.oldValue || "";
      if (m.attributeName === "aria-pressed") { if (el.getAttribute("aria-pressed") === "true" && was !== "true") bump(el); return; }
      if (!el.classList) return;
      var has = function (c) { return el.classList.contains(c) && !(" " + was + " ").includes(" " + c + " "); };
      if (has("on") && el.matches(TILE)) bump(el);
      else if ((has("s-done") || has("cur")) && el.closest(".stages")) bump(el);
    });
  }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ["class", "aria-pressed"], attributeOldValue: true });
  // a freshly drawn tile that is already chosen (Studio redraws the list on a pick) gets the bounce too
  document.addEventListener("click", function (e) {
    var t = e.target.closest && e.target.closest(TILE);
    if (t) setTimeout(function () {
      var again = t.isConnected ? t : null;
      if (again) bump(again);
    }, 0);
  }, true);
  // sparks from the main buttons
  var COLORS = ["#c8102e", "#ff4d65", "#ffffff", "#c8102e", "#ffd1d8"];
  document.addEventListener("pointerdown", function (e) {
    if (calm) return;
    var b = e.target.closest && e.target.closest(".btn.primary,.rail .new");
    if (!b || b.disabled) return;
    var r = b.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    for (var i = 0; i < 10; i++) {
      var p = document.createElement("i"), a = (Math.PI * 2 * i) / 10 + Math.random() * .5, d = 34 + Math.random() * 30;
      p.className = "fr-spark"; p.setAttribute("aria-hidden", "true");
      p.style.left = cx + "px"; p.style.top = cy + "px"; p.style.background = COLORS[i % COLORS.length];
      p.style.setProperty("--dx", Math.cos(a) * (d + r.width / 3) + "px"); p.style.setProperty("--dy", Math.sin(a) * d + "px");
      document.body.appendChild(p);
      setTimeout(function (n) { return function () { n.remove(); }; }(p), 650);
    }
  }, true);
  // ---- AURAi's own layout --------------------------------------------------------------------------------------------
  // 1. the bottom bar: the Studio's own Next and "Claude's picks" buttons move into it (same elements, ids and handlers;
  //    studio.js finds them by id), beside a lesson-style meter of how many stages are done.
  var appcol = document.querySelector(".appcol"), nav = document.getElementById("stages");
  var nextB = document.getElementById("nextBtn"), skipB = document.getElementById("skipBtn");
  if (appcol && nav && nextB && skipB) {
    var bar = document.createElement("div"); bar.id = "frBar"; bar.className = "frBar empty";
    var prog = document.createElement("div"); prog.className = "frProg"; prog.setAttribute("aria-hidden", "true");
    var track = document.createElement("span"); track.className = "frTrack"; var fill = document.createElement("i"); track.appendChild(fill);
    var count = document.createElement("b"); prog.appendChild(track); prog.appendChild(count);
    var gap = document.createElement("span"); gap.className = "spacer";
    bar.appendChild(prog); bar.appendChild(gap); bar.appendChild(skipB); bar.appendChild(nextB);
    appcol.appendChild(bar);
    var paintBar = function () {
      var links = nav.querySelectorAll("a"), done = nav.querySelectorAll("a.s-done").length;
      var showing = !nav.classList.contains("hidden") && links.length > 0;
      var none = nextB.classList.contains("hidden") && skipB.classList.contains("hidden");
      bar.classList.toggle("empty", none); document.body.classList.toggle("fr-bar", !none);      // no button to press: no bar, the page gets the room
      prog.style.visibility = showing ? "" : "hidden";
      if (links.length) { fill.style.width = Math.round(100 * done / links.length) + "%"; count.textContent = done + " / " + links.length; }
    };
    new MutationObserver(paintBar).observe(nav, { childList: true, attributes: true, attributeFilter: ["class"] });
    new MutationObserver(paintBar).observe(nextB, { attributes: true, attributeFilter: ["class"] });
    new MutationObserver(paintBar).observe(skipB, { attributes: true, attributeFilter: ["class"] });
    paintBar();
  }

  // 2. home: your videos first; adding videos (drop zone, paste paths, uploads folder) moves to the side column, and a
  //    row of counts sits under the title. The Studio's own elements are moved, never copied, so every handler stays.
  var statsAt = 0;
  function home() {
    var grid = view.querySelector(".homeGrid:not(.fr-laid)");
    if (!grid || grid.children.length < 2) return;
    grid.classList.add("fr-laid");
    // the owner 2026-11-09 "i want to make that video tab clean": the video cards live in the Gallery now, so the drop zone
    // stays the main thing on the left, with Sort my footage under it; Transcription and the rest stay on the right
    var left = grid.children[0], right = grid.children[1];
    grid.classList.add("fr-clean");
    // the uploads-folder note (its Change link is the same setting as Settings → folders): shown only when it has a problem
    var up = left.querySelector(".drop ~ .hint");
    if (up && !up.querySelector("[style*='color']")) up.classList.add("fr-quiet");
    // the owner 2026-11-12: "remove that sort my footage" from the Videos page only (the sidebar keeps its Sort footage link), and the
    // counts row moved to the Gallery (stats() below)
    // ...but a sort that isn't finished shows here, with a button to carry it on (the owner 2026-11-26: "if its not being
    // sorted/error/not done, make sure it show on the dashboard and add an icon when i can command to keep/continue")
    if (window.clypSortTodo) { var todo = document.createElement("div"); todo.className = "srtTodo hidden"; left.appendChild(todo); window.clypSortTodo(todo); }
  }
  // the row of counts (your turn / editing / done), under the Gallery's title (the owner 2026-11-12: "remove this from video and
  // instead put it in the gallery")
  // the card lit is the list showing, read off the Gallery's own (hidden) filter buttons: In progress, Ready, Posted, All
  function litStats() {
    var segs = view.querySelectorAll(".galSeg button"), on = -1;
    segs.forEach(function (b, i) { if (b.classList.contains("on")) on = i; });
    view.querySelectorAll(".frStat").forEach(function (c) {
      var want = on === 0 ? c.classList.contains("ip") : on === 1 ? c.classList.contains("dn") : on === 3 ? c.classList.contains("all") : false;
      if (c.classList.contains("on") !== want) c.classList.toggle("on", want);
      // the numbers are the Gallery's own (In progress = only videos really moving, plus ones that stopped on an error)
      var cnt = function (i) { var g = segs[i] && segs[i].querySelector(".galC"); return g ? +g.textContent || 0 : null; };
      var v = c.classList.contains("ip") ? cnt(0) : c.classList.contains("dn") ? (cnt(1) == null ? null : cnt(1) + (cnt(2) || 0)) : c.classList.contains("all") ? cnt(3) : null;
      var b = c.querySelector("b"); if (b && v != null && b.textContent !== String(v)) b.textContent = v;
    });
  }
  function stats() {
    litStats();
    var head = view.querySelector(".wrap.gal > .galHead");
    if (head && !view.querySelector(".frStats")) {
      var row = document.createElement("div"); row.className = "frStats";
      head.after(row);
      var at = ++statsAt;
      fetch("/api/projects", { cache: "no-store" }).then(function (r) { return r.ok ? r.json() : null; }).then(function (d) {
        if (at !== statsAt || !d) return;
        var list = Array.isArray(d) ? d : d.projects || [];
        // the same split as the Gallery's lists: Preview & export counts as done (the owner 2026-11-12)
        var fin = function (p) { var st = p.stages || {}; return !!p.finished || st.preview === "done" || st.preview === "ready"; };
        var n = { all: list.length, ip: 0, ed: 0, dn: 0 };
        list.forEach(function (p) { if (fin(p)) n.dn++; else { n.ip++; if (p.turn !== "you") n.ed++; } });
        // the owner 2026-11-12: "remove ur turn tab" and "remove editing, since we have in progress": All, In progress, Done
        [["all", "library", "all"], ["ip", "tool-cut", "in progress"], ["dn", "trials", "done"]].forEach(function (k) {
          var c = document.createElement("a"); c.className = "frStat " + k[0]; c.href = "#/gallery/" + (k[0] === "dn" ? "ready" : k[0] === "all" ? "all" : "progress");
          var ic = document.createElement("i"); ic.innerHTML = icon(k[1], 30); ic.setAttribute("aria-hidden", "true");
          var num = document.createElement("b"); num.textContent = n[k[0]];
          var lab = document.createElement("span"); lab.textContent = T(k[2]);
          c.appendChild(ic); c.appendChild(num); c.appendChild(lab); row.appendChild(c); litStats();

        });
      }).catch(function () {});
    }
  }
  new MutationObserver(function () { home(); stats(); }).observe(view, { childList: true, subtree: true });
  home(); stats();
  // a count opens its list by the address; the Gallery redraws its buttons in place, so look again once it has
  window.addEventListener("hashchange", function () { setTimeout(litStats, 60); setTimeout(litStats, 400); });
  // a count switches the Gallery's list through its own (hidden) buttons: In progress for your turn and editing, Ready for done
  document.addEventListener("click", function (e) {
    var c = e.target.closest(".frStat"), segs = view.querySelectorAll(".galSeg button");
    if (c && segs.length) { e.preventDefault(); var b = segs[c.classList.contains("dn") ? 1 : c.classList.contains("all") ? 3 : 0]; if (b) b.click(); }
    if (c || e.target.closest(".galSeg button")) { setTimeout(litStats, 60); setTimeout(litStats, 400); }
  });
})();

// Gallery cards: a short tag naming the style or template each video was edited in, and the picture taken from the edited
// preview instead of the raw footage, so the cards can be told apart at a glance (the owner 2026-11-12: "add the short keyword of
// what those video template is... and show one of the edited ss instead")
(function () {
  var view = document.getElementById("view"); if (!view) return;
  var names = null, info = {}, asked = {};
  var media = function (id, f) { if (/^\/aurai\//.test(f)) return f; return f.charAt(0) === "/" ? "/media/" + id + "/abs?p=" + encodeURIComponent(f) : "/media/" + id + "/" + f.split("/").map(encodeURIComponent).join("/"); };
  var j = function (u) { return fetch(u, { cache: "no-store" }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }); };
  function catalog() {
    if (names) return Promise.resolve(names);
    return j("/api/catalog").then(function (c) { names = {}; ((c && c.styles) || []).forEach(function (s) { names[s.id] = s.name; }); return names; });
  }
  function load(id) {
    if (asked[id]) return asked[id];
    // an AI animation video (Motion Studio, Wanted Reel, Product Demo) is painted from its own steps the same way (the owner 2026-12-17:
    // a finished one showed one bar of seven and "Waiting for Claude": the Studio's stages, which it never goes through)
    return (asked[id] = Promise.all([catalog(), j("/api/projects/" + encodeURIComponent(id)), j("/aurai/kf/v/" + encodeURIComponent(id)), j("/aurai/anim/v/" + encodeURIComponent(id))]).then(function (r) {
      var p = r[1] || {}, kf = r[2] || {}, an = r[3] || {}, st = p.choices && p.choices.style, own = kf.template ? kf : an.tool ? an : null;
      if (own) own.src = kf.template ? "kf" : "anim";
      var made = own && own.complete && own.video && own.video.url;      // the finished video plays on the card
      info[id] = { tag: own && own.name ? own.name : st ? (names[st] || st.replace(/-/g, " ")) : "", video: (p.preview && p.preview.video) || made || null, kf: own };
      return info[id];
    }));
  }
  function dress(c) {
    if (c.dataset.frTag) return; c.dataset.frTag = "1";
    var id = c.getAttribute("data-id");
    load(id).then(function (d) {
      if (!c.isConnected) return;
      if (d.kf) kfCard(c, d.kf);
      // the tag sits on the picture's bottom-left corner, so the card body stays name, bars, next step
      var th = c.querySelector(".th");
      if (d.tag && th && !th.querySelector(".frTag")) {
        var t = document.createElement("span"); t.className = "frTag"; t.textContent = d.tag; th.append(t);
      }
      if (d.video && th && !th.querySelector("video.frEdit")) {
        var v = document.createElement("video"); v.className = "frEdit"; v.muted = true; v.playsInline = true; v.preload = "metadata";
        v.src = media(id, d.video) + "#t=2.5"; v.setAttribute("aria-hidden", "true");
        v.addEventListener("loadeddata", function () { th.classList.add("frEdited"); });
        th.prepend(v);
      }
    });
  }
  // a video made with a Keyframes template: its card shows the template's own steps and Claude's latest note, not the
  // Studio's stages (which that video never goes through). The step Claude is on counts as working while notes keep
  // coming (the last one under 5 minutes old), so the bars pulse; otherwise it is the creator's turn.
  function kfCard(c, kf) {
    var steps = kf.steps || [], pr = kf.progress || {}, fresh = pr.at && Date.now() - Date.parse(pr.at) < 300000;
    // the worker's own status counts too (the owner 2026-12-07: a run rendering its openings wrote no note for 8 min, so its step
    // turned red like an error while it was busy): working or waiting to carry on = blue; stalled or stopped stays red
    // and the line under the bar has the Retry button
    var js = window.clypJob && kf.id ? window.clypJob.state(kf.id) : null;
    var live = (fresh || kf.transcribing || js === "working" || js === "queued") && !kf.complete, cur = -1;
    steps.forEach(function (s, i) { if (cur < 0 && s.status !== "done") cur = i; });
    var dots = c.querySelector(".dots"); if (!dots) return;
    var sig = JSON.stringify([steps.map(function (s) { return s.status; }), live, pr.note, pr.pct, kf.complete, js]);
    if (c.dataset.kfSig === sig && dots.dataset.kf === "1") return;     // nothing changed: no rewrite (the page watches its own changes)
    c.dataset.kfSig = sig; dots.dataset.kf = "1";
    dots.innerHTML = "";
    steps.forEach(function (s, i) {
      var k = s.status === "done" ? "done" : i === cur ? (live ? "working" : "ready") : "waiting";
      var b = document.createElement("i"); b.className = "s-" + k; b.title = s.label; dots.appendChild(b);
    });
    var turn = c.querySelector(".turn");
    if (turn) {
      var step = cur >= 0 ? steps[cur].label : "";
      turn.className = "turn" + (live ? "" : " you");
      turn.textContent = kf.complete ? "Finished" : live ? (pr.pct != null ? Math.round(pr.pct) + "% · " : "") + (pr.note || "Claude is working") : "Your turn: " + step;
    }
  }
  function scan() {
    if (!/^#\/gallery/.test(location.hash)) return;
    view.querySelectorAll(".galBody .vcard[data-id]").forEach(function (c) {
      dress(c);
      var d = info[c.getAttribute("data-id")]; if (d && d.kf) kfCard(c, d.kf);
    });
  }
  // keep Keyframes cards current while the Gallery is open
  setInterval(function () {
    if (!/^#\/gallery/.test(location.hash)) return;
    view.querySelectorAll(".galBody .vcard[data-id]").forEach(function (c) {
      var id = c.getAttribute("data-id"), d = info[id]; if (!d || !d.kf) return;
      if (d.kf.complete) return;                                          // finished: nothing moves any more
      var src = d.kf.src || "kf";
      j("/aurai/" + src + "/v/" + encodeURIComponent(id)).then(function (kf) { if (kf && (kf.template || kf.tool)) { kf.src = src; d.kf = kf; if (c.isConnected) kfCard(c, kf); } });
    });
  }, 8000);
  new MutationObserver(scan).observe(view, { childList: true, subtree: true });
  window.addEventListener("hashchange", function () { setTimeout(scan, 50); });
  scan();
})();

// a back button in the top bar: goes to the last place you were in the app; hidden when there is nowhere to go back to
(function () {
  var top = document.getElementById("top"); if (!top || document.getElementById("frBack")) return;
  var depth = 0, going = false;
  var b = document.createElement("button"); b.id = "frBack"; b.className = "frBack"; b.type = "button";
  b.title = "Back"; b.setAttribute("aria-label", "Back");
  b.innerHTML = '<svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><path d="M12.5 4.5 7 10l5.5 5.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  // with nothing to go back to (just after a refresh) it goes to Videos; it is only faded on Videos itself
  var home = function () { return !location.hash || location.hash === "#/" || location.hash === "#"; };
  var show = function () { b.classList.toggle("off", depth <= 0 && home()); };
  b.addEventListener("click", function () { if (depth > 0) { going = true; history.back(); } else if (!home()) location.hash = "#/"; });
  window.addEventListener("hashchange", function () { if (going) { depth = Math.max(0, depth - 1); going = false; } else depth++; show(); });
  top.insertBefore(b, top.firstChild); show();
})();

// Videos page uploads (the owner 2026-11-12 "uploading video is not working... it has to drive me to the next step"):
// a video dropped anywhere on the Videos page is added (Chrome never opens the file itself), and clicking the drop zone opens
// Chrome's own file picker rather than asking the Mac to open one (which can open behind Chrome or not at all). Both go
// through the Studio's own upload(): the file is used in place when found on this Mac, else copied, and the video opens on
// its first step.
(function () {
  var onVideos = function () { return (!location.hash || location.hash === "#/" || location.hash === "#") && !!document.querySelector(".drop"); };
  var send = function (files) {
    files = [].slice.call(files || []);
    if (!files.length) return;
    // a voiceover with no picture counts too (the owner 2026-12-15): the Studio makes it a video
    var vids = files.filter(function (f) { return /^(video|audio)\//.test(f.type) || /\.(mp4|mov|m4v|mkv|webm|m4a|mp3|wav|aac|aif|aiff|flac|ogg|oga|opus|caf)$/i.test(f.name); });
    if (!vids.length) { var msg = "That isn't a video or voiceover. Drop a video (MP4, MOV, M4V, MKV, WebM) or a sound file (M4A, MP3, WAV, AAC, AIFF, FLAC, OGG)."; if (typeof toast === "function") toast(window.t ? window.t(msg) : msg, 6000); return; }
    if (typeof window.upload === "function") window.upload(vids);
  };
  var hasFiles = function (e) { var t = e.dataTransfer && e.dataTransfer.types; return !!t && [].indexOf.call(t, "Files") >= 0; };
  document.addEventListener("dragover", function (e) {
    if (!onVideos() || !hasFiles(e)) return;
    e.preventDefault(); var d = document.querySelector(".drop"); if (d) d.classList.add("over");
  }, true);
  document.addEventListener("dragleave", function (e) {
    if (!onVideos() || e.relatedTarget) return; var d = document.querySelector(".drop"); if (d) d.classList.remove("over");
  }, true);
  document.addEventListener("drop", function (e) {
    if (!onVideos() || !hasFiles(e)) return;
    e.preventDefault(); e.stopPropagation();
    var d = document.querySelector(".drop"); if (d) d.classList.remove("over");
    send(e.dataTransfer.files);
  }, true);
  var pick = document.createElement("input"); pick.type = "file"; pick.accept = "video/*,.mp4,.mov,.m4v,.mkv,.webm,audio/*,.m4a,.mp3,.wav,.aac,.aif,.aiff,.flac,.ogg"; pick.multiple = true;
  pick.style.display = "none"; pick.addEventListener("change", function () { var f = pick.files; send(f); pick.value = ""; });
  document.body.appendChild(pick);
  document.addEventListener("click", function (e) {
    var d = e.target.closest && e.target.closest(".drop"); if (!d || !onVideos()) return;
    e.preventDefault(); e.stopPropagation(); pick.click();
  }, true);
})();
