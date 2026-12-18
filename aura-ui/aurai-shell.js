// AURAi app shell: fills the left rail (current page, recent edits, the "waiting on you" count) and the New edit button.
// It only reads (GET /api/projects) and changes location.hash; every action stays the Studio's code in studio.js.
(function () {
  "use strict";
  var $ = function (s) { return document.querySelector(s); };
  var list = [];
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); };
  // the video's real state from job-status.js (AI animation, Keyframes, Montage and Clyp stages alike): a finished Motion Studio
  // reel said "your turn" here because its Studio stages never ran (the owner 2026-12-17)
  var JOB = {};
  var js = function (p) { return (JOB[p.id] || {}).state; };
  var finished = function (p) { var st = p.stages || {}; return js(p) === "done" || !!p.finished || st.preview === "done"; };
  var turnOf = function (p) { var s = js(p); return s === "working" || s === "queued" ? "claude" : s === "yours" ? "you" : p.turn; };
  var dot = function (p) { return finished(p) ? "done" : turnOf(p) === "you" ? "you" : turnOf(p) === "claude" ? "claude" : ""; };
  var T = function (s) { return window.t ? window.t(s) : s; };     // i18n.js: Myanmar when the account is Myanmar
  var label = function (p) {
    if (finished(p)) return T("done");
    if (turnOf(p) === "you") return T("your turn");
    if (turnOf(p) === "claude") return T("editing");
    return "";
  };
  var hashId = function () { var m = location.hash.match(/^#\/p\/([\w-]+)/); return m ? m[1] : null; };

  function paint() {
    var h = location.hash, id = hashId(), settings = /^#\/settings/.test(h), gal = /^#\/gallery/.test(h), srt = /^#\/sort/.test(h), tpl = /^#\/templates/.test(h), mk = (h.match(/^#\/make\/(\w+)/) || [])[1] || (/[?&]k=(carousel|story|trial)/.test(h) ? h.match(/[?&]k=(\w+)/)[1] : ""), home = !id && !settings && !gal && !srt && !mk && !tpl && !/^#\/(setup|phone)/.test(h);
    $("#railVideos").toggleAttribute("aria-current", home); if (home) $("#railVideos").setAttribute("aria-current", "page");
    [["#railTemplates", tpl], ["#railGallery", gal], ["#railSort", srt], ["#railCarousel", mk === "carousel"], ["#railStory", mk === "story"], ["#railTrial", mk === "trial"]].forEach(function (r) { var a = $(r[0]); if (!a) return; a.toggleAttribute("aria-current", r[1]); if (r[1]) a.setAttribute("aria-current", "page"); });
    $("#railSettings").toggleAttribute("aria-current", settings); if (settings) $("#railSettings").setAttribute("aria-current", "page");
    $("#railMe").toggleAttribute("aria-current", settings); if (settings) $("#railMe").setAttribute("aria-current", "page");
    var recent = list.slice().sort(function (a, b) { return String(b.created || "").localeCompare(String(a.created || "")); }).slice(0, 6);
    $("#railProj").innerHTML = recent.length ? recent.map(function (p) {
      return '<a href="#/p/' + esc(p.id) + '" class="' + (p.id === id ? "on" : "") + '" title="' + esc((p.title || p.id).trim()) + '"><i class="' + dot(p) + '"></i><span>' + esc((p.title || p.id).trim()) + '</span><small class="notr">' + esc(label(p)) + "</small></a>";
    }).join("") : '<div class="none">' + esc(T("No edits yet")) + "</div>";
    var turn = list.filter(function (p) { return turnOf(p) === "you" && !finished(p); }).length, b = $("#railTurn");
    b.textContent = turn; b.classList.toggle("hidden", !turn);
  }
  function load() {
    fetch("/api/projects", { cache: "no-store" }).then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) {
        if (!Array.isArray(d)) return; list = d; paint(); chimeCheck();
        var ids = d.filter(function (p) { var st = p.stages || {}; return !p.finished && st.preview !== "done"; }).map(function (p) { return p.id; }), parts = [];
        for (var i = 0; i < ids.length; i += 40) parts.push(ids.slice(i, i + 40));
        Promise.all(parts.map(function (c) { return fetch("/aurai/jobs?ids=" + c.map(encodeURIComponent).join(","), { cache: "no-store" }).then(function (r) { return r.ok ? r.json() : {}; }).catch(function () { return {}; }); }))
          .then(function (rs) { var J = {}; rs.forEach(function (r) { var o = (r && r.jobs) || {}; Object.keys(o).forEach(function (k) { J[k] = o[k]; }); }); JOB = J; paint(); });
      }).catch(function () {});
  }
  // New edit: the Studio's own home, scrolled to its drop zone (clicking the zone opens the Studio's file chooser)
  $("#railNew").addEventListener("click", function () {
    var flash = function () { var d = $(".drop"); if (!d) return false; d.scrollIntoView({ block: "center", behavior: "smooth" }); d.classList.remove("aurai-flash"); void d.offsetWidth; d.classList.add("aurai-flash"); return true; };
    if (hashId() || /^#\/(settings|gallery|sort|templates|make|phone|setup)/.test(location.hash)) { location.hash = "#/"; var n = 0, t = setInterval(function () { if (flash() || ++n > 30) clearInterval(t); }, 100); }
    else flash();
  });
  // the one-click language switch by the profile chip (the owner 2026-11-09: Myanmar and English, one language per account)
  (function () {
    var me = $("#railMe"); if (!me || !window.setAuraiLang) return;
    var my = window.auraiLang && window.auraiLang() === "my", b = document.createElement("button");
    b.type = "button"; b.className = "langFlip"; b.lang = my ? "en" : "my"; b.dataset.notr = "";
    b.textContent = my ? "EN" : "မြန်မာ"; b.title = my ? "Switch Clyp to English" : "Clyp ကို မြန်မာလို ပြောင်းမယ်";
    b.addEventListener("click", function () { b.disabled = true; window.setAuraiLang(my ? "en" : "my"); });
    me.insertAdjacentElement("afterend", b);
  })();

  // the Claude plan meter above the profile (the owner 2026-11-09: "They can see whether they are approaching their weekly limits
  // or daily limits"): the tightest window of the creator's own plan, as of Claude's last snapshot (aurai-api.js)
  var meter = document.createElement("a"); meter.className = "meter hidden"; meter.href = "#/settings/plan";
  var me0 = $("#railMe"); if (me0) me0.parentNode.insertBefore(meter, me0);
  var fdate = function (ms) { ms = Math.round(ms / 6e4) * 6e4; var o = { weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }; return window.auraiDate ? window.auraiDate(new Date(ms), o) : new Date(ms).toLocaleString("en-GB", o); };
  function paintMeter(u) {
    var c = u && u.claude, w = c && c.source === "plan" && (c.windows || []).filter(function (x) { return x.key === c.tight; })[0];
    if (!w) { meter.classList.add("hidden"); return; }
    var tone = w.left <= 15 ? "bad" : w.left <= 40 ? "warn" : "ok";
    meter.className = "meter " + tone; meter.title = T("Your own Claude plan. Open Plan and usage");
    meter.innerHTML = '<span class="mi" aria-hidden="true"><svg viewBox="0 0 20 20" width="16" height="16"><circle cx="10" cy="10" r="7.2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M10 6.2v7.6M7.6 8.2c0-1 1-1.7 2.4-1.7s2.4.7 2.4 1.6c0 2.3-4.8 1.3-4.8 3.7 0 1 1.1 1.7 2.4 1.7s2.4-.7 2.4-1.7" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg></span>'
      + '<b>' + esc(T(w.kind === "session" ? "{n}% left this session" : "{n}% left this week").replace("{n}", w.left)) + '</b>'
      + '<span class="mt"><i style="width:' + Math.max(2, w.left) + '%"></i></span>'
      + (w.resetsAt ? '<small>' + esc(T("Resets {date}").replace("{date}", fdate(w.resetsAt))) + '</small>' : "");
  }
  // a soft chime when a video starts waiting on you ("Play a sound" in Speed and alerts)
  var prefs = null, waitingIds = null;
  window.auraiChime = function () {
    try { var A = window.AudioContext || window.webkitAudioContext, ac = new A(), t = ac.currentTime;
      [[880, 0], [1318.5, .12]].forEach(function (n) { var o = ac.createOscillator(), g = ac.createGain(); o.type = "sine"; o.frequency.value = n[0];
        g.gain.setValueAtTime(0, t + n[1]); g.gain.linearRampToValueAtTime(.16, t + n[1] + .02); g.gain.exponentialRampToValueAtTime(.001, t + n[1] + .6);
        o.connect(g); g.connect(ac.destination); o.start(t + n[1]); o.stop(t + n[1] + .65); });
      setTimeout(function () { ac.close(); }, 1200); } catch (e) {}
  };
  function chimeCheck() {
    var now = list.filter(function (p) { return p.turn === "you" && !finished(p); }).map(function (p) { return p.id; });
    if (waitingIds && prefs && prefs.sound && now.some(function (id) { return waitingIds.indexOf(id) < 0; })) window.auraiChime();
    waitingIds = now;
  }
  function loadAccount() {
    fetch("/aurai/usage", { cache: "no-store" }).then(function (r) { return r.ok ? r.json() : null; }).then(paintMeter).catch(function () {});
    fetch("/aurai/account", { cache: "no-store" }).then(function (r) { return r.ok ? r.json() : null; }).then(function (a) { if (a) prefs = a.prefs; }).catch(function () {});
  }
  window.addEventListener("aurai-account", function (e) { if (e.detail) prefs = e.detail.prefs; loadAccount(); });
  loadAccount(); setInterval(loadAccount, 60000);
  window.addEventListener("hashchange", paint);
  paint(); load(); setInterval(load, 8000);
})();
