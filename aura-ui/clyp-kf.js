// Clyp editor look (2026-11-12): puts body.kf-proj on every step of a video and body.kf-pv on Preview & export (clyp-kf.css),
// and a back arrow at the start of the top bar. Nothing else: no step, button or handler is changed. Remove its <script> to undo.
(function () {
  "use strict";
  var back = document.createElement("a");
  back.className = "kfBack"; back.href = "#/"; back.title = "Back to your videos"; back.setAttribute("aria-label", "Back to your videos");
  back.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>';
  function place() { var top = document.getElementById("top"); if (top && !top.contains(back)) top.insertBefore(back, top.firstChild); }
  function sync() {
    // every step of a video (Style ... More) gets the editor shell; Preview & export also gets the full-window player
    var proj = /^#\/p\/[^/?]+(\/|$|\?)/.test(location.hash) && !!document.getElementById("stages") && !document.getElementById("stages").classList.contains("hidden");
    var pv = /^#\/p\/[^/]+\/preview(\/|$|\?)/.test(location.hash) && !!document.querySelector(".rvFrame, .rvWrap");
    document.body.classList.toggle("kf-proj", proj || pv);
    document.body.classList.toggle("kf-pv", pv);
  }
  // Preview & export: the export buttons sit in the top bar when they fit beside the title, else in their own row (body.kf-pvRow, clyp-kf.css).
  // Measured, not a fixed window width (2026-11-21), so a narrower window or an embedded editor (Clip Finder's Edit tab) keeps the row for the video.
  function fit() {
    var B = document.body, bar = document.querySelector("#view .rvBar"), pick = document.getElementById("pickBtn");
    if (!B.classList.contains("kf-pv") || !bar || !pick) { B.classList.remove("kf-pvRow"); return; }
    if (B.classList.contains("onPhone")) { B.classList.add("kf-pvRow"); return; }
    B.classList.remove("kf-pvRow");                       // measure the one-row layout (the browser lays it out without painting it)
    var room = bar.getBoundingClientRect().left - 16 - pick.getBoundingClientRect().left;
    B.style.setProperty("--kfTitleMax", Math.max(200, Math.floor(room)) + "px");
    B.classList.toggle("kf-pvRow", room < 200);           // under 200px left for the title: the buttons take their own row
  }
  var queued = 0;
  function soon() { if (!queued) queued = requestAnimationFrame(function () { queued = 0; fit(); }); }
  place(); sync(); soon();
  addEventListener("hashchange", function () { setTimeout(function () { sync(); soon(); }, 0); });
  addEventListener("resize", soon);
  new MutationObserver(function () { sync(); soon(); }).observe(document.getElementById("view") || document.body, { childList: true });
  new MutationObserver(soon).observe(document.getElementById("view") || document.body, { childList: true, subtree: true, characterData: true });
})();
