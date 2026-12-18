// AURAi's own pages beside the Studio (studio.js routes #/gallery and #/sort here, window.auraiPage):
//  · Gallery (old AURAi's Gallery, the owner 2026-11-09 "make a separate gallery tab like old aurai", then "keep them on each
//    section, and these unfinished video should go to the gallery section as well"): every video, in sections In progress
//    / Ready to post / Posted / All, newest day first, search, hover to play. Each card keeps the Studio's own ⋯ menu
//    (Rename, Make a new version, Open project folder, Remove: window.auraiCardMenu from studio.js).
//  · Sort footage (old AURAi's "Sort my footage", sort-api.js): a messy folder → a plan (folder + name per file) →
//    "Sort it" writes "<folder> – sorted" next to it (originals untouched) and adds the B-roll to the library.
// Uses studio.js's own helpers (h, api, toast, $). Kept quiet on purpose: few words, no explainers (the owner: "clean, simple,
// minimalistic").
(function () {
  "use strict";
  var T = function (s, o) { var x = window.t ? window.t(s) : s; if (o) for (var k in o) x = x.split("{" + k + "}").join(o[k]); return x; };
  var icon = function (id, n) { return window.auraiIcon ? window.auraiIcon(id, n) : ""; };
  var fd = function (d, o) { return window.auraiDate ? window.auraiDate(d, o) : d.toLocaleDateString("en-GB", o); };
  var media = function (id, f) { return f.charAt(0) === "/" ? "/media/" + id + "/abs?p=" + encodeURIComponent(f) : "/media/" + id + "/" + f.split("/").map(encodeURIComponent).join("/"); };
  var gen = 0;
  window.auraiPage = function (page, v) {
    var sm = location.hash.match(/^#\/sort(\/s[a-z0-9]+)?/);
    gen++; v.innerHTML = ""; v.scrollTop = 0; v.dataset.k = page === "sort" ? "sort" + ((sm && sm[1]) || "") : page;
    if (page === "gallery") gallery(v, gen); else sortPage(v, gen);
  };
  // #/sort → #/sort/<id> (and back) is the same Studio stage, so studio.js doesn't route it: redraw here
  window.addEventListener("hashchange", function () {
    var v = document.getElementById("view"), m = location.hash.match(/^#\/sort(\/s[a-z0-9]+)?\/?$/);
    if (m && v && v.dataset.k && v.dataset.k.indexOf("sort") === 0 && v.dataset.k !== "sort" + (m[1] || "")) window.auraiPage("sort", v);
  });
  var live = function (g, page) { return g === gen && location.hash.indexOf("#/" + page) === 0; };

  // ================================================================ Gallery
  var GSHOW = "ready", GQ = "", DETAIL = {}, JOBS = {};
  // the owner 2026-11-12: a video at Preview & export counts as done in the Gallery (its preview is the edit to post)
  var finished = function (p) { var st = p.stages || {}; if (st.preview === "ready") return true; if (window.auraiFinished) return window.auraiFinished(p); return !!p.finished || st.preview === "done"; };
  function gallery(v, g) {
    var w = h("div", { class: "wrap gal" }), list = [], prog = [], idle = [], posted = {};
    var problem = function (p) { return window.auraiProblem ? window.auraiProblem(p) : null; };
    var hs = location.hash.match(/^#\/gallery\/(progress|ready|posted|all)/); if (hs) GSHOW = hs[1];
    var head = h("div", { class: "galHead" }, h("h1", {}, T("Gallery"), h("span", { class: "galN" }, "")));
    var seg = h("div", { class: "seg galSeg" }), q = h("input", { class: "galQ", placeholder: T("Search"), value: GQ, oninput: function () { GQ = q.value; paint(); } });
    var bar = h("div", { class: "galBar" }, seg, q), body = h("div", { class: "galBody" });
    w.append(head, bar, body); v.append(w);
    function load() {
      return Promise.all([api("/api/projects"), api("/aurai/gallery").catch(function () { return { posted: {} }; })]).then(function (r) {
        if (!live(g, "gallery")) return;
        var all = (r[0] || []).filter(function (p) { return !p.sample; });
        // In progress = only videos really moving, and ones that stopped on an error (with ↻ to run them again). A video nothing
        // has touched for a while sits under All only (the owner 2026-11-26: "make sure the queue tab only show the ones that is
        // actually working, or if it hit error, put a small icon where i can click to rerun").
        var rest = all.filter(function (p) { return !finished(p); }), now = Date.now();
        var run = function (p) { var J = p.jobs || {}; return Object.keys(J).some(function (k) { return J[k] && J[k].status === "running"; }) || (p.turn === "claude" && p.touched && now - p.touched < 20 * 60e3); };
        var moving = {}; rest.forEach(function (p) { if (run(p)) moving[p.id] = 1; });
        rest.forEach(function (p) { if (p.queue && p.queue.behind && moving[p.queue.behind.id]) moving[p.id] = 1; });      // waiting its turn behind one that runs
        posted = (r[1] && r[1].posted) || {};
        // the real job state of every unfinished video (job-status.js: AI animation, Keyframes, Montage and Clyp stages alike),
        // so a Wanted Reel that is working shows here too, working ones first (the owner 2026-12-04: "the in progress one is not showing
        // correctly": only old errors were listed while his reel was running)
        var ids = rest.map(function (p) { return p.id; }), chunks = [];
        for (var i = 0; i < ids.length; i += 40) chunks.push(ids.slice(i, i + 40));
        return Promise.all(chunks.map(function (c) { return api("/aurai/jobs?ids=" + c.map(encodeURIComponent).join(",")).then(function (j) { return (j && j.jobs) || {}; }).catch(function () { return {}; }); }))
          .then(function (parts) {
            JOBS = {}; parts.forEach(function (o) { Object.keys(o).forEach(function (k) { JOBS[k] = o[k]; }); });
            var st = function (p) { return (JOBS[p.id] || {}).state; };
            rest.forEach(function (p) { var s = st(p); if (s === "working" || s === "queued") moving[p.id] = 1; });
            // a video its own template says is finished (AI animation, Keyframes) is done even if the Studio's stages never ran
            // (the owner 2026-12-17: a finished Motion Studio reel sat under In progress with one bar of seven)
            var doneNow = rest.filter(function (p) { return st(p) === "done"; });
            rest = rest.filter(function (p) { return doneNow.indexOf(p) < 0; });
            list = all.filter(finished).concat(doneNow);
            prog = rest.filter(function (p) { var s = st(p); return moving[p.id] || problem(p) || s === "failed" || s === "stalled" || s === "no-worker"; });
            idle = rest.filter(function (p) { return prog.indexOf(p) < 0; });
          }).then(function () { return Promise.all(list.map(function (p) {
          return DETAIL[p.id] ? null : api("/api/projects/" + p.id).then(function (d) { DETAIL[p.id] = { video: d.preview && d.preview.video, label: d.preview && d.preview.label, at: (d.previewStat && d.previewStat[1]) || Date.parse(p.created) || 0, frame: d.frame }; }).catch(function () {});
        })); }).then(function () { if (live(g, "gallery")) paint(); });
      }).catch(function (e) { toast(String(e.message || e), 6000); });
    }
    var at = function (p) { return (DETAIL[p.id] && DETAIL[p.id].at) || Date.parse(p.created) || 0; };
    function paint() {
      var counts = { progress: prog.length, ready: 0, posted: 0, all: list.length + prog.length + idle.length };
      list.forEach(function (p) { if (posted[p.id]) counts.posted++; else counts.ready++; });
      $(".galN", head).textContent = counts.all || "";
      seg.innerHTML = "";
      [["progress", "In progress"], ["ready", "Ready to post"], ["posted", "Posted"], ["all", "All"]].forEach(function (k) {
        seg.append(h("button", { type: "button", class: GSHOW === k[0] ? "on" : "", "aria-pressed": GSHOW === k[0] ? "true" : "false", onclick: function () { GSHOW = k[0]; paint(); } }, T(k[1]), h("span", { class: "galC" }, String(counts[k[0]]))));
      });
      var qq = GQ.trim().toLowerCase();
      var match = function (p) { return !qq || String(p.title).toLowerCase().indexOf(qq) >= 0; };
      var pool = GSHOW === "progress" ? prog : GSHOW === "all" ? list.concat(prog, idle) : list.filter(function (p) { return (GSHOW === "posted") === !!posted[p.id]; });
      var rank = function (p) { var s = (JOBS[p.id] || {}).state; return s === "working" ? 0 : s === "queued" ? 1 : s === "stalled" ? 2 : 3; };
      var shown = pool.filter(match).sort(function (a, b) { return GSHOW === "progress" && rank(a) !== rank(b) ? rank(a) - rank(b) : at(b) - at(a); });
      body.innerHTML = "";
      if (!shown.length) { body.append(h("div", { class: "galEmpty" }, T(qq ? "No videos match." : GSHOW === "progress" ? "Nothing in progress." : GSHOW === "posted" ? "Nothing posted yet." : GSHOW === "ready" ? (list.length ? "Everything is posted." : "No finished videos yet.") : "No videos yet."))); return; }
      var days = [], byDay = {};
      shown.forEach(function (p) { var d = new Date(at(p)); d.setHours(0, 0, 0, 0); var k = d.getTime(); if (!byDay[k]) { byDay[k] = []; days.push(k); } byDay[k].push(p); });
      days.forEach(function (k) {
        var grid = h("div", { class: "vcards galGrid" });
        byDay[k].forEach(function (p) { var pr = !finished(p) && problem(p); grid.append(pr ? errCard(p, pr) : finished(p) || !window.auraiHomeCard ? card(p) : window.auraiHomeCard(p)); });
        body.append(h("div", { class: "galDay" }, h("h3", {}, dayLabel(new Date(k))), grid));
      });
    }
    // a video that stopped on an error: its picture, its name, one short line and ↻ (the full reason on hover). Clean on purpose.
    function errCard(p, prob) {
      var full = String(prob.text || "").replace(/^Needs a look:\s*/, ""), short = full.split(/(?<=[.:;])\s/)[0].replace(/[.:;]$/, "");
      var th = h("div", { class: "th", style: { backgroundImage: p.thumb ? "url(" + p.thumb + ")" : "" } });
      var re = h("button", { type: "button", class: "errRe", title: T("Run it again"), "aria-label": T("Run it again"), onclick: function (e) {
        e.stopPropagation(); if (!window.auraiRerun) return; re.disabled = true; re.classList.add("spin");
        window.auraiRerun(p).then(function () { toast(T("Running it again")); setTimeout(load, 800); })
          .catch(function (err) { re.disabled = false; re.classList.remove("spin"); toast(String((err && err.message) || err), 6000); });
      } }, "↻");
      var c = h("div", { class: "vcard errCard", "data-id": p.id, onclick: function () { location.hash = "#/p/" + p.id; } }, th,
        h("div", { class: "vb" }, h("div", { class: "vt" }, p.title),
          h("div", { class: "errLine" }, h("span", { class: "errDot", "aria-hidden": "true" }), h("span", { class: "errTxt", title: full + (prob.fix ? "\n\n" + T("What to do:") + " " + prob.fix : "") }, short || T("Stopped")), re)));
      if (window.auraiCardMenu) th.append(h("button", { class: "cmBtn", "aria-label": T("More for this video"), onclick: function (e) { e.stopPropagation(); window.auraiCardMenu(c, p); } }, "⋯"));
      return c;
    }
    function dayLabel(d) {
      var t0 = new Date(); t0.setHours(0, 0, 0, 0); var n = Math.round((t0 - d) / 864e5);
      var date = fd(d, { day: "numeric", month: "short" });
      return n === 0 ? T("Today") + " · " + date : n === 1 ? T("Yesterday") + " · " + date : fd(d, { weekday: "long" }) + " · " + date;
    }
    // the stage bars, the same as on the In progress cards (the owner 2026-11-12: "still show these to done video tab as well")
    function dots(p) {
      var st = p.stages || {}, K = ["style", "cut", "look", "visuals", "faces", "preview", "more"];
      if (window.auraiStageDots) return window.auraiStageDots(p, K);      // loops only while the video is really moving (studio.js)
      return h("div", { class: "dots" }, ["style", "cut", "look", "visuals", "faces", "preview", "more"].map(function (k) { return h("i", { class: "s-" + (st[k] || "waiting") }); }));
    }
    function card(p) {
      var D = DETAIL[p.id] || {}, ver = /v(\d+)/i.exec(D.label || ""), wide = D.frame === "16:9";
      var th = h("div", { class: "th galTh" + (wide ? " wide" : ""), style: { backgroundImage: p.thumb ? "url(" + p.thumb + ")" : "" } },
        ver ? h("span", { class: "badge ver" }, "v" + ver[1]) : null);
      var vid = null;
      th.addEventListener("mouseenter", function () {
        if (!D.video) return;
        if (!vid) { vid = h("video", { src: media(p.id, D.video) + "#t=0.5", muted: true, loop: true, playsinline: true, preload: "metadata" }); vid.muted = true; th.append(vid); }
        vid.play().catch(function () {});
      });
      th.addEventListener("mouseleave", function () { if (vid) { vid.pause(); try { vid.currentTime = .5; } catch (e) {} } });
      var isP = !!posted[p.id];
      var pill = h("button", { type: "button", class: "galPill" + (isP ? " on" : ""), onclick: function (e) {
        e.stopPropagation(); pill.disabled = true;
        fetch("/aurai/gallery", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: p.id, on: !isP }) })
          .then(function (r) { return r.json(); }).then(function (gg) { posted = gg.posted || {}; toast(isP ? T("Back in Ready to post") : T("Moved to Posted")); paint(); })
          .catch(function () { pill.disabled = false; });
      } }, isP ? "✓ " + T("Posted {date}", { date: fd(new Date(posted[p.id]), { day: "numeric", month: "short" }) }) : T("Mark posted"));
      // the name renames: double-click it, or press the pencil beside it (one click on the name does nothing, so a
      // double-click never opens the video first)
      var rename = function (e) { e.stopPropagation(); e.preventDefault(); if (window.auraiRename) window.auraiRename(c, p); };
      var vt = h("div", { class: "vt", title: T("Double-click to rename"), onclick: function (e) { e.stopPropagation(); }, ondblclick: rename }, p.title);
      var pen = h("button", { type: "button", class: "galRen", "aria-label": T("Rename"), title: T("Rename"), onclick: rename,
        html: '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M10.6 2.6l2.8 2.8-7.7 7.7-3.3.5.5-3.3z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>' });
      var c = h("div", { class: "vcard galCard", "data-id": p.id, onclick: function () { location.hash = "#/p/" + p.id; } },
        th, h("div", { class: "vb" }, h("div", { class: "galName" }, vt, pen), dots(p), window.clypJob ? window.clypJob.el(p.id) : null, h("div", { class: "galAct" }, pill)));
      var mb = h("button", { class: "cmBtn", "aria-label": T("More for this video"), onclick: function (e) { e.stopPropagation(); if (window.auraiCardMenu) window.auraiCardMenu(c, p); } }, "⋯");
      th.append(mb);
      return c;
    }
    window.addEventListener("aurai-list", function onList() { if (!live(g, "gallery")) return window.removeEventListener("aurai-list", onList); load(); });
    load();
  }

  // ================================================================ Sort footage
  var FOLDER_ORDER = ["Talking head", "B-roll", "Photos", "Screenshots", "Screen recordings", "Music", "Sounds", "Voice notes", "Other files", "Duplicates"];
  // the card's remove / put back buttons (stroke icons, coloured by the page)
  var TRASH = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/></svg>';
  var UNDO = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg>';
  var FOLDER_ICON = { "Talking head": "face", "B-roll": "library", Photos: "carousels", Screenshots: "results", "Screen recordings": "results", Music: "music", Sounds: "music", "Voice notes": "music", "Other files": "sort", Duplicates: "sort" };
  // Sorts that aren't finished, each with a button that carries it on (the owner 2026-11-26: "if its not being sorted/error/not
  // done, make sure it show on the dashboard and add an icon when i can command to keep/continue working on them").
  // On the Videos page (window.clypSortTodo, from aurai-frame.js) and in Sort footage's Recent list.
  var PLAY = '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13l11-6.5z"/></svg>';
  var AGAIN = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.6-5.9"/><path d="M20 4v5h-5"/></svg>';
  var OPEN = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>';
  function todoState(x) {
    if (x.status === "scanning" || x.status === "writing") return { k: "run", say: T("Sorting now") };
    if (x.re) return { k: "run", say: T("Checking again · {a} of {b}", { a: x.re.done, b: x.re.total }) };
    if (x.status === "review") return { k: "review", say: x.unseen ? T("Ready to check · {n} not checked yet", { n: x.unseen }) : T("Ready to check · not sorted yet") };
    if (x.status === "failed") return { k: "stop", say: T("Didn't finish") };
    if (x.status === "stopped") return { k: "stop", say: T("Stopped") };
    return null;
  }
  // Remove (the owner 2026-12-15): off the list and out of Claude's picks; the footage itself is never deleted (sort-api.js forget)
  var BIN = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>';
  function forgetBtn(x, name, gone) {
    return h("button", { type: "button", class: "btn quiet sm srtForget", title: T("Remove from the list"), "aria-label": T("Remove from the list"), html: BIN, onclick: function (ev) {
      ev.preventDefault(); ev.stopPropagation();
      if (!confirm(T("Remove {name} from the list? Claude stops using its clips in your edits. Your footage and the sorted folder stay on your Mac.", { name: name }))) return;
      var b = ev.currentTarget; b.disabled = true;
      api("/aurai/sort/" + x.id + "/forget", { method: "POST", body: {} }).then(function () { toast(T("Removed from the list")); gone(); })
        .catch(function (er) { b.disabled = false; toast(er.message, 7000); });
    } });
  }
  // the client workspace this page is in (?cfClient=<slug>): Sort footage shows and makes only that client's folders
  var sortClient = function () { var c = new URLSearchParams(location.search).get("cfClient") || ""; return /^[a-z0-9-]{1,60}$/.test(c) ? c : ""; };
  var sortList = function () { var c = sortClient(); return "/aurai/sort" + (c ? "?client=" + encodeURIComponent(c) : ""); };
  function sortTodo(box, list, after) {
    box.innerHTML = "";
    var rows = list.filter(function (x) { return x.total && todoState(x); });
    if (!rows.length) { box.classList.add("hidden"); return 0; }
    box.classList.remove("hidden");
    box.append(h("div", { class: "srtTodoH" }, h("i", { html: icon("sort", 18), "aria-hidden": "true" }), h("b", {}, T("Footage not sorted yet")), h("span", { class: "srtGn" }, String(rows.length))));
    rows.forEach(function (x) {
      var st = todoState(x), name = (x.folder || "").split("/").pop() || T("Drive folder"), href = "#/sort/" + x.id;
      var act = function (u, label) {
        return function (ev) {
          var b = ev.currentTarget; b.disabled = true;
          api("/aurai/sort/" + x.id + "/" + u, { method: "POST", body: {} }).then(function () { toast(T(label)); location.hash = href; })
            .catch(function (er) { b.disabled = false; toast(er.message, 7000); });
        };
      };
      var btns = h("div", { class: "srtTodoB" });
      if (st.k === "stop") btns.append(h("button", { type: "button", class: "btn sm primary srtTodoGo", title: T("Carry on sorting"), onclick: act("resume", "Carrying on") }, h("i", { html: PLAY }), T("Continue")));
      if (st.k === "review" && x.unseen) btns.append(h("button", { type: "button", class: "btn quiet sm", title: T("Check them again"), "aria-label": T("Check them again"), onclick: act("recheck", "Checking them again") }, h("i", { html: AGAIN })));
      if (st.k !== "stop") btns.append(h("a", { class: "btn sm" + (st.k === "review" ? " primary srtTodoGo" : " quiet"), href: href }, T(st.k === "review" ? "Check and sort" : "Open"), h("i", { html: OPEN })));
      var row;
      if (st.k !== "run") btns.append(forgetBtn(x, name, function () { row.remove(); var n = box.querySelectorAll(".srtTodoR").length, c = box.querySelector(".srtGn"); if (c) c.textContent = String(n); if (!n) box.classList.add("hidden"); }));
      box.append(row = h("div", { class: "srtTodoR k-" + st.k },
        h("span", { class: "srtTodoDot", "aria-hidden": "true" }),
        h("a", { class: "srtTodoN", href: href }, h("b", { class: "notr" }, name),
          h("small", {}, st.say + " · " + T("{n} files", { n: x.total }) + (x.why ? " · " + T(x.why) : ""))),
        btns));
    });
    if (after) after(rows.length);
    return rows.length;
  }
  window.clypSortTodo = function (box) {
    api(sortList()).then(function (r) { if (box.isConnected) sortTodo(box, (r && r.recent) || []); }).catch(function () {});
  };
  var SORT_ID = "", SET = { folder: "", ai: true, own: false, custom: "", library: true, drive: "download" };
  function sortPage(v, g) {
    var m = location.hash.match(/^#\/sort\/(s[a-z0-9]+)/), id = m ? m[1] : "";
    var w = h("div", { class: "wrap srt" });
    var head = h("div", { class: "srtHead" }, h("h1", {}, T("Sort footage")));
    if (id) head.append(h("button", { type: "button", class: "btn quiet sm", onclick: function () { location.hash = "#/sort"; } }, T("Sort another folder")));
    w.append(head); v.append(w);
    if (id) return liveView(w, id, g);
    setupView(w, g);
  }
  function setupView(w, g) {
    var count = h("small", { class: "srtCount" }, "");
    var path = h("input", { class: "srtPath", value: SET.folder, placeholder: T("Paste a folder's path or a Google Drive link"), "aria-label": T("Folder path or Drive link"), oninput: function () { SET.folder = path.value; recount(); } });
    var choose = h("button", { type: "button", class: "btn", onclick: function () {
      choose.disabled = true;
      api("/aurai/sort/pick", { method: "POST", body: {} }).then(function (r) { if (r.folder) { path.value = SET.folder = r.folder; recount(); } }).catch(function (e) { toast(e.message, 6000); }).then(function () { choose.disabled = false; });
    } }, T("Choose folder"));
    // One panel (the owner 2026-11-09: "remove this specific bar and instead just combine it with that motion bar, make it
    // simple and cool"): the motion demo IS the drop zone; the title sits on top, the path and Scan it in a bar below.
    var drop = h("div", { class: "srtPanel" }), head = h("div", { class: "srtPHead" }, h("b", {}, T("Drop a messy folder here")), count);
    drop.ondragover = function (e) { e.preventDefault(); drop.classList.add("over"); };
    drop.ondragleave = function (e) { if (!drop.contains(e.relatedTarget)) drop.classList.remove("over"); };
    drop.ondrop = function (e) {
      e.preventDefault(); drop.classList.remove("over");
      var it = e.dataTransfer.items && e.dataTransfer.items[0], en = it && it.webkitGetAsEntry && it.webkitGetAsEntry();
      if (!en) return; if (!en.isDirectory) return toast(T("Drop a folder, not a file"));
      api("/aurai/sort/find?name=" + encodeURIComponent(en.name)).then(function (r) {
        if (r.found && r.found[0]) { path.value = SET.folder = r.found[0]; recount(); } else toast(T("Couldn't find “{name}”. Paste its path instead.", { name: en.name }), 6000);
      });
    };
    // a Drive link: download it first (most accurate) or just scan Drive's previews (nothing downloaded): the user's choice.
    // Named in the owner's words (2026-11-26: "give me 2 option which is download them and sort them out or just screenshot
    // study"): only downloaded clips can be played on the cards; a screenshot study shows each clip's picture.
    var modeBtn = function (k, label, hint) {
      var b = h("button", { type: "button", role: "radio", class: "srtMode" + (SET.drive === k ? " on" : ""), "aria-checked": SET.drive === k ? "true" : "false", onclick: function () {
        SET.drive = k; Array.prototype.forEach.call(modes.children, function (x) { var on = x === b; x.classList.toggle("on", on); x.setAttribute("aria-checked", on ? "true" : "false"); });
      } }, h("i", {}), h("span", {}, h("b", {}, T(label)), h("small", {}, T(hint))));
      return b;
    };
    var modes = h("div", { class: "srtModes hidden", role: "radiogroup", "aria-label": T("How to sort a Drive folder") },
      modeBtn("download", "Download and sort", "Most accurate: Claude watches every clip, and you can play each one here. The files are saved in your Clyp library."),
      modeBtn("scan", "Screenshot study", "Nothing is downloaded: Claude studies a picture of each file from Drive, so the cards show pictures only. A clip comes down only when an edit uses it."));
    var rt;
    function recount() {
      clearTimeout(rt); count.textContent = ""; count.className = "srtCount"; goBig.classList.add("hidden"); modes.classList.toggle("hidden", !/drive\.google\.com/.test(SET.folder));
      if (!SET.folder.trim()) return;
      rt = setTimeout(function () {
        api("/aurai/sort/count?folder=" + encodeURIComponent(SET.folder.trim())).then(function (c) {
          count.textContent = (c.link ? T("On Drive: “{name}”", { name: c.folder }) + " · " : "") + T("{n} files · {v} videos · {p} photos · {a} sounds", { n: c.files.toLocaleString(), v: c.videos, p: c.photos, a: c.audio });
          goBig.classList.toggle("hidden", c.videos + c.photos <= 60); modes.classList.toggle("hidden", !c.link);
        }).catch(function (e) { count.textContent = e.message; count.className = "srtCount err"; });
      }, 400);
    }
    // The three options as plain switches, each saying what it does (the owner: the old chips "look confusing")
    var tog = function (k, label, hint) {
      var b = h("button", { type: "button", role: "switch", class: "srtTog" + (SET[k] ? " on" : ""), "aria-checked": SET[k] ? "true" : "false", onclick: function () {
        SET[k] = !SET[k]; b.classList.toggle("on", SET[k]); b.setAttribute("aria-checked", SET[k] ? "true" : "false"); if (k === "own") { ownIn.classList.toggle("hidden", !SET.own); if (SET.own) ownIn.focus(); }
      } }, h("i", {}), h("span", {}, h("b", {}, T(label)), h("small", {}, T(hint))));
      return b;
    };
    var ownIn = h("input", { class: "srtOwn" + (SET.own ? "" : " hidden"), value: SET.custom, placeholder: T("Training, Matches, Behind the scenes"), oninput: function () { SET.custom = ownIn.value; } });
    var opts = h("div", { class: "srtOpts" }, tog("ai", "Rename with Claude", "Each file gets a clear name from what's in it"),
      tog("library", "Save B-roll for edits", "Claude can use these clips in your edits"), tog("own", "My own folders", "Sort into folders you name"), ownIn);
    var start = function (limit) {
      if (!SET.folder.trim()) { toast(T("Pick a folder first")); return; }
      api("/aurai/sort/start", { method: "POST", body: { folder: SET.folder.trim(), ai: SET.ai, folders: SET.own ? SET.custom : "", library: SET.library, drive: SET.drive, limit: limit || 0, client: sortClient() } })
        .then(function (r) { location.hash = "#/sort/" + r.id; }).catch(function (e) { toast(e.message, 7000); });
    };
    var goBig = h("button", { type: "button", class: "btn quiet hidden", onclick: function () { start(30); } }, T("Try the first 30"));
    var go = h("div", { class: "srtBar" }, path, choose, goBig, h("button", { type: "button", class: "btn primary", onclick: function () { start(0); } }, T("Scan it")));
    path.onkeydown = function (e) { if (e.key === "Enter") start(0); };
    drop.append(head);
    sortDemo(drop, g);
    drop.append(modes, go);
    w.append(drop, opts);
    var rec = h("div", { class: "srtRecent" }); w.append(rec);
    api(sortList()).then(function (r) {
      if (!live(g, "sort")) return;
      if (r.current) { location.hash = "#/sort/" + r.current; return; }
      var list = (r.recent || []).filter(function (x) { return x.total; });
      if (!list.length) return;
      // the unfinished ones first, each with its continue button; the finished ones stay as plain links
      var todo = h("div", { class: "srtTodo" }); rec.append(todo); sortTodo(todo, list);
      list = list.filter(function (x) { return !todoState(x); });
      if (!list.length) return;
      rec.append(h("h3", {}, T("Recent")));
      // In use (the owner 2026-12-13: "make the in use icon so that we can tell claude to use this or that folder when editing"): each
      // sorted folder in the B-roll library has a switch; one that's off is left out of the picture search (sort-api.js setInUse)
      if (list.some(function (x) { return x.use != null; })) rec.append(h("p", { class: "srtUseNote" }, T("Claude only uses the sorted folders that are in use. Switch one off to keep its clips out of your edits.")));
      list.forEach(function (x) {
        var card = h("a", { class: "srtRec", href: "#/sort/" + x.id }, h("b", {}, x.folder.split("/").pop()), h("small", { class: "notr" }, T(x.status === "done" ? "Sorted" : x.status === "review" ? "Ready to check" : "Stopped") + " · " + T("{n} files", { n: x.total })));
        var wrap = h("div", { class: "srtRecW" }), nm = x.folder.split("/").pop();
        var del = forgetBtn(x, nm, function () { wrap.remove(); });
        if (x.use == null) { wrap.append(card, h("div", { class: "srtRecA" }, del)); rec.append(wrap); return; }
        var on = !!x.use, btn = h("button", { type: "button" });
        var show = function () { btn.className = "srtUse" + (on ? " on" : ""); btn.setAttribute("aria-pressed", String(on)); btn.title = T(on ? "Claude can use these clips. Click to switch off." : "Claude won't use these clips. Click to switch on."); btn.textContent = on ? "✓ " + T("In use") : T("Not in use"); };
        show();
        btn.onclick = function () {
          btn.disabled = true;
          api("/aurai/sort/" + x.id + "/use", { method: "POST", body: { on: !on } }).then(function (r) { on = !!r.use; show(); toast(T(on ? "Claude can use this folder in your edits" : "Claude won't use this folder in your edits")); })
            .catch(function (e) { toast(e.message, 6000); }).then(function () { btn.disabled = false; });
        };
        wrap.append(card, h("div", { class: "srtRecA" }, btn, del)); rec.append(wrap);
      });
    }).catch(function () {});
    if (SET.folder) recount();
  }
  // The setup page's demo (the owner 2026-11-09: "i want this to show like cool motion like yanny", neat and clean, our own):
  // a quiet loop of the live view's motion with made-up tiles (never real files). The film reel spins, tiles drift in
  // and settle on even rings that turn slowly, folder cards open and the tiles arc out of the wheel into them while the
  // counts tick up, a calm beat, then it starts again. No words beyond the folder names.
  // Runs on WAAPI + CSS only (keeps going in a background pane where rAF stops): every position is a CSS variable set
  // here, and the animations move only a few registered numbers (--kin, --kout, --split, --sp, --rs, --n), so a resize
  // just rewrites the variables. Reduced motion gets one still frame.
  var DEMO_L = 12000;
  var DEMO_REEL = '<svg viewBox="0 0 120 120" aria-hidden="true"><circle class="r0" cx="60" cy="60" r="52"/><circle class="r1" cx="60" cy="60" r="41"/>' +
    [0, 72, 144, 216, 288].map(function (d) { var a = (d - 90) * Math.PI / 180; return '<circle class="r2" cx="' + (60 + Math.cos(a) * 26).toFixed(1) + '" cy="' + (60 + Math.sin(a) * 26).toFixed(1) + '" r="11"/>'; }).join("") +
    '<circle class="r3" cx="60" cy="60" r="8"/></svg>';
  function sortDemo(w, g) {
    var calm = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
    var FOLD = [["B-roll", "video", 16], ["Photos", "photo", 14], ["Screenshots", "shot", 10], ["Music", "music", 8]];
    var RINGS = [[10, 1.5, 1], [16, 2.5, -1], [22, 3.5, 1]];   // tiles, radius (in gaps), turn direction
    var stage = h("div", { class: "sdStage", "aria-hidden": "true" });
    var layer = h("div", { class: "sdLayer" }), cardsBox = h("div", { class: "sdCards" }), tilesBox = h("div", { class: "sdTiles" });
    var hub = h("div", { class: "sdHub" }, h("i", { class: "sdPulse" }), h("div", { class: "sdReel", html: DEMO_REEL }));
    layer.append(cardsBox, hub, tilesBox); stage.append(layer); w.append(stage);
    var rnd = function (n) { var x = Math.sin(n * 9301 + 49297) * 233280; return x - Math.floor(x); };
    // the folder cards: the live view's own card look, with an empty slot for every tile that will land in it
    var cards = FOLD.map(function (f) {
      var slots = h("div", { class: "srtFCm sdSlots" }), n = h("span", { class: "srtFCn sdN" });
      for (var i = 0; i < f[2]; i++) slots.append(h("span", { class: "sdSlot" }));
      var el = h("div", { class: "srtFC sdCard" }, h("div", { class: "srtFCh" }, h("i", { html: icon(FOLDER_ICON[f[0]] || "sort", 18) }), h("b", {}, T(f[0])), n), slots);
      cardsBox.append(el);
      return { el: el, n: n, slots: slots.children, kind: f[1], arrive: [] };
    });
    // the tiles, ring by ring from the middle out; each one already knows its folder (mixed round the rings)
    var pool = [];
    cards.forEach(function (c, ci) { for (var i = 0; i < c.slots.length; i++) pool.push({ c: ci, s: i }); });
    pool.sort(function (a, b) { return rnd(a.c * 37 + a.s * 11 + 3) - rnd(b.c * 37 + b.s * 11 + 3); });
    var tiles = [], k = 0;
    RINGS.forEach(function (rg, ri) {
      for (var i = 0; i < rg[0]; i++, k++) {
        var p = pool[k], c = cards[p.c];
        var el = h("div", { class: "sdT k-" + c.kind + (rnd(k + 5) > .5 ? " v1" : "") });
        tilesBox.append(el);
        tiles.push({ el: el, ring: ri, i: i, a0: (i / rg[0]) * 360 + ri * 17, r: rg[1], dir: rg[2], card: c, k: k });
      }
    });
    // timing: tiles come in from the middle ring outwards, leave from the outside in (the wheel empties neatly)
    var tIn = function (t) { return 1300 + t.k * 34 + rnd(t.k + 9) * 60; };
    var leaveOrder = tiles.slice().sort(function (a, b) { return b.ring - a.ring || a.i - b.i; });
    leaveOrder.forEach(function (t, i) { t.out = 4900 + i * 98; t.slot = t.card.slots[t.card.arrive.length]; t.card.arrive.push(t.out + 700); });   // each card fills in order
    var off = function (el) { var x = 0, y = 0; while (el && el !== stage) { x += el.offsetLeft; y += el.offsetTop; el = el.offsetParent; } return { x: x, y: y }; };
    function layout() {
      var W = stage.clientWidth, H = stage.clientHeight; if (!W || !H) return;
      var cb = off(cardsBox), cw = cardsBox.offsetWidth, ch = cardsBox.offsetHeight, phone = cw > W * .7;
      var g0 = Math.min(46, (Math.min(W, H) / 2 - 14) / 3.95), ts = Math.round(g0 * .78);
      var px = phone ? W / 2 : cb.x + cw + (W - cb.x - cw) / 2, py = phone ? cb.y + ch + (H - cb.y - ch) / 2 : H / 2;
      var avail = phone ? Math.min(W, H - cb.y - ch) / 2 - 6 : Math.min(W - cb.x - cw, H) / 2 - 14;
      var ms = cards[0].slots[0].offsetWidth || 22;
      var set = function (el, o) { for (var q in o) el.style.setProperty(q, o[q]); };
      set(stage, { "--wx0": W / 2 + "px", "--wy0": H / 2 + "px", "--wx1": px + "px", "--wy1": py + "px", "--wr1": Math.min(1, avail / (g0 * 3.95)).toFixed(3), "--ts": ts + "px", "--hub": Math.round(g0 * 1.55) + "px" });
      var D = Math.max(W, H) * .72;
      tiles.forEach(function (t) {
        var s = off(t.slot), a = rnd(t.k + 21) * Math.PI * 2;
        set(t.el, { "--a0": t.a0 + "deg", "--r": (t.r * g0).toFixed(1) + "px", "--dir": t.dir, "--sx": (W / 2 + Math.cos(a) * D).toFixed(1) + "px", "--sy": (H / 2 + Math.sin(a) * D).toFixed(1) + "px",
          "--cx": (s.x + ms / 2).toFixed(1) + "px", "--cy": (s.y + ms / 2).toFixed(1) + "px", "--sm": (ms / ts).toFixed(3), "--lift": Math.round(30 + Math.abs(s.x - px) * .12) + "px" });
      });
    }
    layout();
    var ro = window.ResizeObserver ? new ResizeObserver(layout) : null; if (ro) ro.observe(stage);
    if (calm || !stage.animate) {   // one still frame: cards part filled, the rest still on the wheel
      stage.classList.add("still");
      tiles.forEach(function (t) { var landed = t.ring > 0 && t.k % 3 !== 0; t.el.style.setProperty("--kout", landed ? 1 : 0); if (landed) t.card.done = (t.card.done || 0) + 1; });
      cards.forEach(function (c) { c.n.style.setProperty("--n", c.done || 0); });
      return;
    }
    var o = function (t) { return Math.min(1, Math.max(0, t / DEMO_L)); }, anims = [];
    var run = function (el, frames) { var a = el.animate(frames, { duration: DEMO_L, iterations: Infinity }); anims.push(a); return a; };
    var SOFT = "cubic-bezier(.2,.8,.2,1)", ARC = "cubic-bezier(.45,0,.2,1)", EASE = "cubic-bezier(.65,0,.35,1)";
    run(layer, [{ offset: 0, opacity: 0 }, { offset: o(450), opacity: 1 }, { offset: o(11300), opacity: 1 }, { offset: o(11900), opacity: 0 }, { offset: 1, opacity: 0 }]);
    run(stage, [{ offset: 0, "--sp": "0deg" }, { offset: 1, "--sp": "70deg" }]);
    run(stage, [{ offset: 0, "--split": 0 }, { offset: o(3900), "--split": 0, easing: EASE }, { offset: o(4750), "--split": 1 }, { offset: 1, "--split": 1 }]);
    var reel = hub.querySelector(".sdReel");
    run(hub, [{ offset: 0, "--rs": 1.6 }, { offset: o(1250), "--rs": 1.6, easing: EASE }, { offset: o(1900), "--rs": 1 }, { offset: o(10250), "--rs": 1, easing: "ease-out" },
      { offset: o(10550), "--rs": 1.16, easing: "ease-in-out" }, { offset: o(10950), "--rs": 1 }, { offset: 1, "--rs": 1 }]);
    run(reel, [{ offset: 0, transform: "rotate(0deg)" }, { offset: o(1900), transform: "rotate(430deg)" }, { offset: 1, transform: "rotate(790deg)" }]);
    run(hub.querySelector(".sdPulse"), [{ offset: 0, opacity: 0, transform: "scale(.7)" }, { offset: o(10350), opacity: 0, transform: "scale(.7)" }, { offset: o(10500), opacity: .7, transform: "scale(.9)" },
      { offset: o(11300), opacity: 0, transform: "scale(2.6)" }, { offset: 1, opacity: 0, transform: "scale(2.6)" }]);
    cards.forEach(function (c, i) {
      var t0 = 4050 + i * 110, tf = 10300 + i * 90, hid = { opacity: 0, transform: "translateY(10px) scale(.94)" };
      run(c.el, [Object.assign({ offset: 0 }, hid), Object.assign({ offset: o(t0), easing: SOFT }, hid), { offset: o(t0 + 500), opacity: 1, transform: "none" },
        { offset: o(tf), opacity: 1, transform: "none", easing: "ease-out" }, { offset: o(tf + 220), opacity: 1, transform: "translateY(-4px)", easing: "ease-in" }, { offset: o(tf + 480), opacity: 1, transform: "none" }, { offset: 1, opacity: 1, transform: "none" }]);
      var nf = [{ offset: 0, "--n": 0, easing: "step-end" }];
      c.arrive.sort(function (a, b) { return a - b; }).forEach(function (t, j) { nf.push({ offset: o(t), "--n": j + 1, easing: "step-end" }); });
      nf.push({ offset: 1, "--n": c.arrive.length }); run(c.n, nf);
    });
    tiles.forEach(function (t) {
      var a = tIn(t);
      run(t.el, [{ offset: 0, "--kin": 1 }, { offset: o(a), "--kin": 1, easing: SOFT }, { offset: o(a + 950), "--kin": 0 }, { offset: 1, "--kin": 0 }]);
      run(t.el, [{ offset: 0, "--kout": 0 }, { offset: o(t.out), "--kout": 0, easing: ARC }, { offset: o(t.out + 700), "--kout": 1 }, { offset: 1, "--kout": 1 }]);
    });
    // stop when the page goes (a slow check: timers are fine throttled, the motion itself needs none)
    var dog = setInterval(function () {
      if (live(g, "sort") && stage.isConnected) return;
      clearInterval(dog); anims.forEach(function (a) { a.cancel(); }); if (ro) ro.disconnect();
    }, 2000);
  }
  var short = function (f) { return String(f || "").split("/").pop(); };
  // The live view (the owner 2026-11-09, after Yanny Studio's sorting reel: "design the motion sorting design like this", then
  // "make that spinning wheel effect like yanny, and make it look more neat and clean ... avoid those mess look"):
  // a petal spinner while it gets ready, then every file settles into one neat wheel of tiles that turns slowly (tiles
  // stay upright, on even rings); as Claude plans each one, folder cards open on the left and the tile lifts out of the
  // wheel into its card, the wheel closing up behind it; then a big "N files. Planned." and the plan to check.
  var MAXT = 220, MAXMINI = 14;
  function liveView(w, id, g) {
    var j = null, es = null, raf = 0, edits = {}, built = false, tiles = {}, order = [], cards = {}, nCards = 0, shown = {}, sawScan = false, finale = false;
    // colour grade of the sorted folder's log clips (log_grade.py folder): its .colour-grade.json, polled while it runs
    var GR = null, grT = 0, grAsked = false;
    function gradeLoad() {
      clearTimeout(grT);
      api("/aurai/sort/" + id + "/grade").then(function (g) { GR = g; draw(); if (g.status === "running" && live(g0, "sort")) grT = setTimeout(gradeLoad, 3000); }).catch(function () {});
    }
    var g0 = g;
    // the plan's cards: how many show per folder before "Show all", the folders opened, and the creator's moves and names
    var SHOWN = 12, openG = {}, pick = "";
    // one category at a time, picked from the tabs at the top (the owner 2026-11-26: "instead of dragging down, make a category
    // and i will click it from top so i dont need to drag down alot")
    function show(f) {
      pick = f; draw();
      var at = table.querySelector(".srtTabsAt");
      if (at && at.getBoundingClientRect().top < 0) at.scrollIntoView({ behavior: "auto", block: "start" });
    }
    var unseen = function (it) { return it.folder === "Couldn't check"; };
    var folderOf = function (it) { var e = edits[it.n]; return e && e.folder ? e.folder : it.folder; };
    var nameOf = function (it) { var e = edits[it.n]; return e && e.file != null ? e.file : it.file || ""; };
    var len = function (d) { return d >= 60 ? Math.floor(d / 60) + ":" + String(Math.round(d % 60)).padStart(2, "0") : Math.round(d) + "s"; };
    // "Don't use this clip" / Put back: shown at once, then saved (sort-api.js removeClips)
    function setOff(ns, off) {
      if (!j || !ns.length) return;
      ns.forEach(function (n) { var it = j.items[n]; if (it && !(isDone() && !off && it.offAtSort)) { if (off) it.off = true; else delete it.off; } });
      relandAll(); draw();
      api("/aurai/sort/" + id + "/remove", { method: "POST", body: { ns: ns, off: off } }).then(function (r) {
        if (ns.length > 1 || off) toast(off ? T(ns.length > 1 ? "{n} clips removed. Claude won't use them." : "Removed. Claude won't use this clip.", { n: ns.length }) : T("Put back."), 3000);
      }).catch(function (er) { toast(er.message, 7000); ns.forEach(function (n) { var it = j.items[n]; if (it) { if (off) delete it.off; else it.off = true; } }); relandAll(); draw(); });
    }
    var isDone = function () { return j && j.status === "done"; };
    // the folder cards up top count what's kept: rebuilt when clips move, are checked again, or are removed
    var relT = 0; function relandSoon() { if (!relT) relT = setTimeout(function () { relT = 0; relandAll(); draw(); }, 400); }
    function relandAll() {
      if (!j) return; cardsBox.innerHTML = ""; cards = {}; nCards = 0; shown = {};
      j.items.forEach(function (it) { if (it.folder) land(it, false); });
    }
    var calm = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
    var title = h("h2", { class: "srtTitle" }), chip = h("span", { class: "srtChip" }, h("i", {}), h("span", {}, ""));
    var stats = h("div", { class: "srtStats2" });
    // AURAi's own spinner (the owner: "change the spinning icon to new so it doesn't look copied"): a cartoon film reel
    var petals = h("div", { class: "srtLoad", "aria-hidden": "true" }, h("div", { class: "srtReel sdReel", html: DEMO_REEL }), h("div", { class: "srtStrip" }, h("i", {}), h("i", {}), h("i", {}), h("i", {})));
    var wheel = h("div", { class: "srtWheel" });
    // the live preview (the owner: "show the real live preview of those footage so they can see how we do it"): the file Claude
    // is looking at or naming right now plays in the middle of the wheel, with what it's becoming under it
    var nowMedia = h("div", { class: "srtNowM" }), nowName = h("b", { class: "notr" }), nowWhat = h("small", {});
    var now = h("div", { class: "srtNow" }, nowMedia, h("div", { class: "srtNowT" }, nowWhat, nowName));
    var cardsBox = h("div", { class: "srtCards2" }), pile = h("div", { class: "srtPile" }, petals, wheel, now, h("span", { class: "srtMessLbl" }, T("a total mess")));
    var over = h("div", { class: "srtOver" });
    var stage = h("div", { class: "srtStage" }, cardsBox, pile, over);
    var table = h("div", { class: "srtTable" }), foot = h("div", { class: "srtFoot" });
    // how far along it is, in the window's own bar (the owner 2026-12-13: "show progress / percent status on all the clyp process. rn its
    // just showing loop motion"): files done of the total, the percent, a thin bar, and the time left from this run's own pace
    var prTxt = h("span", { class: "srtPrT" }), prBar = h("div", { class: "srtPrB" }, h("i", {}));
    var win = h("div", { class: "srtWin" }, h("div", { class: "srtWinBar" }, h("i", { "aria-hidden": "true" }), h("i", { "aria-hidden": "true" }), h("i", { "aria-hidden": "true" }), h("span", {}, T("Sort my footage")), prTxt, prBar), stage);
    w.append(h("div", { class: "srtTop" }, title, chip), stats, win, table, foot);
    var statEls = {};
    [["total", "Total files"], ["videos", "Videos"], ["photos", "Photos"], ["folders", "Folders created"], ["dups", "Duplicates found"]].forEach(function (s) {
      var b = h("b", {}, "0"); statEls[s[0]] = { b: b, v: 0 }; stats.append(h("div", { class: "srtS2 " + s[0] }, h("span", {}, T(s[1])), b));
    });
    var soon = function (f) { var done = false, go = function (t) { if (!done) { done = true; f(t || performance.now()); } }; requestAnimationFrame(go); setTimeout(go, 40); };
    function tick(k, to) {
      var s = statEls[k]; if (!s || s.v === to) return; var from = s.v, t0 = performance.now(); s.v = to;
      (function step() { var p = Math.min(1, (performance.now() - t0) / 600); s.b.textContent = Math.round(from + (to - from) * (1 - Math.pow(1 - p, 3))).toLocaleString(); if (p < 1) soon(step); })();
    }
    var rel = function (el) { var a = el.getBoundingClientRect(), s = stage.getBoundingClientRect(); return { x: a.left - s.left, y: a.top - s.top, w: a.width, h: a.height }; };
    var rnd = function (n) { var x = Math.sin(n * 9301 + 49297) * 233280; return x - Math.floor(x); };
    // the ball (the owner 2026-11-09, Yanny's sorting screen: "when we start sorting i want it to turn out like yanny so they can
    // see we sort their footage out"): their real thumbnails packed into one dense round pile (a sunflower spiral, so it
    // stays round at any count), each tilted a little and overlapping its neighbours; the pile turns slowly and closes up
    // as files fly out into their folders
    var TS = 40, SP = 20;
    function sizeFor(n) {
      var R = Math.max(80, Math.min(pile.clientWidth, pile.clientHeight) * .45);
      SP = R / Math.sqrt(Math.max(1, n) + .5); TS = Math.round(Math.max(22, Math.min(64, SP * 2.05)));
      wheel.style.setProperty("--ts", TS + "px"); pile.style.setProperty("--now", Math.round(Math.max(90, Math.min(170, R * .62))) + "px");
    }
    function slot(i) { var r = SP * Math.sqrt(i + .5), a = i * 2.39996; return { x: Math.cos(a) * r, y: Math.sin(a) * r }; }
    function place(t, i) { var p = slot(i); t.el.style.left = (p.x - TS / 2) + "px"; t.el.style.top = (p.y - TS / 2) + "px"; }
    function repack() { sizeFor(order.length); order.forEach(function (n, i) { place(tiles[n], i); }); }
    var packT = 0; function repackSoon() { if (!packT) packT = setTimeout(function () { packT = 0; repack(); }, 220); }
    function build() {
      if (built || !j || !j.items.length) return; built = true; pile.classList.add("full");
      var list = j.items.slice(0, MAXT); sizeFor(list.length);
      list.forEach(function (it, i) {
        var t = { el: h("div", { class: "srtTile k-" + it.kind }) };
        t.el.style.setProperty("--tilt", ((rnd(it.n + 3) - .5) * 30).toFixed(1) + "deg");
        if (it.thumb) t.el.style.backgroundImage = "url(/aurai/sort/" + id + "/th/" + it.n + ")";
        tiles[it.n] = t; order.push(it.n); place(t, i); wheel.append(t.el);
        if (calm || sawScan === "late") return;
        // collecting: each file drifts in from outside the wheel to its own place on it
        var a = rnd(it.n + 11) * Math.PI * 2, d = Math.max(pile.clientWidth, pile.clientHeight) * .9;
        t.el.style.transition = "none"; t.el.style.opacity = "0"; t.el.style.translate = (Math.cos(a) * d) + "px " + (Math.sin(a) * d) + "px"; t.el.style.scale = ".5";
        setTimeout(function () { t.el.style.transition = ""; t.el.style.transitionDelay = (i * 8) + "ms"; t.el.style.opacity = ""; t.el.style.translate = ""; t.el.style.scale = "";
          setTimeout(function () { t.el.style.transitionDelay = ""; }, 1400 + i * 8); }, 40);
      });
    }
    var ro = window.ResizeObserver ? new ResizeObserver(function () { if (built) repack(); }) : null; if (ro) ro.observe(pile);
    function thumb(n) { var t = tiles[n]; if (t) t.el.style.backgroundImage = "url(/aurai/sort/" + id + "/th/" + n + ")"; }
    var nowN = -1, nowNext = null, nowT = 0, flip = 0;
    function showNow(n, what, name) { nowNext = { n: n, what: what, name: name }; if (!nowT) nowT = setTimeout(swapNow, 0); }
    function swapNow() {
      var x = nowNext; nowNext = null; if (!x || !j || !j.items[x.n]) { nowT = 0; return; }
      var it = j.items[x.n]; nowT = setTimeout(function () { nowT = 0; if (nowNext) swapNow(); }, 1600);   // one file at a time, long enough to see
      now.classList.add("on"); nowWhat.textContent = x.what; clearInterval(flip);
      if (nowN !== x.n) {
        nowN = x.n; nowMedia.innerHTML = "";
        var base = "/aurai/sort/" + id;
        if (it.kind === "video" && !calm && !it.drive) {
          var v = h("video", { muted: true, autoplay: true, loop: true, playsinline: true, preload: "auto", poster: it.thumb ? base + "/th/" + it.n : "" });
          v.muted = true; v.src = base + "/v/" + it.n + "#t=" + Math.min(2, (it.dur || 4) / 3); nowMedia.append(v); v.play().catch(function () {});
          // a clip the browser can't play (or Drive is slow): its own frames, flipped like a flipbook
          v.onerror = function () { flipbook(it); };
        } else if (it.thumb) flipbook(it);
        else nowMedia.append(h("span", { class: "srtNowK k-" + it.kind }));
        now.classList.remove("pop"); void now.offsetWidth; now.classList.add("pop");
      }
      type(nowName, x.name || short(it.rel));
    }
    function flipbook(it) {
      nowMedia.innerHTML = ""; var img = h("img", { alt: "", src: "/aurai/sort/" + id + "/th/" + it.n }); nowMedia.append(img);
      if (it.kind !== "video" || it.drive) return; var k = 0;
      flip = setInterval(function () { k = (k + 1) % 3; var nx = new Image(); nx.onload = function () { img.src = nx.src; }; nx.src = "/aurai/sort/" + id + "/fr/" + it.n + "/" + k; }, 700);
    }
    function type(el, txt) {   // the new name writes itself in
      var i = 0; clearInterval(el._t); el.textContent = "";
      el._t = setInterval(function () { i += Math.max(1, Math.round(txt.length / 14)); el.textContent = txt.slice(0, i); if (i >= txt.length) clearInterval(el._t); }, 28);
    }
    function cardFor(folder) {
      if (cards[folder]) return cards[folder];
      var parts = folder.split("/"), topName = parts[0], name = parts[parts.length - 1];
      var n = h("span", { class: "srtFCn" }, "0"), minis = h("div", { class: "srtFCm" });
      // a folder card opens its group in the plan below
      var el = h("div", { class: "srtFC", title: T("Show these clips"), onclick: function () { if (table.querySelector(".srtTabs")) { show(folder); var t = table.querySelector(".srtTabsAt"); if (t) t.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "start" }); } } }, h("div", { class: "srtFCh" }, h("i", { html: icon(FOLDER_ICON[topName] || "sort", 18), "aria-hidden": "true" }), h("b", { class: parts.length > 1 ? "notr" : "" }, parts.length > 1 ? name : T(name)), n), minis);
      cardsBox.append(el); nCards++;
      if (nCards === 1) stage.classList.add("split");
      return cards[folder] = { el: el, n: n, minis: minis, count: 0 };
    }
    function land(it, animate) {
      if (shown[it.n] || it.off) return; shown[it.n] = 1;
      var c = cardFor(folderOf(it)); c.count++; c.n.textContent = c.count;
      var mini = null;
      if (true) {
        while (c.minis.children.length >= MAXMINI) c.minis.firstChild.remove();
        mini = h("span", { class: "srtMini k-" + it.kind }); if (it.thumb) mini.style.backgroundImage = "url(/aurai/sort/" + id + "/th/" + it.n + ")";
        mini.style.setProperty("--tilt", ((rnd(it.n + 7) - .5) * 16).toFixed(1) + "deg");
        c.minis.append(mini);   // shown newest-first, on top (row-reverse)
      }
      var t = tiles[it.n]; delete tiles[it.n];
      if (t) { order.splice(order.indexOf(it.n), 1); repackSoon(); }
      var pop = function () { c.el.classList.remove("pop"); void c.el.offsetWidth; c.el.classList.add("pop"); };
      if (!t) { if (mini) mini.classList.add("in"); return; }
      if (!animate || calm) { t.el.remove(); if (mini) mini.classList.add("in"); return; }
      // lift it out of the turning wheel: a twin takes its exact place on the stage, then arcs into the card
      var a = rel(t.el), fly = h("div", { class: "srtTile srtFly k-" + it.kind });
      fly.style.backgroundImage = t.el.style.backgroundImage; var ts = TS; fly.style.width = fly.style.height = ts + "px"; fly.style.setProperty("--tilt", t.el.style.getPropertyValue("--tilt"));
      t.el.remove(); stage.append(fly);
      if (mini) mini.style.visibility = "hidden";
      // the cards scroll inside the window (Yanny's fixed frame): bring this one into view before the tile flies to it
      var top = c.el.offsetTop, bot = top + c.el.offsetHeight;
      if (top < cardsBox.scrollTop || bot > cardsBox.scrollTop + cardsBox.clientHeight) cardsBox.scrollTop = Math.max(0, bot - cardsBox.clientHeight + 6);
      var to = mini ? rel(mini) : rel(c.el.querySelector(".srtFCn")), sx = a.x + a.w / 2, sy = a.y + a.h / 2, tx = to.x + to.w / 2, ty = to.y + to.h / 2;
      var lift = 30 + Math.abs(tx - sx) * .1, sc = (mini ? mini.offsetWidth : 10) / ts;
      var at = function (x, y, s) { return "translate(" + x + "px," + y + "px) translate(-50%,-50%) scale(" + s + ")"; };
      fly.animate([{ transform: at(sx, sy, 1) }, { transform: at((sx + tx) / 2, Math.min(sy, ty) - lift, 1.12), offset: .5 }, { transform: at(tx, ty, sc) }],
        { duration: 700, easing: "cubic-bezier(.45,0,.2,1)", fill: "forwards" }).finished
        .then(function () { fly.remove(); if (mini) { mini.style.visibility = ""; mini.classList.add("in"); } pop(); }).catch(function () { fly.remove(); });
    }
    var queue = [], qT = 0;
    function enqueue(it) { queue.push(it); if (!qT) qT = setTimeout(next, 0); }
    function next() { var it = queue.shift(); if (!it) { qT = 0; maybeFinale(); return; } land(it, true); qT = setTimeout(next, queue.length > 60 ? 16 : queue.length > 15 ? 50 : 120); }
    function maybeFinale() {
      if (!j || finale || queue.length || !(j.status === "review" || j.status === "done")) return;
      finale = true;
      var settle = function () { stage.classList.add("settled"); };
      if (!sawScan || sawScan === "late" || calm) return settle();
      var secs = Math.max(1, Math.round(((j.scanned || Date.now()) - j.started) / 1000));
      over.innerHTML = ""; over.append(h("div", {}, h("b", {}, T("{n} files.", { n: (j.total || j.items.length).toLocaleString() })), h("span", {}, h("em", {}, T("Planned")), " " + T("in {n} seconds.", { n: secs }))));
      setTimeout(function () { stage.classList.add("finale"); }, 900);
      setTimeout(function () { stage.classList.remove("finale"); settle(); }, 3600);
    }
    // the step it's on as real counts: {k, say, done, total}. The pace is measured from when the count last stood still (a
    // tool warming up or a pause doesn't drag the estimate), and needs 8 s and 2 files of movement before it gives a time left.
    var PR = { k: "", t0: 0, d0: 0 };
    function progNow(scanning, writing, n, planned, dl) {
      if (scanning && dl) return { k: "dl", say: "Downloading from Drive · {n}%", done: dl.done + dl.failed, total: dl.total };
      if (scanning && n && (j.looked || 0) < n) return { k: "look", say: "Looking at your files · {n}%", done: j.looked || 0, total: n };
      if (scanning && n) return { k: "name", say: "Claude is naming them · {n}%", done: planned, total: n };
      if (writing) return { k: "write", say: "Sorting · {n}%", done: j.written || 0, total: Math.max(1, planned) };
      return null;
    }
    var leftTxt = function (sec) { if (sec == null || !isFinite(sec)) return ""; var m = Math.max(1, Math.round(sec / 60)); return m < 90 ? T("About {m} min left", { m: m }) : T("About {h} h left", { h: Math.round(m / 60) }); };
    function progPaint(scanning, writing, n, planned, dl) {
      var p = progNow(scanning, writing, n, planned, dl), on = !!(p && p.total);
      prTxt.parentNode.classList.toggle("prOn", on);
      if (!on) { prTxt.textContent = ""; return; }
      var t = Date.now(); if (PR.k !== p.k || p.done <= PR.d0) PR = { k: p.k, t0: t, d0: p.done };      // (the pace clock starts once files move)
      var pct = Math.max(0, Math.min(100, 100 * p.done / p.total)), dt = t - PR.t0, dd = p.done - PR.d0;
      var left = dt >= 8000 && dd >= 2 ? (p.total - p.done) * dt / dd / 1000 : null;
      prTxt.textContent = [T(p.say, { n: Math.floor(pct) }), p.done.toLocaleString() + " / " + p.total.toLocaleString(), leftTxt(left)].filter(Boolean).join(" · ");
      prBar.firstChild.style.width = Math.max(1, pct).toFixed(1) + "%";
    }
    var draw = function () { if (!raf) raf = requestAnimationFrame(function () { raf = 0; paint(); }); };
    function paint() {
      if (!j || !live(g, "sort")) { if (ro) ro.disconnect(); return; }
      var scanning = j.status === "scanning", writing = j.status === "writing", c = j.counts || {}, n = j.items.length;
      var planned = j.items.filter(function (x) { return x.folder; }).length;
      title.innerHTML = ""; title.append(T(j.status === "done" ? "Sorted" : j.status === "review" ? "Planned" : "Sorting"), " ", h("em", { class: "notr" }, j.link ? (j.name && j.name !== "Drive folder" ? j.name : T("your Drive folder")) : short(j.folder)));
      tick("total", j.all || n); tick("videos", c.videos || 0); tick("photos", c.photos || 0); tick("folders", c.folders || 0); tick("dups", c.dups || 0);
      var dl = j.dl && j.dl.done + j.dl.failed < j.dl.total ? j.dl : null;
      var txt = scanning && !n ? T(j.link ? "Opening your Drive folder…" : "Getting ready…") : scanning && dl ? T("Downloading from Drive · {n}%", { n: Math.round(100 * (dl.done + dl.failed) / Math.max(1, dl.total)) }) : scanning ? ((j.looked || 0) < n ? T("Looking at your files · {n}%", { n: Math.round(100 * (j.looked || 0) / Math.max(1, n)) }) : T("Claude is naming them · {n}%", { n: Math.round(100 * planned / Math.max(1, n)) }))
        : writing ? T("Sorting · {n}%", { n: Math.round(100 * (j.written || 0) / Math.max(1, planned)) }) : j.status === "review" ? T("Ready to check") : j.status === "done" ? T("Sorted") : T("Stopped");
      chip.className = "srtChip" + (scanning || writing ? " on" : j.status === "done" || j.status === "review" ? " ok" : ""); chip.lastChild.textContent = txt;
      progPaint(scanning, writing, n, planned, dl);
      pile.classList.toggle("empty", !order.length && built);
      if (!scanning) { now.classList.remove("on"); clearInterval(flip); var vv = nowMedia.querySelector("video"); if (vv) vv.pause(); }
      table.innerHTML = ""; foot.innerHTML = "";
      if ((j.status === "review" || j.status === "done") && j.dl && j.dl.failed)
        table.append(h("div", { class: "srtNote" }, T("Drive wouldn't let {n} files download right now: Drive limits how often a shared file can be downloaded. They were sorted from their preview picture and stay on Drive.", { n: j.dl.failed })));
      if (j.status === "review" || j.status === "done") {
        var done = j.status === "done";
        // the plan as cards, one group per folder (the owner 2026-11-26: "show them with proper card style with their own related
        // category so the user can see if their footage is sort it out well or not yet, and also remove the clips that they
        // dont want to use so the ai dont take those when editing video ... a clean library, so the client can see it
        // properly"). Every clip is a card with its picture and what Claude saw in it; the ones Clyp couldn't look at sit in
        // their own group first; removed clips leave their folder for "Removed" at the end, and can be put back.
        var rows = j.items.filter(function (it) { return it.folder; });
        var nUn = rows.filter(function (it) { return !it.off && unseen(it); }).length, nOff = rows.filter(function (it) { return it.off; }).length;
        var nDup = rows.filter(function (it) { return !it.off && folderOf(it) === "Duplicates"; }).length, nOk = rows.length - nUn - nOff - nDup;
        table.append(h("div", { class: "srtSum" },
          h("span", { class: "srtSumI ok" }, h("b", {}, String(nOk)), " " + T(done ? "clips in your library" : "clips ready")),
          nUn ? h("button", { type: "button", class: "srtSumI un", onclick: function () { jump("Couldn't check"); } }, h("b", {}, String(nUn)), " " + T("not checked")) : null,
          nDup ? h("button", { type: "button", class: "srtSumI dup", onclick: function () { jump("Duplicates"); } }, h("b", {}, String(nDup)), " " + T("possible duplicates")) : null,
          nOff ? h("button", { type: "button", class: "srtSumI off", onclick: function () { jump("~off"); } }, h("b", {}, String(nOff)), " " + T("removed")) : null,
          h("small", {}, T(done ? "Removed clips aren't used in your edits." : "Removed clips go to a “Not used” folder and stay out of your B-roll library."))));
        if (j.reDone && !j.re) table.append(h("div", { class: "srtNote" }, j.reDone.stopped
          ? T("Checked {n} more clips, then stopped. {m} are still waiting: press Check them again to carry on.", { n: j.reDone.ok, m: j.reDone.left })
          : j.reDone.ok
          ? T("Checked {n} more clips.", { n: j.reDone.ok }) + (j.reDone.left ? " " + T("{n} still couldn't be read: Drive limits how often its pictures can be read, so try again later, or remove them.", { n: j.reDone.left }) : "")
          : T("Clyp still couldn't read them: Drive limits how often its pictures can be read. Try again later, or remove them.")));
        var nPic = rows.filter(function (it) { return it.kind === "video" && it.drive && !it.here; }).length;
        if (j.link && j.drive !== "download" && nPic) table.append(h("div", { class: "srtNote soft" }, T("Screenshot study: {n} clips stay on Drive, so their cards show a picture. To watch them here, sort this folder again with Download and sort.", { n: nPic })));
        var groups = [], gi = {};
        rows.forEach(function (it) { var f = it.off ? "~off" : folderOf(it); if (!(f in gi)) { gi[f] = groups.length; groups.push({ f: f, its: [] }); } groups[gi[f]].its.push(it); });
        var rank = function (f) { return f === "Couldn't check" ? 0 : f === "~off" ? 4 : f === "Duplicates" ? 3 : f === "Other files" ? 2 : 1; };
        groups.sort(function (a, b) { return rank(a.f) - rank(b.f) || a.f.localeCompare(b.f); });
        if (pick && !(pick in gi)) pick = "";
        var tabs = h("div", { class: "srtTabs", role: "tablist" });
        var tab = function (f, label, n, cls, notr) {
          return h("button", { type: "button", role: "tab", "aria-selected": String(pick === f), class: "srtTab" + (pick === f ? " on" : "") + (cls ? " " + cls : ""), onclick: function () { if (pick !== f) show(f); } },
            h("span", { class: notr ? "notr" : "" }, label), h("b", {}, String(n)));
        };
        tabs.append(tab("", T("All"), rows.length));
        groups.forEach(function (gr) {
          var isOff = gr.f === "~off", isUn = gr.f === "Couldn't check", parts = gr.f.split("/"), sub = parts.length > 1 && !isOff;
          tabs.append(tab(gr.f, isOff ? T("Removed") : sub ? parts.slice(1).join(" / ") : T(gr.f), gr.its.length,
            isOff ? "off" : isUn ? "un" : gr.f === "Duplicates" ? "dup" : "", sub));
        });
        table.append(h("div", { class: "srtTabsAt" }), tabs);
        var allFolders = Object.keys(gi).filter(function (f) { return f !== "~off" && f !== "Couldn't check" && f !== "Duplicates"; }).sort();
        groups.forEach(function (gr) {
          if (pick && gr.f !== pick) return;
          gr.its.sort(function (a, b) { return nameOf(a).localeCompare(nameOf(b)); });
          var isOff = gr.f === "~off", isUn = gr.f === "Couldn't check", parts = isOff ? ["Removed"] : gr.f.split("/"), name = parts[parts.length - 1];
          var head = h("div", { class: "srtGh" }, h("i", { html: isOff ? TRASH : icon(FOLDER_ICON[parts[0]] || "sort", 18), "aria-hidden": "true" }),
            h("b", { class: parts.length > 1 ? "notr" : "" }, parts.length > 1 ? parts.slice(1).join(" / ") : T(name)),
            parts.length > 1 ? h("small", {}, T(parts[0])) : null);
          var tools = h("div", { class: "srtGt" });
          if (isUn && !done) {
            if (j.re) tools.append(h("small", { class: "srtRe" }, h("i", {}), T("Checking again · {a} of {b}", { a: j.re.done, b: j.re.total })),
              h("button", { type: "button", class: "btn quiet sm", onclick: function () { api("/aurai/sort/" + id + "/recheck/stop", { method: "POST", body: {} }); } }, T("Stop")));
            else tools.append(h("button", { type: "button", class: "btn sm", onclick: function (ev) {
              ev.currentTarget.disabled = true;
              api("/aurai/sort/" + id + "/recheck", { method: "POST", body: {} }).then(function () { j.re = { done: 0, total: nUn, ok: 0 }; draw(); if (!es) listen(); }).catch(function (er) { toast(er.message, 7000); draw(); });
            } }, T("Check them again")));
          }
          if ((isUn || gr.f === "Duplicates") && !j.re) tools.append(h("button", { type: "button", class: "btn quiet sm", onclick: function () { setOff(gr.its.map(function (it) { return it.n; }), true); } }, T("Remove all")));
          tools.append(h("span", { class: "srtGn" }, String(gr.its.length)));
          head.append(tools);
          var box = h("div", { class: "srtGrp" + (isUn ? " un" : "") + (isOff ? " off" : "") + (gr.f === "Duplicates" ? " dup" : ""), "data-f": gr.f }, head);
          if (isUn) box.append(h("p", { class: "srtGp" }, T(j.link ? "Clyp couldn't read these clips' pictures from Drive, so it doesn't know what's in them yet. Check them again, or remove the ones you don't need." : "Clyp couldn't read these files, so it doesn't know what's in them yet. Check them again, or remove the ones you don't need.")));
          if (isOff) box.append(h("p", { class: "srtGp" }, T(done ? "Claude won't use these in your edits. Put one back to use it again." : "These won't go in your B-roll library, so Claude won't use them in your edits.")));
          var grid = h("div", { class: "srtCards" }), open = !!pick || openG[gr.f] || gr.its.length <= SHOWN + 2;
          (open ? gr.its : gr.its.slice(0, SHOWN)).forEach(function (it) { grid.append(card(it, isUn)); });
          box.append(grid);
          if (!open) box.append(h("button", { type: "button", class: "srtMore", onclick: function () { openG[gr.f] = true; draw(); } }, T("Show all {n}", { n: gr.its.length })));
          table.append(box);
        });
        function card(it, isUn) {
          var e = edits[it.n] || {}, off = !!it.off, locked = done && off && it.offAtSort;
          var pic = h("div", { class: "srtCPic k-" + it.kind },
            it.thumb ? h("img", { src: "/aurai/sort/" + id + "/th/" + it.n, alt: "", loading: "lazy" }) : h("span", { class: "srtCNo" }, it.kind === "audio" ? "♪" : isUn ? "?" : (it.rel.split(".").pop() || "").toUpperCase().slice(0, 5)),
            it.dur ? h("span", { class: "srtCDur" }, len(it.dur)) : null);
          // the clip itself plays on hover (a file on this Mac; a Drive clip would use up its download allowance)
          if (it.kind === "video" && (!it.drive || it.here) && it.thumb) {
            pic.addEventListener("mouseenter", function () { if (pic.querySelector("video")) return; var v = h("video", { muted: true, autoplay: true, loop: true, playsinline: true }); v.muted = true; v.src = "/aurai/sort/" + id + "/v/" + it.n + "#t=" + Math.min(2, (it.dur || 4) / 3); pic.append(v); v.play().catch(function () {}); });
            pic.addEventListener("mouseleave", function () { var v = pic.querySelector("video"); if (v) { v.pause(); v.remove(); } });
          }
          // a clip on this Mac can be watched with its sound (the owner 2026-11-26: "make it watchable but only for the ones we
          // download"); a screenshot-study clip stays a picture
          if (it.kind === "video" && (!it.drive || it.here))
            pic.append(h("button", { type: "button", class: "srtCPlay", title: T("Watch this clip"), "aria-label": T("Watch this clip"), onclick: function (ev) { ev.stopPropagation(); watch(it); } }, h("i", { "aria-hidden": "true" })));
          var x = locked ? h("span", { class: "srtCX lock", title: T("Removed before sorting: it's in the “Not used” folder.") }, T("Not used"))
            : h("button", { type: "button", class: "srtCX" + (off ? " back" : ""), title: off ? T("Put back") : T("Don't use this clip"), "aria-label": off ? T("Put back") : T("Don't use this clip"),
              onclick: function () { setOff([it.n], !off); } }, h("i", { html: off ? UNDO : TRASH, "aria-hidden": "true" }), off ? h("span", {}, T("Put back")) : null);
          var nm = done ? h("b", { class: "srtCN notr", title: it.done || it.file }, it.file)
            : h("input", { class: "srtIn srtCN", value: e.file != null ? e.file : it.file, "aria-label": T("New name"), oninput: function (ev) { (edits[it.n] = edits[it.n] || {}).file = ev.target.value; } });
          // a clip Clyp couldn't see: the folder it came from is the only clue to what it is
          var from = it.rel.split("/").slice(0, -1).join(" / ");
          var body = h("div", { class: "srtCB" }, nm, h("small", { class: "notr", title: it.rel }, isUn ? (from ? T("From {f}", { f: from }) : short(it.rel)) : it.desc || short(it.rel)));
          if (!done && !off) {
            var sel = h("select", { class: "srtCF", "aria-label": T("Folder"), onchange: function () {
              var v = sel.value;
              if (v === "+") { v = (prompt(T("New folder name")) || "").trim(); if (!v) { sel.value = folderOf(it); return; } if (!/\//.test(v) && it.kind === "video" && /^B-roll\//.test(folderOf(it))) v = "B-roll/" + v; }
              (edits[it.n] = edits[it.n] || {}).folder = v; draw();
            } });
            var cur = folderOf(it), opts = allFolders.indexOf(cur) < 0 ? [cur].concat(allFolders) : allFolders;
            opts.forEach(function (f) { var o = h("option", { value: f }, f.split("/").map(function (p) { return T(p); }).join(" / ")); if (f === cur) o.selected = true; sel.append(o); });
            sel.append(h("option", { value: "+" }, T("New folder…")));
            body.append(sel);
          }
          var g = gradeBadge(it); if (g) body.append(g);
          return h("div", { class: "srtCard" + (off ? " off" : "") + (isUn ? " un" : ""), "data-n": String(it.n) }, pic, x, body);
        }
        function jump(f) { show(f); }
        // the clip in a player with its sound; arrows step through the clips you can watch on the page
        function watch(it) {
          var list = Array.prototype.map.call(table.querySelectorAll(".srtCard"), function (c) { return j.items[+c.dataset.n]; }).filter(function (x) { return x && x.kind === "video" && (!x.drive || x.here); });
          var at = Math.max(0, list.indexOf(it)), prev0 = document.activeElement;
          var v = h("video", { controls: true, autoplay: true, playsinline: true }), cap = h("b", { class: "notr" }), sub = h("small", { class: "notr" });
          var go = function (k) { at = (k + list.length) % list.length; var c = list[at]; v.src = "/aurai/sort/" + id + "/v/" + c.n; v.play().catch(function () {}); cap.textContent = nameOf(c); sub.textContent = (folderOf(c) || "").replace(/\//g, " / ") + (c.desc ? " · " + c.desc : ""); };
          var close = function () { v.pause(); v.removeAttribute("src"); v.load(); ov.remove(); document.removeEventListener("keydown", key, true); if (prev0 && prev0.focus) prev0.focus(); };
          var key = function (e) { if (e.key === "Escape") { e.preventDefault(); close(); } else if (e.key === "ArrowRight" && list.length > 1) { e.preventDefault(); go(at + 1); } else if (e.key === "ArrowLeft" && list.length > 1) { e.preventDefault(); go(at - 1); } };
          var shut = h("button", { type: "button", class: "srtWX", "aria-label": T("Close"), onclick: close }, "×");
          var ov = h("div", { class: "srtWatch", role: "dialog", "aria-modal": "true", "aria-label": T("Watch this clip"), onclick: function (e) { if (e.target === ov) close(); } },
            h("div", { class: "srtWBox" }, v, h("div", { class: "srtWBar" },
              list.length > 1 ? h("button", { type: "button", class: "srtWN", "aria-label": T("Previous clip"), onclick: function () { go(at - 1); } }, "‹") : null,
              h("div", { class: "srtWT" }, cap, sub),
              list.length > 1 ? h("button", { type: "button", class: "srtWN", "aria-label": T("Next clip"), onclick: function () { go(at + 1); } }, "›") : null, shut)));
          document.body.append(ov); document.addEventListener("keydown", key, true); go(at); shut.focus();
        }
        function gradeBadge(it) {
          var f = GR && it.done && (GR.files || {})[it.done];
          if (!f || it.kind !== "video") return null;
          var lab = { graded: "✓ " + T("Colour graded"), "no-grade": "✓ " + T("No grade needed"), grading: T("Grading…"), checking: T("Checking…"), waiting: T("Waiting to grade"), failed: T("Didn't grade") }[f.state];
          var tip = f.state === "graded" ? (f.cst || "") + (f.original ? " · " + T("log original kept in") + " " + f.original : "") : f.why || f.error || "";
          return lab ? h("small", { class: "srtGrade g-" + f.state, title: tip }, lab) : null;
        }
        if (done) {
          foot.append(h("div", { class: "srtDone" }, h("b", {}, "✓ " + T("Sorted")), j.library && j.library !== "off" ? h("small", {}, T(j.library)) : null),
            h("button", { type: "button", class: "btn primary", onclick: function () { api("/aurai/sort/" + id + "/reveal", { method: "POST", body: {} }).catch(function (er) { toast(er.message, 7000); }); } }, T("Open in Finder")));
          if (j.error && !(j.dl && j.dl.failed)) foot.append(h("small", { class: "srtErr" }, j.error));
          if (!(j.link && j.drive !== "download")) {
            if (!grAsked) { grAsked = true; gradeLoad(); }
            var gs = GR || { status: "none", files: {} }, fl = gs.files || {}, ks = Object.keys(fl), cnt = function (k) { return ks.filter(function (x) { return fl[x].state === k; }).length; };
            var run = gs.status === "running", nG = cnt("graded"), nN = cnt("no-grade"), nF = cnt("failed");
            var line = run ? (gs.step || T("Colour grading…")) + (gs.pct != null ? " · " + gs.pct + "%" : "")
              : gs.status === "done" || gs.status === "stopped" ? T("{g} colour graded · {n} needed no grade", { g: nG, n: nN }) + (nF ? " · " + T("{f} didn't grade", { f: nF }) : "") + (gs.status === "stopped" ? " · " + T("Stopped") : "")
              : T("Graded copies replace the flat log clips here; the log clips are kept in “Log originals”.");
            var box = h("div", { class: "srtGradeBox" }, h("div", {}, h("b", {}, T("Colour grade")), h("small", {}, line)));
            if (run) box.append(h("button", { type: "button", class: "btn quiet sm", onclick: function () { api("/aurai/sort/" + id + "/grade/stop", { method: "POST", body: {} }).then(function () { toast(T("Stops after the clip it's on."), 4000); }); } }, T("Stop")));
            else box.append(h("button", { type: "button", class: "btn sm", title: T("Claude checks every clip: flat log footage (DJI D-Log M, S-Log3…) that isn't graded yet gets the camera's colour conversion and your look, shot by shot."), onclick: function (ev) {
              ev.currentTarget.disabled = true;
              api("/aurai/sort/" + id + "/grade", { method: "POST", body: {} }).then(function () { toast(T("Colour grading started. You can leave this page."), 4000); setTimeout(gradeLoad, 800); }).catch(function (er) { toast(er.message, 7000); draw(); });
            } }, ks.length && gs.status === "done" ? T("Grade new clips") : T("Colour grade log clips")));
            foot.append(box);
          }
        } else {
          foot.append(h("span", { class: "spacer" }), h("button", { type: "button", class: "btn primary", onclick: function (ev) {
            ev.currentTarget.disabled = true;
            var list = Object.keys(edits).map(function (k) { return Object.assign({ n: +k }, edits[k]); });
            api("/aurai/sort/" + id + "/apply", { method: "POST", body: { edits: list, library: SET.library } }).then(function () { if (!es) listen(); }).catch(function (er) { toast(er.message, 7000); });
          } }, T("Sort it")));
        }
      } else if (scanning || writing) {
        foot.append(h("span", { class: "spacer" }), h("button", { type: "button", class: "btn quiet", onclick: function () { api("/aurai/sort/" + id + "/stop", { method: "POST", body: {} }); } }, T("Stop")));
      } else if (j.status === "failed" || j.status === "stopped") {
        foot.append(h("small", { class: "srtErr" }, j.error || T("Stopped.")));
      }
      maybeFinale();
    }
    function listen() {
      es = new EventSource("/aurai/sort/" + id + "/events");
      es.onmessage = function (m) {
        if (!live(g, "sort")) { es.close(); return; }
        var e = JSON.parse(m.data);
        if (e.t === "snap" || e.t === "review" || e.t === "done") {
          var first = !j; j = e.job;
          if (first) sawScan = j.status === "scanning" ? (j.items.some(function (x) { return x.folder; }) ? "late" : true) : false;
          build();
          if (!first && j.status === "review") relandAll();
          j.items.forEach(function (it) { if (it.thumb) thumb(it.n); if (it.folder && !shown[it.n]) { if (first) land(it, false); else enqueue(it); } });
          if (e.t !== "review" && !j.re && (e.t !== "snap" || ["done", "failed", "stopped", "review"].indexOf(j.status) >= 0)) { es.close(); es = null; }
        }
        else if (!j) return;
        else if (e.t === "found") { j.items = e.items; j.total = e.total; j.all = e.all; j.counts = e.counts; if (e.name) j.name = e.name; build(); }
        else if (e.t === "thumb") { if (j.items[e.n]) { j.items[e.n].thumb = true; showNow(e.n, T("Looking at"), short(j.items[e.n].rel)); } thumb(e.n); }
        else if (e.t === "looked") { j.looked = e.looked; }
        else if (e.t === "dl") { j.dl = e.dl; }
        else if (e.t === "plan") { var it = j.items[e.n]; if (it) { var again = !!shown[e.n]; it.folder = e.folder; it.file = e.file; it.desc = e.desc; it.tags = e.tags; it.dup = e.dup; it.dur = e.dur || it.dur;
          if (again) { it.thumb = true; relandSoon(); } else { enqueue(it); showNow(e.n, T("Now called"), e.file); } } j.counts = e.counts; }
        else if (e.t === "re") { j.re = e.re; }
        else if (e.t === "off") { e.ns.forEach(function (n) { var it = j.items[n]; if (it) { if (e.off) it.off = true; else delete it.off; } }); relandAll(); }
        else if (e.t === "writing") { j.status = "writing"; j.items = e.items; j.counts = e.counts; j.written = 0; }
        else if (e.t === "wrote") { j.written = e.written; }
        else if (e.t === "library") j.library = T("Adding your B-roll to the library…");
        draw();
      };
      es.onerror = function () { if (es && !live(g, "sort")) es.close(); };
    }
    listen();
  }
})();
