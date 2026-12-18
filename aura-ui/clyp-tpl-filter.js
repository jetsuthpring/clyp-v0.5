/* Clyp: search + Format filter over the template cards on Style (2026-11-16). the owner asked for a search box and a format
   dropdown above the template list, like his reference: Search, Format, Find on one row.
   - Search filters the cards live by what the card says (name, description, tags). Enter or Find applies it too.
   - Format comes from each template's own data: a caption template (kind "caption") = Captions only; a layout that shows
     the face (full / split screen) = Talking head; no face with B-roll or clips = B-roll voiceover; no face = Full visual.
     The Montage card is its own format. Only formats that have a card on this tab are offered.
   - The two combine. Nothing left = one line, "No templates match", and a way to clear both.
   Works on the cards studio.js draws and the ones clyp-keyframes.js / clyp-montage.js add, after they add them.
   Undo: remove this file's <script> line and clyp-tpl-filter.css from index.html. */
(function () {
  "use strict";
  var q = "", fmt = "", forId = null, kfInfo = null, busy = false;
  var tr = function (s) { return typeof window.t === "function" ? window.t(s) : s; };
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var cat = function () { try { return typeof CAT !== "undefined" && CAT && CAT.styles ? CAT : null; } catch (e) { return null; } };
  var lay = function (l, s) { try { return typeof layName === "function" ? layName(l, s) || "" : ""; } catch (e) { return ""; } };
  // the format names, in the order the dropdown lists them
  var ORDER = ["Talking head", "Full visual", "B-roll voiceover", "Montage", "Captions only"];

  function styleOf(sid) { var c = cat(); return c && sid ? c.styles.filter(function (s) { return s.id === sid; })[0] : null; }
  function baseOf(s) { return s && s.mine ? styleOf(s.base) || s : s; }
  function kfOf(card) {      // a Keyframes card: its template from /aurai/kf, matched by its picture
    var art = $(".art", card), bg = art ? art.style.backgroundImage : "";
    return (kfInfo && kfInfo.templates || []).filter(function (t) { return t.art && bg.indexOf(t.art) >= 0; })[0] || null;
  }
  function formatOf(card) {
    if (card.classList.contains("aiCard")) return "Full visual";     // Wanted Reel / Motion Studio (clyp-anim.js)
    if (card.classList.contains("mtCard")) { var n = $(".sn", card); return n ? n.textContent.trim() : "Montage"; }
    if (card.classList.contains("kfCard")) {
      var t = kfOf(card), tags = t ? t.tags || [] : $$(".lays i", card).map(function (i) { return i.textContent; });
      var face = [lay("full"), lay("split")].filter(Boolean);
      return tags.some(function (x) { return face.indexOf(x) >= 0; }) ? "Talking head" : "Full visual";
    }
    var b = baseOf(styleOf(card.dataset.sid)); if (!b) return "";
    if (b.kind === "caption") return "Captions only";
    var L = b.layouts || [];
    if (L.indexOf("full") >= 0 || L.indexOf("split") >= 0) return "Talking head";
    var tg = b.tags || [];
    return tg.indexOf("broll") >= 0 || tg.indexOf("clips") >= 0 ? "B-roll voiceover" : "Full visual";
  }
  // what a search can match: the card as shown, plus its English words when the app is in Myanmar
  function textOf(card) {
    var s = [card.textContent], b = styleOf(card.dataset.sid), k = card.classList.contains("kfCard") ? kfOf(card) : null;
    if (b) { s.push(b.name, b.blurb); (baseOf(b).layouts || []).forEach(function (l) { s.push(lay(l, baseOf(b))); }); }
    if (k) s.push(k.name, k.what, (k.tags || []).join(" "));
    var f = formatOf(card); s.push(f, tr(f));
    return s.join(" ").toLowerCase();
  }

  function cards() { return $$("#view .styleGrid > .scard"); }
  function apply() {
    var bar = $("#view .tfBar"); if (!bar) return;
    var words = q.toLowerCase().split(/\s+/).filter(Boolean), shown = 0;
    cards().forEach(function (c) {
      var ok = (!fmt || formatOf(c) === fmt) && (!words.length || (function (tx) { return words.every(function (w) { return tx.indexOf(w) >= 0; }); })(textOf(c)));
      c.hidden = !ok; if (ok) shown++;
    });
    // a group (Your styles, Short-form templates) with nothing left hides with its heading
    $$("#view .styleGrid").forEach(function (g) {
      var any = $$(":scope > .scard", g).some(function (c) { return !c.hidden; }); g.hidden = !any;
      var h3 = g.previousElementSibling; if (h3 && h3.tagName === "H3") h3.hidden = !any;
    });
    var none = $("#view .tfNone"); if (none) none.hidden = shown > 0;
    var clr = $(".tfClear", bar); if (clr) clr.hidden = !(q || fmt);
  }
  function options(sel) {
    var have = {}; cards().forEach(function (c) { var f = formatOf(c); if (f) have[f] = 1; });
    var list = ORDER.filter(function (f) { return have[f]; }).concat(Object.keys(have).filter(function (f) { return ORDER.indexOf(f) < 0; }).sort());
    if (fmt && !have[fmt]) fmt = "";
    var sig = list.join("|") + "#" + (window.auraiLang ? window.auraiLang() : "");
    if (sel.dataset.sig !== sig) {
      sel.dataset.sig = sig; sel.textContent = "";
      [["", "All formats"]].concat(list.map(function (f) { return [f, f]; })).forEach(function (o) { var e = document.createElement("option"); e.value = o[0]; e.textContent = tr(o[1]); sel.appendChild(e); });
    }
    sel.value = fmt;
  }
  function clearAll() { q = ""; fmt = ""; var bar = $("#view .tfBar"); if (bar) { $(".tfQ", bar).value = ""; $(".tfF", bar).value = ""; } apply(); var i = bar && $(".tfQ", bar); if (i) i.focus(); }

  function build() {
    var bar = document.createElement("form");
    bar.className = "tfBar"; bar.setAttribute("role", "search"); bar.noValidate = true;
    bar.innerHTML =
      '<label class="tfField tfSearch"><span class="tfLab"></span><span class="tfBox"><svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true"><circle cx="7" cy="7" r="4.6" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M10.4 10.4l3.4 3.4" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>' +
      '<input class="tfQ" type="search" autocomplete="off" spellcheck="false"></span></label>' +
      '<label class="tfField tfFormat"><span class="tfLab"></span><span class="tfSel"><select class="tfF"></select></span></label>' +
      '<button type="submit" class="btn tfGo"></button>' +
      '<button type="button" class="tfClear" hidden></button>';
    $(".tfSearch .tfLab", bar).textContent = tr("Search");
    $(".tfFormat .tfLab", bar).textContent = tr("Format");
    $(".tfGo", bar).textContent = tr("Find");
    $(".tfClear", bar).textContent = tr("Clear filters");
    var inp = $(".tfQ", bar); inp.placeholder = tr("Find a template"); inp.setAttribute("aria-label", tr("Search templates by name or tag")); inp.value = q;
    inp.addEventListener("input", function () { q = inp.value.trim(); apply(); });
    $(".tfF", bar).addEventListener("change", function (e) { fmt = e.target.value; apply(); });
    bar.addEventListener("submit", function (e) { e.preventDefault(); q = inp.value.trim(); apply(); });
    $(".tfClear", bar).addEventListener("click", clearAll);
    var none = document.createElement("div");
    none.className = "tfNone"; none.hidden = true;
    none.innerHTML = '<span></span> <button type="button" class="tfClear2"></button>';
    none.firstChild.textContent = tr("No templates match");
    $(".tfClear2", none).textContent = tr("Clear filters");
    $(".tfClear2", none).addEventListener("click", clearAll);
    return [bar, none];
  }

  function ensure() {
    if (busy) return; busy = true;
    try {
      var m = location.hash.match(/^#\/p\/([\w-]+)\/style/) || (/^#\/templates\b/.test(location.hash) ? [0, "#templates"] : null), view = $("#view");
      if (!m || !view) return;
      if (forId !== m[1]) { forId = m[1]; q = ""; fmt = ""; }
      var grids = $$(".styleGrid", view); if (!grids.length) return;
      var first = grids[0], anchor = first.previousElementSibling && first.previousElementSibling.tagName === "H3" ? first.previousElementSibling : first;
      var bar = $(".tfBar", view), none = $(".tfNone", view);
      if (!bar || bar.nextElementSibling !== anchor) {
        var had = bar && document.activeElement && bar.contains(document.activeElement) ? document.activeElement.className : "";
        if (bar) bar.remove(); if (none) none.remove();
        var made = build(); bar = made[0]; none = made[1];
        anchor.parentNode.insertBefore(bar, anchor);
        var last = grids[grids.length - 1]; last.parentNode.insertBefore(none, last.nextSibling);
        if (had) { var f = $("." + had.split(" ")[0], bar); if (f) { f.focus(); if (f.setSelectionRange && f.value) f.setSelectionRange(f.value.length, f.value.length); } }
      } else if (none && none.previousElementSibling !== grids[grids.length - 1]) { var lg = grids[grids.length - 1]; lg.parentNode.insertBefore(none, lg.nextSibling); }
      options($(".tfF", bar));
      apply();
    } finally { busy = false; }
  }

  var queued = false;
  function soon() { if (queued) return; queued = true; requestAnimationFrame(function () { queued = false; ensure(); }); }
  new MutationObserver(soon).observe(document.getElementById("view") || document.body, { childList: true, subtree: true });
  window.addEventListener("hashchange", soon);
  fetch("/aurai/kf", { cache: "no-store" }).then(function (r) { return r.json(); }).then(function (j) { kfInfo = j; soon(); }).catch(function () {});
  soon();
})();
