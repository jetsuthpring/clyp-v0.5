// Clyp on a phone (2026-11-13). body.onPhone on a narrow screen and always through the phone app (window.CLYP_REMOTE, set
// by remote.js); clyp-phone.css does the look. the owner: "simple and clean, few items, every tap works".
//   Videos · New · Make more · Settings   bottom tabs on the pages outside a video
//   Videos       big two-line cards (picture, name, which step), a big "+ New video" for the camera roll
//   Style        the templates swipe sideways; the one on screen plays a short muted loop (nothing plays off screen)
//   Steps        "Step 3 of 6 · Hook" over small dots, Back / Next pinned to the bottom
//   Preview      the player full width, notes instead of the timeline, Export pinned to the bottom
//   Done         Save (the full file, only when asked) / Share (the phone's share sheet)
// The phone app (remote only): uploads in 8 MB pieces, "Your Mac is offline", install as an app (iPhone: a one-time tip;
// Android: the browser's own install prompt), light and dark, safe areas for the notch and the home bar.
(function () {
  "use strict";
  var REMOTE = !!window.CLYP_REMOTE, B = document.body, HTML = document.documentElement;
  var T = function (s, v) { return window.t ? window.t(s, v) : s; };
  var ls = { get: function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: function (k, v) { try { localStorage.setItem(k, v); } catch (e) {} } };
  var mq = window.matchMedia("(max-width: 700px)");
  var standalone = function () { return window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true; };
  // inside another app's frame (Clip Finder shows Clyp in a panel) a narrow frame is not a phone: only a phone-size screen is
  // (the owner 2026-11-26: "wheres the timeline?" - the phone layout hides the timeline)
  var framed = (function () { try { return window.top !== window; } catch (e) { return true; } })();
  var narrow = function () { return framed ? Math.min(screen.width, screen.height) <= 600 : mq.matches; };
  var setPhone = function () { B.classList.toggle("onPhone", REMOTE || narrow()); HTML.classList.toggle("phApp", standalone()); theme(); };
  if (REMOTE) B.classList.add("remote");

  // ---------- light / dark: the phone's own setting, or the pick in Settings (only on the phone layout; the Mac page stays light)
  var dq = window.matchMedia("(prefers-color-scheme: dark)");
  function theme() {
    var pick = ls.get("clyp-theme") || "auto", on = B.classList.contains("onPhone");
    var dark = on && (pick === "dark" || (pick === "auto" && dq.matches));
    HTML.classList.toggle("phDark", dark);
    var f = document.querySelector("iframe.rvFrame"); try { if (f && f.contentDocument) f.contentDocument.documentElement.classList.toggle("phDark", dark); } catch (e) {}
    [].forEach.call(document.querySelectorAll('meta[name="theme-color"]'), function (m) { m.setAttribute("content", dark ? "#0f1114" : "#ffffff"); m.removeAttribute("media"); });
  }
  setPhone(); if (mq.addEventListener) { mq.addEventListener("change", setPhone); dq.addEventListener("change", theme); }

  // the Phone page link on the Mac's rail (not on the phone: phones are connected from the Mac)
  var rail = document.getElementById("railSettings");
  if (rail && !REMOTE && !document.getElementById("railPhone")) {
    var a = document.createElement("a"); a.className = "nav"; a.id = "railPhone"; a.href = "#/phone";
    a.innerHTML = '<svg class="ni" viewBox="0 0 20 20" aria-hidden="true"><rect x="6" y="2.5" width="8" height="15" rx="2.2" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M9 14.5h2" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg><span class="t"></span>';
    a.querySelector(".t").textContent = T("Phone"); rail.parentNode.insertBefore(a, rail);
    var mark = function () { a.classList.toggle("on", /^#\/phone/.test(location.hash)); }; mark(); window.addEventListener("hashchange", mark);
  }

  var svg = function (d, vb) { var s = '<svg viewBox="' + (vb || "0 0 24 24") + '" width="24" height="24" aria-hidden="true">' + d + "</svg>"; var x = document.createElement("span"); x.className = "phIco"; x.innerHTML = s; return x; };
  var ICO = {
    videos: '<rect x="3" y="5" width="18" height="14" rx="3" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M10.2 9.2v5.6l4.6-2.8z" fill="currentColor"/>',
    plus: '<path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
    more: '<rect x="4" y="4" width="7" height="7" rx="2" fill="none" stroke="currentColor" stroke-width="1.8"/><rect x="13" y="4" width="7" height="7" rx="2" fill="none" stroke="currentColor" stroke-width="1.8"/><rect x="4" y="13" width="7" height="7" rx="2" fill="none" stroke="currentColor" stroke-width="1.8"/><rect x="13" y="13" width="7" height="7" rx="2" fill="none" stroke="currentColor" stroke-width="1.8"/>',
    set: '<circle cx="12" cy="12" r="3.2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12 3v2.4M12 18.6V21M3 12h2.4M18.6 12H21M5.6 5.6l1.7 1.7M16.7 16.7l1.7 1.7M5.6 18.4l1.7-1.7M16.7 7.3l1.7-1.7" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
    back: '<path d="M14.5 6l-6 6 6 6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>',
    chev: '<path d="M9.5 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
    share: '<path d="M12 4v11M8 8l4-4 4 4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M6 11v8h12v-8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>'
  };

  // ---------- the camera roll
  var fileIn = document.createElement("input"); fileIn.type = "file"; fileIn.accept = "video/*"; fileIn.multiple = true; fileIn.className = "hidden"; fileIn.id = "phFile";
  fileIn.onchange = function () { var f = [].slice.call(fileIn.files || []); fileIn.value = ""; if (f.length && window.upload) window.upload(f); };
  B.appendChild(fileIn);
  var newVideo = function () { fileIn.click(); };

  // ---------- a bottom sheet (Make more, the install tip): big rows, tap outside or Cancel to close
  var sheetOpen = null;
  function sheet(title, rows, note) {
    closeSheet();
    var box = h("div", { class: "phPop", role: "dialog", "aria-modal": "true", "aria-label": title },
      h("div", { class: "phPopIn" }, h("b", { class: "phPopT" }, title), note ? h("p", { class: "phPopNote" }, note) : null,
        h("div", { class: "phPopRows" }, rows), h("button", { class: "btn phPopX", type: "button", onclick: closeSheet }, T("Cancel"))));
    box.addEventListener("click", function (e) { if (e.target === box) closeSheet(); });
    B.appendChild(box); sheetOpen = box; requestAnimationFrame(function () { box.classList.add("on"); });
    return box;
  }
  function closeSheet() { if (sheetOpen) { sheetOpen.remove(); sheetOpen = null; } }
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") closeSheet(); });
  var row = function (label, sub, fn) { return h("button", { class: "phRow", type: "button", onclick: function () { closeSheet(); fn(); } }, h("span", {}, h("b", {}, label), sub ? h("small", {}, sub) : null), svg(ICO.chev)); };
  function makeMore() {
    var on = function (k) { return !(window.clypOff && window.clypOff("page:" + k)); };      // an edition can turn them off (clyp-edition.js)
    sheet(T("Make more"), [
      on("carousel") ? row(T("Carousel"), T("Slides from a finished video"), function () { location.hash = "#/make/carousel"; }) : null,
      on("story") ? row(T("Story"), T("Story frames from a finished video"), function () { location.hash = "#/make/story"; }) : null,
      on("trial") ? row(T("Trial reels"), T("A few openings to test"), function () { location.hash = "#/make/trial"; }) : null].filter(Boolean));
  }

  // ---------- bottom tabs: Videos · New · Make more · Settings (pages outside a video)
  var tabs = h("nav", { class: "phTabs", "aria-label": "Clyp" });
  var tab = function (k, label, ico, go) { var b = h("button", { class: "phTab", type: "button", "data-k": k, onclick: go }, svg(ico), h("span", {}, label)); tabs.append(b); return b; };
  tab("videos", T("Videos"), ICO.videos, function () { location.hash = "#/"; });
  tab("new", T("New"), ICO.plus, newVideo);
  if (["carousel", "story", "trial"].some(function (k) { return !(window.clypOff && window.clypOff("page:" + k)); })) tab("more", T("Make more"), ICO.more, makeMore);   // none left in this edition: no tab
  tab("settings", T("Settings"), ICO.set, function () { location.hash = "#/settings"; });
  B.appendChild(tabs);
  function markTabs() {
    var hs = location.hash || "#/", k = /^#\/make\//.test(hs) ? "more" : /^#\/settings/.test(hs) ? "settings" : /^#\/(p|kf)\//.test(hs) ? "" : "videos";
    [].forEach.call(tabs.children, function (b) { var on = b.dataset.k === k; b.classList.toggle("on", on); if (on) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current"); });
  }
  window.addEventListener("hashchange", markTabs); markTabs();

  // ---------- Videos: big two-line cards from the Studio's own list
  var STEPS = [["style", "Style"], ["cut", "Rough cut"], ["look", "The look"], ["visuals", "Visuals"], ["preview", "Preview & export"]];
  function stepOf(p) {
    var st = p.stages || {};
    if (p.finished) return { cls: "done", txt: T("Finished") };
    if (p.fix) return { cls: "bad", txt: T("Needs a look") };
    for (var i = 0; i < STEPS.length; i++) {
      var s = st[STEPS[i][0]];
      if (s !== "done") return { cls: s === "working" ? "work" : s === "ready" || s === "chat" ? "you" : "", txt: (s === "working" ? T("Claude is working") + " · " : "") + T("Step {1} of {2}", { 1: i + 1, 2: STEPS.length }) + " · " + T(STEPS[i][1]) };
    }
    return { cls: "you", txt: T("Ready to export") };
  }
  var LISTP = null, listAt = 0, listBusy = false;
  function loadList(force) {
    if (listBusy || (!force && Date.now() - listAt < 4000)) return; listBusy = true;
    fetch("/api/projects", { cache: "no-store" }).then(function (r) { return r.ok ? r.json() : null; }).then(function (L) { listBusy = false; listAt = Date.now(); if (Array.isArray(L)) { LISTP = L; paintHome(); } })
      .catch(function () { listBusy = false; });
  }
  window.addEventListener("aurai-list", function () { loadList(); });
  function homeBits(v) {
    if (!B.classList.contains("onPhone") || v.dataset.k !== "home") return;
    var wrap = v.querySelector(".wrap"); if (!wrap || wrap.querySelector(".phHome")) return;
    wrap.append(h("div", { class: "phHome" },
      h("h1", { class: "phH1" }, T("Your videos")),
      h("button", { class: "btn primary phNew", type: "button", onclick: newVideo }, svg(ICO.plus), h("span", {}, T("New video"))),
      h("div", { class: "phSub small muted" }, REMOTE ? T("From your camera roll. Your Mac does the editing.") : T("Pick a video to edit.")),
      h("div", { class: "phCards", id: "phCards" })));
    B.classList.add("phHomeOn"); paintHome(); loadList(true);
  }
  function paintHome() {
    var g = document.getElementById("phCards"); if (!g) return;
    if (!LISTP) { if (!g.firstChild) g.append(h("div", { class: "small muted phWait" }, T("Loading…"))); return; }
    var key = JSON.stringify(LISTP.map(function (p) { return [p.id, p.title, p.thumb, stepOf(p).txt]; }));
    if (g.dataset.key === key) return; g.dataset.key = key; g.innerHTML = "";
    if (!LISTP.length) {
      // the sample video was the pack's own footage and was removed (the owner 2026-12-07), so there is no sample button
      g.append(h("div", { class: "card phEmpty" }, h("b", {}, T("No videos yet.")), h("p", { class: "small muted" }, T("From your camera roll. Your Mac does the editing."))));
      return;
    }
    LISTP.slice(0, 40).forEach(function (p) {
      var s = stepOf(p);
      g.append(h("a", { class: "phCard", href: "#/p/" + p.id },
        h("span", { class: "phTh" }, p.thumb ? h("img", { src: p.thumb, alt: "", loading: "lazy", decoding: "async" }) : null, p.sample ? h("i", { class: "phTag" }, T("Sample")) : null),
        h("span", { class: "phTx" }, h("b", { class: "notr" }, p.title || T("Untitled")), h("span", { class: "phSt " + s.cls }, h("i"), s.txt)),
        svg(ICO.chev)));
    });
  }
  setInterval(function () { if (document.getElementById("phCards") && !document.hidden) loadList(); }, 15000);

  // ---------- finished videos: Save (the full file, only when asked) or Share (the share sheet), from ~/Downloads/Clyp
  var mb = function (n) { return n >= 1e9 ? (n / 1073741824).toFixed(1) + " GB" : Math.max(1, Math.round(n / 1048576)) + " MB"; };
  function finished(into, project) {
    if (into.querySelector(".phFiles")) return;
    var box = h("div", { class: "card phFiles hidden" }); into.prepend(box);
    fetch("/remote/files", { cache: "no-store" }).then(function (r) { return r.json(); }).then(function (r) {
      var L = (r.files || []).filter(function (f) { return f.project === project; }).slice(0, 4);
      if (!L.length) return;
      box.classList.remove("hidden");
      box.append(h("b", { class: "phFilesT" }, T("Your finished video")), h("span", { class: "small muted phFilesSub" }, T("Saving gets the full-quality file. On slow data it can take a while.")));
      L.forEach(function (f) {
        var share = navigator.share ? h("button", { class: "btn sm phShare", type: "button", "aria-label": T("Share") }, svg(ICO.share), h("span", {}, T("Share"))) : null;
        if (share) share.onclick = function () { shareFile(f, share); };
        box.append(h("div", { class: "phFile" }, h("div", { class: "phFileTxt" }, h("b", { class: "notr" }, f.name.replace(/\.(mp4|mov|m4v)$/i, "")), h("span", { class: "small muted" }, mb(f.size) + " · MP4")),
          h("a", { class: "btn sm primary phSave", href: f.url + "?save=1", download: f.name }, T("Save")), share));
      });
    }).catch(function () {});
  }
  function shareFile(f, btn) {
    // the share sheet (Save Video, Instagram, Telegram…) needs the whole file on the phone first: say how far it got
    var lab = btn.querySelector("span") || btn, was = lab.textContent; btn.disabled = true; lab.textContent = T("Getting it…");
    var x = new XMLHttpRequest(); x.open("GET", f.url); x.responseType = "blob";
    x.onprogress = function (e) { if (e.lengthComputable) lab.textContent = Math.round(e.loaded / e.total * 100) + "%"; };
    x.onload = function () {
      btn.disabled = false; lab.textContent = was;
      if (x.status !== 200) return toast(T("Couldn't get the video from your Mac."), 5000);
      var file = new File([x.response], f.name, { type: "video/mp4" });
      if (navigator.canShare && navigator.canShare({ files: [file] })) navigator.share({ files: [file], title: f.name }).catch(function () {});
      else location.href = f.url + "?save=1";                            // no file sharing here: download it instead
    };
    x.onerror = function () { btn.disabled = false; lab.textContent = was; toast(T("Couldn't get the video from your Mac."), 5000); };
    x.send();
  }

  // ---------- uploads in pieces (remote only). Replaces the app's upload(files) for new videos.
  function sendFile(file, target, batch, onPct) {
    var j = function (r) { return r.json().then(function (b) { if (!r.ok && r.status !== 409) throw new Error(b.error || r.statusText); b._st = r.status; return b; }); };
    var hdr = { "Content-Type": "application/json" };
    return fetch("/remote/up", { method: "POST", headers: hdr, body: JSON.stringify({ name: file.name || "video.mp4", size: file.size, target: target, batch: batch }) }).then(j).then(function (s) {
      var uid = s.uid, size = s.chunk, tries = 0;
      var step = function (at) {
        onPct(at / file.size);
        if (at >= file.size) return fetch("/remote/up/" + uid + "/done", { method: "POST", headers: hdr, body: "{}" }).then(j);
        var piece = file.slice(at, Math.min(file.size, at + size));
        return fetch("/remote/up/" + uid + "?at=" + at, { method: "PUT", body: piece }).then(j).then(function (r) { tries = 0; return step(r.have); }, function (e) {
          if (++tries > 6) throw e;                                                      // a dropped piece: ask where it got to, go again
          return new Promise(function (ok) { setTimeout(ok, 1500 * tries); }).then(function () { return fetch("/remote/up/" + uid, { cache: "no-store" }).then(j); }).then(function (r) { return step(r.have); });
        });
      };
      return step(s.have || 0);
    });
  }
  if (REMOTE) {
    window.upload = function (files) {
      files = files.filter(function (f) { return /^video\//.test(f.type) || /\.(mp4|mov|m4v|mkv|webm|3gp)$/i.test(f.name); }); if (!files.length) return;
      var batch = files.length > 1 ? "batch-" + Date.now().toString(36) : "", first = null;
      var bar = h("div", { class: "phProg" }, h("i")), lab = h("div", { class: "phProgT" }), sheetEl = h("div", { class: "phSheet", role: "status" }, lab, bar);
      B.appendChild(sheetEl);
      var run = function (i) {
        if (i >= files.length) { sheetEl.remove(); toast(T("Sent. Your Mac takes it from here.")); loadList(true); if (first) location.hash = "#/p/" + first; return; }
        var f = files[i];
        return sendFile(f, "new", batch || undefined, function (p) {
          lab.textContent = T("Sending to your Mac: {1}%", { 1: Math.round(p * 100) }) + (files.length > 1 ? " · " + (i + 1) + "/" + files.length : "");
          bar.firstChild.style.width = (p * 100).toFixed(1) + "%";
        }).then(function (r) { if (r && r.id) first = first || r.id; return run(i + 1); });
      };
      run(0).catch(function (e) { sheetEl.remove(); toast(T("The upload stopped: {1}", { 1: e.message }) + " " + T("Try again on Wi-Fi if you can."), 8000); });
    };
  }

  // ---------- is the Mac there? (remote only)
  var downN = 0, shade = null;
  function offline(on) {
    if (on && !shade) {
      shade = h("div", { class: "phOff", role: "alert" }, h("div", { class: "phOffIn" },
        h("b", {}, T("Your Mac is offline")),
        h("p", {}, T("Open Clyp on your Mac to keep editing.")),
        h("button", { class: "btn primary phBig", type: "button", onclick: ping }, T("Try again"))));
      B.appendChild(shade);
    } else if (!on && shade) { shade.remove(); shade = null; }
  }
  function ping() {
    fetch("/remote/ping", { cache: "no-store" }).then(function (r) {
      if (r.status === 401) { location.replace("/pair"); return; }
      if (r.status === 402) { location.reload(); return; }                         // the plan was paused: the server shows why
      if (r.status === 200) { downN = 0; offline(false); } else if (++downN >= 2) offline(true);
    }).catch(function () { if (++downN >= 2) offline(true); });
  }
  if (REMOTE) {
    setInterval(ping, 15000); document.addEventListener("visibilitychange", function () { if (!document.hidden) ping(); });
    window.addEventListener("online", ping);
    if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("/sw.js").catch(function () {});
    var cl = function (e) { var x = e.target.closest && e.target.closest("button.finder, .finder"); if (x) { e.preventDefault(); e.stopPropagation(); toast(T("That works on your Mac only.")); } };
    document.addEventListener("click", cl, true);
  }

  // ---------- install as an app (remote, in the browser only). Shown once, after the phone is paired.
  var bip = null; window.addEventListener("beforeinstallprompt", function (e) { e.preventDefault(); bip = e; offerInstall(); });
  var isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  var isSafari = isIOS && !/CriOS|FxiOS|EdgiOS|OPiOS/.test(navigator.userAgent);
  function canInstall() { return REMOTE && !standalone() && (bip || isSafari); }
  function iosPrep() {
    // the iPhone's Home Screen app keeps its own sign-in: a one-time code in the saved address signs it in on first start
    return fetch("/remote/install", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }).then(function (r) { return r.json(); }).then(function (r) {
      if (!r.code) return;
      history.replaceState(history.state, "", "/?app=" + r.code + location.hash);
      var m = document.querySelector('link[rel="manifest"]'); if (m) m.href = "/manifest.webmanifest?s=" + r.code;
    }).catch(function () {});
  }
  function installSheet() {
    if (bip) {
      var p = bip; bip = null;
      p.prompt(); (p.userChoice || Promise.resolve()).then(function (c) { if (c && c.outcome === "accepted") ls.set("clyp-install-tip", "done"); });
      return;
    }
    iosPrep();
    sheet(T("Add Clyp to your Home Screen"), [h("ol", { class: "phSteps" },
      h("li", {}, h("i", {}, "1"), h("span", {}, T("Tap Share at the bottom of Safari."), " ", svg(ICO.share))),
      h("li", {}, h("i", {}, "2"), h("span", {}, T("Tap Add to Home Screen."))),
      h("li", {}, h("i", {}, "3"), h("span", {}, T("Open Clyp from your Home Screen. It opens like an app."))))],
      T("Then Clyp opens full screen, without the browser bar."));
  }
  function offerInstall() {
    if (!canInstall() || ls.get("clyp-install-tip") || document.querySelector(".phTip") || !document.getElementById("phCards")) return;
    var tip = h("div", { class: "card phTip" },
      h("div", { class: "phTipTx" }, h("b", {}, T("Get the Clyp app")), h("span", { class: "small muted" }, isSafari && !bip ? T("Tap Share, then Add to Home Screen.") : T("Install it to open Clyp like an app."))),
      h("button", { class: "btn primary sm", type: "button", onclick: function () { tip.remove(); ls.set("clyp-install-tip", "shown"); installSheet(); } }, isSafari && !bip ? T("Show me") : T("Install app")),
      h("button", { class: "btn quiet sm phTipX", type: "button", "aria-label": T("Not now"), onclick: function () { tip.remove(); ls.set("clyp-install-tip", "later"); } }, "✕"));
    var g = document.getElementById("phCards"); g.parentNode.insertBefore(tip, g);
  }

  // ---------- Settings on the phone: language, light/dark, the app, this phone. Folders and apps stay on the Mac.
  function settingsBits(v) {
    if (!REMOTE || !B.classList.contains("onPhone") || !/^settings/.test(v.dataset.k || "") || v.querySelector(".phSet")) return;
    var lang = window.auraiLang ? window.auraiLang() : "en", pick = ls.get("clyp-theme") || "auto";
    var seg = function (opts, now, fn) { return h("div", { class: "seg phSeg", role: "group" }, opts.map(function (o) { return h("button", { type: "button", class: o[0] === now ? "on" : "", "aria-pressed": o[0] === now ? "true" : "false", onclick: function () { fn(o[0]); } }, o[1]); })); };
    var out = h("button", { class: "btn phOut", type: "button" }, T("Disconnect this phone"));
    out.onclick = function () {
      if (!out.classList.contains("armed")) { out.classList.add("armed"); out.textContent = T("Press again to disconnect"); setTimeout(function () { out.classList.remove("armed"); out.textContent = T("Disconnect this phone"); }, 4000); return; }
      fetch("/remote/logout", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }).then(function () { location.replace("/pair"); });
    };
    var page = h("div", { class: "wrap phSet" },
      h("h1", { class: "phH1" }, T("Settings")),
      h("div", { class: "card phSetCard" }, h("b", {}, T("Language")), seg([["en", "English"], ["my", "မြန်မာ"]], lang, function (l) { if (window.setAuraiLang) window.setAuraiLang(l); })),
      h("div", { class: "card phSetCard" }, h("b", {}, T("Light or dark")), seg([["auto", T("Like my phone")], ["light", T("Light mode")], ["dark", T("Dark mode")]], pick, function (k) { ls.set("clyp-theme", k); theme(); v.querySelector(".phSet").remove(); settingsBits(v); })),
      canInstall() ? h("div", { class: "card phSetCard" }, h("b", {}, T("Get the Clyp app")), h("span", { class: "small muted" }, T("Open Clyp from your Home Screen, full screen.")), h("button", { class: "btn", type: "button", onclick: installSheet }, T("Install app"))) : null,
      h("div", { class: "card phSetCard" }, h("b", {}, T("This phone")), h("span", { class: "small muted" }, T("Connected to your Mac. Your videos stay on the Mac.")), out),
      h("p", { class: "small muted phSetFoot" }, T("Folders, apps and your plan are set in Clyp on your Mac.")));
    v.innerHTML = ""; v.append(page);
  }

  // ---------- Style: the templates swipe sideways; only the one on screen plays (muted, looping)
  var CATV = null;
  function styleVideos() {
    if (CATV) return; CATV = {};
    var j = function (u) { return fetch(u).then(function (r) { return r.json(); }).catch(function () { return {}; }); };
    // only the styles' own short preview clips (~0.3 MB). The two Keyframes template cards keep their picture: their only
    // clip is a whole finished video (~50 MB), far too much to stream on phone data just to show a style.
    j("/api/catalog").then(function (x) {
      (x.styles || []).forEach(function (s) { if (s.video) CATV[s.id] = s.video; });
      loops();
    });
  }
  var clipOf = function (card) { return CATV && card.dataset.sid ? CATV[card.dataset.sid] : null; };
  var slow = function () { var c = navigator.connection; return !!(c && (c.saveData || /(^|-)2g$/.test(c.effectiveType || ""))); };
  var io = "IntersectionObserver" in window ? new IntersectionObserver(function (es) {
    es.forEach(function (e) {
      var card = e.target, art = card.querySelector(".art") || card, v = art.querySelector("video.phLoop");
      if (e.isIntersecting && e.intersectionRatio >= 0.6) {
        var src = clipOf(card); if (!src || v || slow() || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
        v = h("video", { class: "phLoop", src: src, loop: true, playsinline: true, muted: true, preload: "auto", "aria-hidden": "true" }); v.muted = true;
        v.addEventListener("playing", function () { v.classList.add("on"); });
        art.append(v); v.play().catch(function () {});
      } else if (v) { v.pause(); v.removeAttribute("src"); v.load(); v.remove(); }          // off screen: stop and let go of it (no data)
    });
  }, { threshold: [0, 0.6] }) : null;
  function loops() {
    if (!io || !B.classList.contains("onPhone")) return;
    var cards = document.querySelectorAll("#view .styleGrid .scard"); if (!cards.length) return; styleVideos();
    [].forEach.call(cards, function (c) { if (!c.dataset.phIo) { c.dataset.phIo = "1"; io.observe(c); } else if (CATV) { io.unobserve(c); io.observe(c); } });
  }

  // ---------- Back / Next pinned to the bottom of each step; on Preview, Export takes Next's place
  var frBar = document.getElementById("frBar"), back = null, exp = null;
  function stageLinks() { var st = document.getElementById("stages"); return st ? [].filter.call(st.querySelectorAll("a"), function (x) { return x.getClientRects().length; }) : []; }
  if (frBar) {
    back = h("button", { class: "btn phBack", type: "button", "aria-label": T("Back") }, svg(ICO.back), h("span", {}, T("Back")));
    back.onclick = function () { var L = stageLinks(), cur = document.querySelector("#stages a.cur"), i = L.indexOf(cur); location.hash = i > 0 ? L[i - 1].getAttribute("href") : "#/"; };
    exp = h("button", { class: "btn primary phExp hidden", type: "button" });
    exp.onclick = function () { var o = document.querySelector("#view .rvBar > .btn.primary"); if (o) o.click(); };
    frBar.prepend(back); frBar.append(exp);
  }
  function bottomBar() {
    if (!frBar) return;
    var on = B.classList.contains("onPhone") && B.classList.contains("kf-proj");
    var o = on && document.querySelector("#view .rvBar > .btn.primary");
    exp.classList.toggle("hidden", !o);
    if (o) { if (exp.textContent !== o.textContent) exp.textContent = o.textContent; exp.disabled = o.disabled; exp.className = "btn primary phExp" + (o.classList.contains("armed") ? " armed" : ""); }
    B.classList.toggle("phBarOn", on);
  }

  // ---------- the keyboard: the bottom bar rides above it, and the box being typed in scrolls into view
  if (window.visualViewport) {
    var kb = function () { var vv = window.visualViewport, k = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)); HTML.style.setProperty("--kb", (k > 80 ? k : 0) + "px"); HTML.classList.toggle("phKb", k > 80); };
    visualViewport.addEventListener("resize", kb); visualViewport.addEventListener("scroll", kb);
  }
  var into = function (el) { setTimeout(function () { try { el.scrollIntoView({ block: "center", behavior: "smooth" }); } catch (e) {} }, 300); };
  document.addEventListener("focusin", function (e) { if (B.classList.contains("onPhone") && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) into(e.target); });

  // ---------- redraws: put the phone bits back whenever the app redraws a page
  var view = document.getElementById("view");
  var later = 0, again = function () {
    cancelAnimationFrame(later); later = requestAnimationFrame(function () {
      B.classList.toggle("phHomeOn", view.dataset.k === "home");
      homeBits(view); settingsBits(view); markTabs();
      if (REMOTE && B.classList.contains("onPhone")) {
        var m = /^#\/p\/([\w-]+)\/(preview|more)\b/.exec(location.hash), wrap = view.querySelector(".rvWrap") || view.querySelector(".wrap") || view.firstElementChild;
        if (m && wrap) finished(wrap, m[1]);
        if (document.getElementById("phCards")) offerInstall();
      }
      stepLabel(); fitFrame(); loops(); bottomBar();
    });
  };
  // the Preview player frame grows to its content, so the page scrolls as one (no scroll box inside a scroll box)
  function fitFrame() {
    var f = B.classList.contains("onPhone") && view.querySelector("iframe.rvFrame"); if (!f || f.dataset.ph) return;
    f.dataset.ph = "1";
    var fit = function () { try { var d = f.contentDocument; if (!d || !d.body) return;
      d.documentElement.classList.toggle("phDark", HTML.classList.contains("phDark"));
      d.body.style.setProperty("--phStage", Math.round(Math.min(window.innerHeight * 0.7, (window.innerWidth - 24) * 16 / 9)) + "px");
      var hgt = Math.max(d.documentElement.scrollHeight, d.body.scrollHeight); if (hgt && Math.abs(hgt - f.offsetHeight) > 2) f.style.setProperty("height", hgt + "px", "important"); } catch (e) {} };
    var hook = function () {
      fit(); try { new ResizeObserver(fit).observe(f.contentDocument.body); } catch (e) {}
      try { f.contentDocument.addEventListener("focusin", function (e) { if (/^(INPUT|TEXTAREA)$/.test(e.target.tagName)) setTimeout(function () { var r = e.target.getBoundingClientRect(), fr = f.getBoundingClientRect(); window.scrollTo({ top: window.scrollY + fr.top + r.top - window.innerHeight * 0.3, behavior: "smooth" }); }, 300); }); } catch (e) {}
    };
    f.addEventListener("load", hook); hook(); setTimeout(fit, 1500);
  }
  // the condensed step bar: "Step 3 of 6 · Hook" above the dots
  function stepLabel() {
    var st = document.getElementById("stages"); if (!st) return;
    var all = stageLinks(), on = st.querySelector("a.cur");
    var lab = st.querySelector(".phStep"); if (!B.classList.contains("onPhone") || !all.length) { if (lab) lab.remove(); return; }
    var i = all.indexOf(on), txt;
    if (i < 0) txt = T("More from this video");
    else { var num = on.querySelector("b"), name = on.textContent.slice(num ? num.textContent.length : 0).trim(); txt = T("Step {1} of {2}", { 1: i + 1, 2: all.length }) + " · " + name; }
    if (!lab) { lab = h("div", { class: "phStep" }); st.prepend(lab); }
    if (lab.textContent !== txt) lab.textContent = txt;
  }
  new MutationObserver(again).observe(view, { childList: true, subtree: true });
  var stg = document.getElementById("stages"); if (stg) new MutationObserver(function (r) { if (r.some(function (x) { return !x.target.classList || !x.target.classList.contains("phStep"); })) again(); }).observe(stg, { childList: true, subtree: true, attributes: true, attributeFilter: ["class"] });
  new MutationObserver(again).observe(B, { attributes: true, attributeFilter: ["class"] });
  window.addEventListener("hashchange", again);
  again();
})();
