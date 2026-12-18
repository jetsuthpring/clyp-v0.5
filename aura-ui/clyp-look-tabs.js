/* Clyp: category tabs on The look (the owner 2026-11-09: "rn i need to scroll down alot, instead just make a category so that i
   can click and adjust not needing to scroll down much").
   Front end only. It never moves, removes or changes a Studio control: it splits the right-hand column (.lookGrid > .side)
   into sections at each heading and shows one section at a time. Tab names are the page's own headings, so they follow the
   app's language. Undo: remove this file's <script> line from index.html. */
(function () {
  "use strict";
  var OFF = "clyp-off", BAR = "clypTabs";
  var picked = {};                 // project id -> the heading text of the tab last opened

  function projectId() { var m = location.hash.match(/#\/p\/([^/?]+)/); return m ? m[1] : ""; }

  // a section starts at a top-level <h3> or at one of the template's own blocks (.cuSec, which carry their heading inside)
  function sections(side) {
    var out = [], cur = null;
    Array.prototype.forEach.call(side.children, function (el) {
      if (el.classList.contains(BAR)) return;
      var head = el.tagName === "H3" ? el : (el.classList.contains("cuSec") ? el.querySelector("h3") : null);
      var join = el.id === "cuTpl" || el.id === "cuRules";   // "This template" sits with Layouts; extra rules sit with Pacing
      if (head && !(join && cur)) { cur = { label: head.textContent.trim(), els: [] }; out.push(cur); }
      if (!cur) { cur = { label: "", els: [] }; out.push(cur); }
      cur.els.push(el);
    });
    // "Save time next video" is one button: it sits with the section before it ("Anything else?")
    if (out.length > 2) { var last = out[out.length - 1]; if (last.els.length <= 3) { out[out.length - 2].els = out[out.length - 2].els.concat(last.els); out.pop(); } }
    return out.filter(function (s) { return s.label && s.els.some(function (e) { return !e.classList.contains("hidden"); }); });
  }

  function apply() {
    var side = document.querySelector("#view .lookGrid > .side");
    if (!side) return;
    var secs = sections(side);
    if (secs.length < 2) return;
    var id = projectId(), want = picked[id];
    var on = secs.filter(function (s) { return s.label === want; })[0] || secs[0];

    var bar = side.querySelector(":scope > ." + BAR);
    var labels = secs.map(function (s) { return s.label; }).join("\u0001");
    if (!bar || bar.dataset.labels !== labels) {
      if (bar) bar.remove();
      bar = document.createElement("div");
      bar.className = BAR; bar.setAttribute("role", "tablist"); bar.dataset.labels = labels;
      secs.forEach(function (s) {
        var b = document.createElement("button");
        b.type = "button"; b.setAttribute("role", "tab"); b.textContent = s.label; b.dataset.label = s.label;
        b.addEventListener("click", function () {
          picked[projectId()] = s.label; apply();
          var v = document.getElementById("view"); if (v && bar.getBoundingClientRect().top < v.getBoundingClientRect().top) bar.scrollIntoView({ block: "start" });
        });
        bar.appendChild(b);
      });
      side.insertBefore(bar, side.firstChild);
    }
    Array.prototype.forEach.call(bar.children, function (b) { var sel = b.dataset.label === on.label; b.classList.toggle("on", sel); b.setAttribute("aria-selected", sel ? "true" : "false"); });
    secs.forEach(function (s) { s.els.forEach(function (e) { e.classList.toggle(OFF, s !== on); }); });
  }

  var queued = false;
  function soon() { if (queued) return; queued = true; requestAnimationFrame(function () { queued = false; try { apply(); } catch (e) { /* never break the Studio */ } }); }
  function start() {
    var view = document.getElementById("view"); if (!view) return setTimeout(start, 200);
    new MutationObserver(soon).observe(view, { childList: true, subtree: true });   // childList only: our class toggles don't loop
    window.addEventListener("hashchange", soon); soon();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
