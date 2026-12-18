// Clyp: the sidebar's Carousel / Story / Trial reels pages (the owner 2026-11-13: "put those specific tabs above the settings tab").
// Each page lists the videos that have a finished edit; picking one opens that video's page for this kind
// (#/p/<id>/more?k=<kind>, drawn by studio.js rMore). studio.js routes #/make/<kind> here (window.clypMakePage).
(function () {
  "use strict";
  var KINDS = {
    carousel: { title: "Carousel", sub: "Pick a video. Claude writes the slides from what you say in it, in your brand." },
    story: { title: "Story", sub: "Pick a video. Claude makes 5 to 6 story slides from its frames." },
    trial: { title: "Trial reels", sub: "Pick a short-form video. Claude makes versions of it to post as Instagram trial reels." }
  };
  var gen = 0;
  var ready = function (p) { var st = p.stages || {}; return !p.sample && (st.preview === "ready" || st.preview === "done" || !!p.finished); };
  window.clypMakePage = function (kind, v) {
    var K = KINDS[kind] || KINDS.carousel, my = ++gen;
    v.innerHTML = ""; v.scrollTop = 0; v.dataset.k = "make-" + kind;
    var w = h("div", { class: "wrap mkPage" }), grid = h("div", { class: "mkGrid" }, h("div", { class: "small muted" }, "Loading your videos…"));
    w.append(h("h1", {}, K.title), h("p", { class: "sub" }, K.sub), grid); v.append(w);
    api("/api/projects").then(function (r) {
      if (my !== gen) return;
      var L = (Array.isArray(r) ? r : (r.projects || [])).filter(ready);
      grid.innerHTML = "";
      if (!L.length) { grid.append(h("div", { class: "card" }, h("b", {}, "No finished videos yet"), h("div", { class: "small muted" }, "Edit a video up to Preview & export, then come back here."), h("a", { class: "btn sm", href: "#/", style: { marginTop: "10px", display: "inline-block" } }, "Go to your videos"))); return; }
      L.forEach(function (p) {
        grid.append(h("a", { class: "mkCard", href: "#/p/" + p.id + "/more?k=" + kind, title: "Make a " + K.title.toLowerCase() + " from this video" },
          h("div", { class: "mkTh", style: { backgroundImage: p.thumb ? "url(" + p.thumb + ")" : "" } }),
          h("b", { class: "mkT" }, p.title || p.id), h("span", { class: "small muted" }, K.title + " →")));
      });
    }).catch(function (e) { if (my === gen) { grid.innerHTML = ""; grid.append(h("div", { class: "banner bad" }, "Couldn't list your videos: " + (e && e.message || e))); } });
  };
})();
// #/p/<id>/more?k=carousel → ?k=story is the same Studio stage, so studio.js doesn't redraw it: do it here
window.addEventListener("hashchange", function () {
  try { if (/^#\/p\/[\w-]+\/more\b/.test(location.hash) && cur && cur.stage === "more" && P) render(); } catch (e) {}
});
