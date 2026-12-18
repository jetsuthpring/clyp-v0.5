/* The small status line under every progress bar (the owner 2026-12-04: "we don't know if this is actually working or not, if it is
   hitting an error or stuck, show it. If it is, then put a small icon to retry, or if it is working, show it" and "give us a
   small dim estimate time"). A page puts an empty slot under its bar:
     clypJob.slot(id)  -> '<div class="cjob" data-job="<id>"></div>'  (HTML-string pages)
     clypJob.el(id)    -> the same element                              (pages that build elements)
   and this file fills every slot on screen from /aurai/jobs (job-status.js), every 4 s, one request for all of them.
   A slot redrawn by its page is filled again at once from the last answer (a MutationObserver), so it never flickers.
   Lines: "Working · updated 20 s ago · about 6 min left" · "Waiting to start…" · "No progress for 12 min ↻ Retry" ·
   "Stopped: <why> · 2 h ago ↻ Retry" · "Claude isn't connected". Nothing when nothing is owed or it's done. The bar's own
   percent comes from the job's progress file; this line never invents one. */
(function () {
  "use strict";
  var cache = {}, skew = 0, timer = 0, busy = false, sending = {};
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function T(s) { return typeof window.t === "function" ? window.t(s) : s; }
  function now() { return Date.now() + skew; }
  function ago(ms) {
    var s = Math.max(0, Math.round(ms / 1000));
    if (s < 10) return T("just now");
    if (s < 60) return s + " s ago";
    var m = Math.round(s / 60); if (m < 60) return m + " min ago";
    var hr = Math.round(m / 60); if (hr < 48) return hr + " h ago";
    return Math.round(hr / 24) + " days ago";
  }
  function span(ms) { var m = Math.max(1, Math.round(ms / 60000)); return m < 60 ? m + " min" : m < 2880 ? Math.floor(m / 60) + " h" + (m % 60 && m < 600 ? " " + (m % 60) + " min" : "") : Math.round(m / 1440) + " days"; }
  // the time so far: 0:42, 12:05, 1:04:09
  function clock(ms) { var s = Math.floor(ms / 1000), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = s % 60, p = function (n) { return (n < 10 ? "0" : "") + n; };
    return h ? h + ":" + p(m) + ":" + p(x) : m + ":" + p(x); }
  function usual(sec) { var m = Math.max(1, Math.round(sec / 60)); return m < 90 ? "usually about " + m + " min" : "usually about " + Math.round(m / 60) + " h"; }
  function left(sec) { if (sec == null) return ""; if (sec < 60) return T("under a minute left"); var m = Math.round(sec / 60); return m < 90 ? "about " + m + " min left" : "about " + Math.round(m / 60) + " h left"; }
  var RETRY = '<button type="button" class="cjobRetry" data-job-retry title="' + esc(T("Try again")) + '" aria-label="' + esc(T("Try again")) + '">↻ ' + esc(T("Retry")) + "</button>";

  // ❚❚ Pause / ▶ Resume (the owner 2026-12-15: "put pause icon ... i can click and the ai pause"): the edit worker stops this video's
  // run and keeps its place; resume carries the same run on (job-status.js /pause /resume)
  var PAUSE_SVG = '<svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true"><rect x="2" y="1.5" width="2.6" height="9" rx=".8" fill="currentColor"/><rect x="7.4" y="1.5" width="2.6" height="9" rx=".8" fill="currentColor"/></svg>';
  var PLAY_SVG = '<svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true"><path d="M3 1.6v8.8L10.4 6z" fill="currentColor"/></svg>';
  function pauseBtn(on) { var t = T(on ? "Pause" : "Resume"); return '<button type="button" class="cjobPause" data-job-' + (on ? "pause" : "resume") + ' title="' + esc(on ? T("Pause the AI on this video") : T("Carry on from where it stopped")) + '" aria-label="' + esc(t) + '">' + (on ? PAUSE_SVG : PLAY_SVG) + " " + esc(t) + "</button>"; }
  function inner(j, id) {
    if (!j || j.state === "idle" || j.state === "done") return "";
    if (sending[id]) return '<span class="cjobDot"></span><span>' + esc(T(sending[id] === "pause" ? "Pausing…" : sending[id] === "resume" ? "Resuming…" : "Sending it again…")) + "</span>";
    if (j.state === "yours") return '<span class="cjobDot paused"></span><span class="cjobTxt">' + esc(T(j.label)) + "</span>";   // waiting on the creator (2026-12-17)
    if (j.state === "paused") return '<span class="cjobDot paused"></span><span class="cjobTxt">' + esc(T(j.label || "Paused")) + (j.since ? " · " + ago(now() - j.since) : "") + "</span>" + pauseBtn(false);
    var t = now(), parts = [], cls = "", retry = j.canRetry ? RETRY : "";
    if (j.state === "working") {
      // a number that moves on every step (the owner 2026-12-13: "show progress / percent status on all the clyp process. rn its just
      // showing loop motion and we cant expect or know when its gonna done"): which step of the edit it is, the time so far
      // (ticks every second), how long this step usually takes, and the time left when there's a basis. One Claude call has
      // no real percent, so none is made up here; a real one (the step's own progress file) is the page's own bar above this line.
      cls = "live"; var stp = window.clypStageStep && j.stage ? window.clypStageStep(id, j.stage) : "";
      parts.push(stp || T(j.busy ? "Working on a long step" : "Working"));
      var el = j.since ? t - j.since : null;
      if (el != null && el >= 0) parts.push('<span class="cjobClock">' + clock(el) + "</span>");
      if (j.etaSec != null) parts.push('<span class="cjobEta">' + esc(left(Math.max(30, j.etaSec - (t - (j._got || t)) / 1000))) + "</span>");
      else if (j.typicalSec) parts.push('<span class="cjobEta">' + esc(el != null && el > j.typicalSec * 1400 ? T("longer than usual") + " (" + usual(j.typicalSec) + ")" : usual(j.typicalSec)) + "</span>");
      if (j.updatedAt && t - j.updatedAt > 120e3) parts.push("last change " + ago(t - j.updatedAt));
    } else if (j.state === "queued") {
      cls = "wait"; parts.push(esc(j.label || T("Waiting to start…")));
      if (j.since && t - j.since > 90e3) parts.push("pressed " + ago(t - j.since));
    } else if (j.state === "stalled") {
      cls = "warn"; parts.push(esc(T("No progress for")) + " " + span(t - (j.updatedAt || j.since || t)));
    } else if (j.state === "failed") {
      cls = "bad"; parts.push(esc(j.label || T("Stopped")));
      if (j.since) parts.push(ago(t - j.since));
    } else if (j.state === "no-worker") {
      cls = "warn"; parts.push(esc(T("Claude isn't connected")));
    } else return "";
    var txt = parts.map(function (p, i) { return i === 0 && j.state === "working" ? esc(p) : p; });     // (the step and the percent are plain text)
    return '<span class="cjobDot ' + cls + '"></span><span class="cjobTxt">' + txt.join(" · ") + "</span>" + retry + (j.canPause ? pauseBtn(true) : "");
  }
  function paint(el) {
    var id = el.getAttribute("data-job"), j = cache[id], html = inner(j, id);
    if (el._h !== html) { el._h = html; el.innerHTML = html; }
    el.className = "cjob" + (html ? "" : " cjobEmpty") + (j ? " s-" + j.state : "");
    var full = j && j.label ? j.label : ""; if (el.title !== full) el.title = full;     // the whole line on hover (cards cut it)
  }
  function slots() { return Array.prototype.slice.call(document.querySelectorAll("[data-job]")); }
  // on a video's own page, a stopped / stuck / unattended job must not also say "Claude has this" with a spinner (the owner saw both at
  // once, 2026-12-04): the page gets cjob-halted, and clyp-job.css hides the old waiting banners and stops their spinners
  function haltCheck() {
    var m = location.hash.match(/^#\/(?:p|ai|kf|mt)\/([\w-]+)/), j = m && cache[m[1]];
    var halted = !!(j && (j.state === "failed" || j.state === "stalled" || j.state === "no-worker" || j.state === "paused"));
    document.documentElement.classList.toggle("cjob-halted", halted);
  }
  function paintAll() { slots().forEach(paint); haltCheck(); }
  window.addEventListener("hashchange", haltCheck);

  function poll() {
    clearTimeout(timer); timer = setTimeout(poll, 4000);
    if (busy || document.hidden) return;
    var ids = {}; slots().forEach(function (el) { ids[el.getAttribute("data-job")] = 1; });
    var list = Object.keys(ids); if (!list.length) return;
    busy = true;
    fetch("/aurai/jobs?ids=" + encodeURIComponent(list.join(",")), { cache: "no-store" }).then(function (r) { return r.json(); }).then(function (d) {
      if (d && d.now) skew = d.now - Date.now();
      var got = Date.now() + skew;
      Object.keys((d && d.jobs) || {}).forEach(function (id) { var j = d.jobs[id]; if (j) j._got = got; cache[id] = j; });
      paintAll();
    }).catch(function () {}).then(function () { busy = false; });
  }
  function soon() { clearTimeout(timer); timer = setTimeout(poll, 120); }

  // a slot drawn by its page: fill it now from the last answer, and ask for a video not seen yet
  var mo = new MutationObserver(function (recs) {
    var fresh = false;
    for (var i = 0; i < recs.length; i++) {
      var a = recs[i].addedNodes;
      for (var k = 0; k < a.length; k++) {
        var n = a[k]; if (n.nodeType !== 1) continue;
        var found = n.hasAttribute("data-job") ? [n] : n.querySelectorAll ? n.querySelectorAll("[data-job]") : [];
        for (var q = 0; q < found.length; q++) { var id = found[q].getAttribute("data-job"); if (!(id in cache)) fresh = true; paint(found[q]); }
      }
    }
    if (fresh) soon();
  });
  function boot() { mo.observe(document.body, { childList: true, subtree: true }); paintAll(); poll(); }
  if (document.body) boot(); else document.addEventListener("DOMContentLoaded", boot);
  setInterval(paintAll, 1000);                       // "updated 20 s ago" and the time left keep counting between answers
  document.addEventListener("visibilitychange", function () { if (!document.hidden) soon(); });

  // ↻ Retry: the last unfinished press again (job-status.js checks it really is stalled or stopped)
  document.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest("[data-job-retry]"); if (!b) return;
    e.preventDefault(); e.stopPropagation();
    var el = b.closest("[data-job]"), id = el && el.getAttribute("data-job"); if (!id || sending[id]) return;
    sending[id] = true; paintAll();
    fetch("/aurai/job/" + encodeURIComponent(id) + "/retry", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" })
      .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); })
      .then(function (x) {
        delete sending[id];
        if (x.ok && x.d && x.d.state) { x.d._got = now(); cache[id] = x.d; }
        else { var t = document.querySelector("#toast"); if (t) { t.textContent = (x.d && x.d.error) || T("Couldn't send it again."); t.classList.remove("hidden"); setTimeout(function () { t.classList.add("hidden"); }, 2800); } }
        paintAll(); soon();
      }).catch(function () { delete sending[id]; paintAll(); });
  }, true);

  document.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest("[data-job-pause],[data-job-resume]"); if (!b) return;
    e.preventDefault(); e.stopPropagation();
    var el = b.closest("[data-job]"), id = el && el.getAttribute("data-job"); if (!id || sending[id]) return;
    var act = b.hasAttribute("data-job-pause") ? "pause" : "resume";
    sending[id] = act; paintAll();
    fetch("/aurai/job/" + encodeURIComponent(id) + "/" + act, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" })
      .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); })
      .then(function (x) {
        delete sending[id];
        if (x.ok && x.d && x.d.state) { x.d._got = now(); cache[id] = x.d; }
        else { var t = document.querySelector("#toast"); if (t) { t.textContent = (x.d && x.d.error) || T("Couldn't do that."); t.classList.remove("hidden"); setTimeout(function () { t.classList.add("hidden"); }, 2800); } }
        paintAll(); soon();
      }).catch(function () { delete sending[id]; paintAll(); });
  }, true);

  window.clypJob = {
    state: function (id) { return cache[id] ? cache[id].state : null; },   // a page can ask (clyp-keyframes.js: is a note being fixed?)
    slot: function (id) { return '<div class="cjob cjobEmpty" data-job="' + esc(id) + '"></div>'; },
    el: function (id) { var d = document.createElement("div"); d.className = "cjob cjobEmpty"; d.setAttribute("data-job", id); paint(d); return d; },
    get: function (id) { return cache[id] || null; },
    refresh: soon,
  };
})();
