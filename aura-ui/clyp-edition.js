/* Editions (2026-12-05). serve.js loads this file only when an edition.json sits next to it (CLYP 1.0 gets one from
   tools/make-clyp-1.sh); Clyp itself has none, so nothing here runs there. window.CLYP_EDITION.off names the parts that
   are off: "tab:anim" (the AI animation tab), "kf" (Full Visual + Split Explainer), "anim" (Wanted Reel, Motion Studio,
   Product Demo), "montage", "page:carousel" / "page:story" / "page:trial" (the sidebar pages and their buttons),
   "page:sort" (Sort footage, and the unsorted-footage list on Videos), "page:phone", "page:setup", "elevenlabs" (its
   Transcription card: on this Mac only). An edition's "fonts" list also hides the "Show every font" box (studio.js offers only those).
   Other scripts ask window.clypOff("<part>"). */
(function () {
  "use strict";
  var E = window.CLYP_EDITION || {}, off = Array.isArray(E.off) ? E.off : [];
  window.clypOff = function (k) { return off.indexOf(k) >= 0; };
  var RAIL = { "page:carousel": "#railCarousel", "page:story": "#railStory", "page:trial": "#railTrial",
    "page:sort": "#railSort,.srtTodo", "page:phone": "#railPhone", "page:setup": "#railSetup", "elevenlabs": ".card:has(#trSeg)" };
  var sel = off.map(function (k) { return RAIL[k]; }).filter(Boolean).concat(Array.isArray(E.fonts) ? [".fpanel .fall"] : []).join(",");
  if (sel) { var s = document.createElement("style"); s.textContent = sel + "{display:none!important}"; document.head.appendChild(s); }
  // an old link or bookmark to a page that is off goes to Videos
  function guard() {
    var h = location.hash || "", m = h.match(/^#\/make\/(\w+)/) || h.match(/[?&]k=(carousel|story|trial)\b/) || h.match(/^#\/(sort|phone|setup)\b/);
    if (m && window.clypOff("page:" + m[1])) location.replace("#/");
  }
  guard(); window.addEventListener("hashchange", guard);
})();
